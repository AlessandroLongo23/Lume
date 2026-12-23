import { API_URL, supabase } from './supabase';

// ─── Shapes returned by the client_app_* database functions ───────────────

export type Profile = {
  client_id: string;
  first_name: string | null;
  last_name: string | null;
  phone_prefix: string | null;
  phone_number: string | null;
  birth_date: string | null;
  salon_id: string;
  salon_name: string;
  salon_slug: string | null;
  salon_logo_url: string | null;
  salon_cover_url: string | null;
  salon_brand_color: string | null;
  salon_address: string | null;
  salon_city: string | null;
  salon_phone: string | null;
  operating_hours: OperatingHours | null;
  booking_enabled: boolean;
  can_book: boolean;
  allow_operator_choice: boolean;
  cancel_window_hours: number;
  public_message: string | null;
  /** How many days ahead the salon takes bookings. Missing until the database has 2026_12_23_booking_rules.sql. */
  max_lead_days?: number;
};

/** salons.operating_hours: one entry per weekday, day 0 = Sunday (Date.getDay()), shifts as "HH:mm". */
export type OperatingHours = { day: number; isOpen: boolean; shifts: { start: string; end: string }[] }[];

export type AppointmentStatus = 'created' | 'pending' | 'pending_approval' | 'completed' | 'cancelled';

export type Appointment = {
  fiche_id: string;
  client_id: string;
  salon_id: string;
  starts_at: string;
  ends_at: string | null;
  status: AppointmentStatus;
  total: number;
  can_cancel: boolean;
  services: { name: string; starts_at: string; duration: number | null; price: number; operator: string | null; operator_avatar: string | null; image_url: string | null }[];
  products: { name: string | null; quantity: number | null; price: number; image_url: string | null }[];
};

export type CatalogService = {
  id: string;
  name: string;
  description: string | null;
  duration: number | null;
  price: number | null;
  image_url: string | null;
  category: string | null;
  bookable: boolean;
};

export type CatalogProduct = {
  id: string;
  name: string;
  description: string | null;
  price: number | null;
  image_url: string | null;
  size_ml: number | null;
  category: string | null;
  brand: string | null;
  available: boolean;
};

export type TeamMember = { id: string; first_name: string | null; avatar_url: string | null };

export type Catalog = { services: CatalogService[]; products: CatalogProduct[]; operators: TeamMember[] };

export type Operator = { id: string; first_name: string | null; last_name: string | null; avatar_url: string | null };
export type Slot = { start_at: string; end_at: string; operator_id: string };
export type Closure = { starts_on: string; ends_on: string };

// ─── Reads (database functions, as the signed-in client) ──────────────────

async function rpc<T>(name: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(name, args ?? {});
  if (error) throw new Error(error.message);
  return data as T;
}

export const fetchProfiles = () => rpc<Profile[]>('client_app_profiles');
export const fetchAppointments = () => rpc<Appointment[]>('client_app_appointments');
export const fetchCatalog = (salonId: string) => rpc<Catalog>('client_app_catalog', { p_salon_id: salonId });
export const fetchOperators = (salonId: string, serviceId: string) =>
  rpc<Operator[]>('get_bookable_operators', { p_salon_id: salonId, p_service_id: serviceId });
export const fetchSlots = (salonId: string, serviceId: string, operatorId: string | null, day: string) =>
  rpc<Slot[]>('get_available_slots', { p_salon_id: salonId, p_service_id: serviceId, p_operator_id: operatorId, p_day: day });
export const fetchClosures = (salonId: string) => rpc<Closure[]>('get_public_closures', { p_salon_id: salonId });

// ─── Writes (Next.js /api/app routes, which also notify the salon) ────────

export class ApiError extends Error {
  constructor(message: string, public status: number, public code?: string) {
    super(message);
  }
}

async function api<T>(path: string, init: { method: string; body?: unknown }): Promise<T> {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  const { data } = await supabase.auth.getSession();
  if (data.session) headers.Authorization = `Bearer ${data.session.access_token}`;
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method: init.method,
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
  } catch {
    throw new ApiError('Nessuna connessione. Controlla internet e riprova.', 0);
  }
  const json = (await res.json().catch(() => ({}))) as { error?: string; code?: string };
  if (!res.ok) throw new ApiError(json.error ?? 'Qualcosa non ha funzionato. Riprova.', res.status, json.code);
  return json as T;
}

/** Sends the current session too, if any: the salon is then added to the account already in use. */
export const claimInvite = (token: string) =>
  api<{ token_hash: string; type: 'email' }>('/api/app/claim', { method: 'POST', body: { token } });

export const book = (body: { client_id: string; service_id: string; operator_id: string; start_at: string; note?: string }) =>
  api<{ fiche_id: string; status: 'created' | 'pending_approval' }>('/api/app/bookings', { method: 'POST', body });

export const cancelAppointment = (ficheId: string) =>
  api<{ ok: true }>(`/api/app/bookings/${ficheId}/cancel`, { method: 'POST', body: {} });

export const deleteAccount = () => api<{ ok: true }>('/api/app/account', { method: 'DELETE' });
