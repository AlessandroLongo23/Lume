import { create } from 'zustand';
import type { BookingConfig, BusinessType, SalonFiscal, SalonFormDefaults, SalonEmailNotifications } from '@/lib/types/Salon';

export type OperatingHourShift = {
  start: string;
  end: string;
};

export type OperatingHourDay = {
  day: number;
  isOpen: boolean;
  shifts: OperatingHourShift[];
};

export interface SalonSettings {
  name: string;
  type: BusinessType | null;
  operating_hours: OperatingHourDay[];
  track_inventory: boolean;
  address: string | null;
  city: string | null;
  cap: string | null;
  province: string | null;
  phone: string | null;
  public_email: string | null;
  logo_url: string | null;
  favicon_url: string | null;
  /** Wide photo at the top of the client app's home. Written by /api/settings/media. */
  cover_url: string | null;
  brand_color: string | null;
  fiscal: SalonFiscal;
  // M4 additions
  slot_granularity_min: number;
  default_appointment_duration_min: number;
  default_low_stock_threshold: number;
  form_defaults: SalonFormDefaults;
  // M5 additions
  email_notifications: SalonEmailNotifications;
  /** When true, operators can create/edit/delete their own unavailabilities. */
  allow_operator_self_unavailability: boolean;
  /** When true, calendar fiche blocks are colored by client (same client →
   *  same color, useful for split appointments). When false, blocks fall
   *  back to the service-category color. */
  color_by_client: boolean;
  // Online booking (sub-project A)
  slug: string | null;
  booking_enabled: boolean;
  booking_setup_dismissed_at: string | null;
  booking_config: BookingConfig;
}

interface SalonSettingsState {
  isLoading: boolean;
  isLoaded: boolean;
  settings: SalonSettings | null;
  fetchSettings: () => Promise<void>;
  /** PATCH /api/settings with the given fields and merge into local state. */
  updateSettings: (patch: Partial<SalonSettings>) => Promise<void>;
  /** Apply server-side changes (e.g. branding upload) into local state. */
  applyLocal: (patch: Partial<SalonSettings>) => void;
}

const EMPTY: SalonSettings = {
  name: '',
  type: null,
  operating_hours: [],
  track_inventory: false,
  address: null,
  city: null,
  cap: null,
  province: null,
  phone: null,
  public_email: null,
  logo_url: null,
  favicon_url: null,
  cover_url: null,
  brand_color: null,
  fiscal: {},
  slot_granularity_min: 15,
  default_appointment_duration_min: 30,
  default_low_stock_threshold: 0,
  form_defaults: {},
  email_notifications: {},
  allow_operator_self_unavailability: false,
  color_by_client: true,
  slug: null,
  booking_enabled: false,
  booking_setup_dismissed_at: null,
  booking_config: {},
};

export const useSalonSettingsStore = create<SalonSettingsState>((set, get) => ({
  isLoading: true,
  isLoaded: false,
  settings: null,

  fetchSettings: async () => {
    try {
      const res = await fetch('/api/settings');
      if (!res.ok) {
        set({ isLoading: false });
        return;
      }
      const data = (await res.json()) as Partial<SalonSettings>;
      set({
        isLoading: false,
        isLoaded: true,
        settings: {
          ...EMPTY,
          ...data,
          fiscal: data.fiscal ?? {},
          form_defaults: data.form_defaults ?? {},
          email_notifications: data.email_notifications ?? {},
          booking_config: data.booking_config ?? {},
        },
      });
    } catch {
      set({ isLoading: false });
    }
  },

  updateSettings: async (patch) => {
    const previous = get().settings;
    if (previous) {
      set({
        settings: {
          ...previous,
          ...patch,
          fiscal: { ...previous.fiscal, ...(patch.fiscal ?? {}) },
          form_defaults: { ...previous.form_defaults, ...(patch.form_defaults ?? {}) },
          email_notifications: { ...previous.email_notifications, ...(patch.email_notifications ?? {}) },
          booking_config: { ...previous.booking_config, ...(patch.booking_config ?? {}) },
        },
      });
    }
    try {
      const res = await fetch('/api/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      if (!res.ok) throw new Error(await res.text());
    } catch (err) {
      if (previous) set({ settings: previous });
      throw err;
    }
  },

  applyLocal: (patch) => {
    const previous = get().settings;
    if (!previous) return;
    set({
      settings: {
        ...previous,
        ...patch,
        fiscal: { ...previous.fiscal, ...(patch.fiscal ?? {}) },
        form_defaults: { ...previous.form_defaults, ...(patch.form_defaults ?? {}) },
        email_notifications: { ...previous.email_notifications, ...(patch.email_notifications ?? {}) },
        booking_config: { ...previous.booking_config, ...(patch.booking_config ?? {}) },
      },
    });
  },
}));
