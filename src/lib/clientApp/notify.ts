import 'server-only';
import { format } from 'date-fns';
import { it } from 'date-fns/locale';
import { createAdminClient } from '@/lib/supabase/admin';

/** "Giulia Bianchi · martedì 18 maggio · 14:30", the body staff notifications use. */
export function bookingBody(first: string | null, last: string | null, startIso: string): string {
  const start = new Date(startIso);
  const when = `${format(start, 'EEEE d MMMM', { locale: it })} · ${format(start, 'HH:mm')}`;
  return `${[first, last].filter(Boolean).join(' ') || 'Cliente'} · ${when}`;
}

/** The operator's auth user, so the bell reaches them. Service role for one column. */
export async function operatorUserId(operatorId: string | null): Promise<string | null> {
  if (!operatorId) return null;
  const { data } = await createAdminClient()
    .from('operators')
    .select('user_id')
    .eq('id', operatorId)
    .maybeSingle();
  return data?.user_id ?? null;
}

/** Maps the keywords raised by client_app_* functions to (status, Italian copy). */
export function mapAppRpcError(message: string): { status: number; error: string } {
  switch (message) {
    case 'not_a_client':
      return { status: 403, error: 'Non risulti tra i clienti di questo salone.' };
    case 'booking_not_enabled':
      return { status: 409, error: 'Il salone non accetta prenotazioni dall’app in questo momento.' };
    case 'client_not_whitelisted':
      return { status: 403, error: 'Per prenotare dall’app chiedi al salone di abilitarti.' };
    case 'service_not_bookable':
      return { status: 409, error: 'Questo servizio non si può più prenotare dall’app.' };
    case 'slot_unavailable':
      return { status: 409, error: 'Questo orario è appena stato preso. Scegline un altro.' };
    case 'booking_not_found':
      return { status: 404, error: 'Appuntamento non trovato.' };
    case 'already_cancelled':
      return { status: 409, error: 'Questo appuntamento è già annullato.' };
    case 'not_cancellable':
      return { status: 409, error: 'Questo appuntamento non si può più annullare.' };
    case 'cancel_window_passed':
      return { status: 409, error: 'È troppo tardi per annullare dall’app. Chiama il salone.' };
    default:
      return { status: 500, error: 'Qualcosa non ha funzionato. Riprova.' };
  }
}
