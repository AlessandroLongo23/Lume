'use client';

import { useMemo, useState } from 'react';
import { format, isToday, isTomorrow } from 'date-fns';
import { it } from 'date-fns/locale';
import {
  CalendarPlus,
  CalendarX2,
  Check,
  ChevronRight,
  Clock3,
  Droplet,
  Hourglass,
  LogOut,
  MapPin,
  Phone,
  Search,
  ShieldCheck,
  Store,
  Tag,
  Trash2,
} from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { DURATION, EASE_OUT } from '@/lib/const/motion';
import { cn } from '@/lib/utils';
import {
  Avatar,
  FloatingBack,
  Footer,
  Page,
  Photo,
  PrimaryButton,
  ProductTile,
  Rail,
  Scrim,
  SectionHead,
  ServiceRow,
  Tap,
  TopWash,
  minutes,
  money,
  type PPerson,
  type PProduct,
  type PService,
} from './parts';

// ─── Shared state handed to every screen ──────────────────────────────────

export type Appt = { id: string; serviceId: string; operatorId: string | null; start: Date; status: 'created' | 'pending_approval' | 'completed' | 'cancelled' };

export type Salon = {
  name: string;
  cover: string | null;
  address: string;
  phone: string | null;
  hours: { day: number; isOpen: boolean; shifts: { start: string; end: string }[] }[];
  bookingEnabled: boolean;
  operatorChoice: boolean;
  requireApproval: boolean;
  cancelHours: number;
};

export type Ctx = {
  salon: Salon;
  svc: PService[];
  prod: PProduct[];
  team: PPerson[];
  appts: Appt[];
  /** Called by screens that open on a photo: true once it has scrolled out from under the status bar. */
  photoGone: (gone: boolean) => void;
  push: (r: Route) => void;
  back: () => void;
  tab: (t: 'home' | 'appuntamenti' | 'listino' | 'profilo', r?: Route) => void;
  closeBooking: () => void;
  book: (a: Omit<Appt, 'id'>) => void;
  cancel: (id: string) => void;
};

export type Route =
  | { name: 'home' }
  | { name: 'appuntamenti'; past?: boolean }
  | { name: 'listino'; products?: boolean }
  | { name: 'profilo' }
  | { name: 'servizio'; id: string }
  | { name: 'prodotto'; id: string }
  | { name: 'appuntamento'; id: string }
  | { name: 'prenota'; serviceId?: string }
  | { name: 'fatto'; start: string; pending: boolean };

const STATUS: Record<Appt['status'], { label: string; ink: string }> = {
  created: { label: 'Confermato', ink: 'text-success-strong' },
  pending_approval: { label: 'In attesa di conferma', ink: 'text-warning-strong' },
  completed: { label: 'Completato', ink: 'text-[var(--lume-text-secondary)]' },
  cancelled: { label: 'Annullato', ink: 'text-danger-strong' },
};

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const hm = (d: Date) => format(d, 'HH:mm');
function dayLabel(d: Date) {
  if (isToday(d)) return 'Oggi';
  if (isTomorrow(d)) return 'Domani';
  return cap(format(d, 'EEEE d MMMM', { locale: it }));
}

function Status({ s }: { s: Appt['status'] }) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 text-xs font-medium', STATUS[s].ink)}>
      <span className="size-1.75 rounded-full bg-current" />
      {STATUS[s].label}
    </span>
  );
}

const byId = <T extends { id: string }>(list: T[], id: string | null | undefined) => list.find((x) => x.id === id) ?? null;

// ─── Home ─────────────────────────────────────────────────────────────────

export function HomeScreen({ ctx }: { ctx: Ctx }) {
  const { salon, svc, prod, team, appts } = ctx;
  const now = new Date();
  const next = appts.filter((a) => a.start > now && a.status !== 'cancelled' && a.status !== 'completed').sort((a, b) => +a.start - +b.start)[0];
  const later = appts.filter((a) => a.start > now && a.status !== 'cancelled' && a.status !== 'completed').length - (next ? 1 : 0);
  const today = salon.hours.find((d) => d.day === now.getDay());
  const hours = today?.isOpen && today.shifts.length ? `Oggi ${today.shifts.map((s) => `${s.start}–${s.end}`).join(', ')}` : 'Chiuso oggi';
  const featured = [...svc.filter((s) => s.bookable && s.image), ...svc.filter((s) => !(s.bookable && s.image))].slice(0, 8);
  const photoRail = featured.filter((s) => s.image).length * 2 >= featured.length;
  const nextSvc = next ? byId(svc, next.serviceId) : null;
  const nextOp = next ? byId(team, next.operatorId) : null;

  return (
    <Page className="pb-24" onScrollY={(y) => ctx.photoGone(y > 240)}>
      <div className={salon.cover ? 'relative h-75' : 'pt-[calc(var(--pv-top)+0.75rem)] px-5 pb-2'}>
        {salon.cover && (
          <>
            <Photo src={salon.cover} className="absolute inset-0"><TopWash /></Photo>
            <Scrim className="h-4/5" />
          </>
        )}
        <div className={salon.cover ? 'absolute inset-x-5 bottom-10 flex flex-col gap-1 text-[var(--lume-on-scrim)]' : 'flex flex-col gap-1'}>
          <span className="text-xl font-medium tracking-tight">{salon.name}</span>
          <span className={cn('text-sm', salon.cover ? 'opacity-85' : 'text-[var(--lume-text-secondary)]')}>{hours}</span>
        </div>
      </div>
      <div className={cn('relative bg-[var(--lume-bg)] px-5 pt-6 flex flex-col gap-8', salon.cover && '-mt-6 rounded-t-3xl')}>
        <div className="flex flex-col gap-4">
          <h2 className="text-headline font-medium tracking-tight">Ciao, Giulia</h2>
          {next && nextSvc ? (
            <Tap onClick={() => ctx.push({ name: 'appuntamento', id: next.id })} className="block rounded-2xl overflow-hidden bg-[var(--lume-surface-raised)] edge hover:shadow-[inset_0_0_0_1px_var(--lume-edge-hover)]">
              <span className="relative h-44 p-5 flex flex-col justify-end">
                <Photo src={nextSvc.image} word={nextSvc.name} className="absolute inset-0" initialClass="text-6xl" />
                {nextSvc.image && <Scrim className="h-4/5" />}
                <span className="absolute top-4 left-4 rounded-lg bg-[var(--lume-surface-raised)] px-2 py-1"><Status s={next.status} /></span>
                <span className={cn('relative text-base font-medium', nextSvc.image && 'text-[var(--lume-on-scrim)]')}>{dayLabel(next.start)}</span>
                <span className={cn('relative text-4xl font-medium tracking-tight tabular-nums', nextSvc.image && 'text-[var(--lume-on-scrim)]')}>{hm(next.start)}</span>
              </span>
              <span className="flex items-center gap-3 p-4">
                {nextOp && <Avatar person={nextOp} size="size-10" text="text-sm" />}
                <span className="flex-1 min-w-0 flex flex-col">
                  <span className="text-base font-medium truncate">{nextSvc.name}</span>
                  <span className="text-sm text-[var(--lume-text-secondary)]">{[nextOp ? `con ${nextOp.name}` : null, minutes(nextSvc.duration)].filter(Boolean).join(' · ')}</span>
                </span>
                <ChevronRight className="size-4.5 text-[var(--lume-text-muted)]" aria-hidden />
              </span>
            </Tap>
          ) : (
            <div className="rounded-2xl bg-hover px-6 py-10 flex flex-col items-center gap-2 text-center">
              <CalendarPlus className="size-6 text-[var(--lume-text-secondary)]" aria-hidden />
              <span className="text-lg font-medium">Nessun appuntamento in programma</span>
            </div>
          )}
          {later > 0 && (
            <Tap onClick={() => ctx.tab('appuntamenti')} className="flex items-center gap-1 text-sm text-[var(--lume-text-secondary)] hover:text-[var(--lume-text)]">
              {later === 1 ? 'Hai un altro appuntamento' : `Hai altri ${later} appuntamenti`} <ChevronRight className="size-4" aria-hidden />
            </Tap>
          )}
          {salon.bookingEnabled ? (
            <PrimaryButton onClick={() => ctx.push({ name: 'prenota' })}>
              <CalendarPlus className="size-4.5" aria-hidden /> Prenota un appuntamento
            </PrimaryButton>
          ) : (
            <p className="rounded-xl bg-info-soft px-4 py-3 text-sm text-info-strong">Questo salone prende gli appuntamenti al telefono.</p>
          )}
        </div>

        {team.length > 0 && (
          <div className="flex flex-col gap-3">
            <SectionHead title="Il team" />
            <Rail>
              {team.map((o) => (
                <div key={o.id} className="w-18 shrink-0 flex flex-col items-center gap-2">
                  <Avatar person={o} />
                  <span className="text-xs font-medium truncate max-w-full">{o.name}</span>
                </div>
              ))}
            </Rail>
          </div>
        )}

        {featured.length > 0 && (
          <div className="flex flex-col gap-3">
            <SectionHead title="Servizi" action="Vedi tutti" onAction={() => ctx.tab('listino')} />
            <Rail>
              {featured.map((s) =>
                photoRail ? (
                  <Tap key={s.id} onClick={() => ctx.push({ name: 'servizio', id: s.id })} className="w-42 shrink-0 snap-start flex flex-col gap-2">
                    <span className="relative block h-52 rounded-2xl overflow-hidden">
                      <Photo src={s.image} word={s.name} className="absolute inset-0" initialClass="text-6xl" />
                      {s.image && <Scrim className="h-1/2" />}
                      {s.image && <span className="absolute inset-x-3 bottom-3 text-base font-medium leading-snug text-[var(--lume-on-scrim)] line-clamp-2">{s.name}</span>}
                    </span>
                    {!s.image && <span className="text-base font-medium line-clamp-2">{s.name}</span>}
                    <span className="text-sm text-[var(--lume-text-secondary)] tabular-nums">{[minutes(s.duration), money(s.price)].filter(Boolean).join(' · ')}</span>
                  </Tap>
                ) : (
                  <Tap key={s.id} onClick={() => ctx.push({ name: 'servizio', id: s.id })} className="w-50 min-h-37 shrink-0 snap-start p-4 flex flex-col gap-3 rounded-2xl bg-[var(--lume-surface-raised)] edge">
                    <Photo src={s.image} word={s.name} className="size-10 rounded-lg" initialClass="text-lg" />
                    <span className="flex flex-col justify-end flex-1">
                      {s.category && <span className="text-2xs font-medium text-[var(--lume-text-muted)]">{s.category}</span>}
                      <span className="text-base font-medium line-clamp-2">{s.name}</span>
                      <span className="text-sm text-[var(--lume-text-secondary)] tabular-nums">{[minutes(s.duration), money(s.price)].filter(Boolean).join(' · ')}</span>
                    </span>
                  </Tap>
                ),
              )}
            </Rail>
          </div>
        )}

        {prod.length > 0 && (
          <div className="flex flex-col gap-3">
            <SectionHead title="In vendita in salone" action="Vedi tutti" onAction={() => ctx.tab('listino', { name: 'listino', products: true })} />
            <Rail>
              {prod.slice(0, 8).map((p) => <ProductTile key={p.id} p={p} width="w-37" onOpen={() => ctx.push({ name: 'prodotto', id: p.id })} />)}
            </Rail>
          </div>
        )}

        <SalonContact salon={salon} />
      </div>
    </Page>
  );
}

function SalonContact({ salon }: { salon: Salon }) {
  if (!salon.address && !salon.phone) return null;
  return (
    <div className="flex flex-col gap-3">
      <SectionHead title="Come arrivare" />
      <div className="rounded-2xl bg-[var(--lume-surface-raised)] edge overflow-hidden">
        {salon.address && (
          <div className="flex items-center gap-3 px-4 py-3 border-b border-line last:border-b-0">
            <MapPin className="size-5 text-[var(--lume-text-secondary)]" aria-hidden />
            <span className="flex-1 text-base font-medium">{salon.address}</span>
            <ChevronRight className="size-4.5 text-[var(--lume-text-muted)]" aria-hidden />
          </div>
        )}
        {salon.phone && (
          <div className="flex items-center gap-3 px-4 py-3">
            <Phone className="size-5 text-[var(--lume-text-secondary)]" aria-hidden />
            <span className="flex-1 flex flex-col">
              <span className="text-base font-medium">{salon.phone}</span>
              <span className="text-sm text-[var(--lume-text-secondary)]">Chiama il salone</span>
            </span>
            <ChevronRight className="size-4.5 text-[var(--lume-text-muted)]" aria-hidden />
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Appointments ─────────────────────────────────────────────────────────

function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  const i = Math.max(0, options.findIndex((o) => o.value === value));
  return (
    <div className="relative h-11 p-0.75 rounded-xl bg-hover grid" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
      <span
        className="absolute top-0.75 bottom-0.75 left-0.75 rounded-lg bg-[var(--lume-surface-raised)] edge transition-transform duration-glide ease-glide"
        style={{ width: `calc((100% - 0.375rem) / ${options.length})`, transform: `translateX(${i * 100}%)` }}
      />
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          className={cn('relative rounded-lg text-sm cursor-pointer transition-colors duration-fast', o.value === value ? 'font-medium text-[var(--lume-text)]' : 'text-[var(--lume-text-secondary)] hover:text-[var(--lume-text)]')}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function ApptRow({ a, ctx }: { a: Appt; ctx: Ctx }) {
  const s = byId(ctx.svc, a.serviceId);
  const op = byId(ctx.team, a.operatorId);
  if (!s) return null;
  return (
    <Tap onClick={() => ctx.push({ name: 'appuntamento', id: a.id })} className="w-full flex items-center gap-4 p-3 rounded-2xl bg-[var(--lume-surface-raised)] edge hover:shadow-[inset_0_0_0_1px_var(--lume-edge-hover)]">
      <span className="relative">
        <Photo src={s.image} word={s.name} className="size-16 rounded-xl" />
        {op?.avatar && (
          <span className="absolute -right-1.5 -bottom-1.5 rounded-full ring-2 ring-[var(--lume-surface-raised)]">
            <Avatar person={op} size="size-6" text="text-2xs" />
          </span>
        )}
      </span>
      <span className="flex-1 min-w-0 flex flex-col gap-0.5">
        <span className="text-base font-medium truncate">{s.name}</span>
        <span className="text-sm text-[var(--lume-text-secondary)] tabular-nums truncate">
          {[`${cap(format(a.start, 'EEE d MMM', { locale: it }))}, ${hm(a.start)}`, op ? `con ${op.name}` : null].filter(Boolean).join(' · ')}
        </span>
        <span className="flex items-center justify-between">
          <Status s={a.status} />
          {a.status === 'completed' && <span className="text-xs text-[var(--lume-text-secondary)] tabular-nums">{money(s.price)}</span>}
        </span>
      </span>
      <ChevronRight className="size-4.5 text-[var(--lume-text-muted)]" aria-hidden />
    </Tap>
  );
}

export function AppointmentsScreen({ ctx, past }: { ctx: Ctx; past: boolean }) {
  const [tab, setTab] = useState<'next' | 'past'>(past ? 'past' : 'next');
  const now = new Date();
  const upcoming = ctx.appts.filter((a) => a.start > now && a.status !== 'completed').sort((a, b) => +a.start - +b.start);
  const done = ctx.appts.filter((a) => !upcoming.includes(a)).sort((a, b) => +b.start - +a.start);
  const list = tab === 'next' ? upcoming : done;
  return (
    <Page className="pt-[calc(var(--pv-top)+0.75rem)] px-5 pb-28 flex flex-col gap-6">
      <h2 className="text-headline font-medium tracking-tight">Appuntamenti</h2>
      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          { value: 'next', label: upcoming.length ? `In programma · ${upcoming.length}` : 'In programma' },
          { value: 'past', label: 'Passati' },
        ]}
      />
      <div className="flex flex-col gap-2">
        {list.length === 0 && <p className="rounded-2xl bg-hover px-6 py-10 text-center text-base font-medium">{tab === 'next' ? 'Nessun appuntamento in programma' : 'Ancora nessuna visita'}</p>}
        {list.map((a) => <ApptRow key={a.id} a={a} ctx={ctx} />)}
      </div>
    </Page>
  );
}

export function AppointmentScreen({ ctx, id }: { ctx: Ctx; id: string }) {
  // Read the clock once, when the screen opens.
  const [openedAt] = useState(() => Date.now());
  const a = byId(ctx.appts, id);
  const s = a ? byId(ctx.svc, a.serviceId) : null;
  const op = a ? byId(ctx.team, a.operatorId) : null;
  if (!a || !s) return <Page className="pt-[calc(var(--pv-top)+3.75rem)] px-5"><FloatingBack onBack={ctx.back} />Appuntamento non trovato.</Page>;
  const upcoming = +a.start > openedAt && (a.status === 'created' || a.status === 'pending_approval');
  const canCancel = upcoming && +a.start - openedAt > ctx.salon.cancelHours * 3600_000;
  return (
    <Page className="pb-12" onScrollY={(y) => ctx.photoGone(y > 340)}>
      {s.image ? <Photo src={s.image} className="h-98"><TopWash /></Photo> : <div className="h-[calc(var(--pv-top)+3.75rem)]" />}
      <FloatingBack onBack={ctx.back} />
      <div className={cn('relative bg-[var(--lume-bg)] px-5 pt-6 flex flex-col gap-6', s.image && '-mt-6 rounded-t-3xl')}>
        <div className="flex flex-col gap-1">
          <Status s={a.status} />
          <h2 className="text-headline font-medium tracking-tight">{dayLabel(a.start)}</h2>
          <span className="text-xl text-[var(--lume-text-secondary)] tabular-nums">
            {hm(a.start)} – {hm(new Date(+a.start + (s.duration ?? 30) * 60000))}
          </span>
          <span className="text-base text-[var(--lume-text-secondary)]">{ctx.salon.name}</span>
        </div>
        <div className="rounded-2xl bg-[var(--lume-surface-raised)] edge flex items-center gap-3 p-4">
          {op ? <Avatar person={op} size="size-10" text="text-sm" /> : <Photo src={s.image} word={s.name} className="size-10 rounded-lg" initialClass="text-lg" />}
          <span className="flex-1 flex flex-col">
            <span className="text-base font-medium">{s.name}</span>
            <span className="text-sm text-[var(--lume-text-secondary)]">{[op ? `con ${op.name}` : null, minutes(s.duration)].filter(Boolean).join(' · ')}</span>
          </span>
          <span className="text-base font-medium tabular-nums">{money(s.price)}</span>
        </div>
        {a.status === 'completed' && (
          <div className="flex items-baseline justify-between px-1">
            <span className="text-base font-medium text-[var(--lume-text-secondary)]">Totale pagato</span>
            <span className="text-xl font-medium tabular-nums">{money(s.price)}</span>
          </div>
        )}
        {a.status === 'pending_approval' && <p className="rounded-xl bg-warning-soft border border-warning-line px-4 py-3 text-sm text-warning-strong">Il salone deve ancora confermare.</p>}
        {upcoming &&
          (canCancel ? (
            <Tap onClick={() => ctx.cancel(a.id)} className="h-12 rounded-xl flex items-center justify-center gap-2 text-base font-medium text-danger-strong hover:bg-danger-soft">
              <CalendarX2 className="size-4.5" aria-hidden /> Annulla appuntamento
            </Tap>
          ) : (
            <p className="text-center text-sm text-[var(--lume-text-muted)]">Mancano meno di {ctx.salon.cancelHours} ore: per annullare chiama il salone.</p>
          ))}
        {!upcoming && s.bookable && ctx.salon.bookingEnabled && (
          <PrimaryButton onClick={() => ctx.push({ name: 'prenota', serviceId: s.id })}>Prenota di nuovo</PrimaryButton>
        )}
      </div>
    </Page>
  );
}

// ─── Listino and item pages ───────────────────────────────────────────────

export function ListinoScreen({ ctx, products: startOnProducts }: { ctx: Ctx; products: boolean }) {
  const [products, setProducts] = useState(startOnProducts);
  const [query, setQuery] = useState('');
  const [cat, setCat] = useState('Tutti');
  const items = products ? ctx.prod : ctx.svc;
  const cats = useMemo(() => ['Tutti', ...new Set(items.map((i) => i.category ?? 'Altro'))], [items]);
  const q = query.trim().toLowerCase();
  const visible = items.filter(
    (i) =>
      (cat === 'Tutti' || (i.category ?? 'Altro') === cat) &&
      (!q || [i.name, i.category, 'brand' in i ? i.brand : null].some((f) => f?.toLowerCase().includes(q))),
  );
  return (
    <Page className="pt-[calc(var(--pv-top)+0.75rem)] px-5 pb-28 flex flex-col gap-5">
      <div>
        <h2 className="text-headline font-medium tracking-tight">Listino</h2>
        <p className="text-base text-[var(--lume-text-secondary)]">{ctx.salon.name}</p>
      </div>
      <Segmented
        value={products ? 'p' : 's'}
        onChange={(v) => {
          setProducts(v === 'p');
          setCat('Tutti');
          setQuery('');
        }}
        options={[
          { value: 's', label: 'Servizi' },
          { value: 'p', label: 'Prodotti' },
        ]}
      />
      <label className="h-12 rounded-xl bg-[var(--lume-control-bg)] edge px-4 flex items-center gap-3 focus-within:shadow-[inset_0_0_0_2px_var(--lume-ring-focus)] cursor-text">
        <Search className="size-4.5 text-[var(--lume-text-muted)]" aria-hidden />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={products ? 'Cerca un prodotto o una marca' : 'Cerca un servizio'}
          className="flex-1 min-w-0 appearance-none border-0 bg-transparent p-0 text-base shadow-none outline-none focus:outline-none focus:ring-0 placeholder:text-[var(--lume-text-muted)]"
        />
      </label>
      {cats.length > 2 && (
        <Rail>
          {cats.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCat(c)}
              className={cn(
                'h-11 shrink-0 px-4 rounded-xl text-sm cursor-pointer transition-colors duration-fast',
                c === cat ? 'bg-active font-medium text-[var(--lume-text)] shadow-[inset_0_0_0_1px_var(--lume-edge-hover)]' : 'edge text-[var(--lume-text-secondary)] hover:bg-hover',
              )}
            >
              {c}
            </button>
          ))}
        </Rail>
      )}
      {visible.length === 0 && <p className="rounded-2xl bg-hover px-6 py-10 text-center text-base font-medium">{q ? 'Nessun risultato' : products ? 'Nessun prodotto in vendita' : 'Nessun servizio'}</p>}
      {products ? (
        <div className="grid grid-cols-2 gap-x-3 gap-y-5">
          {(visible as PProduct[]).map((p) => <ProductTile key={p.id} p={p} width="w-full" onOpen={() => ctx.push({ name: 'prodotto', id: p.id })} />)}
        </div>
      ) : (
        <div className="-mx-2 flex flex-col gap-1">
          {(visible as PService[]).map((s) => <ServiceRow key={s.id} s={s} onOpen={() => ctx.push({ name: 'servizio', id: s.id })} />)}
        </div>
      )}
    </Page>
  );
}


function Fact({ icon: Icon, label, value }: { icon: typeof Clock3; label: string; value: string }) {
  return (
    <div className="flex items-center gap-3">
      <span className="size-10 rounded-xl bg-hover flex items-center justify-center"><Icon className="size-4.5 text-[var(--lume-text-secondary)]" aria-hidden /></span>
      <span className="flex flex-col">
        <span className="text-2xs font-medium text-[var(--lume-text-muted)]">{label}</span>
        <span className="text-base font-medium tabular-nums">{value}</span>
      </span>
    </div>
  );
}

export function ServiceScreen({ ctx, id }: { ctx: Ctx; id: string }) {
  const s = byId(ctx.svc, id);
  if (!s) return <Page className="pt-[calc(var(--pv-top)+3.75rem)] px-5"><FloatingBack onBack={ctx.back} />Servizio non trovato.</Page>;
  const bookable = s.bookable && ctx.salon.bookingEnabled;
  return (
    <>
      <Page className="pb-28" onScrollY={(y) => ctx.photoGone(y > 340)}>
        {s.image ? <Photo src={s.image} className="h-98"><TopWash /></Photo> : <div className="h-[calc(var(--pv-top)+3.75rem)]" />}
        <div className={cn('relative bg-[var(--lume-bg)] px-5 pt-6 flex flex-col gap-6', s.image && '-mt-6 rounded-t-3xl')}>
          <div className="flex flex-col gap-1">
            {s.category && <span className="text-xs font-medium text-[var(--lume-text-muted)]">{s.category}</span>}
            <h2 className="text-headline font-medium tracking-tight">{s.name}</h2>
          </div>
          <div className="flex gap-6">
            {s.duration ? <Fact icon={Clock3} label="Durata" value={minutes(s.duration)} /> : null}
            <Fact icon={Tag} label="Prezzo" value={money(s.price)} />
          </div>
          <p className="text-base text-[var(--lume-text-secondary)]">{s.description || 'Chiedi pure al salone per qualsiasi dettaglio su questo servizio.'}</p>
          {bookable && ctx.team.length > 0 && (
            <div className="flex flex-col gap-3">
              <h3 className="text-lg font-medium tracking-tight">Chi lo fa</h3>
              <div className="flex flex-wrap gap-4">
                {ctx.team.map((o) => (
                  <div key={o.id} className="w-16 flex flex-col items-center gap-2">
                    <Avatar person={o} size="size-14" text="text-lg" />
                    <span className="text-xs font-medium truncate max-w-full">{o.name}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
          {!bookable && <p className="text-sm text-[var(--lume-text-muted)]">Questo servizio non si prenota dall&apos;app: chiama il salone per fissarlo.</p>}
        </div>
      </Page>
      <FloatingBack onBack={ctx.back} />
      {bookable && (
        <Footer>
          <PrimaryButton onClick={() => ctx.push({ name: 'prenota', serviceId: s.id })}>
            <CalendarPlus className="size-4.5" aria-hidden /> Prenota · {money(s.price)}
          </PrimaryButton>
        </Footer>
      )}
    </>
  );
}

export function ProductScreen({ ctx, id }: { ctx: Ctx; id: string }) {
  const p = byId(ctx.prod, id);
  if (!p) return <Page className="pt-[calc(var(--pv-top)+3.75rem)] px-5"><FloatingBack onBack={ctx.back} />Prodotto non trovato.</Page>;
  return (
    <>
      <Page className="pb-28" onScrollY={(y) => ctx.photoGone(y > 340)}>
        {p.image ? <Photo src={p.image} className="h-98"><TopWash /></Photo> : <div className="h-[calc(var(--pv-top)+3.75rem)]" />}
        <div className={cn('relative bg-[var(--lume-bg)] px-5 pt-6 flex flex-col gap-6', p.image && '-mt-6 rounded-t-3xl')}>
          <div className="flex flex-col gap-1">
            {p.brand && <span className="text-xs font-medium text-[var(--lume-text-muted)]">{p.brand}</span>}
            <h2 className="text-headline font-medium tracking-tight">{p.name}</h2>
            {p.category && <span className="text-sm text-[var(--lume-text-secondary)]">{p.category}</span>}
          </div>
          <div className="flex gap-6">
            <Fact icon={Tag} label="Prezzo" value={money(p.price)} />
            {p.sizeMl ? <Fact icon={Droplet} label="Formato" value={`${p.sizeMl} ml`} /> : null}
          </div>
          {p.description && <p className="text-base text-[var(--lume-text-secondary)]">{p.description}</p>}
          <p className={cn('flex gap-3 rounded-xl border px-4 py-3 text-sm', p.available ? 'bg-info-soft border-info-line text-info-strong' : 'bg-warning-soft border-warning-line text-warning-strong')}>
            <Store className="size-4.5 shrink-0" aria-hidden />
            {p.available ? 'Lo trovi in salone: chiedilo alla prossima visita e ti consigliamo come usarlo.' : 'Al momento è esaurito. Chiedi al salone quando torna disponibile.'}
          </p>
        </div>
      </Page>
      <FloatingBack onBack={ctx.back} />
      {ctx.salon.phone && (
        <Footer>
          <Tap className="w-full h-14 rounded-xl edge bg-[var(--lume-button-secondary-bg)] flex items-center justify-center gap-2 text-base font-medium hover:bg-[var(--lume-button-secondary-bg-hover)]">
            <Phone className="size-4.5" aria-hidden /> Chiedi al salone
          </Tap>
        </Footer>
      )}
    </>
  );
}

// ─── Profile ──────────────────────────────────────────────────────────────

export function ProfileScreen({ ctx }: { ctx: Ctx }) {
  const names = ['Domenica', 'Lunedì', 'Martedì', 'Mercoledì', 'Giovedì', 'Venerdì', 'Sabato'];
  const rows = [1, 2, 3, 4, 5, 6, 0].map((d) => {
    const h = ctx.salon.hours.find((x) => x.day === d);
    return { day: names[d], text: h?.isOpen && h.shifts.length ? h.shifts.map((s) => `${s.start}–${s.end}`).join(', ') : 'Chiuso' };
  });
  return (
    <Page className="pt-[calc(var(--pv-top)+0.75rem)] px-5 pb-28 flex flex-col gap-6">
      <h2 className="text-headline font-medium tracking-tight">Profilo</h2>
      <div className="flex items-center gap-4">
        <span className="size-16 rounded-full bg-active flex items-center justify-center text-xl font-medium">GB</span>
        <span className="flex flex-col">
          <span className="text-xl font-medium">Giulia Bianchi</span>
          <span className="text-base text-[var(--lume-text-secondary)] tabular-nums">+39 333 000 0001</span>
        </span>
      </div>
      <div className="flex flex-col gap-3">
        <span className="text-xs font-medium text-[var(--lume-text-secondary)]">{ctx.salon.name}</span>
        <div className="rounded-2xl bg-[var(--lume-surface-raised)] edge p-4 flex flex-col gap-2">
          <span className="flex items-center gap-2 text-xs font-medium text-[var(--lume-text-secondary)]"><Clock3 className="size-4" aria-hidden /> Orari</span>
          {rows.map((r) => (
            <span key={r.day} className="flex justify-between gap-3 text-sm">
              <span className="text-[var(--lume-text-secondary)]">{r.day}</span>
              <span className={cn('tabular-nums text-right', r.text === 'Chiuso' && 'text-[var(--lume-text-muted)]')}>{r.text}</span>
            </span>
          ))}
        </div>
      </div>
      <div className="flex flex-col gap-3">
        <span className="text-xs font-medium text-[var(--lume-text-secondary)]">Account</span>
        <div className="rounded-2xl bg-[var(--lume-surface-raised)] edge overflow-hidden">
          {[
            { icon: ShieldCheck, label: 'Privacy', tone: '' },
            { icon: LogOut, label: 'Esci', tone: '' },
            { icon: Trash2, label: "Elimina l'account", tone: 'text-danger-strong' },
          ].map((r) => (
            <span key={r.label} className="flex items-center gap-3 px-4 py-3 border-b border-line last:border-b-0">
              <span className="size-9 rounded-xl bg-hover flex items-center justify-center"><r.icon className="size-4 text-[var(--lume-text-secondary)]" aria-hidden /></span>
              <span className={cn('text-base font-medium', r.tone)}>{r.label}</span>
            </span>
          ))}
        </div>
      </div>
    </Page>
  );
}

// ─── Booking (a modal stack in the app) ───────────────────────────────────

export function BookDoneScreen({ ctx, start, pending }: { ctx: Ctx; start: string; pending: boolean }) {
  const d = new Date(start);
  const reduce = useReducedMotion();
  const Icon = pending ? Hourglass : Check;
  return (
    <div className="h-full px-5 pt-[calc(var(--pv-top)+0.75rem)] pb-[calc(var(--pv-bottom)+1rem)] flex flex-col">
      <div className="flex-1 flex flex-col justify-center gap-6">
        <motion.span
          initial={reduce ? false : { opacity: 0, scale: 0.6 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: DURATION.enter, ease: EASE_OUT, delay: 0.08 }}
          className={cn('size-18 rounded-full border flex items-center justify-center', pending ? 'bg-warning-soft border-warning-line text-warning-strong' : 'bg-success-soft border-success-line text-success-strong')}
        >
          <Icon className="size-8" strokeWidth={2} aria-hidden />
        </motion.span>
        <div className="flex flex-col gap-2">
          <h2 className="text-headline font-medium tracking-tight">{pending ? 'Richiesta inviata' : 'Prenotazione fatta'}</h2>
          <span className="text-xl text-[var(--lume-text-secondary)] tabular-nums">{dayLabel(d)}, {hm(d)}</span>
          <p className="text-base text-[var(--lume-text-secondary)]">{pending ? 'Il salone la conferma a breve: lo vedrai nei tuoi appuntamenti.' : 'Ti aspettiamo. La trovi nei tuoi appuntamenti.'}</p>
        </div>
      </div>
      <PrimaryButton onClick={() => ctx.tab('appuntamenti')}>Fatto</PrimaryButton>
    </div>
  );
}

