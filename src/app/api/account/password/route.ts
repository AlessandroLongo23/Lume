import { NextResponse, type NextRequest } from 'next/server';
import { createClient as createServerClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { createAnonClient } from '@/lib/supabase/anon';
import { getSessionUser } from '@/lib/auth/session';
import { HOUR, withinRateLimits } from '@/lib/server/rateLimit';

/**
 * Changes the password of the signed-in person. Body: { current, password }.
 *
 * The current password is checked on a separate client: signing in again in
 * the browser would replace the session with one that lacks the two-factor
 * code, and the change would then be refused.
 */
export async function POST(request: NextRequest) {
  const supabase = await createServerClient();
  const user = await getSessionUser(supabase);
  if (!user) return NextResponse.json({ error: 'Non autenticato' }, { status: 401 });

  const body = await request.json().catch(() => null);
  const current = typeof body?.current === 'string' ? body.current : '';
  const password = typeof body?.password === 'string' ? body.password : '';
  if (!current) return NextResponse.json({ error: 'Inserisci la password attuale' }, { status: 400 });
  if (password.length < 8) {
    return NextResponse.json({ error: 'La nuova password deve avere almeno 8 caratteri' }, { status: 400 });
  }

  const allowed = await withinRateLimits(createAdminClient(), [
    { name: 'password-change:user', value: user.id, max: 10, windowSeconds: HOUR },
  ]);
  if (!allowed) {
    return NextResponse.json({ error: "Troppi tentativi. Riprova tra un'ora." }, { status: 429 });
  }

  const checker = createAnonClient();
  const identity = user.email ? { email: user.email } : { phone: user.phone ?? '' };
  const { error: checkError } = await checker.auth.signInWithPassword({ ...identity, password: current });
  if (checkError) {
    return NextResponse.json({ error: 'Password attuale errata' }, { status: 400 });
  }
  await checker.auth.signOut({ scope: 'local' });

  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    if (error.code === 'same_password') {
      return NextResponse.json({ error: 'La nuova password è uguale a quella attuale' }, { status: 400 });
    }
    if (error.code === 'weak_password') {
      return NextResponse.json({ error: 'Questa password è troppo facile da indovinare. Scegline un\'altra.' }, { status: 400 });
    }
    console.error('Password change failed:', error);
    return NextResponse.json({ error: "Errore durante l'aggiornamento" }, { status: 500 });
  }
  return NextResponse.json({ success: true });
}
