/**
 * Creates in Stripe the Lume product with its six prices (three tiers,
 * monthly and yearly) and the WhatsApp message packs (one-time prices).
 * Idempotent: a price whose lookup key already exists with the right amount is
 * left alone; one with a different amount is replaced and the lookup key moves
 * to the new price.
 *
 * Usage:
 *   STRIPE_SECRET_KEY=sk_test_... npx tsx scripts/stripe-setup.ts
 *
 * The app finds prices by lookup key (src/lib/stripe/tiers.ts and
 * whatsappPacks.ts), so nothing
 * needs to be copied into env files afterwards. Run it once against test and
 * once against live.
 */

import Stripe from 'stripe';
import { config as dotenvConfig } from 'dotenv';
import { TIER_ORDER, TIERS, priceCents, priceLookupKey, type BillingInterval } from '../src/lib/stripe/tiers';
import { WHATSAPP_PACKS, WHATSAPP_PACK_ORDER, whatsappPackLookupKey } from '../src/lib/stripe/whatsappPacks';

dotenvConfig({ path: '.env.local' });
dotenvConfig();

const key = process.env.STRIPE_SECRET_KEY;
if (!key) {
  console.error('Error: Set STRIPE_SECRET_KEY environment variable');
  process.exit(1);
}

const stripe = new Stripe(key, { typescript: true });
const PRODUCT_METADATA_KEY = 'lume_product';

async function findOrCreateProduct(
  kind: string,
  fields: { name: string; description: string },
): Promise<Stripe.Product> {
  const found = await stripe.products.search({ query: `metadata['${PRODUCT_METADATA_KEY}']:'${kind}'` });
  if (found.data[0]) return found.data[0];
  return stripe.products.create({ ...fields, metadata: { [PRODUCT_METADATA_KEY]: kind } });
}

async function main() {
  console.log(`Mode: ${key!.startsWith('sk_live_') ? 'LIVE' : 'test'}`);
  const product = await findOrCreateProduct('salon', {
    name: 'Lume - Gestionale Salone',
    description: 'Software gestionale per saloni di parrucchieri e barbieri in Italia.',
  });
  console.log(`Product: ${product.id}`);

  const intervals: BillingInterval[] = ['monthly', 'yearly'];
  for (const tier of TIER_ORDER) {
    for (const interval of intervals) {
      const lookupKey = priceLookupKey(tier, interval);
      const amount = priceCents(tier, interval);
      const existing = await stripe.prices.list({ lookup_keys: [lookupKey], active: true, limit: 1 });
      const current = existing.data[0];
      if (current && current.unit_amount === amount && current.product === product.id) {
        console.log(`= ${lookupKey}: ${current.id} (${amount / 100} €)`);
        continue;
      }
      const price = await stripe.prices.create({
        product: product.id,
        unit_amount: amount,
        currency: 'eur',
        recurring: { interval: interval === 'monthly' ? 'month' : 'year' },
        lookup_key: lookupKey,
        transfer_lookup_key: true,
        nickname: `${TIERS[tier].name} (${TIERS[tier].operatorsLabel}), ${interval === 'monthly' ? 'mensile' : 'annuale'}`,
        metadata: { tier, interval },
      });
      if (current) await stripe.prices.update(current.id, { active: false });
      console.log(`+ ${lookupKey}: ${price.id} (${amount / 100} €)`);
    }
  }

  const packProduct = await findOrCreateProduct('whatsapp_pack', {
    name: 'Lume - Messaggi WhatsApp',
    description: 'Pacchetto di messaggi WhatsApp per i promemoria degli appuntamenti. Non scade.',
  });
  console.log(`Pack product: ${packProduct.id}`);
  for (const id of WHATSAPP_PACK_ORDER) {
    const pack = WHATSAPP_PACKS[id];
    const lookupKey = whatsappPackLookupKey(id);
    const existing = await stripe.prices.list({ lookup_keys: [lookupKey], active: true, limit: 1 });
    const current = existing.data[0];
    if (current && current.unit_amount === pack.priceCents && current.product === packProduct.id) {
      console.log(`= ${lookupKey}: ${current.id} (${pack.priceCents / 100} €)`);
      continue;
    }
    const price = await stripe.prices.create({
      product: packProduct.id,
      unit_amount: pack.priceCents,
      currency: 'eur',
      lookup_key: lookupKey,
      transfer_lookup_key: true,
      nickname: `${pack.credits} messaggi WhatsApp`,
      metadata: { whatsapp_pack: id, credits: String(pack.credits) },
    });
    if (current) await stripe.prices.update(current.id, { active: false });
    console.log(`+ ${lookupKey}: ${price.id} (${pack.priceCents / 100} €)`);
  }
}

main().catch((err) => {
  console.error('Failed:', err);
  process.exit(1);
});
