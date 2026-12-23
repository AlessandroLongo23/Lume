import Stripe from 'stripe';

let _stripe: Stripe | null = null;

export function getStripe(): Stripe {
  if (!_stripe) {
    const key = process.env.STRIPE_SECRET_KEY;
    if (!key) {
      throw new Error('STRIPE_SECRET_KEY is not set');
    }
    _stripe = new Stripe(key, { typescript: true });
  }
  return _stripe;
}

/** True when Stripe answers that the object does not exist (or belongs to the other mode, test or live). */
export function isMissingInStripe(error: unknown): boolean {
  return !!error && typeof error === 'object' && 'code' in error && error.code === 'resource_missing';
}
