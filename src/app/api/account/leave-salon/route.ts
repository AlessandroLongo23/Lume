import { NextResponse } from 'next/server';
import { createClient as createServerClient } from '@/lib/supabase/server';
import { getCallerProfile } from '@/lib/gateway/getCallerProfile';
import { logActivity } from '@/lib/gateway/logActivity';
import { createAdminClient } from '@/lib/supabase/admin';

/**
 * Lets an operator detach themselves from the salon they are working in.
 * Owners must delete the workspace instead (existing flow), and admins
 * (super-admins) have no salon binding to leave. After success the client
 * should sign out.
 */
export async function POST() {
  const supabase = await createServerClient();
  const caller = await getCallerProfile(supabase);
  if (!caller) return NextResponse.json({ error: 'Nessun salone associato' }, { status: 400 });
  if (caller.role !== 'operator') {
    return NextResponse.json(
      { error: 'Solo gli operatori possono lasciare il salone' },
      { status: 403 },
    );
  }

  const admin = createAdminClient();

  // Access goes first: if the second step fails, the person is out anyway.
  const { error: accessError } = await admin.rpc('remove_staff_access', {
    p_salon_id: caller.salon_id,
    p_user_ids: [caller.id],
  });
  if (accessError) {
    console.error('Leave salon access error:', accessError);
    return NextResponse.json({ error: 'Errore durante l\'operazione' }, { status: 500 });
  }

  // Archive the card so past appointments still point to it.
  const { data: card, error: cardError } = await admin
    .from('operators')
    .update({ archived_at: new Date().toISOString(), user_id: null })
    .eq('user_id', caller.id)
    .eq('salon_id', caller.salon_id)
    .select('id, firstName, lastName')
    .maybeSingle();
  if (cardError) console.error('Leave salon card error:', cardError);

  if (card) {
    const name = [card.firstName, card.lastName].filter(Boolean).join(' ');
    await logActivity({
      salonId: caller.salon_id,
      actorId: caller.id,
      actorName: name || null,
      entityType: 'operators',
      entityId: card.id,
      action: 'update',
      summary: 'ha lasciato il salone',
    });
  }

  return NextResponse.json({ success: true });
}
