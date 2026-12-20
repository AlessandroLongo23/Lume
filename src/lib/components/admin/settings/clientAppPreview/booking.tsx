'use client';

import { useMemo, useState, type ReactNode } from 'react';
import {
  addDays,
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isAfter,
  isBefore,
  isSameDay,
  isSameMonth,
  isToday,
  isTomorrow,
  startOfDay,
  startOfMonth,
  startOfWeek,
} from 'date-fns';
import { it } from 'date-fns/locale';
import { CalendarSearch, Check, ChevronLeft, ChevronRight, Clock3, Users } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { DURATION, EASE_OUT } from '@/lib/const/motion';
import { cn } from '@/lib/utils';
import { Avatar, Footer, NavHeader, Photo, PrimaryButton, Scrim, ServiceRow, Tap, minutes, money, useDragScroll, type PPerson, type PService } from './parts';
import type { Ctx } from './screens';

/**
 * The booking flow of the client app, mirrored for the preview: Servizio →
 * Con chi → Giorno → Ora → Riepilogo under a stepper, a month calendar for the
 * day. Same rules as mobile/src/app/prenota/index.tsx; times come from the
 * salon's opening hours and nothing is saved.
 */

type StepId = 'servizio' | 'operatore' | 'giorno' | 'ora' | 'riepilogo';
const LABEL: Record<StepId, string> = { servizio: 'Servizio', operatore: 'Con chi', giorno: 'Giorno', ora: 'Ora', riepilogo: 'Riepilogo' };
const TITLE: Record<StepId, string> = { servizio: 'Cosa facciamo?', operatore: 'Con chi?', giorno: 'Che giorno?', ora: 'A che ora?', riepilogo: 'Tutto giusto?' };
const HORIZON = 60;

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const hm = (d: Date) => format(d, 'HH:mm');
const dayLabel = (d: Date) => (isToday(d) ? 'Oggi' : isTomorrow(d) ? 'Domani' : cap(format(d, 'EEEE d MMMM', { locale: it })));

/** Free times for the preview: the salon's opening shifts in 30-minute steps, minus the preview's own bookings. */
function slotsFor(ctx: Ctx, day: Date, duration: number, operatorId: string | null) {
  const h = ctx.salon.hours.find((x) => x.day === day.getDay());
  if (!h?.isOpen) return [];
  const out: Date[] = [];
  for (const sh of h.shifts) {
    const [sH, sM] = sh.start.split(':').map(Number);
    const [eH, eM] = sh.end.split(':').map(Number);
    for (let m = sH * 60 + sM; m + duration <= eH * 60 + eM; m += 30) {
      const d = new Date(day);
      d.setHours(Math.floor(m / 60), m % 60, 0, 0);
      if (d <= new Date()) continue;
      const taken = ctx.appts.some((a) => a.status !== 'cancelled' && (operatorId === null || a.operatorId === operatorId) && Math.abs(+a.start - +d) < duration * 60000);
      if (!taken) out.push(d);
    }
  }
  return out;
}

export function BookFlowScreen({ ctx, serviceId: presetId }: { ctx: Ctx; serviceId?: string }) {
  const reduce = useReducedMotion();
  const bookable = ctx.svc.filter((s) => s.bookable);
  const withOperator = ctx.salon.operatorChoice && ctx.team.length > 1;
  const steps: StepId[] = withOperator ? ['servizio', 'operatore', 'giorno', 'ora', 'riepilogo'] : ['servizio', 'giorno', 'ora', 'riepilogo'];

  const [serviceId, setServiceId] = useState<string | null>(presetId ?? null);
  const [step, setStep] = useState<StepId>(presetId ? steps[1] : 'servizio');
  const [dir, setDir] = useState<1 | -1>(1);
  const [operatorId, setOperatorId] = useState<string | null>(null);
  const [pickedDay, setDay] = useState<Date | null>(null);
  const [month, setMonth] = useState<Date | null>(null);
  const [slot, setSlot] = useState<Date | null>(null);
  const [note, setNote] = useState('');

  const s = bookable.find((x) => x.id === serviceId) ?? null;
  const dur = s?.duration ?? 30;
  const first = useMemo(() => startOfDay(new Date()), []);
  const last = addDays(first, HORIZON - 1);
  const isOff = (d: Date) => isBefore(d, first) || isAfter(d, last) || !ctx.salon.hours.find((x) => x.day === d.getDay())?.isOpen;
  const nextOpen = (from: Date) => {
    for (let d = from; !isAfter(d, last); d = addDays(d, 1)) if (!isOff(d)) return d;
    return null;
  };
  const day = pickedDay;
  const shownMonth = month ?? startOfMonth(day ?? first);
  const slots = s && day ? slotsFor(ctx, day, dur, operatorId) : [];
  const index = steps.indexOf(step);

  function go(to: StepId) {
    setDir(steps.indexOf(to) >= index ? 1 : -1);
    setStep(to);
  }
  const later = (fn: () => void) => window.setTimeout(fn, 180);

  const chosenOp = slot ? (operatorId ?? ctx.team[0]?.id ?? null) : null;
  const op = ctx.team.find((t) => t.id === chosenOp) ?? null;

  return (
    <div className="h-full flex flex-col">
      <NavHeader title="Prenota" onBack={index > 0 ? () => go(steps[index - 1]) : undefined} onClose={ctx.closeBooking} />
      <div className="px-5 pt-1 pb-4 border-b border-line">
        <Stepper steps={steps.map((x) => LABEL[x])} current={index} onStep={(i) => go(steps[i])} />
      </div>
      <div className="relative flex-1 min-h-0 overflow-hidden">
        <AnimatePresence initial={false} mode="popLayout" custom={dir}>
          <motion.div
            key={step}
            className="absolute inset-0"
            initial={{ opacity: 0, x: reduce ? 0 : dir * 32 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: reduce ? 0 : dir * -24 }}
            transition={{ duration: DURATION.slow, ease: EASE_OUT }}
          >
            <PageScroll padBottom={step === 'riepilogo'}>
              <h2 className="text-headline font-medium tracking-tight">{TITLE[step]}</h2>

              {step === 'servizio' && (
                <div className="-mx-2 flex flex-col">
                  {bookable.length === 0 && <p className="px-2 text-sm text-[var(--lume-text-secondary)]">Nessun servizio prenotabile dall&apos;app.</p>}
                  {bookable.map((x) => (
                    <ServiceRow
                      key={x.id}
                      s={x}
                      selected={x.id === serviceId}
                      onOpen={() => {
                        setServiceId(x.id);
                        setSlot(null);
                        later(() => go(steps[1]));
                      }}
                    />
                  ))}
                </div>
              )}

              {step === 'operatore' && s && (
                <div className="flex flex-col gap-4">
                  <ServiceSummary s={s} />
                  <div className="grid grid-cols-2 gap-3">
                    {[null, ...ctx.team].map((o) => (
                      <PersonCard
                        key={o?.id ?? 'any'}
                        person={o}
                        selected={operatorId === (o?.id ?? null)}
                        onPick={() => {
                          setOperatorId(o?.id ?? null);
                          setSlot(null);
                          setDay(null);
                          setMonth(null);
                          later(() => go('giorno'));
                        }}
                      />
                    ))}
                  </div>
                </div>
              )}

              {step === 'giorno' && s && (
                <div className="flex flex-col gap-4">
                  <ServiceSummary s={s} />
                  <MonthCalendar
                    month={shownMonth}
                    first={first}
                    last={last}
                    selected={day}
                    isOff={isOff}
                    onMonth={setMonth}
                    onSelect={(d) => {
                      setDay(d);
                      setSlot(null);
                      later(() => go('ora'));
                    }}
                  />
                </div>
              )}

              {step === 'ora' && s && day && (
                <div className="flex flex-col gap-6">
                  <div className="rounded-2xl overflow-hidden bg-[var(--lume-surface-raised)] edge *:first:border-t-0">
                    <SummaryRow lead={<DateBadge d={day} />} title={dayLabel(day)} detail={[s.name, minutes(s.duration)].filter(Boolean).join(' · ')} onEdit={() => go('giorno')} editLabel="Cambia" />
                  </div>
                  {slots.length === 0 ? (
                    <div className="rounded-2xl bg-hover px-6 py-8 flex flex-col items-center gap-3 text-center">
                      <span className="size-12 rounded-2xl bg-[var(--lume-bg)] flex items-center justify-center"><CalendarSearch className="size-5 text-[var(--lume-text-secondary)]" aria-hidden /></span>
                      <span className="text-lg font-medium">Nessun orario libero</span>
                      <span className="text-sm text-[var(--lume-text-secondary)]">{dayLabel(day)} è tutto pieno. Prova un altro giorno.</span>
                      <span className="mt-2 flex gap-2">
                        <Tap onClick={() => go('giorno')} className="h-11 px-5 rounded-xl edge bg-[var(--lume-surface-raised)] text-base font-medium">Altro giorno</Tap>
                        <Tap
                          onClick={() => {
                            const d = nextOpen(addDays(day, 1));
                            if (d) {
                              setDay(d);
                              setMonth(startOfMonth(d));
                            }
                          }}
                          className="h-11 px-5 rounded-xl edge bg-[var(--lume-surface-raised)] text-base font-medium"
                        >
                          Giorno successivo
                        </Tap>
                      </span>
                    </div>
                  ) : (
                    <div className="flex flex-col gap-5">
                      {(
                        [
                          ['Mattina', slots.filter((d) => d.getHours() < 13)],
                          ['Pomeriggio', slots.filter((d) => d.getHours() >= 13)],
                        ] as const
                      ).map(([label, list]) =>
                        list.length ? (
                          <div key={label} className="flex flex-col gap-3">
                            <span className="text-xs font-medium text-[var(--lume-text-secondary)]">{label}</span>
                            <div className="grid grid-cols-4 gap-2">
                              {list.map((t) => {
                                const on = slot !== null && +slot === +t;
                                return (
                                  <button
                                    key={+t}
                                    type="button"
                                    onClick={() => {
                                      setSlot(t);
                                      later(() => go('riepilogo'));
                                    }}
                                    className={cn(
                                      'h-11 rounded-xl text-base tabular-nums cursor-pointer transition-colors duration-fast',
                                      on ? 'bg-active font-medium shadow-[inset_0_0_0_1px_var(--lume-edge-hover)]' : 'edge text-[var(--lume-text-secondary)] hover:bg-hover',
                                    )}
                                  >
                                    {hm(t)}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        ) : null,
                      )}
                    </div>
                  )}
                </div>
              )}

              {step === 'riepilogo' && s && slot && (
                <div className="flex flex-col gap-5">
                  <div className="rounded-2xl overflow-hidden bg-[var(--lume-surface-raised)] edge">
                    <button type="button" onClick={() => go('servizio')} aria-label={`Servizio: ${s.name}. Modifica`} className="relative block w-full h-36 text-left cursor-pointer">
                      <Photo src={s.image} word={s.name} className="absolute inset-0" initialClass="text-5xl" />
                      {s.image && <Scrim className="h-3/4" />}
                      <span className={cn('absolute inset-x-4 bottom-4 flex flex-col', s.image && 'text-[var(--lume-on-scrim)]')}>
                        <span className="text-xl font-medium tracking-tight">{s.name}</span>
                        <span className="text-sm opacity-85 tabular-nums">{[ctx.salon.name, minutes(s.duration), money(s.price)].filter(Boolean).join(' · ')}</span>
                      </span>
                    </button>
                    <SummaryRow lead={<DateBadge d={slot} />} title={dayLabel(slot)} detail="Giorno" onEdit={() => go('giorno')} />
                    <SummaryRow
                      lead={<span className="size-10 rounded-xl bg-hover flex items-center justify-center"><Clock3 className="size-4.5 text-[var(--lume-text-secondary)]" aria-hidden /></span>}
                      title={`${hm(slot)} – ${hm(new Date(+slot + dur * 60000))}`}
                      detail={minutes(s.duration) || 'Ora'}
                      onEdit={() => go('ora')}
                    />
                    {op && (
                      <SummaryRow
                        lead={<Avatar person={op} size="size-10" text="text-xs" />}
                        title={op.name}
                        detail={operatorId === null ? 'Il primo libero a quell’ora' : 'Ti segue'}
                        onEdit={withOperator ? () => go('operatore') : undefined}
                      />
                    )}
                  </div>
                  <label className="flex flex-col gap-2">
                    <span className="text-xs font-medium text-[var(--lume-text-secondary)]">Una nota per il salone (facoltativa)</span>
                    <textarea
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      rows={3}
                      placeholder="Es. vorrei anche sistemare la frangia"
                      className="appearance-none border-0 rounded-xl bg-[var(--lume-control-bg)] edge px-4 py-3 text-base outline-none resize-none focus:outline-none focus:ring-0 focus:shadow-[inset_0_0_0_2px_var(--lume-ring-focus)] placeholder:text-[var(--lume-text-muted)]"
                    />
                  </label>
                  <p className="rounded-xl bg-info-soft border border-info-line px-4 py-3 text-sm text-info-strong">
                    Puoi annullare dall&apos;app fino a {ctx.salon.cancelHours} ore prima. Il salone riceve subito la prenotazione.
                  </p>
                </div>
              )}
            </PageScroll>
          </motion.div>
        </AnimatePresence>
      </div>

      {step === 'riepilogo' && s && slot && (
        <Footer>
          <PrimaryButton
            onClick={() => {
              const pending = ctx.salon.requireApproval;
              ctx.book({ serviceId: s.id, operatorId: chosenOp, start: slot, status: pending ? 'pending_approval' : 'created' });
              ctx.push({ name: 'fatto', start: slot.toISOString(), pending });
            }}
          >
            Conferma prenotazione
          </PrimaryButton>
        </Footer>
      )}
    </div>
  );
}

// ─── Pieces ───────────────────────────────────────────────────────────────

/** A step's scrolling page. Each step mounts its own, so a new step always starts at the top. */
function PageScroll({ children, padBottom }: { children: ReactNode; padBottom: boolean }) {
  const ref = useDragScroll<HTMLDivElement>('y');
  return (
    <div ref={ref} className={cn('h-full overflow-y-auto no-scrollbar overscroll-contain select-none px-5 pt-5 flex flex-col gap-6 *:shrink-0', padBottom ? 'pb-32' : 'pb-10')}>
      {children}
    </div>
  );
}

/** Numbered dots joined by a track that fills as the client moves on; done steps take them back. */
function Stepper({ steps, current, onStep }: { steps: string[]; current: number; onStep: (i: number) => void }) {
  const reduce = useReducedMotion();
  return (
    <ol className="flex" aria-label={`Passo ${current + 1} di ${steps.length}: ${steps[current]}`}>
      {steps.map((label, i) => {
        const done = i < current;
        const active = i === current;
        return (
          <li key={label} className="relative flex-1 flex flex-col items-center gap-2">
            {i > 0 && <Track fill={i <= current} delay={0.5} reduce={!!reduce} className="left-0 right-1/2" />}
            {i < steps.length - 1 && <Track fill={i < current} delay={0} reduce={!!reduce} className="left-1/2 right-0" />}
            <button
              type="button"
              disabled={!done}
              onClick={() => onStep(i)}
              aria-label={done ? `Torna a ${label}` : undefined}
              aria-current={active ? 'step' : undefined}
              className={cn(
                'relative size-7 rounded-full flex items-center justify-center text-xs tabular-nums transition-colors duration-base disabled:cursor-default cursor-pointer',
                done && 'bg-[var(--lume-accent)] text-[var(--lume-text-on-accent)]',
                active && 'bg-[var(--lume-bg)] shadow-[inset_0_0_0_2px_var(--lume-accent)] text-[var(--lume-accent)] font-semibold',
                !done && !active && 'bg-[var(--lume-bg)] edge text-[var(--lume-text-muted)] font-medium',
              )}
            >
              {done ? <Check className="size-3.75" strokeWidth={2.5} aria-hidden /> : i + 1}
            </button>
            <span className={cn('text-2xs font-medium', active ? 'text-[var(--lume-text)]' : done ? 'text-[var(--lume-text-secondary)]' : 'text-[var(--lume-text-muted)]')}>{label}</span>
          </li>
        );
      })}
    </ol>
  );
}

/** Half the line between two dots. The two halves of a segment fill one after the other. */
function Track({ fill, delay, reduce, className }: { fill: boolean; delay: number; reduce: boolean; className: string }) {
  return (
    <span className={cn('absolute top-3.25 h-0.5 bg-line overflow-hidden', className)} aria-hidden>
      <motion.span
        className="block h-full bg-[var(--lume-accent)] origin-left"
        initial={false}
        animate={{ scaleX: fill ? 1 : 0 }}
        transition={{ duration: reduce ? 0 : DURATION.slow / 2, ease: EASE_OUT, delay: reduce || !fill ? 0 : (delay * DURATION.slow) / 2 }}
      />
    </span>
  );
}

const WEEKDAYS = ['L', 'M', 'M', 'G', 'V', 'S', 'D'];

function MonthCalendar({
  month,
  first,
  last,
  selected,
  isOff,
  onMonth,
  onSelect,
}: {
  month: Date;
  first: Date;
  last: Date;
  selected: Date | null;
  isOff: (d: Date) => boolean;
  onMonth: (m: Date) => void;
  onSelect: (d: Date) => void;
}) {
  const days = eachDayOfInterval({ start: startOfWeek(startOfMonth(month), { weekStartsOn: 1 }), end: endOfWeek(endOfMonth(month), { weekStartsOn: 1 }) });
  const canPrev = startOfMonth(month) > startOfMonth(first);
  const canNext = startOfMonth(month) < startOfMonth(last);
  return (
    <div className="rounded-2xl bg-[var(--lume-surface-raised)] edge p-3 flex flex-col gap-2">
      <div className="flex items-center justify-between pl-2">
        <span className="text-lg font-medium">{cap(format(month, 'MMMM yyyy', { locale: it }))}</span>
        <span className="flex gap-1">
          {([-1, 1] as const).map((d) => {
            const Icon = d < 0 ? ChevronLeft : ChevronRight;
            const ok = d < 0 ? canPrev : canNext;
            return (
              <Tap key={d} disabled={!ok} onClick={() => onMonth(addMonths(month, d))} label={d < 0 ? 'Mese precedente' : 'Mese successivo'} className="size-9 rounded-full flex items-center justify-center hover:bg-hover disabled:opacity-30">
                <Icon className="size-5" aria-hidden />
              </Tap>
            );
          })}
        </span>
      </div>
      <div className="grid grid-cols-7">
        {WEEKDAYS.map((w, i) => (
          <span key={i} className="text-center text-2xs font-medium text-[var(--lume-text-muted)]">{w}</span>
        ))}
      </div>
      <motion.div key={format(month, 'yyyy-MM')} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: DURATION.base, ease: EASE_OUT }} className="grid grid-cols-7">
        {days.map((d) => {
          if (!isSameMonth(d, month)) return <span key={+d} className="h-11" />;
          const off = isOff(d);
          const on = !!selected && isSameDay(d, selected);
          const today = isToday(d);
          return (
            <span key={+d} className="h-11 flex items-center justify-center">
              <button
                type="button"
                disabled={off}
                onClick={() => onSelect(d)}
                aria-pressed={on}
                aria-label={`${format(d, 'EEEE d MMMM', { locale: it })}${off ? ', non disponibile' : ''}${today ? ', oggi' : ''}`}
                className={cn(
                  'relative size-10 rounded-full flex items-center justify-center text-base tabular-nums cursor-pointer transition-colors duration-fast disabled:cursor-default',
                  on ? 'bg-[var(--lume-button-accent-bg)] text-[var(--lume-button-accent-fg)] font-semibold' : off ? 'text-[var(--lume-text-muted)] opacity-50' : 'hover:bg-hover',
                  today && !on && 'font-semibold',
                )}
              >
                {format(d, 'd')}
                {today && !on && <span className="absolute bottom-1 size-1 rounded-full bg-[var(--lume-accent)]" />}
              </button>
            </span>
          );
        })}
      </motion.div>
    </div>
  );
}

function PersonCard({ person, selected, onPick }: { person: PPerson | null; selected: boolean; onPick: () => void }) {
  return (
    <Tap onClick={onPick} label={person ? person.name : 'Chiunque, il primo libero'} className="relative rounded-2xl overflow-hidden bg-[var(--lume-surface-raised)] edge flex flex-col">
      {person ? (
        <Photo src={person.avatar} word={person.name} className="aspect-square w-full" initialClass="text-5xl" />
      ) : (
        <span className="aspect-square w-full bg-hover flex items-center justify-center">
          <span className="size-16 rounded-full bg-[var(--lume-bg)] flex items-center justify-center"><Users className="size-7 text-[var(--lume-text-secondary)]" aria-hidden /></span>
        </span>
      )}
      <span className="px-3 py-3 flex flex-col">
        <span className="text-base font-medium truncate">{person ? person.name : 'Chiunque'}</span>
        <span className="text-sm text-[var(--lume-text-secondary)] truncate">{person ? ' ' : 'Il primo libero'}</span>
      </span>
      <AnimatePresence>
        {selected && (
          <motion.span
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: DURATION.fast }}
            className="pointer-events-none absolute inset-0 rounded-2xl shadow-[inset_0_0_0_2px_var(--lume-accent)]"
          >
            <span className="absolute top-2 right-2 size-6.5 rounded-full bg-[var(--lume-accent)] text-[var(--lume-text-on-accent)] flex items-center justify-center">
              <Check className="size-3.75" strokeWidth={2.5} aria-hidden />
            </span>
          </motion.span>
        )}
      </AnimatePresence>
    </Tap>
  );
}

function ServiceSummary({ s }: { s: PService }) {
  return (
    <div className="-mt-2 flex items-center gap-3">
      <Photo src={s.image} word={s.name} className="size-11 rounded-xl" />
      <span className="flex flex-col min-w-0">
        <span className="text-base font-medium truncate">{s.name}</span>
        <span className="text-sm text-[var(--lume-text-secondary)] tabular-nums">{[minutes(s.duration), money(s.price)].filter(Boolean).join(' · ')}</span>
      </span>
    </div>
  );
}

function SummaryRow({ lead, title, detail, onEdit, editLabel = 'Modifica' }: { lead: ReactNode; title: string; detail: string; onEdit?: () => void; editLabel?: string }) {
  return (
    <button type="button" disabled={!onEdit} onClick={onEdit} className="w-full flex items-center gap-3 px-4 py-3 border-t border-line text-left cursor-pointer disabled:cursor-default hover:bg-hover disabled:hover:bg-transparent">
      {lead}
      <span className="flex-1 flex flex-col min-w-0">
        <span className="text-base font-medium tabular-nums">{title}</span>
        <span className="text-sm text-[var(--lume-text-secondary)]">{detail}</span>
      </span>
      {onEdit && <span className="text-sm font-medium text-[var(--lume-accent)]">{editLabel}</span>}
    </button>
  );
}

/** A tear-off calendar leaf: month on top, day number large. */
function DateBadge({ d }: { d: Date }) {
  return (
    <span className="w-10 h-11 rounded-lg edge overflow-hidden flex flex-col items-center bg-[var(--lume-bg)]">
      <span className="self-stretch bg-[var(--lume-accent)] text-[var(--lume-text-on-accent)] text-center text-2xs leading-3.5 font-medium">{format(d, 'MMM', { locale: it }).toUpperCase()}</span>
      <span className="text-lg leading-6.5 tabular-nums">{format(d, 'd')}</span>
    </span>
  );
}
