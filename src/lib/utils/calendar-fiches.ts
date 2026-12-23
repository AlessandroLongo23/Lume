import { startOfDay } from 'date-fns';
import { FicheStatus } from '@/lib/types/ficheStatus';
import type { Fiche } from '@/lib/types/Fiche';
import type { FicheService } from '@/lib/types/FicheService';

/** Whether this service is drawn in that day's column. */
export function isServiceOnDay(service: FicheService, day: Date): boolean {
  return startOfDay(new Date(service.start_time)).getTime() === startOfDay(day).getTime();
}

/**
 * The fiches to draw on each day, keyed by the start of the day (ms). A fiche
 * appears on every day one of its services falls on: a service can be dragged
 * alone to another day, so the fiche's own date is not enough. Cancelled and
 * declined bookings hold no time and are left out.
 */
export function groupFichesByDay(
  fiches: Fiche[],
  services: FicheService[],
  days: Date[],
): Map<number, Fiche[]> {
  const idsByDay = new Map(days.map((day) => [startOfDay(day).getTime(), new Set<string>()]));
  for (const service of services) {
    idsByDay.get(startOfDay(new Date(service.start_time)).getTime())?.add(service.fiche_id);
  }
  const active = fiches.filter((f) => f.status !== FicheStatus.CANCELLED);
  return new Map(
    [...idsByDay].map(([day, ids]) => [day, active.filter((f) => ids.has(f.id))]),
  );
}
