import 'server-only';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { WHATSAPP_REMINDER_TEMPLATE } from './config';

/**
 * WhatsApp Cloud API (Meta), called directly: no intermediary.
 *
 * Env:
 *   WHATSAPP_ACCESS_TOKEN     system-user token of Lume's Meta app
 *   WHATSAPP_PHONE_NUMBER_ID  id of Lume's registered number
 *   WHATSAPP_APP_SECRET       app secret, to verify webhook signatures
 *   WHATSAPP_VERIFY_TOKEN     any string, repeated in the Meta webhook setup
 *   WHATSAPP_GRAPH_VERSION    optional, default v26.0
 *   WHATSAPP_DRY_RUN=true     log instead of sending (local and staging)
 */

export interface ReminderMessage {
  /** "393331234567" */
  to: string;
  ficheId: string;
  salonName: string;
  /** "domani, martedì 22 dicembre" */
  dayLabel: string;
  /** "10:30" */
  timeLabel: string;
  serviceName: string;
  salonPhone: string;
  /** Suffix of the "Disdici" URL button: the fiche's reminder token. */
  cancelToken: string;
}

export type SendResult = { ok: true; messageId: string } | { ok: false; error: string };

export function isWhatsAppConfigured(): boolean {
  return process.env.WHATSAPP_DRY_RUN === 'true'
    || (!!process.env.WHATSAPP_ACCESS_TOKEN && !!process.env.WHATSAPP_PHONE_NUMBER_ID);
}

/**
 * Sends the approved reminder template. Body variables, in order:
 * {{1}} salon, {{2}} day, {{3}} time, {{4}} service, {{5}} salon phone.
 * Buttons: 0 quick reply "Confermo", 1 URL "Disdici" ending in {{1}} = token.
 */
export async function sendReminderTemplate(m: ReminderMessage): Promise<SendResult> {
  if (process.env.WHATSAPP_DRY_RUN === 'true') {
    console.log('[whatsapp:dry-run] reminder →', m.to, m);
    return { ok: true, messageId: `dryrun.${m.ficheId}.${Date.now()}` };
  }
  const token = process.env.WHATSAPP_ACCESS_TOKEN;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  if (!token || !phoneNumberId) return { ok: false, error: 'WhatsApp non configurato' };

  const version = process.env.WHATSAPP_GRAPH_VERSION || 'v26.0';
  const text = (value: string) => ({ type: 'text', text: value.slice(0, 200) || '-' });
  try {
    const res = await fetch(`https://graph.facebook.com/${version}/${phoneNumberId}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: m.to,
        type: 'template',
        // Echoed back on every status webhook for this message.
        biz_opaque_callback_data: m.ficheId,
        template: {
          name: WHATSAPP_REMINDER_TEMPLATE.name,
          language: { code: WHATSAPP_REMINDER_TEMPLATE.language },
          components: [
            {
              type: 'body',
              parameters: [m.salonName, m.dayLabel, m.timeLabel, m.serviceName, m.salonPhone].map(text),
            },
            { type: 'button', sub_type: 'quick_reply', index: '0', parameters: [{ type: 'payload', payload: 'confirm' }] },
            { type: 'button', sub_type: 'url', index: '1', parameters: [{ type: 'text', text: m.cancelToken }] },
          ],
        },
      }),
    });
    const data = await res.json().catch(() => ({}));
    const id = data?.messages?.[0]?.id;
    if (!res.ok || typeof id !== 'string') {
      return { ok: false, error: data?.error?.message ?? `HTTP ${res.status}` };
    }
    return { ok: true, messageId: id };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Errore di rete' };
  }
}

/** Checks Meta's X-Hub-Signature-256 header against the raw request body. */
export function isValidWebhookSignature(rawBody: string, header: string | null): boolean {
  const secret = process.env.WHATSAPP_APP_SECRET;
  if (!secret || !header?.startsWith('sha256=')) return false;
  const expected = Buffer.from(createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex'));
  const given = Buffer.from(header.slice('sha256='.length));
  return expected.length === given.length && timingSafeEqual(expected, given);
}
