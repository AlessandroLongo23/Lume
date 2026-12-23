import { create } from 'zustand';
import { supabase } from '@/lib/supabase/client';
import { fetchAllPages } from '@/lib/supabase/paginate';
import { Fiche } from '@/lib/types/Fiche';
import { updateFicheWithAudit } from '@/lib/actions/fiches';
import { callServerAction } from '@/lib/utils/serverAction';
import { initialLoadedFrom } from '@/lib/stores/ficheWindowStart';
import type { Json, TablesUpdate } from '@/lib/supabase/types';

const PENDING_TTL_MS = 1500; // covers the 300ms realtime debounce + roundtrip

const FICHE_EDITABLE_FIELDS = [
  'datetime',
  'client_id',
  'note',
  'status',
  'total_override',
  'miscela',
  'tecnica',
  'paid',
  'revenue_date',
  'receipt_issued',
] as const;
type FicheEditableField = (typeof FICHE_EDITABLE_FIELDS)[number];

interface FichesState {
  fiches: Fiche[];
  isLoading: boolean;
  error: string | null;
  selectedFiche: Fiche | null;
  /** Fiche ids whose realtime echo should be ignored (we just wrote them locally). */
  pendingMutationIds: Set<string>;
  /** Fiches are loaded from this date onwards (future included). Starts at 90 days ago. */
  loadedFrom: Date;
  /** True while an older period is being loaded on demand. */
  isLoadingOlder: boolean;
  /** Reloads everything from `loadedFrom` on; older periods already loaded are kept. */
  fetchFiches: () => Promise<void>;
  /** Loads the fiches between `from` and `loadedFrom` if not loaded yet (calendar, fiche list). */
  ensureLoadedFrom: (from: Date) => Promise<void>;
  updateFiche: (
    ficheId: string,
    updatedFiche: Pick<TablesUpdate<'fiches'>, FicheEditableField>,
    reason?: string | null,
  ) => Promise<Fiche>;
  deleteAllFiches: () => Promise<void>;
  setSelectedFiche: (fiche: Fiche | null) => void;
}

let olderInFlight = 0;

export const useFichesStore = create<FichesState>((set, get) => ({
  fiches: [],
  isLoading: true,
  error: null,
  selectedFiche: null,
  pendingMutationIds: new Set<string>(),
  loadedFrom: initialLoadedFrom(),
  isLoadingOlder: false,

  fetchFiches: async () => {
    set((s) => ({ ...s, isLoading: true }));
    const since = get().loadedFrom;
    const { data, error } = await fetchAllPages(
      (from, to) =>
        supabase
          .from('fiches')
          .select('*')
          .gte('datetime', since.toISOString())
          .order('datetime', { ascending: true })
          .order('id', { ascending: true })
          .range(from, to),
    );
    if (error) {
      set({ isLoading: false, error });
      return;
    }
    const fresh = data.map((f) => new Fiche(f));
    // keep what an on-demand load brought in before `since` (it may have landed meanwhile)
    set((s) => ({
      fiches: [...s.fiches.filter((f) => f.datetime && new Date(f.datetime) < since), ...fresh],
      isLoading: false,
      error: null,
    }));
  },

  ensureLoadedFrom: async (from) => {
    const until = get().loadedFrom;
    if (from >= until) return;
    olderInFlight++;
    set({ isLoadingOlder: true });
    const { data, error } = await fetchAllPages(
      (a, b) =>
        supabase
          .from('fiches')
          .select('*')
          .gte('datetime', from.toISOString())
          .lt('datetime', until.toISOString())
          .order('datetime', { ascending: true })
          .order('id', { ascending: true })
          .range(a, b),
    );
    olderInFlight--;
    if (error) {
      set({ isLoadingOlder: olderInFlight > 0, error });
      return;
    }
    const older = data.map((f) => new Fiche(f));
    set((s) => {
      const known = new Set(s.fiches.map((f) => f.id));
      const merged = [...older.filter((f) => !known.has(f.id)), ...s.fiches].sort(
        (x, y) => new Date(x.datetime).getTime() - new Date(y.datetime).getTime(),
      );
      return {
        fiches: merged,
        loadedFrom: from < s.loadedFrom ? from : s.loadedFrom,
        isLoadingOlder: olderInFlight > 0,
      };
    });
  },

  updateFiche: async (ficheId, updatedFiche, reason) => {
    // Only whitelisted fields reach the RPC, which rejects anything else.
    const patch: { [field: string]: Json | undefined } = {};
    for (const k of FICHE_EDITABLE_FIELDS) {
      if (k in updatedFiche) patch[k] = updatedFiche[k];
    }

    // Mark the id as pending BEFORE the network call so realtime echo dedup
    // (see StoreInitializer.onFichesChange) catches the round-trip.
    set((s) => ({
      pendingMutationIds: new Set([...s.pendingMutationIds, ficheId]),
    }));

    // A thrown action (e.g. stale deployment) takes the same path as an error result,
    // so the pending id is cleared either way.
    const result = await callServerAction(() => updateFicheWithAudit(ficheId, patch, reason ?? null))
      .catch((err: unknown) => ({ error: err instanceof Error ? err.message : String(err), data: undefined }));

    if (result.error || !result.data) {
      set((s) => {
        const next = new Set(s.pendingMutationIds);
        next.delete(ficheId);
        return { pendingMutationIds: next };
      });
      throw new Error(result.error ?? 'Impossibile aggiornare la fiche.');
    }

    const updated = new Fiche(result.data);
    set((s) => ({ fiches: s.fiches.map((f) => (f.id === ficheId ? updated : f)) }));

    setTimeout(() => {
      useFichesStore.setState((s) => {
        const next = new Set(s.pendingMutationIds);
        next.delete(ficheId);
        return { pendingMutationIds: next };
      });
    }, PENDING_TTL_MS);

    return updated;
  },

  deleteAllFiches: async () => {
    const response = await fetch('/api/admin/delete-all', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ entity: 'fiches' }),
    });
    const result = await response.json();
    if (!result.success) throw new Error(result.error);
    set({ fiches: [] });
  },

  setSelectedFiche: (fiche) => set({ selectedFiche: fiche }),
}));
