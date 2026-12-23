/**
 * Dates written by the server (emails, notifications). The server runs in UTC,
 * so formatting without a time zone shows every appointment one or two hours
 * early. Salons are in Italy: always format in Europe/Rome.
 */
const TZ = 'Europe/Rome';

/** "14:30" */
export function romeTime(date: Date): string {
  return date.toLocaleTimeString('it-IT', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });
}

/** "18 maggio 2027" */
export function romeDate(date: Date): string {
  return date.toLocaleDateString('it-IT', { timeZone: TZ, day: 'numeric', month: 'long', year: 'numeric' });
}

/** "martedì 18 maggio · 14:30", or "martedì 18 maggio 2027 · 14:30" with the year. */
export function romeDateTime(date: Date, { year = false }: { year?: boolean } = {}): string {
  const day = date.toLocaleDateString('it-IT', {
    timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long', ...(year ? { year: 'numeric' as const } : {}),
  });
  return `${day} · ${romeTime(date)}`;
}
