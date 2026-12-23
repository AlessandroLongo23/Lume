import 'server-only';
import type Stripe from 'stripe';
import { getStripe } from './client';
import {
  TIERS,
  TIER_ORDER,
  isPlanTier,
  parsePriceLookupKey,
  priceLookupKey,
  type BillingInterval,
  type PlanTier,
} from './tiers';
import { WHATSAPP_PACK_ORDER, whatsappPackLookupKey, type WhatsAppPackId } from './whatsappPacks';
import type { AdminClient } from '@/lib/supabase/admin';

let cache: { at: number; ids: Map<string, string> } | null = null;
const CACHE_MS = 10 * 60 * 1000;

async function priceIdByLookupKey(lookupKey: string): Promise<string> {
  if (!cache || Date.now() - cache.at > CACHE_MS) {
    const keys = [
      ...TIER_ORDER.flatMap((t) => [priceLookupKey(t, 'monthly'), priceLookupKey(t, 'yearly')]),
      ...WHATSAPP_PACK_ORDER.map(whatsappPackLookupKey),
    ];
    const list = await getStripe().prices.list({ lookup_keys: keys, active: true, limit: 20 });
    const ids = new Map<string, string>();
    for (const p of list.data) if (p.lookup_key) ids.set(p.lookup_key, p.id);
    cache = { at: Date.now(), ids };
  }
  const id = cache.ids.get(lookupKey);
  if (!id) throw new Error(`Stripe price not found for ${lookupKey}; run scripts/stripe-setup.ts`);
  return id;
}

/** Stripe price ID for a tier and interval, found by lookup key (cached 10 minutes). */
export function resolvePriceId(tier: PlanTier, interval: BillingInterval): Promise<string> {
  return priceIdByLookupKey(priceLookupKey(tier, interval));
}

/** Stripe price ID of a WhatsApp message pack. */
export function resolveWhatsAppPackPriceId(pack: WhatsAppPackId): Promise<string> {
  return priceIdByLookupKey(whatsappPackLookupKey(pack));
}

/** Tier of a subscription from its price; null for the legacy single-plan prices. */
export function tierFromSubscription(subscription: Stripe.Subscription): PlanTier | null {
  const price = subscription.items.data[0]?.price;
  const parsed = parsePriceLookupKey(price?.lookup_key);
  if (parsed) return parsed.tier;
  const meta = price?.metadata?.tier;
  return isPlanTier(meta) ? meta : null;
}

export async function countActiveOperators(admin: AdminClient, salonId: string): Promise<number> {
  const { count, error } = await admin
    .from('operators')
    .select('id', { count: 'exact', head: true })
    .eq('salon_id', salonId)
    .is('archived_at', null);
  if (error) throw error;
  return count ?? 0;
}

/** True when the error is the operators_enforce_tier_limit trigger firing. */
export function isOperatorLimitError(error: unknown): boolean {
  return !!error && typeof error === 'object' && 'message' in error
    && String((error as { message: unknown }).message).includes('operator_limit_reached');
}

/**
 * Whether a paying salon can have one more active operator. Salons in trial or
 * on the legacy single price have no limit (see the operators_enforce_tier_limit
 * trigger, which applies the same rule in the database).
 */
export async function canAddActiveOperator(
  admin: AdminClient,
  salonId: string,
): Promise<{ ok: true } | { ok: false; tier: PlanTier; limit: number; count: number }> {
  const { data: salon } = await admin
    .from('salons')
    .select('stripe_subscription_id, subscription_tier')
    .eq('id', salonId)
    .single();
  const tier = salon?.stripe_subscription_id && isPlanTier(salon.subscription_tier) ? salon.subscription_tier : null;
  const limit = tier ? TIERS[tier].maxOperators : null;
  if (!tier || limit === null) return { ok: true };
  const count = await countActiveOperators(admin, salonId);
  return count + 1 > limit ? { ok: false, tier, limit, count } : { ok: true };
}

/** JSON body for a refused operator insert/restore; the UI opens the plans page on this code. */
export function operatorLimitBody(tier: PlanTier, limit: number) {
  return {
    success: false,
    code: 'operator_limit',
    error: `Il piano ${TIERS[tier].name} comprende fino a ${limit} operatori. Passa a un piano più grande per aggiungerne un altro.`,
  };
}
