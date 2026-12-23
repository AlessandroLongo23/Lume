import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createClient } from '@/lib/supabase/server';
import { getSessionUser } from '@/lib/auth/session';
import { resolveWorkspace } from '@/lib/gateway/resolveWorkspace';
import { isAdmin } from '@/lib/gateway/admins';
import { createAdminClient } from '@/lib/supabase/admin';

const COOKIE_MAX_AGE = 60 * 60 * 24 * 365; // 1 year

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient();
    const user = await getSessionUser(supabase);

    if (!user) {
      return NextResponse.json({ error: 'Non autenticato' }, { status: 401 });
    }

    const { salonId } = await request.json();
    if (!salonId || typeof salonId !== 'string') {
      return NextResponse.json({ error: 'salonId mancante' }, { status: 400 });
    }

    if (await isAdmin(user.id)) {
      // Admins must go through /api/platform/enter-salon to change their
      // active salon — that route writes the super_admin_impersonation row
      // atomically. set-salon is a blunt cookie-writer and would leave the
      // table out of sync with the cookie.
      return NextResponse.json(
        { error: 'Gli admin devono usare /api/platform/enter-salon' },
        { status: 403 },
      );
    }

    // Only salons where the user is staff. user_active_salon feeds
    // get_user_salon_id(), which every staff RLS policy trusts, so a salon
    // where the user is merely a client must never land there.
    const workspace = await resolveWorkspace(user.id);
    const staffSalonIds = workspace.businessContexts.map((c) => c.salonId);
    if (!staffSalonIds.includes(salonId)) {
      return NextResponse.json({ error: 'Accesso negato' }, { status: 403 });
    }

    // user_active_salon is the RLS-side truth (read by get_user_salon_id()).
    // The cookie is the UI hint that mirrors it.
    const supabaseAdmin = createAdminClient();
    const { error: dbError } = await supabaseAdmin
      .from('user_active_salon')
      .upsert(
        { user_id: user.id, salon_id: salonId, updated_at: new Date().toISOString() },
        { onConflict: 'user_id' },
      );
    if (dbError) {
      console.error('user_active_salon upsert failed:', dbError);
      return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
    }

    const cookieStore = await cookies();
    cookieStore.set('lume-active-salon-id', salonId, {
      httpOnly: true,
      secure:   process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path:     '/',
      maxAge:   COOKIE_MAX_AGE,
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('set-salon error:', error);
    return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
  }
}
