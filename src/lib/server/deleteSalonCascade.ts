import 'server-only';
import Stripe from 'stripe';
import type { AdminClient } from '@/lib/supabase/admin';
import { getStripe } from '@/lib/stripe/client';

const DELETE_BATCH = 10;

/**
 * Deletes the logins that nothing in the app uses any more: no salon, no
 * operator or client card, no membership, no profile. Every reference counts,
 * because deleting an owner's login deletes the salon with it. A failed lookup
 * keeps the logins. Returns the ids that are gone.
 */
export async function deleteUnusedLogins(
  admin: AdminClient,
  userIds: Iterable<string | null>,
): Promise<string[]> {
  const candidates = [...new Set(userIds)].filter((id): id is string => !!id);
  if (candidates.length === 0) return [];

  const { data: unused, error } = await admin.rpc('unused_logins', { p_ids: candidates });
  if (error) {
    console.error('unused_logins failed, logins kept:', error);
    return [];
  }

  const deleted: string[] = [];
  for (let i = 0; i < unused.length; i += DELETE_BATCH) {
    await Promise.all(unused.slice(i, i + DELETE_BATCH).map(async (id) => {
      const { error: deleteError } = await admin.auth.admin.deleteUser(id);
      if (deleteError) console.error('deleteUser failed:', id, deleteError);
      else deleted.push(id);
    }));
  }
  return deleted;
}

/** Stops the salon's billing. Throws when Stripe can't confirm it. */
async function cancelSubscription(subscriptionId: string): Promise<void> {
  try {
    await getStripe().subscriptions.cancel(subscriptionId);
  } catch (error) {
    // Already cancelled or unknown to Stripe: there is nothing left to stop.
    if (error instanceof Stripe.errors.StripeError && error.code === 'resource_missing') return;
    throw error;
  }
}

/**
 * Deletes a salon with everything in it, in one transaction, then the logins
 * of the people who only existed there (the owner included). The subscription
 * is cancelled first: a salon that is gone must not be charged again.
 */
export async function deleteSalon(admin: AdminClient, salonId: string): Promise<void> {
  const { data: salon, error: salonError } = await admin
    .from('salons')
    .select('owner_id, stripe_subscription_id')
    .eq('id', salonId)
    .single();
  if (salonError) throw salonError;

  if (salon.stripe_subscription_id) await cancelSubscription(salon.stripe_subscription_id);

  const { data: userIds, error } = await admin.rpc('delete_salon', { p_salon_id: salonId });
  if (error) throw error;

  await deleteUnusedLogins(admin, [...userIds, salon.owner_id]);
}
