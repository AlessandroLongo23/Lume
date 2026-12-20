import { NextResponse } from 'next/server';
import { createClientFromBearer } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { logActivity } from '@/lib/gateway/logActivity';

/**
 * DELETE /api/app/account   (client app, Authorization: Bearer)
 *
 * In-app account deletion (required by the App Store and Google Play). Removes
 * the client's login and unlinks it from every salon. The salons keep their
 * client records and visit history, which belong to their accounting; the
 * client can ask a salon to erase those through the GDPR request flow.
 * A login that is also a staff account is only unlinked, never deleted.
 */
export async function DELETE(request: Request) {
  const auth = await createClientFromBearer(request);
  if (!auth) return NextResponse.json({ error: 'Accedi di nuovo.' }, { status: 401 });
  const userId = auth.user.id;
  const admin = createAdminClient();

  const { data: rows } = await admin
    .from('clients')
    .select('id, salon_id, "firstName", "lastName"')
    .eq('user_id', userId);

  const { error: unlinkError } = await admin.from('clients').update({ user_id: null }).eq('user_id', userId);
  if (unlinkError) {
    console.error('app account unlink failed:', unlinkError);
    return NextResponse.json({ error: 'Non è stato possibile eliminare l’account. Riprova.' }, { status: 500 });
  }

  for (const r of rows ?? []) {
    await logActivity({
      salonId: r.salon_id,
      actorId: userId,
      actorName: [r.firstName, r.lastName].filter(Boolean).join(' ') || null,
      entityType: 'clients',
      entityId: r.id,
      action: 'update',
      changes: { user_id: { old: userId, new: null } },
      summary: "Account dell'app Lume eliminato dal cliente",
    });
  }

  const { count } = await admin
    .from('user_salon_memberships')
    .select('user_id', { count: 'exact', head: true })
    .eq('user_id', userId);

  if (!count) {
    const { error } = await admin.auth.admin.deleteUser(userId);
    if (error) console.error('app account deleteUser failed:', error);
  }

  return NextResponse.json({ ok: true });
}
