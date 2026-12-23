import { NextRequest, NextResponse } from 'next/server';
import type Stripe from 'stripe';
import { createClient as createServerClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getCallerProfile } from '@/lib/gateway/getCallerProfile';
import { logActivity } from '@/lib/gateway/logActivity';
import { canManageSalon } from '@/lib/auth/roles';
import { getStripe } from '@/lib/stripe/client';
import { countActiveOperators, resolvePriceId, tierFromSubscription } from '@/lib/stripe/prices';
import {
  TIERS,
  isPlanTier,
  priceCents,
  tierForOperatorCount,
  tierRank,
  type BillingInterval,
} from '@/lib/stripe/tiers';

/**
 * Changes the tier and/or interval of an active subscription.
 *
 * - Moving to a higher tier is charged now: Stripe invoices the difference for
 *   the rest of the current period (proration_behavior 'always_invoice'). If
 *   the card fails, nothing changes.
 * - Moving from monthly to yearly is charged now too: Stripe restarts the
 *   billing cycle today and bills the whole year, less the days already paid.
 * - Moving to a cheaper tier takes effect at the next renewal, with no credit
 *   for the current period (proration_behavior 'none').
 * - Yearly to monthly is not offered: Stripe would restart the billing cycle.
 * - During a free month (a referral credit) nothing is charged until it ends.
 * - A tier below the salon's active operator count is refused.
 *
 * Body: { tier, interval, preview?: boolean }. With preview it returns what
 * would be charged today without changing anything.
 */
export async function POST(request: NextRequest) {
  try {
    const supabase = await createServerClient();
    const caller = await getCallerProfile(supabase);
    if (!caller || !canManageSalon(caller.role)) {
      return NextResponse.json({ error: 'Solo il titolare può gestire l\'abbonamento.' }, { status: 403 });
    }

    const body = await request.json().catch(() => ({}));
    const tier: unknown = body?.tier;
    const interval: unknown = body?.interval;
    const preview = body?.preview === true;
    if (!isPlanTier(tier) || (interval !== 'monthly' && interval !== 'yearly')) {
      return NextResponse.json({ error: 'Piano non valido.' }, { status: 400 });
    }

    const admin = createAdminClient();
    const { data: salon } = await admin
      .from('salons')
      .select('id, stripe_customer_id, stripe_subscription_id, subscription_status')
      .eq('id', caller.salon_id)
      .single();
    if (!salon?.stripe_subscription_id || !salon.stripe_customer_id) {
      return NextResponse.json({ error: 'Nessun abbonamento attivo.' }, { status: 400 });
    }
    if (!['active', 'trialing'].includes(salon.subscription_status ?? '')) {
      return NextResponse.json({ error: 'L\'abbonamento deve essere attivo per cambiare piano.' }, { status: 400 });
    }

    const operatorCount = await countActiveOperators(admin, salon.id);
    if (tierRank(tier) < tierRank(tierForOperatorCount(operatorCount))) {
      return NextResponse.json(
        { error: `Con ${operatorCount} operatori attivi serve almeno il piano ${TIERS[tierForOperatorCount(operatorCount)].name}.` },
        { status: 400 },
      );
    }

    const stripe = getStripe();
    const subscription = await stripe.subscriptions.retrieve(salon.stripe_subscription_id);
    const item = subscription.items.data[0];
    if (!item) return NextResponse.json({ error: 'Abbonamento non valido.' }, { status: 400 });

    const currentInterval: BillingInterval = item.price.recurring?.interval === 'year' ? 'yearly' : 'monthly';
    const currentTier = tierFromSubscription(subscription);
    if (currentInterval === 'yearly' && interval === 'monthly') {
      return NextResponse.json({ error: 'Dal piano annuale puoi passare al mensile solo alla scadenza.' }, { status: 400 });
    }

    const newPriceId = await resolvePriceId(tier, interval);
    if (newPriceId === item.price.id) {
      return NextResponse.json({ error: 'È già il tuo piano.' }, { status: 400 });
    }

    // On the same interval, a higher price charges the difference now. A new
    // interval always bills now: the year costs less per day than the month, so
    // comparing the two prices would call it a downgrade.
    const intervalChanges = interval !== currentInterval;
    const chargedNow = subscription.status !== 'trialing'
      && (intervalChanges || priceCents(tier, interval) > (item.price.unit_amount ?? 0));
    const prorationBehavior: Stripe.SubscriptionUpdateParams.ProrationBehavior = chargedNow ? 'always_invoice' : 'none';
    const items = [{ id: item.id, price: newPriceId, quantity: 1 }];
    const periodEnd = item.current_period_end ? new Date(item.current_period_end * 1000).toISOString() : null;

    if (preview) {
      let dueTodayCents = 0;
      if (chargedNow) {
        const invoice = await stripe.invoices.createPreview({
          customer: salon.stripe_customer_id,
          subscription: subscription.id,
          subscription_details: { items, proration_behavior: 'always_invoice' },
        });
        dueTodayCents = invoice.amount_due;
      }
      return NextResponse.json({
        chargedNow,
        // The cycle restarts today; otherwise the renewal date stays.
        restartsToday: chargedNow && intervalChanges,
        dueTodayCents,
        newPriceCents: priceCents(tier, interval),
        renewal: periodEnd,
      });
    }

    const updated = await stripe.subscriptions.update(subscription.id, {
      items,
      proration_behavior: prorationBehavior,
      // A failed charge leaves the subscription as it was.
      payment_behavior: chargedNow ? 'error_if_incomplete' : 'allow_incomplete',
      metadata: { ...subscription.metadata, salon_id: salon.id },
    });

    const newPeriodEnd = updated.items.data[0]?.current_period_end;
    // The webhook writes the same values, so a failure here heals by itself.
    const { error: salonError } = await admin
      .from('salons')
      .update({
        subscription_tier: tier,
        subscription_plan: interval,
        subscription_ends_at: newPeriodEnd ? new Date(newPeriodEnd * 1000).toISOString() : null,
      })
      .eq('id', salon.id);
    if (salonError) console.error('Change plan: salon update failed:', salonError);

    await logActivity({
      salonId: salon.id,
      actorId: caller.id,
      entityType: 'salons',
      entityId: salon.id,
      action: 'update',
      summary: `ha cambiato piano: ${currentTier ? TIERS[currentTier].name : 'precedente'} → ${TIERS[tier].name} ${interval === 'yearly' ? 'annuale' : 'mensile'}`,
    });

    return NextResponse.json({ ok: true, tier, interval, charged: chargedNow });
  } catch (error) {
    const stripeError = error as { type?: string; code?: string; message?: string };
    if (stripeError?.type === 'StripeCardError' || stripeError?.code === 'card_declined') {
      return NextResponse.json(
        { error: 'Pagamento rifiutato. Aggiorna il metodo di pagamento e riprova.' },
        { status: 402 },
      );
    }
    console.error('Change plan error:', error);
    return NextResponse.json({ error: 'Errore durante il cambio piano.' }, { status: 500 });
  }
}
