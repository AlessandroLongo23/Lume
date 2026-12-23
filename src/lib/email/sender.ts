import { isJsonObject } from '@/lib/supabase/json';
import type { Json } from '@/lib/supabase/types';

/** Every email to clients and staff leaves from this address; its domain is verified in Resend. */
const FROM_ADDRESS = 'noreply@lumeapp.it';

export const LUME_SENDER = `Lume <${FROM_ADDRESS}>`;

/** The salon fields that decide who an email comes from. */
export interface SenderSalon {
  name: string;
  email_notifications: Json;
}

/**
 * Who an email to a client comes from: the name and the reply address set in
 * Impostazioni > Notifiche, or the salon's name when no name is set.
 * "Nome salone <noreply@lumeapp.it>", without the characters that would break
 * the header.
 */
export function salonSender(salon: SenderSalon): { from: string; replyTo?: string } {
  const settings = isJsonObject(salon.email_notifications) ? salon.email_notifications : {};
  const chosen = typeof settings.sender_name === 'string' ? settings.sender_name : '';
  const name = (chosen.trim() || salon.name)
    .replace(/[<>()[\]\\,;:@"\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
  return {
    from: name ? `${name} <${FROM_ADDRESS}>` : LUME_SENDER,
    ...(typeof settings.reply_to === 'string' && settings.reply_to ? { replyTo: settings.reply_to } : {}),
  };
}
