import { create } from 'zustand';
import { supabase } from '@/lib/supabase/client';
import { Service } from '@/lib/types/Service';
import { withPatch } from '@/lib/types/withPatch';
import type { TablesInsert, TablesUpdate } from '@/lib/supabase/types';

interface ServicesState {
  services: Service[];
  showArchived: boolean;
  isLoading: boolean;
  error: string | null;
  fetchServices: () => Promise<void>;
  addService: (service: Omit<TablesInsert<'services'>, 'salon_id'>) => Promise<Service>;
  updateService: (id: string, updated: TablesUpdate<'services'>) => Promise<Service>;
  archiveService: (id: string) => Promise<void>;
  restoreService: (id: string) => Promise<void>;
  deleteService: (id: string) => Promise<void>;
  deleteAllServices: () => Promise<void>;
  setShowArchived: (show: boolean) => void;
  bulkUpdateServices: (
    ids: string[],
    patch: Partial<Pick<Service, 'category_id' | 'bookable_online'>>,
  ) => Promise<void>;
  bulkArchiveServices: (ids: string[]) => Promise<void>;
  bulkRestoreServices: (ids: string[]) => Promise<void>;
  bulkDeleteServices: (ids: string[]) => Promise<void>;
}

export const useServicesStore = create<ServicesState>((set) => ({
  services: [],
  showArchived: false,
  isLoading: true,
  error: null,

  fetchServices: async () => {
    set((s) => ({ ...s, isLoading: true }));
    const { data, error } = await supabase.from('services').select('*');
    if (error) { set({ isLoading: false, error: error.message }); return; }
    set({ services: data.map((s) => new Service(s)), isLoading: false, error: null });
  },

  addService: async (service) => {
    const response = await fetch('/api/services', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ service }),
    });
    const result = await response.json();
    if (!result.success) throw new Error(result.error);
    return new Service(result.service);
  },

  updateService: async (id, updated) => {
    const response = await fetch('/api/services', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, service: updated }),
    });
    const result = await response.json();
    if (!result.success) throw new Error(result.error);
    return new Service(result.service);
  },

  archiveService: async (id) => {
    const response = await fetch('/api/services', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, action: 'archive' }),
    });
    const result = await response.json();
    if (!result.success) throw new Error(result.error);
  },

  restoreService: async (id) => {
    const response = await fetch('/api/services', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, action: 'restore' }),
    });
    const result = await response.json();
    if (!result.success) throw new Error(result.error);
  },

  deleteService: async (id) => {
    const response = await fetch('/api/services', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id }),
    });
    const result = await response.json();
    if (!result.success) throw new Error(result.error);
    set((s) => ({ services: s.services.filter((row) => row.id !== id) }));
  },

  deleteAllServices: async () => {
    const response = await fetch('/api/admin/delete-all', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ entity: 'services' }),
    });
    const result = await response.json();
    if (!result.success) throw new Error(result.error);
    set({ services: [] });
  },

  setShowArchived: (show) => set({ showArchived: show }),

  bulkUpdateServices: async (ids, patch) => {
    const response = await fetch('/api/services', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'bulk-update', ids, patch }),
    });
    const result = await response.json();
    if (!result.success) throw new Error(result.error);
    set((s) => ({
      services: s.services.map((sv) =>
        ids.includes(sv.id) ? withPatch(sv, patch) : sv
      ),
    }));
  },

  bulkArchiveServices: async (ids) => {
    const response = await fetch('/api/services', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'bulk-archive', ids }),
    });
    const result = await response.json();
    if (!result.success) throw new Error(result.error);
    const archived_at = new Date().toISOString();
    set((s) => ({
      services: s.services.map((sv) =>
        ids.includes(sv.id) ? withPatch(sv, { archived_at }) : sv
      ),
    }));
  },

  bulkRestoreServices: async (ids) => {
    const response = await fetch('/api/services', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'bulk-restore', ids }),
    });
    const result = await response.json();
    if (!result.success) throw new Error(result.error);
    set((s) => ({
      services: s.services.map((sv) =>
        ids.includes(sv.id) ? withPatch(sv, { archived_at: null }) : sv
      ),
    }));
  },

  bulkDeleteServices: async (ids) => {
    const response = await fetch('/api/services', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids }),
    });
    const result = await response.json();
    if (!result.success) throw new Error(result.error);
    set((s) => ({ services: s.services.filter((sv) => !ids.includes(sv.id)) }));
  },
}));
