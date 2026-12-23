import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { fetchAppointments, fetchCatalog, fetchProfiles, type Appointment, type Catalog, type Profile } from './api';
import { useAuth } from './auth';

/**
 * Everything the signed-in client sees, loaded once and refreshed on pull or
 * after a booking. One client can belong to several salons (one clients row
 * per salon); `profile` is the salon in focus.
 */
type DataState = {
  profiles: Profile[];
  profile: Profile | null;
  appointments: Appointment[];
  loading: boolean;
  loadedAt: number;
  error: string | null;
  refresh: () => Promise<void>;
  selectSalon: (salonId: string) => void;
  /** Cached per salon; `fresh` asks the server again. */
  catalog: (salonId: string, fresh?: boolean) => Promise<Catalog>;
};

const DataContext = createContext<DataState | null>(null);
const EMPTY_PROFILES: Profile[] = [];
const EMPTY_APPOINTMENTS: Appointment[] = [];

export function DataProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  // Everything loaded is stamped with the user it belongs to, so after a
  // sign-out or a different sign-in the old data reads as "not loaded" at once.
  const [loaded, setLoaded] = useState<{ userId: string; profiles: Profile[]; appointments: Appointment[]; at: number } | null>(null);
  const [salon, setSalon] = useState<{ userId: string; salonId: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const catalogs = useRef(new Map<string, Promise<Catalog>>());

  const refresh = useCallback(async () => {
    if (!userId) return;
    try {
      const [p, a] = await Promise.all([fetchProfiles(), fetchAppointments()]);
      catalogs.current.clear();
      setError(null);
      setLoaded({ userId, profiles: p, appointments: a, at: Date.now() });
    } catch {
      setError('Non riusciamo a caricare i tuoi dati. Controlla la connessione.');
    }
  }, [userId]);

  useEffect(() => {
    if (!userId) return;
    let live = true;
    Promise.all([fetchProfiles(), fetchAppointments()])
      .then(([p, a]) => live && setLoaded({ userId, profiles: p, appointments: a, at: Date.now() }))
      .catch(() => live && setError('Non riusciamo a caricare i tuoi dati. Controlla la connessione.'));
    return () => {
      live = false;
    };
  }, [userId]);

  const mine = loaded && loaded.userId === userId ? loaded : null;
  const profiles = mine?.profiles ?? EMPTY_PROFILES;
  const appointments = mine?.appointments ?? EMPTY_APPOINTMENTS;
  const loadedAt = mine?.at ?? 0;
  const loading = !!userId && !mine && !error;
  const salonId = salon && salon.userId === userId ? salon.salonId : null;
  const setSalonId = useCallback((id: string) => userId && setSalon({ userId, salonId: id }), [userId]);

  const catalog = useCallback((id: string, fresh = false) => {
    let p = fresh ? undefined : catalogs.current.get(id);
    if (!p) {
      p = fetchCatalog(id);
      p.catch(() => catalogs.current.delete(id));
      catalogs.current.set(id, p);
    }
    return p;
  }, []);

  const value = useMemo<DataState>(() => {
    const profile = profiles.find((p) => p.salon_id === salonId) ?? profiles[0] ?? null;
    return { profiles, profile, appointments, loading, loadedAt, error, refresh, selectSalon: setSalonId, catalog };
  }, [profiles, salonId, appointments, loading, loadedAt, error, refresh, setSalonId, catalog]);

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}

export function useData() {
  const ctx = useContext(DataContext);
  if (!ctx) throw new Error('useData outside DataProvider');
  return ctx;
}

const UPCOMING: Appointment['status'][] = ['created', 'pending', 'pending_approval'];

/** Upcoming (soonest first) and past (latest first) appointments for the salon in focus. */
export function useSplitAppointments() {
  const { appointments, profile, loadedAt } = useData();
  return useMemo(() => {
    const now = loadedAt;
    const mine = appointments.filter((a) => !profile || a.salon_id === profile.salon_id);
    const upcoming = mine
      .filter((a) => UPCOMING.includes(a.status) && new Date(a.ends_at ?? a.starts_at).getTime() >= now)
      .sort((a, b) => a.starts_at.localeCompare(b.starts_at));
    const past = mine.filter((a) => !upcoming.includes(a)).sort((a, b) => b.starts_at.localeCompare(a.starts_at));
    return { upcoming, past };
  }, [appointments, profile, loadedAt]);
}

/** The catalogue of the salon in focus, keyed by salon so a switch never shows the other salon's list. */
export function useCatalog() {
  const { profile, catalog } = useData();
  const salonId = profile?.salon_id;
  const [result, setResult] = useState<{ salonId: string; data: Catalog | null; error: boolean } | null>(null);

  useEffect(() => {
    if (!salonId) return;
    let live = true;
    catalog(salonId)
      .then((c) => live && setResult({ salonId, data: c, error: false }))
      .catch(() => live && setResult({ salonId, data: null, error: true }));
    return () => {
      live = false;
    };
  }, [salonId, catalog]);

  const reload = useCallback(async () => {
    if (!salonId) return;
    try {
      setResult({ salonId, data: await catalog(salonId, true), error: false });
    } catch {
      // Without a connection the list already on screen stays.
      setResult((r) => (r?.salonId === salonId && r.data ? r : { salonId, data: null, error: true }));
    }
  }, [salonId, catalog]);

  const current = result && result.salonId === salonId ? result : null;
  return { data: current?.data ?? null, error: current?.error ?? false, reload };
}
