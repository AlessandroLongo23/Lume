/**
 * Lume's plans: the price follows the number of active (non-archived)
 * operators. Shared by client and server; holds no secrets.
 *
 * Each (tier, interval) pair is a Stripe price found by its lookup key, so the
 * same code works against test and live Stripe without price-ID env vars.
 * `scripts/stripe-setup.ts` creates the prices.
 */

export type PlanTier = 'small' | 'medium' | 'large';
export type BillingInterval = 'monthly' | 'yearly';

export interface TierInfo {
  id: PlanTier;
  name: string;
  /** "1-3 operatori", for labels. */
  operatorsLabel: string;
  /** Highest number of active operators the tier allows; null means no limit. */
  maxOperators: number | null;
  /** Cents. */
  monthlyCents: number;
  /** Cents: ten months, two free. */
  yearlyCents: number;
}

export const TIERS: Record<PlanTier, TierInfo> = {
  small:  { id: 'small',  name: 'Piccolo', operatorsLabel: '1-3 operatori', maxOperators: 3,    monthlyCents: 2999, yearlyCents: 29990 },
  medium: { id: 'medium', name: 'Medio',   operatorsLabel: '4-7 operatori', maxOperators: 7,    monthlyCents: 3999, yearlyCents: 39990 },
  large:  { id: 'large',  name: 'Grande',  operatorsLabel: '8+ operatori',  maxOperators: null, monthlyCents: 4999, yearlyCents: 49990 },
};

export const TIER_ORDER: PlanTier[] = ['small', 'medium', 'large'];

export function isPlanTier(value: unknown): value is PlanTier {
  return value === 'small' || value === 'medium' || value === 'large';
}

/** The smallest tier that allows `count` active operators. */
export function tierForOperatorCount(count: number): PlanTier {
  for (const id of TIER_ORDER) {
    const max = TIERS[id].maxOperators;
    if (max === null || count <= max) return id;
  }
  return 'large';
}

export function tierRank(tier: PlanTier): number {
  return TIER_ORDER.indexOf(tier);
}

export function priceCents(tier: PlanTier, interval: BillingInterval): number {
  return interval === 'monthly' ? TIERS[tier].monthlyCents : TIERS[tier].yearlyCents;
}

export function priceLookupKey(tier: PlanTier, interval: BillingInterval): string {
  return `lume_${tier}_${interval}`;
}

/** Inverse of `priceLookupKey`; null for the legacy single-plan prices. */
export function parsePriceLookupKey(key: string | null | undefined): { tier: PlanTier; interval: BillingInterval } | null {
  const m = /^lume_(small|medium|large)_(monthly|yearly)$/.exec(key ?? '');
  if (!m) return null;
  return { tier: m[1] as PlanTier, interval: m[2] as BillingInterval };
}

/** "29,99" */
export function formatCents(cents: number): string {
  return (cents / 100).toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
