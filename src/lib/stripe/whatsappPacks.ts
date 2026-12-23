/**
 * WhatsApp messages: an allowance included in every plan, plus packs bought
 * once that never expire. Shared by client and server; holds no secrets.
 *
 * The allowance mirrors public.whatsapp_included_allowance() in the database
 * (migration 2026_12_21_whatsapp_credit_buckets.sql); change both together.
 * Each pack is a one-time Stripe price found by its lookup key; the credits a
 * purchase grants come from this table on the server, never from the client.
 */

import { WHATSAPP_REMINDERS_LIVE } from '@/lib/whatsapp/config';

export const WHATSAPP_MONTHLY_ALLOWANCE = 100;

/**
 * Packs go on sale with the reminders themselves: the billing page does not
 * sell messages for a feature that sends nothing yet.
 */
export const WHATSAPP_PACKS_ON_SALE = WHATSAPP_REMINDERS_LIVE;

export type WhatsAppPackId = 'wa_250' | 'wa_600' | 'wa_1500';

export interface WhatsAppPack {
  id: WhatsAppPackId;
  credits: number;
  /** Cents. */
  priceCents: number;
}

export const WHATSAPP_PACKS: Record<WhatsAppPackId, WhatsAppPack> = {
  wa_250:  { id: 'wa_250',  credits: 250,  priceCents: 1200 },
  wa_600:  { id: 'wa_600',  credits: 600,  priceCents: 2500 },
  wa_1500: { id: 'wa_1500', credits: 1500, priceCents: 5500 },
};

export const WHATSAPP_PACK_ORDER: WhatsAppPackId[] = ['wa_250', 'wa_600', 'wa_1500'];

export function isWhatsAppPackId(value: unknown): value is WhatsAppPackId {
  return value === 'wa_250' || value === 'wa_600' || value === 'wa_1500';
}

export function whatsappPackLookupKey(id: WhatsAppPackId): string {
  return `lume_${id}`;
}
