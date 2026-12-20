import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getCallerProfile } from '@/lib/gateway/getCallerProfile';
import { isSalonStaff } from '@/lib/auth/roles';
import { INVITE_TTL_DAYS, inviteUrl, newInviteToken, toE164 } from '@/lib/clientApp/invite';
import { requestOrigin } from '@/lib/clientApp/origin';

/**
 * POST /api/clients/:id/app-invite
 *
 * Staff create a single-use invite for the client app and get back the link
 * to show as a QR code or send on WhatsApp from the salon phone. Any older
 * unclaimed invite for the same client stops working. Writes go through the
 * caller's own client, so RLS scopes them to the active salon.
 */
export async function POST(request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const supabase = await createClient();
  const caller = await getCallerProfile(supabase);
  if (!caller || !isSalonStaff(caller.role)) {
    return NextResponse.json({ error: 'Non autorizzato' }, { status: 403 });
  }

  const { data: client } = await supabase
    .from('clients')
    .select('id, salon_id, "firstName", "phonePrefix", "phoneNumber", archived_at')
    .eq('id', id)
    .eq('salon_id', caller.salon_id)
    .maybeSingle();

  if (!client) return NextResponse.json({ error: 'Cliente non trovato' }, { status: 404 });
  if (client.archived_at) {
    return NextResponse.json({ error: 'Il cliente è archiviato.' }, { status: 409 });
  }
  const phone = toE164(client.phonePrefix, client.phoneNumber);
  if (!phone) {
    return NextResponse.json(
      { error: "Aggiungi il numero di telefono del cliente: serve per entrare nell'app." },
      { status: 409 },
    );
  }

  const now = new Date();
  await supabase
    .from('client_app_invites')
    .update({ expires_at: now.toISOString() })
    .eq('client_id', client.id)
    .is('claimed_at', null)
    .gt('expires_at', now.toISOString());

  const { token, hash } = newInviteToken();
  const expiresAt = new Date(now.getTime() + INVITE_TTL_DAYS * 24 * 60 * 60 * 1000);
  const { error } = await supabase.from('client_app_invites').insert({
    salon_id: client.salon_id,
    client_id: client.id,
    token_hash: hash,
    created_by: caller.id,
    expires_at: expiresAt.toISOString(),
  });
  if (error) {
    console.error('app-invite insert failed:', error);
    return NextResponse.json({ error: "Non è stato possibile creare l'invito. Riprova." }, { status: 500 });
  }

  return NextResponse.json({
    url: inviteUrl(requestOrigin(request), token),
    expiresAt: expiresAt.toISOString(),
    phone,
    firstName: client.firstName,
  });
}
