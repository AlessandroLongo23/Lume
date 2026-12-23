import { NextRequest, NextResponse } from 'next/server';
import { createClient as createServerClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getCallerProfile } from '@/lib/gateway/getCallerProfile';
import { canManageSalon } from '@/lib/auth/roles';
import { getStripe } from '@/lib/stripe/client';
import { ensureStripeCustomer } from '@/lib/stripe/customer';
import { countActiveOperators, resolvePriceId } from '@/lib/stripe/prices';
import { findLiveSubscription, syncSubscription } from '@/lib/stripe/syncSubscription';
import { isPlanTier, tierForOperatorCount, tierRank } from '@/lib/stripe/tiers';
import { requestOrigin } from '@/lib/utils/request-origin';

export async function POST(request: NextRequest) {
  try {
    const caller = await getCallerProfile(await createServerClient());
    if (!caller || !canManageSalon(caller.role)) {
      return NextResponse.json({ error: 'Solo il titolare può gestire l\'abbonamento.' }, { status: 403 });
    }

    // `plan` is the billing interval; `tier` is optional and may only be at or
    // above the tier the salon's active operators require.
    const { plan, tier: requestedTier } = await request.json().catch(() => ({}));
    if (plan !== 'monthly' && plan !== 'yearly') {
      return NextResponse.json({ error: 'Piano non valido.' }, { status: 400 });
    }

    const admin = createAdminClient();
    const { data: salon } = await admin
      .from('salons')
      .select('id, name, owner_id, stripe_customer_id')
      .eq('id', caller.salon_id)
      .maybeSingle();
    if (!salon) {
      return NextResponse.json({ error: 'Salone non trovato.' }, { status: 404 });
    }

    // One subscription per salon. Stripe is asked, because the salon's row can
    // be behind: a payment that has just gone through, or a missed event.
    const stripe = getStripe();
    if (salon.stripe_customer_id) {
      const live = await findLiveSubscription(salon.stripe_customer_id);
      if (live) {
        await syncSubscription(admin, live.id, { salonId: salon.id });
        const behind = live.status === 'past_due' || live.status === 'unpaid';
        return NextResponse.json({
          error: behind
            ? 'Hai già un abbonamento con un pagamento non riuscito. Aggiorna il metodo di pagamento per riattivarlo.'
            : 'Il salone ha già un abbonamento attivo. Ricarica la pagina.',
        }, { status: 409 });
      }
    }

    const requiredTier = tierForOperatorCount(await countActiveOperators(admin, salon.id));
    const tier = isPlanTier(requestedTier) && tierRank(requestedTier) > tierRank(requiredTier)
      ? requestedTier
      : requiredTier;
    const priceId = await resolvePriceId(tier, plan);
    const customerId = await ensureStripeCustomer(admin, salon);

    // A checkout left open in another tab could still be paid: close it.
    const open = await stripe.checkout.sessions.list({ customer: customerId, status: 'open', limit: 20 });
    for (const session of open.data) {
      if (session.mode === 'subscription') await stripe.checkout.sessions.expire(session.id);
    }

    const origin = requestOrigin(request);
    const session = await stripe.checkout.sessions.create({
      customer: customerId,
      mode: 'subscription',
      line_items: [{ price: priceId, quantity: 1 }],
      success_url: `${origin}/admin/subscribe?success=true`,
      cancel_url: `${origin}/admin/subscribe`,
      metadata: { salon_id: salon.id, tier },
      subscription_data: {
        metadata: { salon_id: salon.id },
      },
      // Italian salons are businesses: collect the VAT number on the invoice.
      tax_id_collection: { enabled: true },
      billing_address_collection: 'required',
      customer_update: { name: 'auto', address: 'auto' },
    });

    return NextResponse.json({ url: session.url });
  } catch (error) {
    console.error('Checkout error:', error);
    return NextResponse.json({ error: 'Errore durante la creazione del checkout.' }, { status: 500 });
  }
}
