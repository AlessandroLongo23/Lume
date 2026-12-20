import { NextResponse } from 'next/server';
import { createClientFromBearer } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { emitBookingCreated, emitBookingRequested } from '@/lib/notifications/emit';
import { bookingBody, mapAppRpcError, operatorUserId } from '@/lib/clientApp/notify';

/**
 * POST /api/app/bookings   (client app, Authorization: Bearer)
 * { client_id, service_id, operator_id, start_at, note? }
 *
 * Books through client_app_book as the signed-in client (RLS + auth.uid()
 * apply, so the activity-log trigger records it), then rings the staff bell
 * the same way a web booking does.
 */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request: Request) {
  const auth = await createClientFromBearer(request);
  if (!auth) return NextResponse.json({ error: 'Accedi di nuovo.' }, { status: 401 });

  let b: Record<string, unknown> = {};
  try {
    b = (await request.json()) as Record<string, unknown>;
  } catch {
    // validated below
  }
  const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const clientId = str(b.client_id);
  const serviceId = str(b.service_id);
  const operatorId = str(b.operator_id);
  const startAt = str(b.start_at);
  const note = str(b.note).slice(0, 500);

  if (![clientId, serviceId, operatorId].every((v) => UUID_RE.test(v)) || Number.isNaN(Date.parse(startAt))) {
    return NextResponse.json({ error: 'Richiesta non valida.' }, { status: 400 });
  }

  const { data, error } = await auth.supabase
    .rpc('client_app_book', {
      p_client_id: clientId,
      p_service_id: serviceId,
      p_operator_id: operatorId,
      p_start_at: startAt,
      p_note: note,
    })
    .single();

  if (error || !data) {
    const mapped = mapAppRpcError(error?.message ?? '');
    if (mapped.status === 500) console.error('client_app_book failed:', error);
    return NextResponse.json({ error: mapped.error }, { status: mapped.status });
  }

  try {
    const admin = createAdminClient();
    const [{ data: client }, { data: salon }] = await Promise.all([
      admin.from('clients').select('"firstName", "lastName"').eq('id', clientId).maybeSingle(),
      admin.from('salons').select('booking_config').eq('id', data.salon_id).maybeSingle(),
    ]);
    const ctx = {
      salonId: data.salon_id,
      ficheId: data.fiche_id,
      operatorId,
      operatorUserId: await operatorUserId(operatorId),
      body: bookingBody(client?.firstName ?? null, client?.lastName ?? null, startAt),
    };
    const config = (salon?.booking_config ?? {}) as { approval_scope?: 'chosen_operator' | 'any_staff' };
    if (data.status === 'pending_approval') {
      await emitBookingRequested({ ...ctx, approvalScope: config.approval_scope ?? 'chosen_operator' });
    } else {
      await emitBookingCreated(ctx);
    }
  } catch (err) {
    console.error('app booking notification failed:', err);
  }

  return NextResponse.json({ fiche_id: data.fiche_id, status: data.status });
}
