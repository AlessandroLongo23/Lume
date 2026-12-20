import 'server-only';
import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Links that open the client-app preview on a phone (/anteprima/<token>),
 * handed out as a QR on the admin's "App clienti" page.
 *
 * The token is `<payload>.<signature>`: base64url JSON { s: salon_id, e:
 * expiry in ms } and its HMAC-SHA256. Nothing is stored: a valid signature
 * and a future expiry are the whole check. The page behind it shows only
 * what clients see anyway (listino, photos, team first names, hours), never
 * client data.
 *
 * Key: APP_PREVIEW_SECRET when set; otherwise derived from the service-role
 * key with a fixed label, so it works everywhere without new configuration
 * and is never the service-role key itself.
 */

export const PREVIEW_TTL_MS = 24 * 60 * 60 * 1000;

function key(): Buffer {
  const own = process.env.APP_PREVIEW_SECRET;
  if (own) return Buffer.from(own);
  const base = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base) throw new Error('APP_PREVIEW_SECRET or SUPABASE_SERVICE_ROLE_KEY must be set');
  return createHmac('sha256', base).update('lume:app-preview-link:v1').digest();
}

const sign = (payload: string) => createHmac('sha256', key()).update(payload).digest('base64url');

export function createPreviewToken(salonId: string, now = Date.now()): { token: string; expiresAt: number } {
  const expiresAt = now + PREVIEW_TTL_MS;
  const payload = Buffer.from(JSON.stringify({ s: salonId, e: expiresAt })).toString('base64url');
  return { token: `${payload}.${sign(payload)}`, expiresAt };
}

/** The salon id the token was issued for, or null when it is malformed, forged or expired. */
export function readPreviewToken(token: string, now = Date.now()): string | null {
  const [payload, signature, extra] = token.split('.');
  if (!payload || !signature || extra !== undefined) return null;
  const expected = Buffer.from(sign(payload));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const { s, e } = JSON.parse(Buffer.from(payload, 'base64url').toString()) as { s?: unknown; e?: unknown };
    if (typeof s !== 'string' || typeof e !== 'number' || e <= now) return null;
    return /^[0-9a-f-]{36}$/i.test(s) ? s : null;
  } catch {
    return null;
  }
}
