import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createClient as createServerClient } from '@/lib/supabase/server';
import { getSessionUser } from '@/lib/auth/session';
import { deleteSalon } from '@/lib/server/deleteSalonCascade';
import { getCallerProfile } from '@/lib/gateway/getCallerProfile';
import { canManageSalon } from '@/lib/auth/roles';
import { createAdminClient } from '@/lib/supabase/admin';

export async function DELETE(request: NextRequest) {
  try {
    // Self-delete is only for a salon's actual owner. Super-admins impersonating
    // another salon must use /api/platform/salons/[id] instead — otherwise they'd
    // end up nuking their own salon (profile.salon_id) while looking at someone else's.
    const cookieStore = await cookies();
    if (cookieStore.get('lume-impersonating')?.value === '1') {
      return NextResponse.json(
        { error: 'Impossibile eliminare durante l\'impersonazione. Usa la pagina Piattaforma.' },
        { status: 403 },
      );
    }

    const supabase = await createServerClient();
    const user = await getSessionUser(supabase);
    if (!user) return NextResponse.json({ error: 'Non autenticato' }, { status: 401 });

    const admin = createAdminClient();

    // The salon the person is working in now; with several salons it can differ
    // from the one on their profile. Only its owner may delete it (checked below).
    const caller = await getCallerProfile(supabase);
    if (!caller || !canManageSalon(caller.role)) {
      return NextResponse.json({ error: 'Non autorizzato' }, { status: 403 });
    }
    const salonId = caller.salon_id;

    const { data: salon } = await admin
      .from('salons')
      .select('name, owner_id')
      .eq('id', salonId)
      .single();

    if (!salon) return NextResponse.json({ error: 'Salone non trovato' }, { status: 404 });
    if (salon.owner_id !== user.id) {
      return NextResponse.json({ error: 'Non autorizzato' }, { status: 403 });
    }

    const { confirmed_name } = await request.json();
    if (salon.name !== confirmed_name) {
      return NextResponse.json({ error: 'Il nome del salone non corrisponde' }, { status: 400 });
    }

    await deleteSalon(admin, salonId);

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Delete workspace error:', error);
    return NextResponse.json({ error: 'Eliminazione non riuscita. Riprova.' }, { status: 500 });
  }
}
