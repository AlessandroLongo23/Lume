import 'server-only';
import { createHash, randomBytes } from 'node:crypto';

/**
 * Client app invites: a random token travels in the QR code or WhatsApp link,
 * only its sha256 is stored (client_app_invites.token_hash). Single use.
 */

export const INVITE_TTL_DAYS = 7;

export function newInviteToken(): { token: string; hash: string } {
  const token = randomBytes(24).toString('base64url');
  return { token, hash: hashInviteToken(token) };
}

export function hashInviteToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/**
 * The link inside the QR. It is an https page so a phone camera without the
 * app opens /app/attiva (store links + "apri l'app"); the app's scanner reads
 * the `t` parameter directly.
 */
export function inviteUrl(origin: string, token: string): string {
  return `${origin}/app/attiva?t=${encodeURIComponent(token)}`;
}

/** "+39" + "333 123 4567" → "+393331234567"; null when either part is missing. */
export function toE164(prefix: string | null, number: string | null): string | null {
  const digits = (number ?? '').replace(/\D/g, '');
  if (!digits) return null;
  const p = (prefix ?? '+39').replace(/[^\d+]/g, '');
  const withPlus = p.startsWith('+') ? p : `+${p}`;
  return `${withPlus}${digits}`;
}

/**
 * Phone-only users still need an email-shaped identifier: Supabase can mint a
 * one-time sign-in hash (generateLink) only for an email. This address never
 * receives mail (reserved .invalid TLD) and is never shown to the client.
 */
export function placeholderEmail(): string {
  return `app-${randomBytes(9).toString('hex')}@clienti.lume.invalid`;
}

export const isPlaceholderEmail = (email: string | null | undefined) =>
  !!email && email.endsWith('@clienti.lume.invalid');
