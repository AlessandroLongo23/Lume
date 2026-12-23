'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase/client';

const BUCKET = 'client-photos';
const LIFETIME_SECONDS = 60 * 60;
/** Links are renewed this long before they expire. */
const MARGIN_MS = 5 * 60 * 1000;

const signed = new Map<string, { url: string; until: number }>();

/** `<salon id>/<file>` of a saved client photo, or null when it is not in the bucket. */
function photoPath(photoUrl: string | null | undefined): string | null {
  const marker = `/${BUCKET}/`;
  const at = photoUrl?.indexOf(marker) ?? -1;
  return at === -1 ? null : photoUrl!.slice(at + marker.length);
}

function cached(path: string): string | null {
  const hit = signed.get(path);
  return hit && hit.until > Date.now() ? hit.url : null;
}

/**
 * The address to show a client's photo with. `clients."photoUrl"` says where
 * the file is; the bucket is private, so the file opens only with a link that
 * lasts one hour and that only the salon's staff can ask for.
 */
export function useClientPhoto(photoUrl: string | null | undefined): string | null {
  const path = photoPath(photoUrl);
  const [state, setState] = useState<{ path: string; url: string | null } | null>(null);

  useEffect(() => {
    if (!path) return;
    let cancelled = false;
    (async () => {
      let url = cached(path);
      if (!url) {
        const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, LIFETIME_SECONDS);
        if (error) console.error('Client photo link failed:', error);
        // Until the bucket is made private, the saved address still opens it.
        url = data?.signedUrl ?? photoUrl ?? null;
        if (data) signed.set(path, { url: data.signedUrl, until: Date.now() + LIFETIME_SECONDS * 1000 - MARGIN_MS });
      }
      if (!cancelled) setState({ path, url });
    })();
    return () => { cancelled = true; };
  }, [path, photoUrl]);

  if (!path) return photoUrl ?? null;
  return state?.path === path ? state.url : null;
}
