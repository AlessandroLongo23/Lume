'use client';

import { createContext, useContext, useEffect, useRef, type ComponentType, type ReactNode } from 'react';
import { BatteryFull, CalendarDays, Check, ChevronLeft, ChevronRight, House, Signal, Store, UserRound, Wifi, X, type LucideProps } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * Building blocks of the client-app preview: the app's own look (mobile/ in
 * this repo), drawn at the phone's real size inside the scaled frame. The
 * controls reproduce the app's, not the admin's: see ALLOW in scripts/ds/scan.ts.
 */

export const PHONE_W = 393;
export const PHONE_H = 852;
export const FRAME_W = 300;
export const SCALE = FRAME_W / PHONE_W;

/** How much the screens are scaled on the page: the frame's SCALE in the admin, 1 on a real phone. */
export const ScaleContext = createContext<number | undefined>(undefined);

export type PService = { id: string; name: string; category: string | null; duration: number | null; price: number; image: string | null; description: string | null; bookable: boolean };
export type PProduct = { id: string; name: string; brand: string | null; category: string | null; price: number | null; image: string | null; sizeMl: number | null; description: string | null; available: boolean };
export type PPerson = { id: string; name: string; avatar: string | null };

export function money(v: number | null | undefined) {
  if (v === null || v === undefined) return '';
  return Number.isInteger(v) ? `${v} €` : `${v.toFixed(2).replace('.', ',')} €`;
}

export function minutes(m: number | null) {
  if (!m) return '';
  const h = Math.floor(m / 60);
  const r = m % 60;
  return h ? (r ? `${h} h ${r} min` : `${h} h`) : `${r} min`;
}

/**
 * Mouse drag scrolls like a finger on the phone (wheel and trackpad keep
 * working). Movement is divided by the frame's scale so content follows the
 * pointer exactly. A drag longer than a few pixels swallows the click that
 * follows, so releasing over a card doesn't open it.
 */
export function useDragScroll<T extends HTMLElement>(axis: 'x' | 'y') {
  const ref = useRef<T>(null);
  const scale = useContext(ScaleContext) ?? SCALE;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let start: { p: number; s: number } | null = null;
    let moved = false;
    const down = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      start = { p: axis === 'x' ? e.clientX : e.clientY, s: axis === 'x' ? el.scrollLeft : el.scrollTop };
      moved = false;
    };
    const move = (e: PointerEvent) => {
      if (!start) return;
      const d = ((axis === 'x' ? e.clientX : e.clientY) - start.p) / scale;
      if (Math.abs(d) > 4) moved = true;
      if (!moved) return;
      e.preventDefault();
      if (axis === 'x') el.scrollLeft = start.s - d;
      else el.scrollTop = start.s - d;
    };
    const up = () => {
      start = null;
    };
    const click = (e: MouseEvent) => {
      if (moved) {
        e.stopPropagation();
        e.preventDefault();
        moved = false;
      }
    };
    el.addEventListener('pointerdown', down);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    el.addEventListener('click', click, true);
    return () => {
      el.removeEventListener('pointerdown', down);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      el.removeEventListener('click', click, true);
    };
  }, [axis, scale]);
  return ref;
}

/**
 * A vertical page that scrolls by wheel, trackpad or mouse drag. Its direct
 * children never shrink: in a fixed-height flex column taller than the phone
 * they otherwise get squashed (a scrolling rail collapses to nothing).
 */
export function Page({ children, className = '', onScrollY }: { children: ReactNode; className?: string; onScrollY?: (y: number) => void }) {
  const ref = useDragScroll<HTMLDivElement>('y');
  return (
    <div ref={ref} onScroll={onScrollY ? (e) => onScrollY(e.currentTarget.scrollTop) : undefined} className={cn('h-full overflow-y-auto no-scrollbar overscroll-contain select-none *:shrink-0', className)}>
      {children}
    </div>
  );
}

/** A horizontal rail that bleeds to the screen edges. */
export function Rail({ children }: { children: ReactNode }) {
  const ref = useDragScroll<HTMLDivElement>('x');
  return (
    <div ref={ref} className="flex gap-3 overflow-x-auto no-scrollbar -mx-5 px-5 snap-x scroll-px-5">
      {children}
    </div>
  );
}

/** The app's press feedback: shrinks a hair while held, nothing lifts. */
export function Tap({ onClick, className = '', children, label, disabled }: { onClick?: () => void; className?: string; children: ReactNode; label?: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className={cn('text-left cursor-pointer transition-transform duration-fast ease-out active:scale-[0.98] disabled:cursor-default disabled:opacity-45 disabled:active:scale-100 focus-visible:outline-2 focus-visible:outline-[var(--lume-ring-focus)]', className)}
    >
      {children}
    </button>
  );
}

/** The salon's own photo, or a large initial on a soft tile (never an empty frame). */
export function Photo({ src, word, className = '', initialClass = 'text-3xl', children }: { src: string | null; word?: string | null; className?: string; initialClass?: string; children?: ReactNode }) {
  return (
    <div className={cn('relative overflow-hidden bg-hover flex items-center justify-center', className)}>
      {src ? (
        // Storage URLs come from any Supabase host (local stack included), so a plain img.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" draggable={false} className="absolute inset-0 size-full object-cover" />
      ) : (
        <span className={cn('font-medium text-[var(--lume-text-muted)]', initialClass)}>{word?.trim().charAt(0).toUpperCase()}</span>
      )}
      {children}
    </div>
  );
}

export function Avatar({ person, size = 'size-16', text = 'text-xl', ring }: { person: PPerson; size?: string; text?: string; ring?: boolean }) {
  const initials = person.name.split(' ').map((p) => p[0] ?? '').join('').slice(0, 2).toUpperCase();
  return (
    <div className={cn('shrink-0 rounded-full', size, ring ? 'p-1 ring-2 ring-inset ring-[var(--lume-text)]' : '')}>
      <div className="relative size-full overflow-hidden rounded-full bg-active flex items-center justify-center">
        {person.avatar ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={person.avatar} alt="" draggable={false} className="absolute inset-0 size-full object-cover" />
        ) : (
          <span className={cn('font-medium', text)}>{initials}</span>
        )}
      </div>
    </div>
  );
}

/** Soft dark wash at the top of a photo so the status bar and the back button read on any image, light or dark. */
export function TopWash() {
  return <div className="pointer-events-none absolute inset-x-0 top-0 h-32 bg-linear-to-b from-[color-mix(in_oklab,var(--lume-scrim)_40%,transparent)] via-[color-mix(in_oklab,var(--lume-scrim)_12%,transparent)] to-transparent" />;
}

/** Wash under white text on photos. */
export function Scrim({ className = 'h-3/5' }: { className?: string }) {
  return <div className={cn('pointer-events-none absolute inset-x-0 bottom-0 bg-linear-to-t from-[color-mix(in_oklab,var(--lume-scrim)_85%,transparent)] via-[color-mix(in_oklab,var(--lume-scrim)_40%,transparent)] to-transparent', className)} />;
}

export function StatusBar({ onPhoto }: { onPhoto: boolean }) {
  return (
    <div className={cn('pointer-events-none absolute inset-x-0 top-0 h-13 px-8 flex items-center justify-between text-base font-semibold tabular-nums transition-colors duration-base', onPhoto ? 'text-[var(--lume-on-scrim)] bg-transparent' : 'text-[var(--lume-text)] bg-[var(--lume-bg)]')}>
      <span>9:41</span>
      <span className="flex items-center gap-1.5">
        <Signal className="size-4.5" strokeWidth={2.5} aria-hidden />
        <Wifi className="size-4.5" strokeWidth={2.5} aria-hidden />
        <BatteryFull className="size-6" strokeWidth={2} aria-hidden />
      </span>
    </div>
  );
}

export type TabKey = 'home' | 'appuntamenti' | 'listino' | 'profilo';

export function TabBar({ active, onTab }: { active: TabKey; onTab: (t: TabKey) => void }) {
  const tabs: { key: TabKey; label: string; icon: ComponentType<LucideProps> }[] = [
    { key: 'home', label: 'Home', icon: House },
    { key: 'appuntamenti', label: 'Appuntamenti', icon: CalendarDays },
    { key: 'listino', label: 'Listino', icon: Store },
    { key: 'profilo', label: 'Profilo', icon: UserRound },
  ];
  return (
    <div className="absolute inset-x-0 bottom-0 h-[calc(3.75rem+var(--pv-bottom))] pb-[var(--pv-bottom)] bg-[var(--lume-bg)] border-t border-line grid grid-cols-4">
      {tabs.map((t) => {
        const on = t.key === active;
        const Icon = t.icon;
        return (
          <button
            key={t.key}
            type="button"
            onClick={() => onTab(t.key)}
            aria-current={on ? 'page' : undefined}
            className={cn('flex flex-col items-center justify-center gap-1 text-2xs font-medium cursor-pointer transition-colors duration-fast', on ? 'text-[var(--lume-text)]' : 'text-[var(--lume-text-muted)] hover:text-[var(--lume-text-secondary)]')}
          >
            <Icon className="size-5.5" strokeWidth={on ? 2.1 : 1.75} aria-hidden />
            {t.label}
          </button>
        );
      })}
    </div>
  );
}

/** Stack header for pushed screens: back arrow, title, optional close (booking runs as a modal). */
export function NavHeader({ title, onBack, onClose }: { title?: string; onBack?: () => void; onClose?: () => void }) {
  return (
    <div className="pt-[var(--pv-top)] pb-1 px-3 flex items-center gap-2 bg-[var(--lume-bg)]">
      {onBack ? (
        <Tap onClick={onBack} label="Indietro" className="size-11 rounded-full flex items-center justify-center hover:bg-hover">
          <ChevronLeft className="size-6" aria-hidden />
        </Tap>
      ) : (
        <span className="size-11" />
      )}
      <span className="flex-1 text-base font-medium truncate">{title}</span>
      {onClose && (
        <Tap onClick={onClose} label="Chiudi" className="size-11 rounded-full flex items-center justify-center hover:bg-hover">
          <X className="size-5.5" aria-hidden />
        </Tap>
      )}
    </div>
  );
}

/** Round back button floating over a photo. */
export function FloatingBack({ onBack }: { onBack: () => void }) {
  return (
    <Tap onClick={onBack} label="Indietro" className="absolute top-[calc(var(--pv-top)+0.25rem)] left-4 size-11 rounded-full bg-[var(--lume-surface-raised)] edge flex items-center justify-center">
      <ChevronLeft className="size-6" aria-hidden />
    </Tap>
  );
}

export function SectionHead({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  return (
    <div className="flex items-baseline justify-between">
      <h3 className="text-lg font-medium tracking-tight">{title}</h3>
      {action && (
        <Tap onClick={onAction} className="text-xs text-[var(--lume-text-secondary)] hover:text-[var(--lume-text)]">
          {action}
        </Tap>
      )}
    </div>
  );
}

export function ServiceRow({ s, onOpen, selected }: { s: PService; onOpen: () => void; selected?: boolean }) {
  return (
    <Tap onClick={onOpen} className={cn('w-full flex items-center gap-4 p-2 pr-3 rounded-2xl hover:bg-hover active:bg-active', selected && 'bg-active')}>
      <Photo src={s.image} word={s.name} className="size-19 rounded-xl" />
      <span className="flex-1 min-w-0 flex flex-col gap-0.5">
        {s.category && <span className="text-2xs font-medium text-[var(--lume-text-muted)]">{s.category}</span>}
        <span className="text-base font-medium truncate">{s.name}</span>
        <span className="text-sm text-[var(--lume-text-secondary)] tabular-nums">{[minutes(s.duration), money(s.price)].filter(Boolean).join(' · ')}</span>
      </span>
      {selected ? (
        <span className="size-6 rounded-full bg-[var(--lume-accent)] text-[var(--lume-text-on-accent)] flex items-center justify-center"><Check className="size-3.5" strokeWidth={2.5} aria-hidden /></span>
      ) : (
        <ChevronRight className="size-4.5 text-[var(--lume-text-muted)]" aria-hidden />
      )}
    </Tap>
  );
}

export function ProductTile({ p, width, onOpen }: { p: PProduct; width: string; onOpen: () => void }) {
  return (
    <Tap onClick={onOpen} className={cn(width, 'shrink-0 snap-start flex flex-col gap-2')}>
      <span className="relative block">
        <Photo src={p.image} word={p.brand || p.name} className="aspect-square rounded-2xl edge" initialClass="text-5xl" />
        {!p.available && <span className="absolute top-2 left-2 rounded-sm bg-[var(--lume-surface-raised)] px-2 py-0.5 text-2xs font-medium text-warning-strong">Esaurito</span>}
      </span>
      <span className="flex flex-col">
        {p.brand && <span className="text-2xs font-medium text-[var(--lume-text-muted)] truncate">{p.brand}</span>}
        <span className="text-base font-medium leading-snug line-clamp-2">{p.name}</span>
        <span className="text-sm text-[var(--lume-text-secondary)] tabular-nums">{money(p.price)}</span>
      </span>
    </Tap>
  );
}

/** Full-width primary action pinned at the bottom of a screen. */
export function Footer({ children }: { children: ReactNode }) {
  return <div className="absolute inset-x-0 bottom-0 px-5 pt-3 pb-[calc(var(--pv-bottom)+0.5rem)] bg-[var(--lume-bg)] border-t border-line">{children}</div>;
}

export function PrimaryButton({ children, onClick, disabled }: { children: ReactNode; onClick?: () => void; disabled?: boolean }) {
  return (
    <Tap
      onClick={onClick}
      disabled={disabled}
      className="w-full h-14 rounded-xl bg-[var(--lume-button-accent-bg)] text-[var(--lume-button-accent-fg)] flex items-center justify-center gap-2 text-base font-medium transition-colors hover:bg-primary-hover active:bg-primary-active"
    >
      {children}
    </Tap>
  );
}
