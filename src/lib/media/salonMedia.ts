import 'server-only';
import sharp from 'sharp';
import type { SalonMediaKind } from './kinds';

export const MEDIA_BUCKET = 'salon-media';

/** Buckets whose objects this route may delete when a photo is replaced. */
const OWNED_BUCKETS = [MEDIA_BUCKET, 'user-avatars'] as const;

/**
 * Output size per kind. Each is larger than anything the client app draws
 * (services 4:5 cards, products square, avatars ≤64px, cover full width).
 */
const OUTPUT: Record<SalonMediaKind, { width: number; height?: number; fit: 'inside' | 'cover' }> = {
  service: { width: 1200, height: 1200, fit: 'inside' },
  product: { width: 1200, height: 1200, fit: 'inside' },
  avatar: { width: 512, height: 512, fit: 'cover' },
  cover: { width: 2000, height: 2000, fit: 'inside' },
};

/**
 * Decodes any still image sharp reads, applies the EXIF rotation, scales it
 * down to the kind's size and re-encodes it as WebP. Throws when the bytes are
 * not an image, which is also the content check for the upload.
 */
export async function processImage(input: Buffer, kind: SalonMediaKind): Promise<Buffer> {
  const out = OUTPUT[kind];
  return sharp(input, { failOn: 'error', limitInputPixels: 60_000_000 })
    .rotate()
    .resize({
      width: out.width,
      height: out.height,
      fit: out.fit,
      position: 'attention',
      withoutEnlargement: true,
    })
    .webp({ quality: 82 })
    .toBuffer();
}

/** Bucket and object path of a public storage URL, when it is in one of our buckets. */
export function storageObjectFromUrl(url: string): { bucket: string; path: string } | null {
  for (const bucket of OWNED_BUCKETS) {
    const marker = `/storage/v1/object/public/${bucket}/`;
    const idx = url.indexOf(marker);
    if (idx === -1) continue;
    const path = url.slice(idx + marker.length);
    // Plain segments only: nothing encoded, no "..", so the caller's folder check holds.
    return /^[\w-]+(\/[\w-]+)*\/[\w-]+(\.[\w-]+)*$/.test(path) ? { bucket, path } : null;
  }
  return null;
}
