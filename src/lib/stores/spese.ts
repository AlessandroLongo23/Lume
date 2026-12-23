import { create } from 'zustand';
import { supabase } from '@/lib/supabase/client';
import { fetchAllPages } from '@/lib/supabase/paginate';
import { Spesa } from '@/lib/types/Spesa';
import type { TablesInsert } from '@/lib/supabase/types';
import { useWorkspaceStore } from '@/lib/stores/workspace';

interface SpeseState {
  spese: Spesa[];
  isLoading: boolean;
  error: string | null;
  fetchSpese: () => Promise<void>;
  addSpesa: (spesa: Omit<TablesInsert<'spese'>, 'salon_id'>) => Promise<Spesa>;
  deleteSpesa: (id: string) => Promise<void>;
}

export const useSpeseStore = create<SpeseState>((set) => ({
  spese: [],
  isLoading: true,
  error: null,

  fetchSpese: async () => {
    set((s) => ({ ...s, isLoading: true }));
    // paged: a salon's history easily exceeds PostgREST's 1000-row response cap
    const { data, error } = await fetchAllPages((from, to) =>
      supabase.from('spese').select('*').order('data', { ascending: false }).order('id').range(from, to),
    );
    if (error) { set({ isLoading: false, error }); return; }
    set({ spese: data.map((s) => new Spesa(s)), isLoading: false, error: null });
  },

  addSpesa: async (spesa) => {
    const activeSalonId = useWorkspaceStore.getState().activeSalonId;
    if (!activeSalonId) throw new Error('Nessun salone attivo selezionato.');
    const { data, error } = await supabase.from('spese').insert([{ ...spesa, salon_id: activeSalonId }]).select().single();
    if (error) throw new Error('Impossibile aggiungere la spesa.');
    const newSpesa = new Spesa(data);
    set((s) => ({ spese: [newSpesa, ...s.spese] }));
    return newSpesa;
  },

  deleteSpesa: async (id) => {
    // A delete the role isn't allowed to make returns no rows and no error.
    const { data, error } = await supabase.from('spese').delete().eq('id', id).select('id');
    if (error || data.length === 0) throw new Error('Impossibile eliminare la spesa.');
    set((s) => ({ spese: s.spese.filter((sp) => sp.id !== id) }));
  },
}));
