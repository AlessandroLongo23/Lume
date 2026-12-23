/**
 * Legacy single-plan prices (before the operator tiers of 21 Dec 2026), kept
 * only to value the few subscriptions still on them. Current prices live in
 * ./tiers.ts.
 */
export const LEGACY_PRICE_CENTS = { monthly: 4990, yearly: 49900 } as const;
