/**
 * The photos a salon uploads for the client app.
 * - service, product: the catalogue photo of one row.
 * - avatar: a person's portrait. Shared by the operator row and the linked
 *   user's profile, so it is one photo wherever it is uploaded from.
 * - cover: the wide photo at the top of the app's home.
 */
export type SalonMediaKind = 'service' | 'product' | 'avatar' | 'cover';

export const SALON_MEDIA_KINDS: readonly SalonMediaKind[] = ['service', 'product', 'avatar', 'cover'];

export function isSalonMediaKind(v: unknown): v is SalonMediaKind {
  return typeof v === 'string' && (SALON_MEDIA_KINDS as readonly string[]).includes(v);
}

/** Largest file the browser sends after its own downscale (Vercel caps bodies at 4.5 MB). */
export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;

export const ACCEPTED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/heic', 'image/heif'];
