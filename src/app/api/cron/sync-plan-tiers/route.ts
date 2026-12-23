import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getStripe } from '@/lib/stripe/client';
import { countActiveOperators, resolvePriceId } from '@/lib/stripe/prices';
import { isPlanTier, tierForOperatorCount, tierRank, type BillingInterval } from '@/lib/stripe/tiers';

// Daily: moves a salon to a cheaper tier just before its renewal when it now
// has fewer active operators than its tier allows ("scende al rinnovo").
//
// Archiving an operator does not touch Stripe. The salon keeps the tier it
// paid for until the period ends, so restoring the operator in the meantime
// costs nothing. In the last 36 hours before the renewal this job swaps the
// Stripe price with no proration, and the renewal invoice uses the cheaper one.
//
// Triggered by Vercel Cron (vercel.json), which sends the CRON_SECRET bearer.
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const RENEWAL_WINDOW_MS = 36 * 60 * 60 * 1000;

export async function GET(request: NextRequest) {
  const auth = request.headers.get('authorization');
  if (!process.env.CRON_SECRET || auth !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const admin = createAdminClient();
  const stripe = getStripe();
  const { data: salons, error } = await admin
    .from('salons')
    .select('id, stripe_subscription_id, subscription_tier')
    .not('stripe_subscription_id', 'is', null)
    .not('subscription_tier', 'is', null)
    .in('subscription_status', ['active', 'trialing']);
  if (error) {
    console.error('sync-plan-tiers: salons query failed', error);
    return NextResponse.json({ error: 'query failed' }, { status: 500 });
  }

  const changed: string[] = [];
  for (const salon of salons ?? []) {
    try {
      if (!isPlanTier(salon.subscription_tier) || !salon.stripe_subscription_id) continue;
      const required = tierForOperatorCount(await countActiveOperators(admin, salon.id));
      if (tierRank(required) >= tierRank(salon.subscription_tier)) continue;

      const subscription = await stripe.subscriptions.retrieve(salon.stripe_subscription_id);
      if (subscription.cancel_at_period_end) continue;
      const item = subscription.items.data[0];
      if (!item?.current_period_end) continue;
      if (item.current_period_end * 1000 - Date.now() > RENEWAL_WINDOW_MS) continue;

      const interval: BillingInterval = item.price.recurring?.interval === 'year' ? 'yearly' : 'monthly';
      const priceId = await resolvePriceId(required, interval);
      await stripe.subscriptions.update(subscription.id, {
        items: [{ id: item.id, price: priceId, quantity: 1 }],
        proration_behavior: 'none',
      });
      await admin.from('salons').update({ subscription_tier: required }).eq('id', salon.id);
      changed.push(salon.id);
    } catch (e) {
      console.error(`sync-plan-tiers: salon ${salon.id} failed`, e);
    }
  }

  return NextResponse.json({ checked: salons?.length ?? 0, changed: changed.length });
}
