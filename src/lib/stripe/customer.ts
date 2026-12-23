import 'server-only';
import type { AdminClient } from '@/lib/supabase/admin';
import { getStripe, isMissingInStripe } from './client';

/** False when the saved customer was deleted, or belongs to Stripe's other mode (test or live). */
async function customerExists(customerId: string): Promise<boolean> {
  try {
    return !(await getStripe().customers.retrieve(customerId)).deleted;
  } catch (error) {
    if (isMissingInStripe(error)) return false;
    throw error;
  }
}

/**
 * The salon's Stripe customer, created on first use with the owner's email
 * (also when a platform admin is acting inside the salon).
 */
export async function ensureStripeCustomer(
  admin: AdminClient,
  salon: { id: string; name: string; owner_id: string | null; stripe_customer_id: string | null },
): Promise<string> {
  const previous = salon.stripe_customer_id;
  if (previous && await customerExists(previous)) return previous;

  const owner = salon.owner_id ? (await admin.auth.admin.getUserById(salon.owner_id)).data.user : null;
  const customer = await getStripe().customers.create({
    email: owner?.email,
    name: salon.name,
    metadata: { salon_id: salon.id },
  });

  // Two tabs can get here together: the first one to save wins.
  const update = admin.from('salons').update({ stripe_customer_id: customer.id }).eq('id', salon.id);
  const { data: saved, error } = await (previous
    ? update.eq('stripe_customer_id', previous)
    : update.is('stripe_customer_id', null)
  ).select('stripe_customer_id').maybeSingle();
  if (error) throw error;
  if (saved?.stripe_customer_id) return saved.stripe_customer_id;

  const { data: current, error: readError } = await admin
    .from('salons')
    .select('stripe_customer_id')
    .eq('id', salon.id)
    .single();
  if (readError) throw readError;
  return current.stripe_customer_id ?? customer.id;
}
