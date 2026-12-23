import { NextRequest, NextResponse } from 'next/server';
import { createClient as createServerClient } from '@/lib/supabase/server';
import { getCallerProfile, type CallerProfile } from '@/lib/gateway/getCallerProfile';
import { logActivity } from '@/lib/gateway/logActivity';
import { canManageSalon } from '@/lib/auth/roles';
import { createAdminClient } from '@/lib/supabase/admin';
import { MEDIA_BUCKET, processImage, storageObjectFromUrl } from '@/lib/media/salonMedia';
import { isSalonMediaKind, MAX_UPLOAD_BYTES, type SalonMediaKind } from '@/lib/media/kinds';

/**
 * Upload (POST) or remove (DELETE) one of the photos the client app shows.
 *
 *   kind=service|product  id=<row id>        owner/admin of the row's salon
 *   kind=cover                               owner/admin, the active salon
 *   kind=avatar           id=<operator id>   owner/admin, or the operator themself
 *   kind=avatar           (no id)            the caller's own portrait
 *
 * A portrait is one photo per person: it is written to the operator row and,
 * when the operator has a login, to that user's profile and every operator row
 * linked to it (the same mirror /api/preferences applies).
 *
 * Writes use the service role, so each one is followed by logActivity().
 */

type Admin = ReturnType<typeof createAdminClient>;

type Target = {
  /** Folder under <salon_id>/ and the stem of the file name. */
  folder: string;
  stem: string;
  /** Current URLs, removed from storage after a successful replace or remove. */
  previous: (string | null)[];
  /**
   * Whether a stored file belongs to this photo. The URLs come from columns
   * that salon staff can write, so a file is deleted only when its path says
   * it was uploaded for this row (or, for a portrait, by this person).
   */
  owns: (object: { bucket: string; path: string }) => boolean;
  /** Writes the new URL (or null) to every row that holds this photo. */
  write: (url: string | null) => Promise<{ error: unknown }>;
  /** Activity entries to record after a successful write. */
  log: { entityType: string; entityId: string; field: string; old: string | null }[];
};

const json = (body: unknown, status = 200) => NextResponse.json(body, { status });

async function resolveTarget(
  admin: Admin,
  caller: CallerProfile,
  kind: SalonMediaKind,
  id: string | null,
): Promise<Target | NextResponse> {
  const manager = canManageSalon(caller.role);

  if (kind === 'service' || kind === 'product') {
    if (!manager) return json({ error: 'Non autorizzato' }, 403);
    if (!id) return json({ error: 'Elemento mancante' }, 400);
    const table = kind === 'service' ? 'services' : 'products';
    const { data: row } = await admin
      .from(table)
      .select('id, imageUrl')
      .eq('id', id)
      .eq('salon_id', caller.salon_id)
      .maybeSingle();
    if (!row) return json({ error: 'Elemento non trovato' }, 404);
    return {
      folder: table,
      stem: row.id,
      previous: [row.imageUrl],
      owns: ({ bucket, path }) =>
        bucket === MEDIA_BUCKET && path.startsWith(`${caller.salon_id}/${table}/${row.id}-`),
      write: async (url) =>
        admin.from(table).update({ imageUrl: url }).eq('id', row.id).eq('salon_id', caller.salon_id),
      log: [{ entityType: table, entityId: row.id, field: 'imageUrl', old: row.imageUrl }],
    };
  }

  if (kind === 'cover') {
    if (!manager) return json({ error: 'Non autorizzato' }, 403);
    const { data: salon } = await admin
      .from('salons')
      .select('id, cover_url')
      .eq('id', caller.salon_id)
      .maybeSingle();
    if (!salon) return json({ error: 'Salone non trovato' }, 404);
    return {
      folder: 'cover',
      stem: 'cover',
      previous: [salon.cover_url],
      owns: ({ bucket, path }) => bucket === MEDIA_BUCKET && path.startsWith(`${salon.id}/cover/cover-`),
      write: async (url) => admin.from('salons').update({ cover_url: url }).eq('id', salon.id),
      log: [{ entityType: 'salons', entityId: salon.id, field: 'cover_url', old: salon.cover_url }],
    };
  }

  // kind === 'avatar'
  let operatorId: string | null = null;
  let userId: string | null = null;
  if (id) {
    const { data: op } = await admin
      .from('operators')
      .select('id, user_id')
      .eq('id', id)
      .eq('salon_id', caller.salon_id)
      .maybeSingle();
    if (!op) return json({ error: 'Operatore non trovato' }, 404);
    if (!manager && op.user_id !== caller.id) return json({ error: 'Non autorizzato' }, 403);
    operatorId = op.id;
    userId = op.user_id;
  } else {
    userId = caller.id;
  }

  // Every operator row that shows this person's photo, in any salon.
  const opQuery = admin.from('operators').select('id, salon_id, avatar_url');
  const { data: ops, error: opsErr } = userId
    ? await opQuery.eq('user_id', userId)
    : await opQuery.eq('id', operatorId!);
  if (opsErr) return json({ error: 'Errore durante la lettura' }, 500);
  const operators = ops ?? [];

  let profileAvatar: string | null = null;
  if (userId) {
    const { data: profile } = await admin.from('profiles').select('avatar_url').eq('id', userId).maybeSingle();
    profileAvatar = profile?.avatar_url ?? null;
  }

  return {
    folder: 'avatars',
    stem: userId ?? operatorId!,
    previous: [profileAvatar, ...operators.map((o) => o.avatar_url)],
    owns: ({ bucket, path }) => {
      if (bucket !== MEDIA_BUCKET) return userId !== null && path.startsWith(`${userId}/`);
      const [salonId, folder, file] = path.split('/');
      const stems = [userId, operatorId, ...operators.map((o) => o.id)];
      return folder === 'avatars'
        && (salonId === caller.salon_id || operators.some((o) => o.salon_id === salonId))
        && stems.some((stem) => stem !== null && file.startsWith(`${stem}-`));
    },
    write: async (url) => {
      if (userId) {
        const { error } = await admin.from('profiles').update({ avatar_url: url }).eq('id', userId);
        if (error) return { error };
        if (operators.length === 0) return { error: null };
        return admin.from('operators').update({ avatar_url: url }).eq('user_id', userId);
      }
      return admin.from('operators').update({ avatar_url: url }).eq('id', operatorId!);
    },
    // The log is per salon: record the operator rows of the active salon only.
    log: operators
      .filter((o) => o.salon_id === caller.salon_id)
      .map((o) => ({ entityType: 'operators', entityId: o.id, field: 'avatar_url', old: o.avatar_url })),
  };
}

async function removeOld(admin: Admin, target: Target, keep: string | null) {
  const byBucket = new Map<string, Set<string>>();
  for (const url of target.previous) {
    if (!url || url === keep) continue;
    const obj = storageObjectFromUrl(url);
    if (!obj || !target.owns(obj)) continue;
    if (!byBucket.has(obj.bucket)) byBucket.set(obj.bucket, new Set());
    byBucket.get(obj.bucket)!.add(obj.path);
  }
  for (const [bucket, paths] of byBucket) {
    await admin.storage.from(bucket).remove([...paths]).then(
      ({ error }) => error && console.error('[media] old object cleanup failed:', error),
      (err) => console.error('[media] old object cleanup failed:', err),
    );
  }
}

async function record(caller: CallerProfile, target: Target, next: string | null) {
  await Promise.all(
    target.log.map((entry) =>
      logActivity({
        salonId: caller.salon_id,
        actorId: caller.id,
        entityType: entry.entityType,
        entityId: entry.entityId,
        action: 'update',
        changes: { [entry.field]: { old: entry.old, new: next } },
      }),
    ),
  );
}

async function getCaller() {
  const supabase = await createServerClient();
  return getCallerProfile(supabase);
}

export async function POST(req: NextRequest) {
  const caller = await getCaller();
  if (!caller) return json({ error: 'Non autenticato' }, 401);

  const form = await req.formData().catch(() => null);
  if (!form) return json({ error: 'Dati non validi' }, 400);

  const kind = form.get('kind');
  const rawId = form.get('id');
  const file = form.get('file');
  if (!isSalonMediaKind(kind)) return json({ error: 'Tipo non valido' }, 400);
  if (!(file instanceof File)) return json({ error: 'File mancante' }, 400);
  if (file.size > MAX_UPLOAD_BYTES) return json({ error: 'Immagine troppo grande' }, 413);
  const id = typeof rawId === 'string' && rawId ? rawId : null;

  const admin = createAdminClient();
  const target = await resolveTarget(admin, caller, kind, id);
  if (target instanceof NextResponse) return target;

  let webp: Buffer;
  try {
    webp = await processImage(Buffer.from(await file.arrayBuffer()), kind);
  } catch (err) {
    console.error('[media] image decode failed:', err);
    return json({ error: 'Formato non supportato. Usa una foto JPEG, PNG o WebP.' }, 415);
  }

  const path = `${caller.salon_id}/${target.folder}/${target.stem}-${Date.now()}.webp`;
  const { error: upErr } = await admin.storage
    .from(MEDIA_BUCKET)
    .upload(path, webp, { contentType: 'image/webp', cacheControl: '31536000', upsert: false });
  if (upErr) {
    console.error('[media] upload failed:', upErr);
    return json({ error: 'Errore durante il caricamento' }, 500);
  }
  const url = admin.storage.from(MEDIA_BUCKET).getPublicUrl(path).data.publicUrl;

  const { error: dbErr } = await target.write(url);
  if (dbErr) {
    console.error('[media] db write failed:', dbErr);
    await admin.storage.from(MEDIA_BUCKET).remove([path]).catch(() => {});
    return json({ error: 'Errore durante il salvataggio' }, 500);
  }

  await removeOld(admin, target, url);
  await record(caller, target, url);
  return json({ success: true, url });
}

export async function DELETE(req: NextRequest) {
  const caller = await getCaller();
  if (!caller) return json({ error: 'Non autenticato' }, 401);

  const params = new URL(req.url).searchParams;
  const kind = params.get('kind');
  if (!isSalonMediaKind(kind)) return json({ error: 'Tipo non valido' }, 400);

  const admin = createAdminClient();
  const target = await resolveTarget(admin, caller, kind, params.get('id') || null);
  if (target instanceof NextResponse) return target;

  const { error } = await target.write(null);
  if (error) {
    console.error('[media] db clear failed:', error);
    return json({ error: 'Errore durante il salvataggio' }, 500);
  }

  await removeOld(admin, target, null);
  await record(caller, target, null);
  return json({ success: true });
}
