import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient, type AdminClient } from '@/lib/supabase/admin';
import { createClientFromBearer } from '@/lib/supabase/server';
import { findLogin, loginLinks } from '@/lib/server/loginLinks';
import { logActivity } from '@/lib/gateway/logActivity';
import { hashInviteToken, placeholderEmail, toE164 } from '@/lib/clientApp/invite';

/**
 * POST /api/app/claim   { token }
 *
 * The client app scanned a QR (or opened a WhatsApp link) made by the salon.
 * Validates the single-use invite, picks the client's auth user (see
 * resolveAccount), links clients.user_id, and returns a one-time hash the app
 * trades for a session with verifyOtp({ token_hash, type: 'email' }). No email
 * or message is sent: being at the desk (or holding the salon's WhatsApp
 * message) is the proof. An app already signed in sends its session too.
 *
 * Service-role throughout (no user session exists yet), so the link is
 * recorded with logActivity().
 */

const TOKEN_RE = /^[A-Za-z0-9_-]{20,64}$/;

function fail(status: number, code: string, error: string) {
  return NextResponse.json({ code, error }, { status });
}

interface ClaimedClient {
  id: string;
  salon_id: string;
  user_id: string | null;
  firstName: string | null;
  lastName: string | null;
}

/**
 * Which account the app gets a session for. The code only proves that the
 * salon knows this person, and any salon can put anyone's email or phone on a
 * card. So a session is never given for an account that reaches further than
 * this card: staff logins and people who are clients elsewhere are left alone.
 *
 *   1. the account already signed in on this phone, if it can take the card:
 *      that is how one person sees several salons in the app;
 *   2. the login on the card, or the one with this phone number, if it opens
 *      nothing else;
 *   3. a new login for this card. This is also the case of a parent and a
 *      child with the same number.
 */
async function resolveAccount(
  request: NextRequest,
  admin: AdminClient,
  client: ClaimedClient,
  phone: string,
): Promise<{ userId: string; email: string }> {
  const session = await createClientFromBearer(request);
  if (session) {
    const { isStaff, cards } = await loginLinks(admin, session.user.id);
    const hasOtherCardHere = cards.some((card) => card.salon_id === client.salon_id && card.id !== client.id);
    if (!isStaff && !hasOtherCardHere) return withEmail(admin, session.user.id);
  }

  const phoneLogin = await findLogin(admin, { email: null, phone });
  for (const candidate of [client.user_id, phoneLogin]) {
    if (!candidate) continue;
    const { isStaff, cards } = await loginLinks(admin, candidate);
    if (!isStaff && cards.every((card) => card.id === client.id)) return withEmail(admin, candidate);
  }

  const email = placeholderEmail();
  const { data: created, error } = await admin.auth.admin.createUser({
    // A phone number belongs to one login only.
    ...(phoneLogin ? {} : { phone, phone_confirm: true }),
    email,
    email_confirm: true,
    user_metadata: { first_name: client.firstName, last_name: client.lastName, source: 'client_app' },
  });
  if (error) throw error;
  return { userId: created.user.id, email };
}

/** The one-time sign-in hash is minted for an email, so a phone-only login gets a placeholder. */
async function withEmail(admin: AdminClient, userId: string): Promise<{ userId: string; email: string }> {
  const { data, error } = await admin.auth.admin.getUserById(userId);
  if (error) throw error;
  if (data.user.email) return { userId, email: data.user.email };
  const email = placeholderEmail();
  const { error: updateError } = await admin.auth.admin.updateUserById(userId, { email, email_confirm: true });
  if (updateError) throw updateError;
  return { userId, email };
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

  let account: { userId: string; email: string };
  try {
    account = await resolveAccount(request, admin, client, phone);
  } catch (error) {
    console.error('claim: account failed', error);
    await release();
    return fail(500, 'server', "Errore durante l'attivazione. Riprova.");
  }
  const { userId, email } = account;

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
