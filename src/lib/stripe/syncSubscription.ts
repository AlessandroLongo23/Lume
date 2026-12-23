import 'server-only';
import type Stripe from 'stripe';
import type { AdminClient } from '@/lib/supabase/admin';
import type { TablesUpdate } from '@/lib/supabase/types';
import { getStripe, isMissingInStripe } from './client';
import { tierFromSubscription } from './prices';

type SalonStatus = 'trialing' | 'active' | 'past_due' | 'canceled' | 'unpaid' | 'incomplete';

/** Stripe's status in the values `salons.subscription_status` accepts. */
function salonStatus(status: Stripe.Subscription.Status): SalonStatus {
  switch (status) {
    case 'incomplete_expired': return 'canceled';
    case 'paused':             return 'unpaid';
    default:                   return status;
  }
}

function planOf(subscription: Stripe.Subscription): 'monthly' | 'yearly' | null {
  const interval = subscription.items.data[0]?.price.recurring?.interval;
  if (interval === 'month') return 'monthly';
  if (interval === 'year') return 'yearly';
  return null;
}

/** Still billing the customer, or trying to. */
export function isLiveSubscription(subscription: Stripe.Subscription): boolean {
  return ['active', 'trialing', 'past_due', 'unpaid', 'paused'].includes(subscription.status);
}

/** The customer's subscription that is still billing, if there is one. */
export async function findLiveSubscription(customerId: string): Promise<Stripe.Subscription | null> {
  try {
    const list = await getStripe().subscriptions.list({ customer: customerId, status: 'all', limit: 20 });
    return list.data.find(isLiveSubscription) ?? null;
  } catch (error) {
    if (isMissingInStripe(error)) return null;
    throw error;
  }
}

/**
 * Copies a subscription's current state from Stripe to its salon.
 *
 * Events can arrive late, twice or out of order, so the state is read from
 * Stripe and never taken from the event. A salon follows one subscription: an
 * event about another one is ignored while the followed one is still live.
 * `fromCheckout` marks the subscription the owner has just paid for, which
 * becomes the followed one.
 *
 * Throws when Stripe or the database fails, so that the webhook is retried.
 */
export async function syncSubscription(
  admin: AdminClient,
  subscriptionId: string,
  { salonId, fromCheckout = false }: { salonId?: string; fromCheckout?: boolean } = {},
): Promise<void> {
  const stripe = getStripe();
  const subscription = await stripe.subscriptions.retrieve(subscriptionId);

  const targetId = salonId ?? subscription.metadata?.salon_id;
  const query = admin.from('salons').select('id, stripe_subscription_id');
  const { data: salon, error: salonError } = await (targetId
    ? query.eq('id', targetId)
    : query.eq('stripe_subscription_id', subscription.id)
  ).maybeSingle();
  if (salonError) throw salonError;
  if (!salon) {
    console.warn(`Stripe subscription ${subscription.id} has no salon`);
    return;
  }

  const followed = salon.stripe_subscription_id;
  if (followed && followed !== subscription.id) {
    let followedIsLive = false;
    try {
      followedIsLive = isLiveSubscription(await stripe.subscriptions.retrieve(followed));
    } catch (error) {
      if (!isMissingInStripe(error)) throw error;
    }
    if (followedIsLive && !fromCheckout) return;
    if (followedIsLive) {
      console.error(`Salon ${salon.id} pays for two subscriptions: ${followed} and ${subscription.id}`);
    }
  }

  const ended = subscription.status === 'canceled' || subscription.status === 'incomplete_expired';
  if (ended && followed !== subscription.id) return;

  const item = subscription.items.data[0];
  const customer = subscription.customer;
  const patch: TablesUpdate<'salons'> = ended
    ? {
        subscription_status:    'canceled',
        subscription_tier:      null,
        subscription_ends_at:   null,
        stripe_subscription_id: null,
      }
    : {
        stripe_customer_id:     typeof customer === 'string' ? customer : customer.id,
        stripe_subscription_id: subscription.id,
        subscription_status:    salonStatus(subscription.status),
        subscription_plan:      planOf(subscription),
        subscription_tier:      tierFromSubscription(subscription),
        subscription_ends_at:   item?.current_period_end
          ? new Date(item.current_period_end * 1000).toISOString()
          : null,
      };

  const { error } = await admin.from('salons').update(patch).eq('id', salon.id);
  if (error) throw error;
}
