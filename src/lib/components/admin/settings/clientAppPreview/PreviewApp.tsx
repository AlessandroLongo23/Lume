'use client';

import { useCallback, useMemo, useState, type CSSProperties } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { DURATION, EASE_OUT } from '@/lib/const/motion';
import { ScaleContext, StatusBar, TabBar, type TabKey } from './parts';
import type { PreviewData } from './data';
import { BookFlowScreen } from './booking';
import {
  AppointmentScreen,
  AppointmentsScreen,
  BookDoneScreen,
  HomeScreen,
  ListinoScreen,
  ProductScreen,
  ProfileScreen,
  ServiceScreen,
  type Appt,
  type Ctx,
  type Route,
  type Salon,
} from './screens';

/**
 * The client app, interactive, from the salon's own data. Nothing it does is
 * saved: bookings and cancellations live in component state only.
 *
 * Two modes:
 * - `framed`: drawn at the phone's real size (393×852) inside the admin's
 *   iPhone frame, scaled down, with a drawn status bar and home indicator.
 * - `full`: the whole screen of a real phone (the /anteprima page opened from
 *   the QR), under the phone's own status bar, with safe-area spacing.
 * Screens read their top and bottom spacing from --pv-top / --pv-bottom, so
 * the same screens fit both.
 */

const BOOKING = new Set<Route['name']>(['prenota', 'fatto']);
const TAB_ROUTE: Record<TabKey, Route> = {
  home: { name: 'home' },
  appuntamenti: { name: 'appuntamenti' },
  listino: { name: 'listino' },
  profilo: { name: 'profilo' },
};

export type Nav = { tab: TabKey; stack: Route[]; dir: 1 | -1 };

/** Navigation state, owned by the wrapper so its shortcuts can drive it. */
export function usePreviewNav() {
  const [nav, setNav] = useState<Nav>({ tab: 'home', stack: [{ name: 'home' }], dir: 1 });
  const push = useCallback((r: Route) => setNav((n) => ({ ...n, stack: [...n.stack, r], dir: 1 })), []);
  const back = useCallback(() => setNav((n) => (n.stack.length > 1 ? { ...n, stack: n.stack.slice(0, -1), dir: -1 } : n)), []);
  const tab = useCallback((t: TabKey, r?: Route) => setNav((n) => ({ tab: t, stack: [r ?? TAB_ROUTE[t]], dir: t === n.tab ? -1 : 1 })), []);
  const closeBooking = useCallback(() => setNav((n) => ({ ...n, stack: n.stack.filter((r) => !BOOKING.has(r.name)), dir: -1 })), []);
  const openBooking = useCallback(() => setNav({ tab: 'home', stack: [{ name: 'home' }, { name: 'prenota' }], dir: 1 }), []);
  return { nav, push, back, tab, closeBooking, openBooking };
}

export type PreviewNav = ReturnType<typeof usePreviewNav>;

/** Which shortcut matches the current screen ('' when none does). */
export function shortcutOf(nav: Nav) {
  const r = nav.stack[nav.stack.length - 1];
  if (BOOKING.has(r.name)) return 'prenota';
  return ['home', 'listino', 'appuntamenti', 'profilo'].includes(r.name) ? r.name : '';
}

const FRAMED_VARS = { '--pv-top': '3.25rem', '--pv-bottom': '1.5rem' } as CSSProperties;
const FULL_VARS = { '--pv-top': 'max(env(safe-area-inset-top), 0.75rem)', '--pv-bottom': 'max(env(safe-area-inset-bottom), 0.75rem)' } as CSSProperties;

export function PreviewApp({ salon, data, mode, navState }: { salon: Salon; data: PreviewData; mode: 'framed' | 'full'; navState: PreviewNav }) {
  const reduce = useReducedMotion();
  const { nav, push, back, tab, closeBooking } = navState;

  // The example client's history: one upcoming visit and two past ones, on real services.
  const [extra, setExtra] = useState<Appt[]>([]);
  const [cancelled, setCancelled] = useState<Set<string>>(new Set());
  const appts = useMemo(() => {
    const day = (offset: number, h: number) => {
      const d = new Date();
      d.setDate(d.getDate() + offset);
      d.setHours(h, 0, 0, 0);
      return d;
    };
    const withPhoto = data.svc.filter((s) => s.bookable && s.image);
    const pick = (i: number) => (withPhoto[i] ?? data.svc[i] ?? data.svc[0])?.id;
    const op = (i: number) => data.team[i % Math.max(1, data.team.length)]?.id ?? null;
    const base: Appt[] = data.svc.length
      ? [
          { id: 'ex-next', serviceId: pick(0), operatorId: op(0), start: day(2, 10), status: 'created' },
          { id: 'ex-past-1', serviceId: pick(1), operatorId: op(1), start: day(-21, 17), status: 'completed' },
          { id: 'ex-past-2', serviceId: pick(2), operatorId: op(2), start: day(-63, 11), status: 'completed' },
        ]
      : [];
    return [...base, ...extra].map((a) => (cancelled.has(a.id) ? { ...a, status: 'cancelled' as const } : a));
  }, [data, extra, cancelled]);

  const route = nav.stack[nav.stack.length - 1];
  const key = `${nav.tab}:${nav.stack.length}:${JSON.stringify(route)}`;
  // Whether this screen's top photo has scrolled away, keyed by screen so a new one starts on its photo.
  const [gone, setGone] = useState<{ key: string; gone: boolean }>({ key: '', gone: false });
  const photoGone = gone.key === key && gone.gone;

  const ctx: Ctx = {
    photoGone: (g) => {
      if (g !== photoGone) setGone({ key, gone: g });
    },
    salon,
    ...data,
    appts,
    push,
    back,
    tab,
    closeBooking,
    book: (a) => setExtra((x) => [...x, { ...a, id: `ex-${Date.now()}` }]),
    cancel: (id) => setCancelled((c) => new Set(c).add(id)),
  };

  const onPhoto =
    !photoGone &&
    ((route.name === 'home' && !!salon.cover) ||
      (route.name === 'servizio' && !!data.svc.find((s) => s.id === route.id)?.image) ||
      (route.name === 'prodotto' && !!data.prod.find((p) => p.id === route.id)?.image) ||
      (route.name === 'appuntamento' && !!data.svc.find((s) => s.id === appts.find((a) => a.id === route.id)?.serviceId)?.image));

  let screen: React.ReactNode;
  switch (route.name) {
    case 'home': screen = <HomeScreen ctx={ctx} />; break;
    case 'appuntamenti': screen = <AppointmentsScreen ctx={ctx} past={!!route.past} />; break;
    case 'listino': screen = <ListinoScreen ctx={ctx} products={!!route.products} />; break;
    case 'profilo': screen = <ProfileScreen ctx={ctx} />; break;
    case 'servizio': screen = <ServiceScreen ctx={ctx} id={route.id} />; break;
    case 'prodotto': screen = <ProductScreen ctx={ctx} id={route.id} />; break;
    case 'appuntamento': screen = <AppointmentScreen ctx={ctx} id={route.id} />; break;
    case 'prenota': screen = <BookFlowScreen ctx={ctx} serviceId={route.serviceId} />; break;
    case 'fatto': screen = <BookDoneScreen ctx={ctx} start={route.start} pending={route.pending} />; break;
  }

  // Pushes slide in from the right, the booking flow rises from below; going back reverses.
  const enteringBooking = route.name === 'prenota' && nav.dir === 1;
  const offset = reduce ? { x: 0, y: 0 } : enteringBooking ? { x: 0, y: 48 } : { x: nav.dir * 40, y: 0 };
  const framed = mode === 'framed';

  return (
    <ScaleContext.Provider value={framed ? undefined : 1}>
      <div className="absolute inset-0 overflow-hidden" style={framed ? FRAMED_VARS : FULL_VARS}>
        <AnimatePresence initial={false} mode="popLayout">
          <motion.div
            key={key}
            className="absolute inset-0 bg-[var(--lume-bg)]"
            initial={{ opacity: 0, ...offset }}
            animate={{ opacity: 1, x: 0, y: 0 }}
            exit={{ opacity: 0, x: reduce ? 0 : nav.dir * -24 }}
            transition={{ duration: DURATION.base, ease: EASE_OUT }}
          >
            {screen}
          </motion.div>
        </AnimatePresence>
        {framed && <StatusBar onPhoto={onPhoto} />}
        {framed && <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 w-31 h-9 rounded-full bg-[var(--lume-scrim)]" />}
        {nav.stack.length === 1 && <TabBar active={nav.tab} onTab={tab} />}
        {framed && <div className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 w-34 h-1.25 rounded-full bg-[var(--lume-text)]" />}
      </div>
    </ScaleContext.Provider>
  );
}
