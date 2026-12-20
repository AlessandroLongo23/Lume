import { MAX_UPLOAD_BYTES, type SalonMediaKind } from './kinds';

/** Longest side the browser sends. The server makes the final size and WebP. */
const SEND_MAX_SIDE = 2400;

/**
 * Phone photos are 5–10 MB, over what a serverless request body accepts.
 * Draw the photo onto a canvas at most SEND_MAX_SIDE wide and send a JPEG.
 * Falls back to the original file when the browser can't decode it (the
 * server then decides whether it can).
 */
async function shrink(file: File): Promise<Blob> {
  if (file.size <= 1024 * 1024 && file.type !== 'image/heic' && file.type !== 'image/heif') return file;
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const scale = Math.min(1, SEND_MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const w = Math.round(bitmap.width * scale);
    const h = Math.round(bitmap.height * scale);
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.drawImage(bitmap, 0, 0, w, h);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9));
    return blob ?? file;
  } catch {
    return file;
  }
}

export class MediaUploadError extends Error {}

/** Uploads a photo and returns its public URL. Throws MediaUploadError with an Italian message. */
export async function uploadSalonMedia(kind: SalonMediaKind, file: File, id?: string | null): Promise<string> {
  const body = await shrink(file);
  if (body.size > MAX_UPLOAD_BYTES) throw new MediaUploadError('Immagine troppo grande. Prova con una foto più piccola.');

  const fd = new FormData();
  fd.append('kind', kind);
  if (id) fd.append('id', id);
  fd.append('file', body, 'photo');
  const res = await fetch('/api/settings/media', { method: 'POST', body: fd });
  const data: { url?: string; error?: string } = await res.json().catch(() => ({}));
  if (!res.ok || !data.url) throw new MediaUploadError(data.error ?? 'Errore durante il caricamento');
  return data.url;
}

export async function removeSalonMedia(kind: SalonMediaKind, id?: string | null): Promise<void> {
  const qs = new URLSearchParams({ kind });
  if (id) qs.set('id', id);
  const res = await fetch(`/api/settings/media?${qs}`, { method: 'DELETE' });
  if (!res.ok) {
    const data: { error?: string } = await res.json().catch(() => ({}));
    throw new MediaUploadError(data.error ?? 'Errore durante la rimozione');
  }
}
