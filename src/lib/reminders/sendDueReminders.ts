import 'server-only';
import { randomBytes } from 'node:crypto';
import type { AdminClient } from '@/lib/supabase/admin';
import type { Json } from '@/lib/supabase/types';
import { isJsonObject } from '@/lib/supabase/json';
import { FicheStatus } from '@/lib/types/ficheStatus';
import { sendBookingEmail } from '@/lib/email/bookingConfirmation';
import { WHATSAPP_REMINDERS_LIVE } from '@/lib/whatsapp/config';
import { isWhatsAppConfigured, sendReminderTemplate } from '@/lib/whatsapp/meta';
import { italianMobileForWhatsApp } from '@/lib/whatsapp/phone';

/**
 * Appointment reminders, run by /api/cron/appointment-reminders every 15 minutes.
 *
 * A salon turns them on in Impostazioni > Notifiche
 * (email_notifications.appointment_reminder = { enabled, hours_before, whatsapp }).
 * For each open appointment starting within `hours_before`:
 *
 *   1. Claim it (reminder_sent_at set where still null), so overlapping runs
 *      never send twice. A claimed fiche is never retried automatically.
 *   2. WhatsApp when the salon wants it, the client opted in, has an Italian
 *      mobile and the salon has a credit left. If the send fails the credit
 *      is refunded and the reminder falls back to email.
 *   3. Otherwise email, when the client has one. Otherwise nothing ('none').
 *
 * Both messages carry a "Disdici" link with the fiche's reminder token, which
 * lets the client cancel up to the start of the appointment.
 */

const TZ = 'Europe/Rome';
/** Never text outside 09:00-21:00 Italian time; the next morning's run sends. */
const SEND_FROM_HOUR = 9;
const SEND_UNTIL_HOUR = 21;
/** No reminder for an appointment starting in less than this. */
const MIN_LEAD_MINUTES = 60;
const BATCH_CAP = 200;

interface ReminderConfig { hoursBefore: number; whatsapp: boolean }

function reminderConfig(emailNotifications: Json | undefined): ReminderConfig | null {
  if (!isJsonObject(emailNotifications)) return null;
  const r = emailNotifications.appointment_reminder;
  if (!isJsonObject(r) || r.enabled !== true) return null;
  const hours = Number(r.hours_before);
  return {
    hoursBefore: Number.isFinite(hours) && hours >= 1 && hours <= 168 ? hours : 24,
    whatsapp: r.whatsapp === true,
  };
}

function appBaseUrl(): string {
  return (process.env.NEXT_PUBLIC_APP_URL || 'https://lume-gestionale.vercel.app').replace(/\/$/, '');
}

/** "2026-12-22" in Italian time. */
const romeDay = (d: Date) => d.toLocaleDateString('sv-SE', { timeZone: TZ });

/** "oggi", "domani", or "martedì 22 dicembre", in Italian time. */
function dayLabel(start: Date, now: Date): string {
  if (romeDay(start) === romeDay(now)) return 'oggi';
  if (romeDay(start) === romeDay(new Date(now.getTime() + 86_400_000))) return 'domani';
  return start.toLocaleDateString('it-IT', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' });
}

/** "10:30" in Italian time. */
const timeLabel = (d: Date) => d.toLocaleTimeString('it-IT', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });

export interface ReminderRunResult {
  skipped?: string;
  claimed: number;
  whatsapp: number;
  email: number;
  none: number;
  failed: number;
}

export async function sendDueReminders(admin: AdminClient, now = new Date()): Promise<ReminderRunResult> {
  const result: ReminderRunResult = { claimed: 0, whatsapp: 0, email: 0, none: 0, failed: 0 };

  const hour = Number(new Intl.DateTimeFormat('it-IT', { hour: 'numeric', hour12: false, timeZone: TZ }).format(now));
  if (hour < SEND_FROM_HOUR || hour >= SEND_UNTIL_HOUR) return { ...result, skipped: 'quiet hours' };

  const { data: salons, error: salonsError } = await admin
    .from('salons')
    .select('id, name, phone, brand_color, logo_url, address, city, cap, province, email_notifications')
    .filter('email_notifications->appointment_reminder->>enabled', 'eq', 'true');
  if (salonsError) throw salonsError;

  const whatsappReady = WHATSAPP_REMINDERS_LIVE && isWhatsAppConfigured();

  for (const salon of salons ?? []) {
    const config = reminderConfig(salon.email_notifications);
    if (!config) continue;

    const from = new Date(now.getTime() + MIN_LEAD_MINUTES * 60_000).toISOString();
    const until = new Date(now.getTime() + config.hoursBefore * 3_600_000).toISOString();
    const { data: due, error: dueError } = await admin
      .from('fiches')
      .select('id')
      .eq('salon_id', salon.id)
      .eq('status', FicheStatus.CREATED)
      .is('reminder_sent_at', null)
      .gt('datetime', from)
      .lte('datetime', until)
      .limit(BATCH_CAP);
    if (dueError) throw dueError;

    for (const { id } of due ?? []) {
      // 1. Claim. Only the run that flips reminder_sent_at from null proceeds.
      const { data: fiche } = await admin
        .from('fiches')
        .update({ reminder_sent_at: now.toISOString(), reminder_token: randomBytes(16).toString('hex') })
        .eq('id', id)
        .is('reminder_sent_at', null)
        .select('id, datetime, client_id, reminder_token')
        .maybeSingle();
      if (!fiche?.reminder_token) continue;
      result.claimed++;

      const [{ data: client }, { data: services }] = await Promise.all([
        admin.from('clients')
          .select('"firstName", email, "phonePrefix", "phoneNumber", whatsapp_opt_in')
          .eq('id', fiche.client_id)
          .maybeSingle(),
        admin.from('fiche_services')
          .select('name, start_time, end_time')
          .eq('fiche_id', fiche.id)
          .order('start_time', { ascending: true }),
      ]);

      const start = new Date(services?.[0]?.start_time ?? fiche.datetime);
      const end = new Date(services?.[services.length - 1]?.end_time ?? start);
      const serviceName = (services ?? []).map((s) => s.name).filter(Boolean).join(', ') || 'il tuo appuntamento';
      const cancelUrl = `${appBaseUrl()}/disdici/${fiche.reminder_token}`;

      let channel: 'whatsapp' | 'email' | 'none' = 'none';
      let messageId: string | null = null;
      let lastError: string | null = null;

      // 2. WhatsApp.
      const to = client?.whatsapp_opt_in ? italianMobileForWhatsApp(client.phonePrefix, client.phoneNumber) : null;
      if (whatsappReady && config.whatsapp && to) {
        const { data: remaining } = await admin.rpc('consume_whatsapp_credit', { p_salon_id: salon.id, p_fiche_id: fiche.id });
        if (remaining === null) {
          lastError = 'Crediti WhatsApp esauriti';
        } else {
          const sent = await sendReminderTemplate({
            to,
            ficheId: fiche.id,
            salonName: salon.name,
            dayLabel: dayLabel(start, now),
            timeLabel: timeLabel(start),
            serviceName,
            salonPhone: salon.phone ?? '',
            cancelToken: fiche.reminder_token,
          });
          if (sent.ok) {
            channel = 'whatsapp';
            messageId = sent.messageId;
          } else {
            lastError = sent.error;
            await admin.rpc('refund_whatsapp_credit', { p_salon_id: salon.id, p_fiche_id: fiche.id });
          }
        }
      }

      // 3. Email.
      if (channel === 'none' && client?.email) {
        try {
          messageId = await sendBookingEmail({
            toEmail: client.email,
            toFirstName: client.firstName ?? '',
            variant: 'reminder',
            salon: {
              name: salon.name,
              brandColor: salon.brand_color,
              logoUrl: salon.logo_url,
              address: salon.address,
              city: salon.city,
              cap: salon.cap,
              province: salon.province,
              phone: salon.phone,
            },
            booking: {
              serviceName,
              startAt: start,
              durationMinutes: Math.max(15, Math.round((end.getTime() - start.getTime()) / 60_000)),
            },
            cancelUrl,
          });
          channel = 'email';
        } catch (e) {
          lastError = e instanceof Error ? e.message : 'Invio email non riuscito';
        }
      }

      const failed = channel === 'none' && lastError !== null;
      await admin
        .from('fiches')
        .update({
          reminder_channel: channel,
          reminder_status: channel === 'none' ? (failed ? 'failed' : null) : 'sent',
          reminder_message_id: messageId,
          reminder_error: lastError,
        })
        .eq('id', fiche.id);

      if (failed) result.failed++;
      else result[channel]++;
    }
  }

  return result;
}
