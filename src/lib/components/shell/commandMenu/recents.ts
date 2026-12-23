import { useEffect, useState } from 'react';

import { supabase } from '@/lib/supabase/client';
import { useWorkspaceStore } from '@/lib/stores/workspace';
import type { EntitySummary } from './types';

const STORAGE_PREFIX = 'lume.commandMenu.recents.';
/** The first version kept one list for every account on the browser. */
const LEGACY_KEY = `${STORAGE_PREFIX}v1`;
const MAX_RECENTS = 20;
const UPDATE_EVENT = 'lume:command-recents-updated';

function isBrowser(): boolean {
  return typeof window !== 'undefined';
}

/** One list per user and salon: the entries carry client names and contacts. */
async function storageKey(salonId: string): Promise<string | null> {
  const { data: { session } } = await supabase.auth.getSession();
  return session ? `${STORAGE_PREFIX}v2.${session.user.id}.${salonId}` : null;
}

/** On a page load the entity can arrive before the active salon is resolved. */
function whenSalonKnown(): Promise<string> {
  const { activeSalonId } = useWorkspaceStore.getState();
  if (activeSalonId) return Promise.resolve(activeSalonId);
  return new Promise((resolve) => {
    const unsubscribe = useWorkspaceStore.subscribe((s) => {
      if (!s.activeSalonId) return;
      unsubscribe();
      resolve(s.activeSalonId);
    });
  });
}

function readRecents(key: string): EntitySummary[] {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is EntitySummary =>
      !!item &&
      typeof item === 'object' &&
      typeof (item as { id?: unknown }).id === 'string' &&
      typeof (item as { type?: unknown }).type === 'string' &&
      typeof (item as { label?: unknown }).label === 'string' &&
      typeof (item as { href?: unknown }).href === 'string',
    );
  } catch {
    return [];
  }
}

export async function trackRecent(entity: EntitySummary): Promise<void> {
  if (!isBrowser()) return;
  const key = await storageKey(await whenSalonKnown());
  if (!key) return;
  const existing = readRecents(key);
  const dedupeKey = `${entity.type}:${entity.id}`;
  const next = [entity, ...existing.filter((e) => `${e.type}:${e.id}` !== dedupeKey)].slice(
    0,
    MAX_RECENTS,
  );
  try {
    window.localStorage.setItem(key, JSON.stringify(next));
    window.dispatchEvent(new Event(UPDATE_EVENT));
  } catch {
    // localStorage full or disabled — fail silently; recents are a UX nicety.
  }
}

/** Call it wherever the user logs out: removes every list kept in this browser. */
export function clearRecents(): void {
  if (!isBrowser()) return;
  try {
    for (const key of Object.keys(window.localStorage)) {
      if (key.startsWith(STORAGE_PREFIX)) window.localStorage.removeItem(key);
    }
  } catch {
    // localStorage disabled: nothing was stored.
  }
}

export function useRecents(): EntitySummary[] {
  const salonId = useWorkspaceStore((s) => s.activeSalonId);
  const [recents, setRecents] = useState<EntitySummary[]>([]);

  useEffect(() => {
    let cancelled = false;
    async function refresh() {
      const key = salonId ? await storageKey(salonId) : null;
      if (!cancelled) setRecents(key ? readRecents(key).slice(0, MAX_RECENTS) : []);
    }
    try {
      window.localStorage.removeItem(LEGACY_KEY);
    } catch {
      // localStorage disabled: nothing to remove.
    }
    void refresh();
    window.addEventListener(UPDATE_EVENT, refresh);
    window.addEventListener('storage', refresh);
    return () => {
      cancelled = true;
      window.removeEventListener(UPDATE_EVENT, refresh);
      window.removeEventListener('storage', refresh);
    };
  }, [salonId]);

  return recents;
}
