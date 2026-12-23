import { create } from 'zustand';
import { supabase } from '@/lib/supabase/client';
import { fetchAllPages } from '@/lib/supabase/paginate';
import { FicheProduct } from '@/lib/types/FicheProduct';

interface FicheProductsState {
  fiche_products: FicheProduct[];
  isLoading: boolean;
  error: string | null;
  fetchFicheProducts: () => Promise<void>;
}

export const useFicheProductsStore = create<FicheProductsState>((set) => ({
  fiche_products: [],
  isLoading: true,
  error: null,

  fetchFicheProducts: async () => {
    set((s) => ({ ...s, isLoading: true }));
    const { data, error } = await fetchAllPages(
      (from, to) =>
        supabase
          .from('fiche_products')
          .select('*')
          .order('id', { ascending: true })
          .range(from, to),
    );
    if (error) {
      set({ isLoading: false, error });
      return;
    }
    set({ fiche_products: data.map((fp) => new FicheProduct(fp)), isLoading: false, error: null });
  },
}));
