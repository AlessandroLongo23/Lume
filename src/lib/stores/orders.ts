import { create } from 'zustand';
import { supabase } from '@/lib/supabase/client';
import { fetchAllPages } from '@/lib/supabase/paginate';
import { Order } from '@/lib/types/Order';
import type { TablesInsert, TablesUpdate } from '@/lib/supabase/types';
import { useWorkspaceStore } from '@/lib/stores/workspace';

interface OrdersState {
  orders: Order[];
  isLoading: boolean;
  error: string | null;
  fetchOrders: () => Promise<void>;
  addOrder: (order: Omit<TablesInsert<'orders'>, 'salon_id'>) => Promise<Order>;
  updateOrder: (id: string, updated: TablesUpdate<'orders'>) => Promise<Order>;
  deleteOrder: (id: string) => Promise<void>;
  deleteAllOrders: () => Promise<void>;
}

export const useOrdersStore = create<OrdersState>((set) => ({
  orders: [],
  isLoading: true,
  error: null,

  fetchOrders: async () => {
    set((s) => ({ ...s, isLoading: true }));
    const { data, error } = await fetchAllPages(
      (from, to) =>
        supabase
          .from('orders')
          .select('*')
          .order('id', { ascending: true })
          .range(from, to),
    );
    if (error) { set({ isLoading: false, error }); return; }
    set({ orders: data.map((o) => new Order(o)), isLoading: false, error: null });
  },

  addOrder: async (order) => {
    const activeSalonId = useWorkspaceStore.getState().activeSalonId;
    if (!activeSalonId) throw new Error('Nessun salone attivo selezionato.');
    const { data, error } = await supabase.from('orders').insert([{ ...order, salon_id: activeSalonId }]).select().single();
    if (error) throw new Error('Impossibile aggiungere l\'ordine.');
    return new Order(data);
  },

  updateOrder: async (id, updated) => {
    const { data, error } = await supabase.from('orders').update(updated).eq('id', id).select().single();
    if (error) throw new Error('Impossibile aggiornare l\'ordine.');
    return new Order(data);
  },

  deleteOrder: async (id) => {
    // A delete the role isn't allowed to make returns no rows and no error.
    const { data, error } = await supabase.from('orders').delete().eq('id', id).select('id');
    if (error || data.length === 0) throw new Error('Impossibile eliminare l\'ordine.');
    set((s) => ({ orders: s.orders.filter((row) => row.id !== id) }));
  },

  deleteAllOrders: async () => {
    const response = await fetch('/api/admin/delete-all', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ entity: 'orders' }),
    });
    const result = await response.json();
    if (!result.success) throw new Error(result.error);
    set({ orders: [] });
  },
}));
