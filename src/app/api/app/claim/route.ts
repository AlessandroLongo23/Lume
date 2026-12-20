import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { logActivity } from '@/lib/gateway/logActivity';
import { hashInviteToken, placeholderEmail, toE164 } from '@/lib/clientApp/invite';

/**
 * POST /api/app/claim   { token }
 *
 * The client app scanned a QR (or opened a WhatsApp link) made by the salon.
 * Validates the single-use invite, finds or creates the client's phone-based
 * auth user, links clients.user_id, and returns a one-time hash the app trades
 * for a session with supabase.auth.verifyOtp({ token_hash, type: 'email' }).
 * No email or message is sent: being at the desk (or holding the salon's
 * WhatsApp message) is the proof.
 *
 * Service-role throughout (no user session exists yet), so the link is
 * recorded with logActivity().
 */

const TOKEN_RE = /^[A-Za-z0-9_-]{20,64}$/;

function fail(status: number, code: string, error: string) {
  return NextResponse.json({ code, error }, { status });
}

export async function POST(request: NextRequest) {
  let token = '';
  try {
    const body = (await request.json()) as { token?: unknown };
    token = typeof body.token === 'string' ? body.token.trim() : '';
  } catch {
    // handled below
  }
  if (!TOKEN_RE.test(token)) return fail(400, 'invalid', 'Codice non valido.');

  const admin = createAdminClient();
  const nowIso = new Date().toISOString();

  // Claim first, atomically: a second scan of the same code finds nothing.
  const { data: invite } = await admin
    .from('client_app_invites')
    .update({ claimed_at: nowIso })
    .eq('token_hash', hashInviteToken(token))
    .is('claimed_at', null)
    .gt('expires_at', nowIso)
    .select('id, salon_id, client_id')
    .maybeSingle();

  if (!invite) {
    const { data: stale } = await admin
      .from('client_app_invites')
      .select('claimed_at')
      .eq('token_hash', hashInviteToken(token))
      .maybeSingle();
    return stale?.claimed_at
      ? fail(410, 'used', 'Questo codice è già stato usato. Chiedi al salone di mostrartene uno nuovo.')
      : fail(410, 'expired', 'Questo codice è scaduto. Chiedi al salone di mostrartene uno nuovo.');
  }

  const release = () =>
    admin.from('client_app_invites').update({ claimed_at: null }).eq('id', invite.id);

  const { data: client } = await admin
    .from('clients')
    .select('id, salon_id, user_id, "firstName", "lastName", "phonePrefix", "phoneNumber", archived_at')
    .eq('id', invite.client_id)
    .maybeSingle();

  const phone = client ? toE164(client.phonePrefix, client.phoneNumber) : null;
  if (!client || client.archived_at || !phone) {
    await release();
    return fail(409, 'client', 'Il tuo profilo nel salone non è completo. Chiedi al salone di controllare il tuo numero.');
  }

  // Which account: the one already linked to this client, else the one that
  // owns this phone number (a relative or another salon), else a new one.
  let userId: string | null = client.user_id;
  if (!userId) {
    const { data } = await admin.rpc('app_find_auth_user_by_phone', { p_phone: phone });
    userId = typeof data === 'string' ? data : null;
  }

  let email: string;
  if (userId) {
    const { data: existing, error } = await admin.auth.admin.getUserById(userId);
    if (error || !existing.user) {
      await release();
      return fail(500, 'server', "Errore durante l'attivazione. Riprova.");
    }
    email = existing.user.email ?? placeholderEmail();
    if (!existing.user.email) {
      await admin.auth.admin.updateUserById(userId, { email, email_confirm: true });
    }
  } else {
    email = placeholderEmail();
    const { data: created, error } = await admin.auth.admin.createUser({
      phone,
      phone_confirm: true,
      email,
      email_confirm: true,
      user_metadata: { first_name: client.firstName, last_name: client.lastName, source: 'client_app' },
    });
    if (error || !created.user) {
      console.error('claim: createUser failed', error);
      await release();
      return fail(500, 'server', "Errore durante l'attivazione. Riprova.");
    }
    userId = created.user.id;
  }

  if (client.user_id !== userId) {
    const { error } = await admin.from('clients').update({ user_id: userId }).eq('id', client.id);
    if (error) {
      console.error('claim: link failed', error);
      await release();
      return fail(500, 'server', "Errore durante l'attivazione. Riprova.");
    }
    await logActivity({
      salonId: client.salon_id,
      actorId: userId,
      actorName: [client.firstName, client.lastName].filter(Boolean).join(' ') || null,
      entityType: 'clients',
      entityId: client.id,
      action: 'update',
      changes: { user_id: { old: client.user_id, new: userId } },
      summary: "Accesso all'app Lume attivato",
    });
  }

  await admin.from('client_app_invites').update({ claimed_by: userId }).eq('id', invite.id);

  const { data: link, error: linkError } = await admin.auth.admin.generateLink({ type: 'magiclink', email });
  if (linkError || !link.properties?.hashed_token) {
    console.error('claim: generateLink failed', linkError);
    return fail(500, 'server', "Errore durante l'attivazione. Riprova.");
  }

  return NextResponse.json({ token_hash: link.properties.hashed_token, type: 'email' });
}
