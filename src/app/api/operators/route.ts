import { NextRequest, NextResponse } from 'next/server';
import { createClient as createServerClient } from '@/lib/supabase/server';
import { getCallerProfile, type CallerProfile } from '@/lib/gateway/getCallerProfile';
import { logActivity } from '@/lib/gateway/logActivity';
import { canManageSalon } from '@/lib/auth/roles';
import { issueMembershipInvite } from '@/lib/server/membershipInvite';
import { requestOrigin } from '@/lib/utils/request-origin';
import { createAdminClient, type AdminClient } from '@/lib/supabase/admin';
import { deleteUnusedLogins } from '@/lib/server/deleteSalonCascade';
import { operatorHasAppointmentsMessage } from '@/lib/server/operatorHasAppointments';
import { canAddActiveOperator, isOperatorLimitError, operatorLimitBody } from '@/lib/stripe/prices';

const INVITE_SENT =
  'Questa email ha già un account Lume. Abbiamo inviato un invito: potrà entrare nel tuo salone dopo averlo accettato.';
const INVITE_NOT_SENT =
  "Questa email ha già un account Lume, ma l'invito non è partito. Reinvialo dalla scheda dell'operatore.";
const INVITE_RATE_LIMITED = "Troppi inviti in un'ora. Riprova più tardi.";

/**
 * The login already registered with this address, if any. Looks at the address
 * Supabase signs in with: the copies on profiles and client cards can be out
 * of date or mistyped.
 */
async function findExistingUser(supabaseAdmin: AdminClient, email: string): Promise<string | null> {
  const { data, error } = await supabaseAdmin.rpc('find_auth_user_by_email', { p_email: email });
  if (error) throw error;
  return data;
}

/** Sends the invite and says what to tell the owner. The card is already saved. */
async function sendInvite(
  supabaseAdmin: AdminClient,
  request: NextRequest,
  caller: CallerProfile,
  email: string,
  firstName: string | null,
): Promise<string> {
  try {
    const result = await issueMembershipInvite(supabaseAdmin, {
      salonId:   caller.salon_id,
      email,
      invitedBy: caller.id,
      firstName,
      origin:    requestOrigin(request),
    });
    return result === 'sent' ? INVITE_SENT : INVITE_RATE_LIMITED;
  } catch (error) {
    console.error('Membership invite failed:', error);
    return INVITE_NOT_SENT;
  }
}

export async function POST(request: NextRequest) {
  let createdAuthUserId: string | null = null;

  try {
    const supabase = await createServerClient();
    const profile = await getCallerProfile(supabase);

    if (!profile || !canManageSalon(profile.role)) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 403 });
    }

    const { operator } = await request.json();

    if (!operator?.firstName?.trim() || !operator?.lastName?.trim()) {
      return NextResponse.json(
        { success: false, error: 'Nome e cognome sono obbligatori' },
        { status: 400 },
      );
    }

    const email = typeof operator.email === 'string' && operator.email.trim() !== ''
      ? operator.email.trim()
      : null;
    const password = typeof operator.password === 'string' && operator.password.length > 0
      ? operator.password
      : null;
    const phonePrefix = typeof operator.phonePrefix === 'string' && operator.phonePrefix.trim() !== ''
      ? operator.phonePrefix.trim()
      : null;
    const phoneNumber = typeof operator.phoneNumber === 'string' && operator.phoneNumber.trim() !== ''
      ? operator.phoneNumber.trim()
      : null;

    const supabaseAdmin = createAdminClient();

    const capacity = await canAddActiveOperator(supabaseAdmin, profile.salon_id);
    if (!capacity.ok) {
      return NextResponse.json(operatorLimitBody(capacity.tier, capacity.limit), { status: 402 });
    }

    const wantsAccount = !!email && !!password;

    // Branch 1: no-auth operator. Skip auth.users + profiles entirely.
    // Branch 2/3: account requested. Detect collision (#03) before creating.
    if (wantsAccount) {
      const existingUserId = await findExistingUser(supabaseAdmin, email!);
      if (existingUserId) {
        const { data: member, error: memberError } = await supabaseAdmin
          .from('user_salon_memberships')
          .select('id')
          .eq('user_id', existingUserId)
          .eq('salon_id', profile.salon_id)
          .maybeSingle();
        if (memberError) throw memberError;
        if (member) {
          return NextResponse.json(
            { success: false, error: 'Questa persona fa già parte del tuo salone.' },
            { status: 409 },
          );
        }

        // The card stays without a login until the person accepts: the claim
        // links it by email. Asking twice reuses the same card.
        const { data: openCards, error: cardError } = await supabaseAdmin
          .from('operators')
          .select('*')
          .eq('salon_id', profile.salon_id)
          .ilike('email', email!.replace(/[\\%_]/g, '\\$&'))
          .is('user_id', null)
          .is('archived_at', null)
          .order('created_at', { ascending: true })
          .limit(1);
        if (cardError) throw cardError;

        let card = openCards[0];
        if (!card) {
          const { data: insertedCard, error: insertError } = await supabaseAdmin
            .from('operators')
            .insert({
              salon_id:             profile.salon_id,
              must_change_password: false,
              firstName:            operator.firstName,
              lastName:             operator.lastName,
              email:                email!.toLowerCase(),
              phonePrefix,
              phoneNumber,
            })
            .select()
            .single();
          if (insertError) throw insertError;
          card = insertedCard;
          await logActivity({
            salonId: profile.salon_id,
            actorId: profile.id,
            entityType: 'operators',
            entityId: card.id,
            action: 'create',
            changes: card,
            summary: `ha invitato l'operatore ${operator.firstName} ${operator.lastName}`.trim(),
          });
        }

        const message = await sendInvite(supabaseAdmin, request, profile, email!, card.firstName);
        return NextResponse.json({ success: true, operator: card, invited: true, message });
      }

      // Branch 3: net new email — create auth user + profile, link operator.
      const { data: authData, error: authError } = await supabaseAdmin.auth.admin.createUser({
        email: email!,
        password: password!,
        phone: phonePrefix && phoneNumber ? `${phonePrefix}${phoneNumber}` : undefined,
        email_confirm: true,
        user_metadata: {
          role: 'operator',
          firstName: operator.firstName,
          lastName: operator.lastName,
          must_change_password: true,
        },
      });
      if (authError) throw authError;
      createdAuthUserId = authData.user.id;

      const { error: profileError } = await supabaseAdmin
        .from('profiles')
        .insert({
          id: createdAuthUserId,
          salon_id: profile.salon_id,
          first_name: operator.firstName,
          last_name: operator.lastName,
          email,
          role: 'operator',
        });
      if (profileError) throw profileError;

      // Membership: this operator can act as an operator at this salon.
      // is_primary=false because operators added by an owner shouldn't take over
      // the user's primary-salon flag (the user might be an owner elsewhere).
      const { error: membershipError } = await supabaseAdmin
        .from('user_salon_memberships')
        .insert({
          user_id:    createdAuthUserId,
          salon_id:   profile.salon_id,
          role:       'operator',
          is_primary: false,
        });
      if (membershipError) throw membershipError;
    }

    const { data: insertedOperator, error: dbError } = await supabaseAdmin
      .from('operators')
      .insert({
        salon_id: profile.salon_id,
        user_id: createdAuthUserId,
        must_change_password: wantsAccount,
        firstName: operator.firstName,
        lastName: operator.lastName,
        email,
        phonePrefix,
        phoneNumber,
      })
      .select()
      .single();

    if (dbError) {
      if (createdAuthUserId) {
        await supabaseAdmin.from('user_salon_memberships').delete().eq('user_id', createdAuthUserId);
        await supabaseAdmin.from('profiles').delete().eq('id', createdAuthUserId);
        await supabaseAdmin.auth.admin.deleteUser(createdAuthUserId);
      }
      throw dbError;
    }

    await logActivity({
      salonId: profile.salon_id,
      actorId: profile.id,
      entityType: 'operators',
      entityId: insertedOperator.id,
      action: 'create',
      changes: insertedOperator,
    });

    return NextResponse.json({ success: true, operator: insertedOperator });
  } catch (error) {
    if (createdAuthUserId) {
      try {
        const supabaseAdmin = createAdminClient();
        await supabaseAdmin.from('user_salon_memberships').delete().eq('user_id', createdAuthUserId);
        await supabaseAdmin.from('profiles').delete().eq('id', createdAuthUserId);
        await supabaseAdmin.auth.admin.deleteUser(createdAuthUserId);
      } catch { /* best-effort cleanup */ }
    }
    if (isOperatorLimitError(error)) {
      return NextResponse.json(
        { success: false, code: 'operator_limit', error: 'Hai raggiunto il numero di operatori del tuo piano.' },
        { status: 402 },
      );
    }
    const msg = error instanceof Error ? error.message : 'Unknown error';
    console.error('Error creating operator:', error);
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const supabase = await createServerClient();
    const profile = await getCallerProfile(supabase);

    if (!profile || !canManageSalon(profile.role)) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 403 });
    }

    const body = await request.json();
    const { id, action } = body;
    if (!id) return NextResponse.json({ success: false, error: 'Invalid request' }, { status: 400 });

    const supabaseAdmin = createAdminClient();

    if (action === 'archive' || action === 'restore') {
      if (action === 'restore') {
        const capacity = await canAddActiveOperator(supabaseAdmin, profile.salon_id);
        if (!capacity.ok) {
          return NextResponse.json(operatorLimitBody(capacity.tier, capacity.limit), { status: 402 });
        }
      }
      const archived_at = action === 'archive' ? new Date().toISOString() : null;
      const { error: dbError } = await supabaseAdmin
        .from('operators')
        .update({ archived_at })
        .eq('id', id)
        .eq('salon_id', profile.salon_id);
      if (dbError) throw dbError;
      await logActivity({
        salonId: profile.salon_id,
        actorId: profile.id,
        entityType: 'operators',
        entityId: id,
        action: 'update',
        summary: action === 'archive' ? "ha archiviato l'operatore" : "ha ripristinato l'operatore",
      });
      return NextResponse.json({ success: true });
    }

    if (action === 'addCredentials') {
      // Promote a no-auth operator to one that can log in. Mirrors the
      // clients `updateContact` flow but operator-shaped: email + password
      // are mandatory, no phone-only path. Cross-salon collision lands in #03.
      const newEmail = typeof body.email === 'string' && body.email.trim() !== ''
        ? body.email.trim()
        : null;
      const newPassword = typeof body.password === 'string' && body.password.length > 0
        ? body.password
        : null;

      if (!newEmail || !newPassword) {
        return NextResponse.json(
          { success: false, error: 'Email e password sono obbligatori' },
          { status: 400 },
        );
      }

      const { data: existing, error: lookupError } = await supabaseAdmin
        .from('operators')
        .select('id, user_id, email, firstName, lastName')
        .eq('id', id)
        .eq('salon_id', profile.salon_id)
        .single();
      if (lookupError || !existing) {
        return NextResponse.json({ success: false, error: 'Operatore non trovato' }, { status: 404 });
      }

      if (existing.user_id) {
        return NextResponse.json(
          { success: false, error: 'Questo operatore ha già un account' },
          { status: 400 },
        );
      }

      const existingUserId = await findExistingUser(supabaseAdmin, newEmail);
      if (existingUserId) {
        const { data: member, error: memberError } = await supabaseAdmin
          .from('user_salon_memberships')
          .select('id')
          .eq('user_id', existingUserId)
          .eq('salon_id', profile.salon_id)
          .maybeSingle();
        if (memberError) throw memberError;
        if (member) {
          return NextResponse.json(
            { success: false, error: 'Questa persona fa già parte del tuo salone.' },
            { status: 409 },
          );
        }

        // Only the address for now: accepting the invite links the login.
        const { error: updateError } = await supabaseAdmin
          .from('operators')
          .update({ email: newEmail.toLowerCase() })
          .eq('id', id)
          .eq('salon_id', profile.salon_id);
        if (updateError) throw updateError;

        await logActivity({
          salonId: profile.salon_id,
          actorId: profile.id,
          entityType: 'operators',
          entityId: id,
          action: 'update',
          summary: 'ha invitato un operatore ad accedere',
        });

        const message = await sendInvite(supabaseAdmin, request, profile, newEmail, existing.firstName);
        return NextResponse.json({ success: true, invited: true, message });
      }

      const { data: authData, error: authError } = await supabaseAdmin.auth.admin.createUser({
        email: newEmail,
        password: newPassword,
        email_confirm: true,
        user_metadata: {
          role: 'operator',
          firstName: existing.firstName,
          lastName: existing.lastName,
          must_change_password: true,
        },
      });
      if (authError) throw authError;
      const newUserId = authData.user.id;

      const { error: profileError } = await supabaseAdmin
        .from('profiles')
        .insert({
          id: newUserId,
          salon_id: profile.salon_id,
          first_name: existing.firstName,
          last_name: existing.lastName,
          email: newEmail,
          role: 'operator',
        });
      if (profileError) {
        await supabaseAdmin.auth.admin.deleteUser(newUserId);
        throw profileError;
      }

      // Same membership write as the POST/auth path.
      const { error: membershipError } = await supabaseAdmin
        .from('user_salon_memberships')
        .insert({
          user_id:    newUserId,
          salon_id:   profile.salon_id,
          role:       'operator',
          is_primary: false,
        });
      if (membershipError) {
        await supabaseAdmin.from('profiles').delete().eq('id', newUserId);
        await supabaseAdmin.auth.admin.deleteUser(newUserId);
        throw membershipError;
      }

      const { error: dbError } = await supabaseAdmin
        .from('operators')
        .update({
          user_id: newUserId,
          email: newEmail,
          must_change_password: true,
        })
        .eq('id', id)
        .eq('salon_id', profile.salon_id);
      if (dbError) {
        await supabaseAdmin.from('user_salon_memberships').delete().eq('user_id', newUserId);
        await supabaseAdmin.from('profiles').delete().eq('id', newUserId);
        await supabaseAdmin.auth.admin.deleteUser(newUserId);
        throw dbError;
      }

      await logActivity({
        salonId: profile.salon_id,
        actorId: profile.id,
        entityType: 'operators',
        entityId: id,
        action: 'update',
        summary: "ha aggiunto le credenziali a un operatore",
      });

      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ success: false, error: 'Invalid action' }, { status: 400 });
  } catch (error) {
    if (isOperatorLimitError(error)) {
      return NextResponse.json(
        { success: false, code: 'operator_limit', error: 'Hai raggiunto il numero di operatori del tuo piano.' },
        { status: 402 },
      );
    }
    const msg = error instanceof Error ? error.message : 'Unknown error';
    console.error('Error patching operator:', msg);
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const supabase = await createServerClient();
    const profile = await getCallerProfile(supabase);

    if (!profile || !canManageSalon(profile.role)) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 403 });
    }

    const { id } = await request.json();
    if (!id) {
      return NextResponse.json({ success: false, error: 'Operator ID is required' }, { status: 400 });
    }

    const supabaseAdmin = createAdminClient();

    const { data: operatorData } = await supabaseAdmin
      .from('operators')
      .select('user_id, firstName, lastName')
      .eq('id', id)
      .eq('salon_id', profile.salon_id)
      .single();

    if (!operatorData) {
      return NextResponse.json({ success: false, error: 'Operator not found' }, { status: 404 });
    }

    // The owner's card shares the owner's login. Removing it would take their
    // access away, and deleting that login deletes the salon with it
    // (salons.owner_id is ON DELETE CASCADE).
    if (operatorData.user_id) {
      const { data: salon, error: salonError } = await supabaseAdmin
        .from('salons')
        .select('owner_id')
        .eq('id', profile.salon_id)
        .single();
      if (salonError) throw salonError;
      if (salon.owner_id === operatorData.user_id) {
        return NextResponse.json(
          { success: false, error: 'Il proprietario del salone non può essere eliminato. Se non lavora in agenda, archivialo.' },
          { status: 409 },
        );
      }
    }

    // Past appointments keep their lines without the operator; the card and the
    // person's access to this salon go together.
    const { data: deletedOperators, error: dbError } = await supabaseAdmin.rpc('delete_operators', {
      p_salon_id: profile.salon_id,
      p_ids: [id],
    });
    if (dbError) {
      const refusal = operatorHasAppointmentsMessage(dbError);
      if (refusal) return NextResponse.json({ success: false, error: refusal }, { status: 409 });
      throw dbError;
    }
    await deleteUnusedLogins(supabaseAdmin, deletedOperators.map((o) => o.user_id));

    {
      const name = [operatorData.firstName, operatorData.lastName].filter(Boolean).join(' ').trim();
      await logActivity({
        salonId: profile.salon_id,
        actorId: profile.id,
        entityType: 'operators',
        entityId: id,
        action: 'delete',
        summary: name ? `ha eliminato l'operatore ${name}` : "ha eliminato un operatore",
      });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    // The dialog shows this text, so keep the database error in the log only.
    console.error('Error deleting operator:', error);
    return NextResponse.json({ success: false, error: "Errore durante l'eliminazione." }, { status: 500 });
  }
}
