import { NextRequest, NextResponse } from 'next/server';
import { addMonths } from 'date-fns';
import type Stripe from 'stripe';
import { getStripe } from '@/lib/stripe/client';
import { syncSubscription } from '@/lib/stripe/syncSubscription';
import { WHATSAPP_PACKS, isWhatsAppPackId } from '@/lib/stripe/whatsappPacks';
import { createAdminClient, type AdminClient } from '@/lib/supabase/admin';

// Stripe may deliver an event twice or out of order, and retries it for days
// when the answer is not 2xx. Every handler below can therefore run again
// safely, and throws when something fails so that Stripe does retry.

const REFERRAL_CAP = 6;

const idOf = (ref: string | { id: string } | null | undefined): string | null =>
  typeof ref === 'string' ? ref : ref?.id ?? null;

// A paid WhatsApp pack: add its credits. grant_whatsapp_topup is idempotent on
// the session id, so a redelivered event grants once. The credit count comes
// from WHATSAPP_PACKS, never from the client.
async function handleWhatsAppPackPaid(admin: AdminClient, session: Stripe.Checkout.Session) {
  const salonId = session.metadata?.salon_id;
  const pack = session.metadata?.whatsapp_pack;
  if (!salonId || !isWhatsAppPackId(pack) || session.payment_status !== 'paid') return;
  const { error } = await admin.rpc('grant_whatsapp_topup', {
    p_salon_id: salonId,
    p_credits: WHATSAPP_PACKS[pack].credits,
    p_session_id: session.id,
  });
  if (error) throw error;
}

async function handleCheckoutCompleted(admin: AdminClient, session: Stripe.Checkout.Session) {
  if (session.mode === 'payment' && session.metadata?.kind === 'whatsapp_pack') {
    await handleWhatsAppPackPaid(admin, session);
    return;
  }
  const salonId = session.metadata?.salon_id;
  const subscriptionId = idOf(session.subscription);
  if (!salonId || !subscriptionId) return;
  await syncSubscription(admin, subscriptionId, { salonId, fromCheckout: true });
}

async function markEarned(admin: AdminClient, creditId: string) {
  const { error } = await admin
    .from('referral_credits')
    .update({ status: 'earned', earned_at: new Date().toISOString() })
    .eq('id', creditId)
    .eq('status', 'pending');
  if (error) throw error;
}

/**
 * Pushes the referrer's renewal one month forward for one credit, by moving
 * the subscription's trial_end, so "Prossimo addebito" shows the reward.
 *
 * The new date is written on the credit before Stripe is called. A run that
 * stops halfway and is retried reuses that date and never adds a second month.
 *
 * When two referred salons first pay in the same moment, both runs can start
 * from the same renewal date and one month is lost; referral_credits keeps the
 * dates needed to put it right.
 */
async function applyReferralExtension(admin: AdminClient, referrerSalonId: string, creditId: string): Promise<void> {
  const [{ data: referrer, error: referrerError }, { data: credit, error: creditError }] = await Promise.all([
    admin.from('salons').select('stripe_subscription_id').eq('id', referrerSalonId).single(),
    admin.from('referral_credits').select('status, new_period_end').eq('id', creditId).single(),
  ]);
  if (referrerError) throw referrerError;
  if (creditError) throw creditError;
  if (credit.status === 'applied') return;

  // Not subscribed yet: the credit waits for the referrer's own first payment.
  if (!referrer.stripe_subscription_id) return markEarned(admin, creditId);

  const subscription = await getStripe().subscriptions.retrieve(referrer.stripe_subscription_id);
  // Already ended, or set to end: do not extend what the owner chose to stop.
  if (subscription.cancel_at_period_end || subscription.status === 'canceled') return markEarned(admin, creditId);

  const periodEndSec = subscription.items.data[0]?.current_period_end;
  if (!periodEndSec) throw new Error(`Subscription ${subscription.id} has no period end`);
  const periodEnd = new Date(periodEndSec * 1000);

  let newPeriodEnd: Date;
  if (credit.new_period_end) {
    newPeriodEnd = new Date(credit.new_period_end);
  } else {
    newPeriodEnd = addMonths(periodEnd.getTime() > Date.now() ? periodEnd : new Date(), 1);
    newPeriodEnd.setMilliseconds(0);
    const { error } = await admin
      .from('referral_credits')
      .update({ previous_period_end: periodEnd.toISOString(), new_period_end: newPeriodEnd.toISOString() })
      .eq('id', creditId);
    if (error) throw error;
  }

  if (periodEnd < newPeriodEnd) {
    await getStripe().subscriptions.update(subscription.id, {
      trial_end: Math.floor(newPeriodEnd.getTime() / 1000),
      proration_behavior: 'none',
    });
  }

  const { error: salonError } = await admin
    .from('salons')
    .update({ referral_extension_until: newPeriodEnd.toISOString() })
    .eq('id', referrerSalonId);
  if (salonError) throw salonError;

  // Last, so that a run stopped before this point starts again.
  const nowIso = new Date().toISOString();
  const { error } = await admin
    .from('referral_credits')
    .update({ status: 'applied', earned_at: nowIso, applied_at: nowIso })
    .eq('id', creditId);
  if (error) throw error;
}

async function countCredits(admin: AdminClient, referrerSalonId: string, statuses: ('earned' | 'applied')[]) {
  const { count, error } = await admin
    .from('referral_credits')
    .select('id', { count: 'exact', head: true })
    .eq('referrer_salon_id', referrerSalonId)
    .in('status', statuses);
  if (error) throw error;
  return count ?? 0;
}

async function handleInvoicePaid(admin: AdminClient, invoice: Stripe.Invoice) {
  const subscriptionId = idOf(invoice.parent?.subscription_details?.subscription);
  if (!subscriptionId) return;
  await syncSubscription(admin, subscriptionId);

  // Referrals are rewarded on the first payment of a subscription only.
  if (invoice.billing_reason !== 'subscription_create') return;
  const customerId = idOf(invoice.customer);
  if (!customerId) return;

  const { data: paidSalon, error: salonError } = await admin
    .from('salons')
    .select('id, referred_by_salon_id')
    .eq('stripe_customer_id', customerId)
    .maybeSingle();
  if (salonError) throw salonError;
  if (!paidSalon) return;

  // (1) This salon was referred: reward the referrer.
  if (paidSalon.referred_by_salon_id) {
    const referrerId = paidSalon.referred_by_salon_id;
    const { data: credit, error } = await admin
      .from('referral_credits')
      .select('id')
      .eq('referrer_salon_id', referrerId)
      .eq('referred_salon_id', paidSalon.id)
      .eq('status', 'pending')
      .maybeSingle();
    if (error) throw error;

    if (credit) {
      if (await countCredits(admin, referrerId, ['earned', 'applied']) >= REFERRAL_CAP) {
        await markEarned(admin, credit.id);
      } else {
        await applyReferralExtension(admin, referrerId, credit.id);
      }
    }
  }

  // (2) This salon referred others before subscribing: apply the credits it
  // already earned, now that it has a subscription.
  const { data: ownCredits, error: ownError } = await admin
    .from('referral_credits')
    .select('id')
    .eq('referrer_salon_id', paidSalon.id)
    .eq('status', 'earned');
  if (ownError) throw ownError;

  for (const credit of ownCredits ?? []) {
    if (await countCredits(admin, paidSalon.id, ['applied']) >= REFERRAL_CAP) break;
    await applyReferralExtension(admin, paidSalon.id, credit.id);
  }
}

// The subscription's own status says whether the salon is behind: a failed
// invoice for something else, or one paid in the meantime, changes nothing.
async function handleInvoicePaymentFailed(admin: AdminClient, invoice: Stripe.Invoice) {
  const subscriptionId = idOf(invoice.parent?.subscription_details?.subscription);
  if (subscriptionId) await syncSubscription(admin, subscriptionId);
}

export async function POST(request: NextRequest) {
  const body = await request.text();
  const signature = request.headers.get('stripe-signature');
  if (!signature) {
    return NextResponse.json({ error: 'Missing signature' }, { status: 400 });
  }

  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) {
    console.error('STRIPE_WEBHOOK_SECRET is not set');
    return NextResponse.json({ error: 'Webhook not configured' }, { status: 500 });
  }

  let event: Stripe.Event;
  try {
    event = getStripe().webhooks.constructEvent(body, signature, secret);
  } catch (err) {
    console.error('Webhook signature verification failed:', err);
    return NextResponse.json({ error: 'Invalid signature' }, { status: 400 });
  }

  try {
    const admin = createAdminClient();
    switch (event.type) {
      case 'checkout.session.completed':
      case 'checkout.session.async_payment_succeeded':
        await handleCheckoutCompleted(admin, event.data.object);
        break;
      case 'customer.subscription.updated':
      case 'customer.subscription.deleted':
        await syncSubscription(admin, event.data.object.id);
        break;
      case 'invoice.payment_succeeded':
        await handleInvoicePaid(admin, event.data.object);
        break;
      case 'invoice.payment_failed':
        await handleInvoicePaymentFailed(admin, event.data.object);
        break;
    }
  } catch (error) {
    console.error(`Webhook handler error for ${event.type} (${event.id}):`, error);
    return NextResponse.json({ error: 'Handler failed' }, { status: 500 });
  }

  return new Response('ok', { status: 200 });
}
