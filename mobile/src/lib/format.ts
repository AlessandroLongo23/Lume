import { format, isToday, isTomorrow, differenceInCalendarDays } from 'date-fns';
import { it } from 'date-fns/locale';
import type { AppointmentStatus, OperatingHours } from './api';

const eur = new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' });

/** 1.234,56 € (whole euros drop the cents: 25 €). */
export function money(value: number | null | undefined): string {
  if (value === null || value === undefined) return '';
  return Number.isInteger(value) ? `${value.toLocaleString('it-IT')} €` : eur.format(value);
}

/** "+39" + "3330000001" → "+39 333 000 0001" (Italian mobile grouping 3-3-4; other numbers in groups of three). */
export function phone(prefix: string | null | undefined, number: string | null | undefined): string {
  const d = (number ?? '').replace(/\D/g, '');
  if (!d) return '';
  const grouped = d.length === 10 ? `${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}` : d.replace(/(\d{3})(?=\d)/g, '$1 ');
  return [prefix, grouped].filter(Boolean).join(' ');
}

export const time = (iso: string) => format(new Date(iso), 'HH:mm');
export const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "Oggi", "Domani", "Giovedì 19 novembre". */
export function dayLabel(iso: string | Date): string {
  const d = new Date(iso);
  if (isToday(d)) return 'Oggi';
  if (isTomorrow(d)) return 'Domani';
  return capitalize(format(d, 'EEEE d MMMM', { locale: it }));
}

/** "tra 3 giorni", "tra 2 settimane". */
export function relativeDays(iso: string): string | null {
  const days = differenceInCalendarDays(new Date(iso), new Date());
  if (days <= 1) return null;
  if (days < 14) return `tra ${days} giorni`;
  return `tra ${Math.round(days / 7)} settimane`;
}

export const monthLabel = (iso: string) => capitalize(format(new Date(iso), 'MMMM yyyy', { locale: it }));
export const shortDate = (iso: string) => format(new Date(iso), 'd MMM', { locale: it });

export function duration(minutes: number | null | undefined): string {
  if (!minutes) return '';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) return `${m} min`;
  return m ? `${h} h ${m} min` : `${h} h`;
}

export const STATUS: Record<AppointmentStatus, { label: string; tone: 'success' | 'warning' | 'neutral' | 'danger' }> = {
  created: { label: 'Confermato', tone: 'success' },
  pending: { label: 'Confermato', tone: 'success' },
  pending_approval: { label: 'In attesa di conferma', tone: 'warning' },
  completed: { label: 'Completato', tone: 'neutral' },
  cancelled: { label: 'Annullato', tone: 'danger' },
};

/** "Aperto fino alle 19:00", "Chiuso oggi", "Apre alle 16:00". */
export function openingLine(hours: OperatingHours | null, now = new Date()): string | null {
  if (!Array.isArray(hours)) return null;
  const today = hours.find((h) => h.day === now.getDay());
  if (!today || !today.isOpen || !today.shifts?.length) return 'Chiuso oggi';
  const hm = format(now, 'HH:mm');
  const current = today.shifts.find((s) => s.start <= hm && hm < s.end);
  if (current) return `Aperto fino alle ${current.end}`;
  const next = today.shifts.find((s) => s.start > hm);
  return next ? `Apre alle ${next.start}` : 'Chiuso per oggi';
}

/** "Lun–Ven 09:00–13:00, 16:00–20:00" style rows, one per weekday starting Monday. */
export function weekHours(hours: OperatingHours | null): { day: string; text: string }[] {
  if (!Array.isArray(hours)) return [];
  const names = ['Domenica', 'Lunedì', 'Martedì', 'Mercoledì', 'Giovedì', 'Venerdì', 'Sabato'];
  return [1, 2, 3, 4, 5, 6, 0].map((d) => {
    const h = hours.find((x) => x.day === d);
    const text = h?.isOpen && h.shifts?.length ? h.shifts.map((s) => `${s.start}–${s.end}`).join(', ') : 'Chiuso';
    return { day: names[d], text };
  });
}
