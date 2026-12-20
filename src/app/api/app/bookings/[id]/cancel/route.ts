import { NextResponse } from 'next/server';
import { createClientFromBearer } from '@/lib/supabase/server';
import { emitBookingCancelled } from '@/lib/notifications/emit';
import { bookingBody, mapAppRpcError, operatorUserId } from '@/lib/clientApp/notify';

/**
 * POST /api/app/bookings/:id/cancel   (client app, Authorization: Bearer)
 *
 * Cancels one of the caller's own appointments within the salon's cancel
 * window (client_app_cancel), then tells the staff.
 */
export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const auth = await createClientFromBearer(request);
  if (!auth) return NextResponse.json({ error: 'Accedi di nuovo.' }, { status: 401 });

  const { data, error } = await auth.supabase.rpc('client_app_cancel', { p_fiche_id: id }).single();
  if (error || !data) {
    const mapped = mapAppRpcError(error?.message ?? '');
    if (mapped.status === 500) console.error('client_app_cancel failed:', error);
    return NextResponse.json({ error: mapped.error }, { status: mapped.status });
  }

  try {
    await emitBookingCancelled({
      salonId: data.salon_id,
      ficheId: data.fiche_id,
      operatorId: data.operator_id,
      operatorUserId: await operatorUserId(data.operator_id),
      body: bookingBody(data.client_first, data.client_last, data.start_at),
    });
  } catch (err) {
    console.error('app cancel notification failed:', err);
  }

  return NextResponse.json({ ok: true });
}
