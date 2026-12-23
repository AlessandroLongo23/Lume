import { randomBytes } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { createClient as createServerClient } from '@/lib/supabase/server';
import { toE164 } from '@/lib/utils/phone';
import { getCallerProfile } from '@/lib/gateway/getCallerProfile';
import { logActivity } from '@/lib/gateway/logActivity';
import { canManageSalon, isSalonStaff } from '@/lib/auth/roles';
import { pickAllowed } from '@/lib/utils/pickAllowed';
import { createAdminClient, type AdminClient } from '@/lib/supabase/admin';
import { deleteUnusedLogins } from '@/lib/server/deleteSalonCascade';
import { findLogin, loginLinks } from '@/lib/server/loginLinks';

const CLIENT_BULK_WRITE_FIELDS = ['gender', 'isTourist', 'can_book_online'] as const;

/**
 * The login to link to a client card: the person's own, when they already use
 * Lume elsewhere. `taken` means another card of this salon has it (a parent and
 * a child with the same number): one login can't stand for two clients of the
 * same salon, so the new card stays without one.
 */
async function resolveLogin(
  supabaseAdmin: AdminClient,
  salonId: string,
  contact: { email: string | null; phone: string | null },
): Promise<{ userId: string | null; taken: boolean }> {
  const userId = await findLogin(supabaseAdmin, contact);
  if (!userId) return { userId: null, taken: false };
  const { cards } = await loginLinks(supabaseAdmin, userId);
  const taken = cards.some((card) => card.salon_id === salonId);
  return { userId: taken ? null : userId, taken };
}

/** Supabase refuses an email or phone that belongs to another login. */
function isContactTakenError(error: { code?: string }): boolean {
  return error.code === 'email_exists' || error.code === 'phone_exists';
}

export async function POST(request: NextRequest) {
  // Track whether we created the auth user so we only roll back what we own
  let createdAuthUserId: string | null = null;

  try {
    const supabase = await createServerClient();
    const profile = await getCallerProfile(supabase);

    if (!profile || !isSalonStaff(profile.role)) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 403 });
    }

    const body = await request.json();
    const { client } = body;
    // createAccount=false forces a CRM-only client (no auth.users row) even
    // when phone/email are present. Used by the in-fiche quick-add flow.
    const createAccount = body.createAccount !== false;

    const email = typeof client.email === 'string' && client.email.trim() !== ''
      ? client.email.trim()
      : null;
    const phonePrefix = typeof client.phonePrefix === 'string' && client.phonePrefix.trim() !== ''
      ? client.phonePrefix.trim()
      : null;
    const phoneNumber = typeof client.phoneNumber === 'string' && client.phoneNumber.trim() !== ''
      ? client.phoneNumber.trim()
      : null;

    if (!client.firstName?.trim() || !client.lastName?.trim()) {
      return NextResponse.json(
        { success: false, error: 'Nome e cognome sono obbligatori' },
        { status: 400 },
      );
    }

    const supabaseAdmin = createAdminClient();

    // 1. Resolve the auth identity. With no contact info OR when the caller
    //    explicitly opts out via createAccount=false, the client is a no-auth
    //    ("CRM-only") record — skip auth creation entirely. Otherwise reuse
    //    an existing user (cross-salon person) or create a new one.
    let userId: string | null = null;
    const hasContact = !!email || !!(phonePrefix && phoneNumber);

    if (hasContact && createAccount) {
      const phoneE164 = toE164(phonePrefix, phoneNumber);
      const login = await resolveLogin(supabaseAdmin, profile.salon_id, { email, phone: phoneE164 });
      userId = login.userId;

      if (!userId && !login.taken) {
        // Supabase Auth requires email OR phone on createUser. We pass whichever
        // the operator provided (or both). The auto-generated password is shared
        // across both channels so the client can log in with either.
        const createPayload: Parameters<typeof supabaseAdmin.auth.admin.createUser>[0] = {
          password: client.password,
          user_metadata: {
            role: 'client',
            firstName: client.firstName,
            lastName: client.lastName,
          },
        };
        if (email) {
          createPayload.email = email;
          createPayload.email_confirm = true;
        }
        if (phoneE164) {
          createPayload.phone = phoneE164;
          createPayload.phone_confirm = true;
        }

        const { data: authData, error: authError } = await supabaseAdmin.auth.admin.createUser(createPayload);
        if (authError) throw authError;
        userId = authData.user.id;
        createdAuthUserId = userId; // remember we own this — roll back on failure
      }
    }

    // 2. Insert client row linking this salon to the (existing or new) identity
    const color = typeof client.color === 'string' && /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(client.color)
      ? client.color
      : null;

    const { data, error: dbError } = await supabaseAdmin
      .from('clients')
      .insert({
        salon_id: profile.salon_id,
        user_id: userId,
        firstName: client.firstName,
        lastName: client.lastName,
        email,
        phonePrefix,
        phoneNumber,
        gender: client.gender ?? null,
        isTourist: client.isTourist ?? false,
        birthDate: client.birthDate ?? null,
        note: client.note ?? null,
        color,
      })
      .select()
      .single();

    if (dbError) {
      // Only delete the auth user if we created it in this request
      if (createdAuthUserId) {
        await supabaseAdmin.auth.admin.deleteUser(createdAuthUserId);
      }
      throw dbError;
    }

    await logActivity({
      salonId: profile.salon_id,
      actorId: profile.id,
      entityType: 'clients',
      entityId: data.id,
      action: 'create',
      changes: data,
    });

    return NextResponse.json({ success: true, client: data });
  } catch (error) {
    if (createdAuthUserId) {
      try {
        const supabaseAdmin = createAdminClient();
        await supabaseAdmin.auth.admin.deleteUser(createdAuthUserId);
      } catch { /* best-effort cleanup */ }
    }
    console.error('Error creating client:', error);
    return NextResponse.json({ success: false, error: 'Non è stato possibile creare il cliente. Riprova.' }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const supabase = await createServerClient();
    const profile = await getCallerProfile(supabase);

    if (!profile || !isSalonStaff(profile.role)) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 403 });
    }

    const body = await request.json();
    const { id, action } = body;

    const supabaseAdmin = createAdminClient();

    if (action === 'bulk-update') {
      if (!canManageSalon(profile.role)) {
        return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 403 });
      }
      const { ids, patch } = body;
      if (!Array.isArray(ids) || ids.length === 0 || !patch) {
        return NextResponse.json({ success: false, error: 'Invalid request' }, { status: 400 });
      }
      const safePatch = pickAllowed(patch, CLIENT_BULK_WRITE_FIELDS);
      if (Object.keys(safePatch).length === 0) {
        return NextResponse.json({ success: false, error: 'No allowed fields to update' }, { status: 400 });
      }
      const { error: dbError } = await supabaseAdmin
        .from('clients')
        .update(safePatch)
        .in('id', ids)
        .eq('salon_id', profile.salon_id);
      if (dbError) throw dbError;
      await logActivity({
        salonId: profile.salon_id,
        actorId: profile.id,
        entityType: 'clients',
        action: 'bulk',
        changes: { ids, patch: safePatch },
        summary: `ha aggiornato ${ids.length} ${ids.length === 1 ? 'cliente' : 'clienti'}`,
      });
      return NextResponse.json({ success: true });
    }

    if (action === 'bulk-archive' || action === 'bulk-restore') {
      if (!canManageSalon(profile.role)) {
        return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 403 });
      }
      const { ids } = body;
      if (!Array.isArray(ids) || ids.length === 0) {
        return NextResponse.json({ success: false, error: 'Invalid request' }, { status: 400 });
      }
      const archived_at = action === 'bulk-archive' ? new Date().toISOString() : null;

      const { error: dbError } = await supabaseAdmin
        .from('clients')
        .update({ archived_at })
        .in('id', ids)
        .eq('salon_id', profile.salon_id);

      if (dbError) throw dbError;
      await logActivity({
        salonId: profile.salon_id,
        actorId: profile.id,
        entityType: 'clients',
        action: 'bulk',
        changes: { ids },
        summary: `ha ${action === 'bulk-archive' ? 'archiviato' : 'ripristinato'} ${ids.length} ${ids.length === 1 ? 'cliente' : 'clienti'}`,
      });
      return NextResponse.json({ success: true });
    }

    if (!id) return NextResponse.json({ success: false, error: 'Invalid request' }, { status: 400 });

    if (action === 'archive' || action === 'restore') {
      if (!canManageSalon(profile.role)) {
        return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 403 });
      }
      const archived_at = action === 'archive' ? new Date().toISOString() : null;

      const { error: dbError } = await supabaseAdmin
        .from('clients')
        .update({ archived_at })
        .eq('id', id)
        .eq('salon_id', profile.salon_id);

      if (dbError) throw dbError;
      await logActivity({
        salonId: profile.salon_id,
        actorId: profile.id,
        entityType: 'clients',
        entityId: id,
        action: 'update',
        summary: action === 'archive' ? 'ha archiviato il cliente' : 'ha ripristinato il cliente',
      });
      return NextResponse.json({ success: true });
    }

    if (action === 'updateContact') {
      // Add the missing identifier (email OR phone) to an existing client.
      // Cannot clear or overwrite an identifier that is already set — this
      // keeps the auth.users identity stable.
      const newEmail = typeof body.email === 'string' && body.email.trim() !== ''
        ? body.email.trim()
        : null;
      const newPrefix = typeof body.phonePrefix === 'string' && body.phonePrefix.trim() !== ''
        ? body.phonePrefix.trim()
        : null;
      const newNumber = typeof body.phoneNumber === 'string' && body.phoneNumber.trim() !== ''
        ? body.phoneNumber.trim()
        : null;

      const { data: existing, error: lookupError } = await supabaseAdmin
        .from('clients')
        .select('id, user_id, email, phonePrefix, phoneNumber')
        .eq('id', id)
        .eq('salon_id', profile.salon_id)
        .single();
      if (lookupError || !existing) {
        return NextResponse.json({ success: false, error: 'Cliente non trovato' }, { status: 404 });
      }

      // Enforce "add-only" semantics
      if (existing.email && newEmail?.toLowerCase() !== existing.email.toLowerCase()) {
        return NextResponse.json(
          { success: false, error: 'Non è possibile modificare o rimuovere l\'email esistente' },
          { status: 400 },
        );
      }
      const hasExistingPhone = !!(existing.phonePrefix && existing.phoneNumber);
      if (hasExistingPhone && toE164(newPrefix, newNumber) !== toE164(existing.phonePrefix, existing.phoneNumber)) {
        return NextResponse.json(
          { success: false, error: 'Non è possibile modificare o rimuovere il telefono esistente' },
          { status: 400 },
        );
      }

      const addingEmail = !existing.email && !!newEmail;
      const addingPhone = !hasExistingPhone && !!(newPrefix && newNumber);

      if (!addingEmail && !addingPhone) {
        return NextResponse.json({ success: true }); // no-op
      }

      let resolvedUserId = existing.user_id as string | null;
      let createdUserId: string | null = null;

      if (existing.user_id) {
        // Existing auth identity: append the new identifier, but only to a login
        // that belongs to this card alone, and never over one it already has:
        // cards are linked to logins by email, so a salon could otherwise change
        // the login of someone else's owner. In every other case the contact is
        // saved on the card and the login stays as is.
        const { isStaff, cards } = await loginLinks(supabaseAdmin, existing.user_id);
        if (!isStaff && cards.every((card) => card.id === existing.id)) {
          const { data: login, error: loginError } = await supabaseAdmin.auth.admin.getUserById(existing.user_id);
          if (loginError) throw loginError;

          const authUpdate: { email?: string; phone?: string } = {};
          if (addingEmail && !login.user.email) authUpdate.email = newEmail!;
          if (addingPhone && !login.user.phone) {
            const phoneE164 = toE164(newPrefix, newNumber);
            if (phoneE164) authUpdate.phone = phoneE164;
          }
          if (Object.keys(authUpdate).length > 0) {
            const { error: authError } = await supabaseAdmin.auth.admin.updateUserById(
              existing.user_id,
              authUpdate,
            );
            if (authError && !isContactTakenError(authError)) throw authError;
          }
        }
      } else {
        // No-auth client being promoted to a logged-in client. Reuse a
        // cross-salon identity if one matches, otherwise create one.
        const phoneE164 = addingPhone ? toE164(newPrefix, newNumber) : null;
        const login = await resolveLogin(supabaseAdmin, profile.salon_id, {
          email: addingEmail ? newEmail : null,
          phone: phoneE164,
        });
        resolvedUserId = login.userId;

        if (!resolvedUserId && !login.taken) {
          const password = typeof body.password === 'string' && body.password.length > 0
            ? body.password
            : randomBytes(12).toString('base64url');
          const createPayload: Parameters<typeof supabaseAdmin.auth.admin.createUser>[0] = {
            password,
            user_metadata: { role: 'client' },
          };
          if (addingEmail) {
            createPayload.email = newEmail!;
            createPayload.email_confirm = true;
          }
          if (phoneE164) {
            createPayload.phone = phoneE164;
            createPayload.phone_confirm = true;
          }

          const { data: authData, error: authError } = await supabaseAdmin.auth.admin.createUser(createPayload);
          if (authError) throw authError;
          resolvedUserId = authData.user.id;
          createdUserId = resolvedUserId;
        }
      }

      // Then update denormalized columns on clients (and link user_id when promoting)
      const clientUpdate: { email?: string; phonePrefix?: string; phoneNumber?: string; user_id?: string } = {};
      if (addingEmail) clientUpdate.email = newEmail!;
      if (addingPhone) {
        clientUpdate.phonePrefix = newPrefix!;
        clientUpdate.phoneNumber = newNumber!;
      }
      if (!existing.user_id && resolvedUserId) clientUpdate.user_id = resolvedUserId;

      const { error: dbError } = await supabaseAdmin
        .from('clients')
        .update(clientUpdate)
        .eq('id', id)
        .eq('salon_id', profile.salon_id);
      if (dbError) {
        // Roll back the auth user we just created — the link never landed.
        if (createdUserId) {
          try { await supabaseAdmin.auth.admin.deleteUser(createdUserId); } catch { /* best effort */ }
        }
        throw dbError;
      }

      await logActivity({
        salonId: profile.salon_id,
        actorId: profile.id,
        entityType: 'clients',
        entityId: id,
        action: 'update',
        changes: clientUpdate,
        summary: 'ha aggiornato i contatti del cliente',
      });

      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ success: false, error: 'Invalid action' }, { status: 400 });
  } catch (error) {
    console.error('Error patching client:', error);
    return NextResponse.json({ success: false, error: "Errore durante l'aggiornamento." }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const supabase = await createServerClient();
    const profile = await getCallerProfile(supabase);

    if (!profile || !canManageSalon(profile.role)) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 403 });
    }

    const { id, ids } = await request.json();
    const targetIds: string[] = Array.isArray(ids) && ids.length > 0 ? ids : (id ? [id] : []);
    if (targetIds.length === 0) {
      return NextResponse.json({ success: false, error: 'Client ID is required' }, { status: 400 });
    }

    const supabaseAdmin = createAdminClient();

    const { data: clientsData, error: lookupError } = await supabaseAdmin
      .from('clients')
      .select('id, firstName, lastName')
      .in('id', targetIds)
      .eq('salon_id', profile.salon_id);
    if (lookupError) throw lookupError;

    if (!clientsData || clientsData.length === 0) {
      return NextResponse.json({ success: false, error: 'Client not found' }, { status: 404 });
    }

    // Their appointments go with them, in one transaction. A login is deleted
    // only when nothing else uses it: the same person may own or work in a
    // salon, be a platform admin, or be a client of another salon.
    const { data: deletedClients, error: dbError } = await supabaseAdmin.rpc('delete_clients', {
      p_salon_id: profile.salon_id,
      p_ids: targetIds,
    });
    if (dbError) throw dbError;
    await deleteUnusedLogins(supabaseAdmin, deletedClients.map((c) => c.user_id));

    if (targetIds.length === 1) {
      const c = clientsData[0] as { firstName?: string | null; lastName?: string | null };
      const name = [c.firstName, c.lastName].filter(Boolean).join(' ').trim();
      await logActivity({
        salonId: profile.salon_id,
        actorId: profile.id,
        entityType: 'clients',
        entityId: targetIds[0],
        action: 'delete',
        summary: name ? `ha eliminato il cliente ${name}` : 'ha eliminato un cliente',
      });
    } else {
      await logActivity({
        salonId: profile.salon_id,
        actorId: profile.id,
        entityType: 'clients',
        action: 'bulk',
        changes: { ids: targetIds },
        summary: `ha eliminato ${targetIds.length} clienti`,
      });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error deleting client:', error);
    return NextResponse.json({ success: false, error: "Errore durante l'eliminazione." }, { status: 500 });
  }
}
