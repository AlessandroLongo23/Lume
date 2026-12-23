import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { isValidWebhookSignature } from '@/lib/whatsapp/meta';

// Meta WhatsApp webhook (Cloud API). Configure in the Meta app:
//   callback URL  https://<domain>/api/whatsapp/webhook
//   verify token  WHATSAPP_VERIFY_TOKEN
//   fields        messages
//
// - statuses: sent / delivered / read / failed for each reminder, matched by
//   the wamid stored in fiches.reminder_message_id.
// - button replies: "Confermo" sets fiches.client_confirmed_at. The reply's
//   context.id is the wamid of the reminder that was tapped. "Disdici" is a
//   URL button: it opens the cancel page and never reaches this webhook.
//
// Meta redelivers on any non-200, so every update here is idempotent.
export const dynamic = 'force-dynamic';

/** GET handshake when the webhook is registered. */
export function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams;
  const expected = process.env.WHATSAPP_VERIFY_TOKEN;
  if (expected && q.get('hub.mode') === 'subscribe' && q.get('hub.verify_token') === expected) {
    return new Response(q.get('hub.challenge') ?? '', { status: 200 });
  }
  return new Response('Forbidden', { status: 403 });
}

const STATUS_RANK: Record<string, number> = { sent: 1, delivered: 2, read: 3, failed: 4 };

interface StatusUpdate {
  id?: string;
  status?: string;
  errors?: { title?: string; message?: string }[];
}
interface InboundMessage {
  type?: string;
  context?: { id?: string };
  button?: { payload?: string; text?: string };
}

export async function POST(request: NextRequest) {
  const raw = await request.text();
  if (!isValidWebhookSignature(raw, request.headers.get('x-hub-signature-256'))) {
    return new Response('Invalid signature', { status: 401 });
  }

  let payload: { entry?: { changes?: { value?: { statuses?: StatusUpdate[]; messages?: InboundMessage[] } }[] }[] };
  try {
    payload = JSON.parse(raw);
  } catch {
    // Signed but unreadable: acknowledge so Meta does not retry forever.
    return NextResponse.json({ ok: true });
  }

  const admin = createAdminClient();
  const values = (payload.entry ?? []).flatMap((e) => e.changes ?? []).map((c) => c.value ?? {});

  for (const value of values) {
    for (const s of value.statuses ?? []) {
      if (!s.id || !s.status || !(s.status in STATUS_RANK)) continue;
      const { data: fiche } = await admin
        .from('fiches')
        .select('id, reminder_status')
        .eq('reminder_message_id', s.id)
        .maybeSingle();
      if (!fiche) continue;
      // Statuses can arrive out of order; never move back (read -> delivered).
      if ((STATUS_RANK[fiche.reminder_status ?? ''] ?? 0) >= STATUS_RANK[s.status]) continue;
      await admin
        .from('fiches')
        .update({
          reminder_status: s.status,
          reminder_error: s.status === 'failed' ? (s.errors?.[0]?.message ?? s.errors?.[0]?.title ?? 'Invio non riuscito') : null,
        })
        .eq('id', fiche.id);
    }

    for (const m of value.messages ?? []) {
      const isConfirm = m.type === 'button' && (m.button?.payload === 'confirm' || m.button?.text === 'Confermo');
      if (!isConfirm || !m.context?.id) continue;
      await admin
        .from('fiches')
        .update({ client_confirmed_at: new Date().toISOString() })
        .eq('reminder_message_id', m.context.id)
        .is('client_confirmed_at', null);
    }
  }

  return NextResponse.json({ ok: true });
}
