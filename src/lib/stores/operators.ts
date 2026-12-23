import { create } from 'zustand';
import { supabase } from '@/lib/supabase/client';
import { Operator } from '@/lib/types/Operator';
import type { TablesUpdate } from '@/lib/supabase/types';

interface OperatorsState {
  operators: Operator[];
  showArchived: boolean;
  isLoading: boolean;
  error: string | null;
  selectedOperator: Operator | null;
  pendingInvites: { id: string; email: string }[];
  fetchOperators: () => Promise<void>;
  fetchPendingInvites: () => Promise<void>;
  /** `inviteMessage` is set when the email already had a Lume account and got an invite. */
  addOperator: (operatorData: Partial<Operator>) => Promise<{ operator: Operator; inviteMessage: string | null }>;
  addCredentials: (operatorId: string, credentials: { email: string; password: string }) => Promise<{ inviteMessage: string | null }>;
  updateOperator: (operatorId: string, updatedOperator: TablesUpdate<'operators'>) => Promise<Operator>;
  archiveOperator: (operatorId: string) => Promise<void>;
  restoreOperator: (operatorId: string) => Promise<void>;
  deleteOperator: (operatorId: string) => Promise<void>;
  deleteAllOperators: () => Promise<void>;
  setSelectedOperator: (operator: Operator | null) => void;
  setShowArchived: (show: boolean) => void;
}

export const useOperatorsStore = create<OperatorsState>((set, get) => ({
  operators: [],
  showArchived: false,
  isLoading: true,
  error: null,
  selectedOperator: null,
  pendingInvites: [],

  fetchOperators: async () => {
    set((s) => ({ ...s, isLoading: true }));
    const { data, error } = await supabase.from('operators').select('*');
    if (error) {
      set({ isLoading: false, error: error.message });
      return;
    }
    set({ operators: data.map((o) => new Operator(o)), isLoading: false, error: null });
    const { data: invites } = await supabase
      .from('pending_membership_invites')
      .select('id, email')
      .is('claimed_at', null)
      .is('declined_at', null)
      .gt('expires_at', new Date().toISOString());
    set({ pendingInvites: invites ?? [] });
  },

  fetchPendingInvites: async () => {
    const { data } = await supabase
      .from('pending_membership_invites')
      .select('id, email')
      .is('claimed_at', null)
      .is('declined_at', null)
      .gt('expires_at', new Date().toISOString());
    set({ pendingInvites: data ?? [] });
  },

  addOperator: async (operatorData) => {
    const response = await fetch('/api/operators', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ operator: operatorData }),
    });
    const result = await response.json();
    if (!result.success) throw new Error(result.error);
    if (result.invited) await get().fetchPendingInvites();
    return { operator: new Operator(result.operator), inviteMessage: result.invited ? result.message : null };
  },

  addCredentials: async (operatorId, { email, password }) => {
    const response = await fetch('/api/operators', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: operatorId, action: 'addCredentials', email, password }),
    });
    const result = await response.json();
    if (!result.success) throw new Error(result.error);
    if (result.invited) await get().fetchPendingInvites();
    return { inviteMessage: result.invited ? result.message : null };
  },

  updateOperator: async (operatorId, updatedOperator) => {
    const { data, error } = await supabase
      .from('operators')
      .update(updatedOperator)
      .eq('id', operatorId)
      .select()
      .single();
    if (error) throw new Error('Impossibile aggiornare l\'operatore.');
    return new Operator(data);
  },

  archiveOperator: async (operatorId) => {
    const response = await fetch('/api/operators', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: operatorId, action: 'archive' }),
    });
    const result = await response.json();
    if (!result.success) throw new Error(result.error);
  },

  restoreOperator: async (operatorId) => {
    const response = await fetch('/api/operators', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: operatorId, action: 'restore' }),
    });
    const result = await response.json();
    if (!result.success) throw new Error(result.error);
  },

  deleteOperator: async (operatorId) => {
    const response = await fetch('/api/operators', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: operatorId }),
    });
    const result = await response.json();
    if (!result.success) throw new Error(result.error);
    set((s) => ({ operators: s.operators.filter((row) => row.id !== operatorId) }));
  },

  deleteAllOperators: async () => {
    const response = await fetch('/api/admin/delete-all', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ entity: 'operators' }),
    });
    const result = await response.json();
    if (!result.success) throw new Error(result.error);
    // The owner's own card is never deleted, so read what is left.
    await get().fetchOperators();
  },

  setSelectedOperator: (operator) => set({ selectedOperator: operator }),
  setShowArchived: (show) => set({ showArchived: show }),
}));
