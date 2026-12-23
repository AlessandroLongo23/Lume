/**
 * WhatsApp reminders switch. Shared by client and server; holds no secrets.
 *
 * Off until Lume's Meta account, number and approved template exist (see
 * docs/plans/whatsapp-reminders.md). While off, the cron sends every reminder
 * by email, settings hide the WhatsApp option and packs are not on sale.
 */
export const WHATSAPP_REMINDERS_LIVE = false;

/** Name and language of the reminder template approved by Meta. */
export const WHATSAPP_REMINDER_TEMPLATE = { name: 'promemoria_appuntamento', language: 'it' } as const;
