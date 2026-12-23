import { NextRequest, NextResponse } from 'next/server';
import { createClient as createServerClient } from '@/lib/supabase/server';
import { getCallerProfile } from '@/lib/gateway/getCallerProfile';
import { canManageSalon } from '@/lib/auth/roles';
import { issueMembershipInvite } from '@/lib/server/membershipInvite';
import { requestOrigin } from '@/lib/utils/request-origin';
import { createAdminClient } from '@/lib/supabase/admin';

export async function POST(request: NextRequest) {
  try {
    const supabase = await createServerClient();
    const profile = await getCallerProfile(supabase);

    if (!profile || !canManageSalon(profile.role)) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 403 });
    }

    const { operatorId } = await request.json();
    if (!operatorId) {
      return NextResponse.json({ success: false, error: 'operatorId mancante' }, { status: 400 });
    }

    const supabaseAdmin = createAdminClient();

    const { data: operator, error: opError } = await supabaseAdmin
      .from('operators')
      .select('id, email, firstName, user_id')
      .eq('id', operatorId)
      .eq('salon_id', profile.salon_id)
      .single();

    if (opError || !operator) {
      return NextResponse.json({ success: false, error: 'Operatore non trovato' }, { status: 404 });
    }

    if (!operator.email) {
      return NextResponse.json(
        { success: false, error: "L'operatore non ha un'email" },
        { status: 400 },
      );
    }

    if (operator.user_id) {
      const { data: existing } = await supabaseAdmin
        .from('user_salon_memberships')
        .select('id')
        .eq('user_id', operator.user_id)
        .eq('salon_id', profile.salon_id)
        .maybeSingle();

      if (existing) {
        return NextResponse.json(
          { success: false, error: "L'operatore è già membro di questo salone" },
          { status: 400 },
        );
      }
    }

    const result = await issueMembershipInvite(supabaseAdmin, {
      salonId:   profile.salon_id,
      email:     operator.email,
      invitedBy: profile.id,
      firstName: operator.firstName,
      origin:    requestOrigin(request),
    });
    if (result === 'rate_limited') {
      return NextResponse.json(
        { success: false, error: 'Troppi inviti in un\'ora. Riprova più tardi.' },
        { status: 429 },
      );
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Unknown error';
    console.error('Error reinviting operator:', msg);
    return NextResponse.json({ success: false, error: 'Errore interno' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const supabase = await createServerClient();
    const profile = await getCallerProfile(supabase);

    if (!profile || !canManageSalon(profile.role)) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 403 });
    }

    const { inviteId } = await request.json();
    if (!inviteId) {
      return NextResponse.json({ success: false, error: 'inviteId mancante' }, { status: 400 });
    }

    const supabaseAdmin = createAdminClient();

    const { data: invite } = await supabaseAdmin
      .from('pending_membership_invites')
      .select('id, salon_id')
      .eq('id', inviteId)
      .eq('salon_id', profile.salon_id)
      .is('claimed_at', null)
      .maybeSingle();

    if (!invite) {
      return NextResponse.json({ success: false, error: 'Invito non trovato' }, { status: 404 });
    }

    await supabaseAdmin.from('pending_membership_invites').delete().eq('id', inviteId);

    return NextResponse.json({ success: true });
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Unknown error';
    console.error('Error revoking invite:', msg);
    return NextResponse.json({ success: false, error: 'Errore interno' }, { status: 500 });
  }
}
