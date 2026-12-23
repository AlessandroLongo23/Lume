'use client';

import { Fragment, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { format } from 'date-fns';
import { it as itLocale } from 'date-fns/locale';
import { GripVertical, Info, Globe, Check, CheckCheck, Bell, BellOff } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { DURATION, EASE_OUT, SPRING_POP } from '@/lib/const/motion';
import { useServicesStore } from '@/lib/stores/services';
import { useServiceCategoriesStore } from '@/lib/stores/service_categories';
import { useClientsStore } from '@/lib/stores/clients';
import { useSalonSettingsStore } from '@/lib/stores/salonSettings';
import { useCalendarDragStore } from '@/lib/stores/calendarDrag';
import { useCalendarDragContext } from './CalendarDragContext';
import { HoverPopover } from '@/lib/components/shared/ui/HoverPopover';
import { Tooltip } from '@/lib/components/shared/ui/Tooltip';
import { messagePopup } from '@/lib/components/shared/ui/messagePopup/messagePopup';
import { DEFAULT_CATEGORY_COLOR } from '@/lib/const/category-colors';
import { colorForClient } from '@/lib/utils/clientColor';
import { FULL_WIDTH, laneStyle, type LanePlacement } from '@/lib/utils/calendar-lanes';
import { ClientColorDot } from '@/lib/components/admin/clients/ClientColorDot';
import type { Fiche } from '@/lib/types/Fiche';
import { withPatch } from '@/lib/types/withPatch';
import { FicheStatus } from '@/lib/types/ficheStatus';
import type { FicheService } from '@/lib/types/FicheService';
import { useLastTreatment } from '@/lib/hooks/useLastTreatment';

interface FicheBlockProps {
  fiche: Fiche;
  /** Services on this fiche assigned to the rendering operator, sorted by start_time. */
  operatorServices: FicheService[];
  /** Total minutes spanned by `operatorServices` (may include gaps). */
  totalMinutes: number;
  timeStep: number;
  /** Vertical offset (in rem) from the anchor slot's top — non-zero when the run
   *  starts at a time not aligned to the current granularity (e.g. 11:15 with 10-min slots). */
  topOffsetRem?: number;
  /** Horizontal placement when the operator is double booked (default: full width). */
  placement?: LanePlacement;
  isPast: boolean;
  /** True when the operator-filtered services equal the entire fiche AND are contiguous. */
  isBlockDragEligible: boolean;
  onSelectFiche: () => void;
  /** Drawn by the drag ghost at the drop target: looks exactly like the placed
   *  block, without interaction or drag state. */
  preview?: boolean;
}

/** Move threshold (px) to distinguish click from drag. */
const DRAG_THRESHOLD = 4;

/** Mixes a swatch colour into transparency, so the fill sits on any surface in both themes. */
function tint(color: string, percent: number): string {
  return `color-mix(in oklab, ${color} ${percent}%, transparent)`;
}

export function FicheBlock({
  fiche,
  operatorServices: baseServices,
  totalMinutes: baseTotalMinutes,
  timeStep,
  topOffsetRem: baseTopOffsetRem = 0,
  placement = FULL_WIDTH,
  isPast,
  isBlockDragEligible,
  onSelectFiche,
  preview = false,
}: FicheBlockProps) {
  const router = useRouter();
  const services = useServicesStore((s) => s.services);
  const categories = useServiceCategoriesStore((s) => s.service_categories);
  const clients = useClientsStore((s) => s.clients);
  const updateClient = useClientsStore((s) => s.updateClient);
  const colorByClient = useSalonSettingsStore((s) => s.settings?.color_by_client ?? true);
  const { beginMove, beginResize } = useCalendarDragContext();
  // The service under the pointer and its edge nearest to it: that edge's
  // resize tab comes out. Updated only when either changes.
  const [hoveredEdge, setHoveredEdge] = useState<{ id: string; edge: 'top' | 'bottom' } | null>(null);
  function trackEdge(id: string, e: React.PointerEvent<HTMLElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    const edge = e.clientY < r.top + r.height / 2 ? 'top' : 'bottom';
    if (hoveredEdge?.id !== id || hoveredEdge.edge !== edge) setHoveredEdge({ id, edge });
  }

  const dragActive = useCalendarDragStore((s) => s.active);
  const dragKind = useCalendarDragStore((s) => s.kind);
  const dragFicheId = useCalendarDragStore((s) => s.ficheId);
  const dragServiceIds = useCalendarDragStore((s) => s.ficheServiceIds);

  /** This block is itself the source of an active drag. */
  const isThisFicheDragging = !preview && dragActive && dragFicheId === fiche.id;
  const isMoving = isThisFicheDragging && (dragKind === 'move-block' || dragKind === 'move-service');
  const isResizing = isThisFicheDragging && !isMoving;

  // While one of its services is being resized, the block draws itself with
  // the previewed times: the drag shows the block exactly as it will be.
  // (Moves are drawn by the drag ghost at the target instead.)
  const dragPreview = useCalendarDragStore((s) =>
    !preview && s.active && s.ficheId === fiche.id ? s.preview : null,
  );
  const overrides =
    isResizing && dragPreview ? new Map(dragPreview.map((p) => [p.ficheServiceId, p])) : null;
  const operatorServices = overrides
    ? baseServices.map((fs) => {
        const p = overrides.get(fs.id);
        if (!p) return fs;
        return withPatch(fs, {
          start_time: p.start.toISOString(),
          end_time: p.end.toISOString(),
          duration: Math.round((p.end.getTime() - p.start.getTime()) / 60_000),
        });
      })
    : baseServices;
  const firstStartMs = (list: FicheService[]) => new Date(list[0]?.start_time ?? 0).getTime();
  const lastEndMs = (list: FicheService[]) => new Date(list[list.length - 1]?.end_time ?? 0).getTime();
  const totalMinutes = overrides
    ? (lastEndMs(operatorServices) - firstStartMs(operatorServices)) / 60_000
    : baseTotalMinutes;
  const topOffsetRem = overrides
    ? baseTopOffsetRem + ((firstStartMs(operatorServices) - firstStartMs(baseServices)) / 60_000 / timeStep) * 2
    : baseTopOffsetRem;

  const client = clients.find((c) => c.id === fiche.client_id) ?? null;

  const firstService = operatorServices[0];
  const lastService = operatorServices[operatorServices.length - 1];

  const accentColor = useMemo(() => {
    if (colorByClient && client) return colorForClient(client);
    if (!firstService) return DEFAULT_CATEGORY_COLOR;
    const svc = services.find((s) => s.id === firstService.service_id);
    const cat = svc ? categories.find((c) => c.id === svc.category_id) : null;
    return cat?.color ?? DEFAULT_CATEGORY_COLOR;
  }, [colorByClient, client, firstService, services, categories]);

  /** A service being moved elsewhere leaves its place empty (the ghost draws it at the target). */
  function hiddenWhileMoved(serviceId: string): string {
    return isMoving && dragKind === 'move-service' && dragServiceIds.includes(serviceId) ? 'opacity-0' : '';
  }

  /** Threshold-gated drag activator. Falls back to onSelectFiche on plain click. */
  function makeMoveStarter(kind: 'move-block' | 'move-service', getServices: () => FicheService[]) {
    return (e: React.PointerEvent) => {
      e.stopPropagation();
      e.preventDefault();
      const start = { x: e.clientX, y: e.clientY };
      // Anchor offset to the SEGMENT root that owns this pointer-down — the segment
      // being moved (or, for block drag, the first segment of the run, which equals
      // the block top since the top resize handle is absolutely positioned).
      const target = e.currentTarget as HTMLElement;
      const segmentRoot = (target.closest('[data-segment-root]') as HTMLElement | null) ?? target;
      const anchorTop = segmentRoot.getBoundingClientRect().top;
      const grabOffsetY = e.clientY - anchorTop;
      let started = false;
      const onMove = (ev: PointerEvent) => {
        const dist = Math.hypot(ev.clientX - start.x, ev.clientY - start.y);
        if (!started && dist >= DRAG_THRESHOLD) {
          started = true;
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
          beginMove({
            kind,
            ficheId: fiche.id,
            services: getServices(),
            pointer: { clientX: ev.clientX, clientY: ev.clientY },
            grabOffsetY,
          });
        }
      };
      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        if (!started) onSelectFiche();
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    };
  }

  function startResize(
    kind: 'resize-top' | 'resize-bottom' | 'resize-seam-up' | 'resize-seam-down',
    service: FicheService,
  ) {
    return (e: React.PointerEvent) => {
      e.stopPropagation();
      e.preventDefault();
      beginResize({
        kind,
        ficheId: fiche.id,
        service,
        pointer: { clientX: e.clientX, clientY: e.clientY },
      });
    };
  }

  /** A segment's colour: the client's, or its service category's. */
  function segmentColor(fs: FicheService): string {
    if (colorByClient) return accentColor;
    const service = services.find((s) => s.id === fs.service_id);
    const category = service ? categories.find((c) => c.id === service.category_id) : null;
    return category?.color ?? DEFAULT_CATEGORY_COLOR;
  }

  if (!firstService || !lastService) return null;

  const headerLabel = client?.getFullName() ?? 'Cliente';
  // In a narrow block (week view, many operators) the surname shrinks to its
  // initial, so the first name is never the part that gets cut.
  const shortLabel = client
    ? client.lastName ? `${client.firstName} ${client.lastName.charAt(0)}.` : client.firstName
    : 'Cliente';
  // Edge: a 1px inset ring in the block's own colour, dragging or not. A block
  // stacked over an earlier one also gets a 2px gap in the panel colour around
  // it, so the two read as separate cards where they overlap.
  const blockEdge = placement.stacked
    ? `inset 0 0 0 1px ${tint(accentColor, 28)}, 0 0 0 2px var(--lume-panel)`
    : `inset 0 0 0 1px ${tint(accentColor, 28)}`;
  const isCompleted = fiche.status === FicheStatus.COMPLETED;
  const awaitsApproval = fiche.status === FicheStatus.PENDING_APPROVAL;

  return (
    // Outer box: placement, hover group and the resize tabs, which sit half
    // outside the block. The inner box clips the segments to the rounded corners.
    // The hovered block rises above its neighbours so its tabs are not covered
    // by a block that starts where it ends.
    <div
      data-cal-block
      onPointerLeave={() => setHoveredEdge(null)}
      className={`group/block absolute z-raised ${preview ? 'pointer-events-none' : 'hover:z-content-floating'} ${
        isPast ? 'opacity-70' : ''
      } ${isMoving ? 'pointer-events-none' : ''} ${isMoving && dragKind === 'move-block' ? 'opacity-0' : ''}`}
      style={{
        // The block sits inside a slot, below the slot's 1px top line: lift it 1px
        // so its top edge and segment seams land on the row lines.
        top: `calc(${topOffsetRem}rem - 1px)`,
        ...laneStyle(placement),
        height: `calc(${(totalMinutes / timeStep) * 2}rem + 1px)`,
      }}
    >
      <div
        className="@container h-full flex flex-col rounded-md overflow-hidden bg-[var(--lume-panel)]"
        style={{ boxShadow: blockEdge }}
      >

      {/* Service segments — segment heights sum to totalMinutes, so the block
          aligns precisely with the time grid. The first segment hosts a small
          header strip (block-drag) above its body (single-service drag). */}
      {operatorServices.map((fs, index) => {
        const service = services.find((s) => s.id === fs.service_id);
        const category = service ? categories.find((c) => c.id === service.category_id) : null;
        const color = colorByClient ? accentColor : (category?.color ?? DEFAULT_CATEGORY_COLOR);
        const blockHeightRem = (fs.duration / timeStep) * 2;
        const startTime = format(new Date(fs.start_time), 'HH:mm');
        const endTime = format(new Date(fs.end_time), 'HH:mm');
        const isSeam = index < operatorServices.length - 1;
        const isFirst = index === 0;
        // Too short for the name line and a service line below it (a 15-minute
        // appointment): one line only, the name and the start time.
        const compact = isFirst && blockHeightRem < 3;

        const headerStarter = isBlockDragEligible
          ? makeMoveStarter('move-block', () => operatorServices)
          : makeMoveStarter('move-service', () => [fs]);
        const bodyStarter = makeMoveStarter('move-service', () => [fs]);

        return (
          <div
            key={fs.id}
            data-segment-root
            onPointerEnter={(e) => trackEdge(fs.id, e)}
            onPointerMove={(e) => trackEdge(fs.id, e)}
            // The last segment grows to take the block's extra 1px (see the block's top).
            className={`relative shrink-0 select-none flex flex-col ${isSeam ? '' : 'grow'} ${hiddenWhileMoved(fs.id)}`}
            style={{
              height: `${blockHeightRem}rem`,
              backgroundColor: tint(color, 16),
              borderTop: index > 0 ? `1px solid ${tint(color, 30)}` : undefined,
            }}
          >
            {isFirst && (
                <div
                  role="button"
                  tabIndex={0}
                  onPointerDown={headerStarter}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectFiche();
                    }
                  }}
                  className="group/seg shrink-0 flex items-center gap-1.5 px-2 pt-1 min-w-0 cursor-grab active:cursor-grabbing rounded-t-md focus-visible:outline-none focus-visible:shadow-[inset_0_0_0_2px_var(--lume-ring-focus)]"
                >
                  {client && (
                    <ClientColorDot
                      clientId={client.id}
                      color={client.color}
                      onChange={async (next) => {
                        try {
                          await updateClient(client.id, { color: next });
                        } catch {
                          messagePopup.getState().error('Impossibile aggiornare il colore');
                        }
                      }}
                    />
                  )}
                  {/* Client name: the strongest line of the block. It takes the free
                      width, so the status icons and the grip sit on the right. */}
                  <p className="flex-1 text-sm font-semibold tracking-tight text-[var(--lume-text)] truncate leading-tight min-w-0">
                    <span className="@max-[14rem]:hidden">{headerLabel}</span>
                    <span className="hidden @max-[14rem]:inline">{shortLabel}</span>
                    {compact && (
                      <span className="ml-1.5 tabular-nums text-xs font-normal tracking-normal text-[var(--lume-text-secondary)]">
                        {startTime}
                      </span>
                    )}
                  </p>
                  {isCompleted && (
                    <Tooltip label="Conclusa" side="top">
                      <span className="inline-flex shrink-0 text-success-strong">
                        <Check className="size-3" strokeWidth={2.5} aria-label="Conclusa" />
                      </span>
                    </Tooltip>
                  )}
                  {awaitsApproval && (
                    <Tooltip label="Da approvare" side="top">
                      <span className="inline-flex shrink-0 items-center justify-center size-3 text-warning-strong">
                        <span className="size-1.5 rounded-full bg-current" />
                        <span className="sr-only">Da approvare</span>
                      </span>
                    </Tooltip>
                  )}
                  {!isCompleted && <ReminderIcon fiche={fiche} />}
                  {fiche.booking_source === 'online' && (
                    <Tooltip label="Prenotazione online" side="top">
                      <span className="inline-flex shrink-0 text-[var(--lume-text-secondary)]">
                        <Globe className="size-3" aria-label="Prenotazione online" />
                      </span>
                    </Tooltip>
                  )}
                  {client && (
                    <ClientSchedaIcon
                      client={client}
                      onOpen={() => router.push(`/admin/clienti/${client.id}#scheda`)}
                    />
                  )}
                  {/* Drag handle on the right, kept in place (faded) so nothing shifts on
                      hover. Always drawn: the header drags the whole block, or this
                      operator's part of it, so every block has one and the icons
                      before it line up from block to block. */}
                  <GripVertical className="size-3.5 text-[var(--lume-text-muted)] shrink-0 opacity-0 group-hover/seg:opacity-100 transition-opacity duration-[var(--duration-base)] ease-[var(--ease-out)] motion-reduce:transition-none" />
                </div>
            )}
              {!compact && (
              <div
                role="button"
                tabIndex={0}
                onPointerDown={bodyStarter}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectFiche();
                  }
                }}
                className="group/body flex-1 min-h-0 overflow-hidden px-2 py-1 flex items-start cursor-grab active:cursor-grabbing focus-visible:outline-none focus-visible:shadow-[inset_0_0_0_2px_var(--lume-ring-focus)]"
              >
                <div className="flex-1 min-w-0 flex flex-col gap-0.5">
                  <p className="text-compact text-[var(--lume-text)] truncate leading-tight">
                    {service?.name ?? 'Servizio'}
                  </p>
                  {/* Time on its own line when the segment has room for it. */}
                  {blockHeightRem - (isFirst ? 1.5 : 0) >= 2.75 && (
                    <p className="tabular-nums text-xs leading-tight text-[var(--lume-text-secondary)] truncate">
                      {startTime}–{endTime}
                    </p>
                  )}
                </div>
                <GripVertical className="size-3.5 ml-1.5 text-[var(--lume-text-muted)] shrink-0 opacity-0 group-hover/body:opacity-100 transition-opacity duration-[var(--duration-base)] ease-[var(--ease-out)] motion-reduce:transition-none" />
              </div>
              )}

          </div>
        );
      })}

      {/* Cascade-mode badge */}
      {isThisFicheDragging && useCalendarDragStore.getState().cascade && (
        <div className="absolute top-1 right-1 z-content-floating text-2xs font-medium px-1.5 py-0.5 rounded-sm bg-[var(--lume-accent)] text-[var(--lume-text-on-accent)]">
          Sposta successivi
        </div>
      )}
      </div>

      {/* Resize tabs: the hovered service's start (top edge) or end (bottom
          edge), whichever the pointer is nearer. They live here, outside the clipping box, placed on the
          service's edges. On a seam the bottom tab sits 1px lower so its base
          covers the divider line, which is the top line of the next service. */}
      {!preview && operatorServices.map((fs, index) => {
        const isFirst = index === 0;
        const isLast = index === operatorServices.length - 1;
        const startRem = operatorServices
          .slice(0, index)
          .reduce((sum, prev) => sum + (prev.duration / timeStep) * 2, 0);
        const endRem = startRem + (fs.duration / timeStep) * 2;
        const color = segmentColor(fs);
        const next = isLast ? null : operatorServices[index + 1];
        const hovered = hoveredEdge?.id === fs.id ? hoveredEdge.edge : null;
        return (
          <Fragment key={fs.id}>
            <ResizeTab
              edge="top"
              label={isFirst ? 'Sposta inizio' : 'Sposta inizio del servizio'}
              open={hovered === 'top'}
              fill={tint(color, 16)}
              // The block outline, or the divider line this service draws on its top.
              stroke={isFirst ? tint(accentColor, 28) : tint(color, 30)}
              position={{ top: `calc(${startRem}rem - 10px)` }}
              onPointerDown={startResize(isFirst ? 'resize-top' : 'resize-seam-down', fs)}
            />
            <ResizeTab
              edge="bottom"
              label={isLast ? 'Sposta fine' : 'Sposta fine del servizio'}
              open={hovered === 'bottom'}
              fill={tint(color, 16)}
              stroke={next ? tint(segmentColor(next), 30) : tint(accentColor, 28)}
              position={isLast ? { bottom: '-10px' } : { top: `${endRem}rem` }}
              onPointerDown={startResize(isLast ? 'resize-bottom' : 'resize-seam-up', fs)}
            />
          </Fragment>
        );
      })}
    </div>
  );
}

// Tab outline in a 36x14 box: a trapezoid 10px tall above the edge (y = 10),
// wide at the base and narrow on top, with rounded top corners and a base that
// curves into the edge. The fill runs 4px past the edge, covering the outline or
// divider line there so tab and block read as one shape, with room to spare
// when the spring overshoots. Closed, every point sits at the middle of the
// edge; both versions use the same commands so the shape can morph between them.
const TAB_FILL_OPEN = 'M0 10Q3 10 4 8.5L8.5 1.5Q9.5 0 11.5 0H24.5Q26.5 0 27.5 1.5L32 8.5Q33 10 36 10V14H0Z';
const TAB_FILL_CLOSED = 'M18 10Q18 10 18 10L18 10Q18 10 18 10H18Q18 10 18 10L18 10Q18 10 18 10V10H18Z';
const TAB_STROKE_OPEN = 'M0 10.5Q3.3 10.5 4.4 8.8L8.9 1.8Q9.8 0.5 11.5 0.5H24.5Q26.2 0.5 27.1 1.8L31.6 8.8Q32.7 10.5 36 10.5';
const TAB_STROKE_CLOSED = 'M18 10.5Q18 10.5 18 10.5L18 10.5Q18 10.5 18 10.5H18Q18 10.5 18 10.5L18 10.5Q18 10.5 18 10.5';
/** The grip's six dots, centred in the 10px bump. */
const TAB_DOTS = [14.5, 18, 21.5].flatMap((cx) => [3.5, 6.5].map((cy) => ({ cx, cy })));

/**
 * A grip tab that inflates out of a service's edge while that edge is the
 * nearest to the pointer. Drawn in the service's own fill and the line it sits
 * on, its outline morphs from a point on the edge to the full tab on a lively
 * spring, and the grip dots grow in with it. It folds back without overshoot.
 * The button is the 36x11 bump plus 1px of edge; `position` places its top
 * 10px above a top edge, or 1px above a bottom edge.
 */
function ResizeTab({
  edge,
  label,
  open,
  fill,
  stroke,
  position,
  onPointerDown,
}: {
  edge: 'top' | 'bottom';
  label: string;
  open: boolean;
  /** The tint of the service the tab grows from (laid over the panel colour). */
  fill: string;
  /** The colour of the line the tab sits on. */
  stroke: string;
  position: { top: string } | { bottom: string };
  onPointerDown: (e: React.PointerEvent) => void;
}) {
  const isTop = edge === 'top';
  const reduceMotion = useReducedMotion();
  // Out on the spring; back in on a plain ease-out. A spring closing would
  // overshoot past flat and turn the tab into a notch cut into the block.
  const transition = reduceMotion
    ? { duration: 0 }
    : open
      ? SPRING_POP
      : { duration: DURATION.base, ease: EASE_OUT };
  const fillD = open ? TAB_FILL_OPEN : TAB_FILL_CLOSED;
  const strokeD = open ? TAB_STROKE_OPEN : TAB_STROKE_CLOSED;
  return (
    <button
      type="button"
      aria-label={label}
      onPointerDown={onPointerDown}
      // ds-ignore: calendar resize tab, a 36x11 grip grown from a service edge and dragged with the pointer, not a control-sized button
      className="group/tab absolute left-1/2 -translate-x-1/2 z-content-floating w-9 h-[11px] focus-visible:outline-none"
      // Inline: the global `button { cursor: pointer }` must never win here.
      style={{ ...position, cursor: 'grabbing' }}
    >
      {/* 14px tall: the 10px bump plus 4px past the edge (below a top edge,
          above a bottom one, where the drawing is flipped). */}
      <svg
        viewBox="0 0 36 14"
        aria-hidden
        className={`absolute inset-x-0 h-[14px] w-full overflow-visible pointer-events-none text-[var(--lume-text-muted)] group-hover/tab:text-[var(--lume-text)] transition-colors duration-[var(--duration-fast)] ${
          isTop ? 'top-0' : '-top-[3px] -scale-y-100'
        }`}
      >
        <motion.path initial={false} animate={{ d: fillD }} transition={transition} fill="var(--lume-panel)" />
        <motion.path initial={false} animate={{ d: fillD }} transition={transition} fill={fill} />
        <motion.path
          initial={false}
          animate={{ d: strokeD }}
          transition={transition}
          fill="none"
          stroke={stroke}
          strokeWidth={1}
        />
        <motion.g
          initial={false}
          animate={{ opacity: open ? 1 : 0, scale: open ? 1 : 0.3 }}
          transition={transition}
          style={{ transformBox: 'view-box', transformOrigin: '18px 10px' }}
          fill="currentColor"
        >
          {TAB_DOTS.map(({ cx, cy }) => (
            <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={1} />
          ))}
        </motion.g>
      </svg>
    </button>
  );
}

/** Mounted while the card is open, so the calendar reads nothing until then. */
function LastTreatmentCard({ client }: { client: NonNullable<ReturnType<Fiche['getClient']>> }) {
  const last = useLastTreatment(client.id);

  return (
    <div className="text-xs space-y-1.5">
      {last ? (
        <>
          <p className="font-medium text-[var(--lume-text)]">
            Ultimo trattamento · {format(new Date(last.datetime), 'd MMM yyyy', { locale: itLocale })}
          </p>
          <div className="grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5">
            <span className="text-[var(--lume-text-secondary)]">Miscela</span>
            <span className="text-[var(--lume-text)]">{last.miscela?.trim() || '—'}</span>
            <span className="text-[var(--lume-text-secondary)]">Tecnica</span>
            <span className="text-[var(--lume-text)]">{last.tecnica?.trim() || '—'}</span>
          </div>
          {last.note?.trim() && (
            <p className="text-[var(--lume-text-secondary)] pt-1 border-t border-line whitespace-pre-wrap">
              {last.note}
            </p>
          )}
        </>
      ) : (
        <p className="text-[var(--lume-text-secondary)]">
          {last === undefined ? 'Caricamento…' : 'Nessun trattamento registrato'}
        </p>
      )}
      <p className="text-2xs text-[var(--lume-text-muted)] pt-1 border-t border-line">
        Clicca sull’icona per aprire la scheda di {client.getFullName()}
      </p>
    </div>
  );
}

function ClientSchedaIcon({ client, onOpen }: { client: NonNullable<ReturnType<Fiche['getClient']>>; onOpen: () => void }) {
  return (
    <HoverPopover
      onTriggerClick={onOpen}
      triggerClassName="shrink-0 inline-flex items-center cursor-pointer text-[var(--lume-text-muted)] hover:text-[var(--lume-text)] transition-colors"
      trigger={
        <>
          <Info className="size-3.5" aria-hidden />
          <span className="sr-only">Apri la scheda cliente</span>
        </>
      }
      content={<LastTreatmentCard client={client} />}
    />
  );
}

/** Reminder state on an open appointment: confirmed by the client, sent, or failed. */
function ReminderIcon({ fiche }: { fiche: Fiche }) {
  if (fiche.client_confirmed_at) {
    return (
      <Tooltip label="Confermato dal cliente" side="top">
        <span className="inline-flex shrink-0 text-success-strong">
          <CheckCheck className="size-3" strokeWidth={2.5} aria-label="Confermato dal cliente" />
        </span>
      </Tooltip>
    );
  }
  if (fiche.reminder_status === 'failed') {
    return (
      <Tooltip label="Promemoria non inviato" side="top">
        <span className="inline-flex shrink-0 text-warning-strong">
          <BellOff className="size-3" aria-label="Promemoria non inviato" />
        </span>
      </Tooltip>
    );
  }
  if (fiche.reminder_channel === 'whatsapp' || fiche.reminder_channel === 'email') {
    const via = fiche.reminder_channel === 'whatsapp' ? 'su WhatsApp' : 'per email';
    const label = fiche.reminder_status === 'read' ? `Promemoria letto (${via})` : `Promemoria inviato ${via}`;
    return (
      <Tooltip label={label} side="top">
        <span className="inline-flex shrink-0 text-[var(--lume-text-secondary)]">
          <Bell className="size-3" aria-label={label} />
        </span>
      </Tooltip>
    );
  }
  return null;
}
