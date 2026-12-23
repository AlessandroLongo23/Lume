import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createClient as createServerClient } from '@/lib/supabase/server';
import { getSessionUser } from '@/lib/auth/session';
import { isOperatorLimitError } from '@/lib/stripe/prices';
import { isJsonObject } from '@/lib/supabase/json';

const COOKIE_MAX_AGE = 60 * 60 * 24 * 365; // 1 year, as in /api/gateway/set-salon

const REFUSALS: Record<string, string> = {
  invite_not_found:       'Invito non trovato o già utilizzato.',
  invite_expired:         "L'invito è scaduto. Chiedi al titolare di inviarne uno nuovo.",
  invite_already_claimed: 'Questo invito è già stato accettato.',
  invite_wrong_user:      'Questo invito è destinato a un altro account.',
  invite_declined:        'Questo invito è stato revocato.',
};

export async function POST(request: NextRequest) {
  try {
    const supabase = await createServerClient();
    const user = await getSessionUser(supabase);
    if (!user) {
      return NextResponse.json({ success: false, error: 'Non autenticato' }, { status: 401 });
    }

    const { token } = await request.json();
    if (!token || typeof token !== 'string') {
      return NextResponse.json({ success: false, error: 'Token mancante' }, { status: 400 });
    }

    // Called as the user: the function compares the invite with their login. It
    // also links the operator card and makes the salon the active one.
    const { data, error } = await supabase.rpc('claim_membership_invite', { p_token: token });
    if (error) {
      if (isOperatorLimitError(error)) {
        return NextResponse.json(
          { success: false, error: 'Il salone ha raggiunto il numero di operatori del suo piano. Avvisa il titolare.' },
          { status: 402 },
        );
      }
      console.error('claim_membership_invite rpc error:', error);
      return NextResponse.json({ success: false, error: 'Errore interno' }, { status: 500 });
    }

    const result = isJsonObject(data) ? data : {};
    if (typeof result.salon_id !== 'string') {
      const refusal = typeof result.error === 'string' ? REFUSALS[result.error] : undefined;
      return NextResponse.json({ success: false, error: refusal ?? 'Richiesta non valida.' }, { status: 400 });
    }

    const cookieStore = await cookies();
    cookieStore.set('lume-active-salon-id', result.salon_id, {
      httpOnly: true,
      secure:   process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path:     '/',
      maxAge:   COOKIE_MAX_AGE,
    });

    return NextResponse.json({ success: true, salon_id: result.salon_id });
  } catch (error) {
    console.error('Error claiming invite:', error);
    return NextResponse.json({ success: false, error: 'Errore interno' }, { status: 500 });
  }
}
