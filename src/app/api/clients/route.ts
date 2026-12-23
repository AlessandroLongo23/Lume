import { NextRequest, NextResponse } from 'next/server';
import { createClient as createServerClient } from '@/lib/supabase/server';
import { toE164 } from '@/lib/utils/phone';
import { getCallerProfile } from '@/lib/gateway/getCallerProfile';
import { logActivity } from '@/lib/gateway/logActivity';
import { canManageSalon, isSalonStaff } from '@/lib/auth/roles';
import { pickAllowed } from '@/lib/utils/pickAllowed';
import { createAdminClient, type AdminClient } from '@/lib/supabase/admin';
import { isAuthUserOrphaned } from '@/lib/server/deleteSalonCascade';

const CLIENT_BULK_WRITE_FIELDS = ['gender', 'isTourist', 'can_book_online'] as const;

/**
 * Looks up an existing auth.users identity by email OR phone without creating
 * a new one. Checks the profiles table (owners/operators, email only — phone
 * is not denormalized there) and the clients table (any salon) for either
 * identifier. Returns the user_id if found, null otherwise.
 */
async function findExistingUserId(
  supabaseAdmin: AdminClient,
  params: { email: string | null; phonePrefix: string | null; phoneNumber: string | null },
): Promise<string | null> {
  const { email, phonePrefix, phoneNumber } = params;

  if (email) {
    const { data: profile } = await supabaseAdmin
      .from('profiles')
      .select('id')
      .eq('email', email)
      .maybeSingle();
    if (profile?.id) return profile.id;

    const { data: existingClient } = await supabaseAdmin
      .from('clients')
      .select('user_id')
      .eq('email', email)
      .not('user_id', 'is', null)
      .limit(1)
      .maybeSingle();
    if (existingClient?.user_id) return existingClient.user_id;
  }

  if (phonePrefix && phoneNumber) {
    const { data: existingClient } = await supabaseAdmin
      .from('clients')
      .select('user_id')
      .eq('phonePrefix', phonePrefix)
      .eq('phoneNumber', phoneNumber)
      .not('user_id', 'is', null)
      .limit(1)
      .maybeSingle();
    if (existingClient?.user_id) return existingClient.user_id;
  }

  return null;
}

/**
 * True when the login behind a client card belongs to that card alone: no other
 * card, no operator, no salon owner, no staff or platform-admin profile. Cards
 * are linked to existing logins by email, so without this check a salon could
 * change the login of someone else's owner. Failed lookups count as shared.
 */
async function isLoginOnlyForClient(
  supabaseAdmin: AdminClient,
  userId: string,
  clientId: string,
): Promise<boolean> {
  const results = await Promise.all([
    supabaseAdmin.from('clients').select('id', { count: 'exact', head: true }).eq('user_id', userId).neq('id', clientId),
    supabaseAdmin.from('operators').select('id', { count: 'exact', head: true }).eq('user_id', userId),
    supabaseAdmin.from('salons').select('id', { count: 'exact', head: true }).eq('owner_id', userId),
    supabaseAdmin.from('profiles').select('id', { count: 'exact', head: true }).eq('id', userId),
    supabaseAdmin.from('user_salon_memberships').select('id', { count: 'exact', head: true }).eq('user_id', userId),
  ]);
  return results.every(({ count, error }) => !error && count === 0);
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
      userId = await findExistingUserId(supabaseAdmin, { email, phonePrefix, phoneNumber });

      if (!userId) {
        // Supabase Auth requires email OR phone on createUser. We pass whichever
        // the operator provided (or both). The auto-generated password is shared
        // across both channels so the client can log in with either.
        const phoneE164 = toE164(phonePrefix, phoneNumber);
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
    const msg = error instanceof Error
      ? error.message
      : (error && typeof error === 'object' && 'message' in error)
        ? String(error.message)
        : 'Unknown error';
    console.error('Error creating client:', error);
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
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
      if (existing.email && newEmail !== existing.email) {
        return NextResponse.json(
          { success: false, error: 'Non è possibile modificare o rimuovere l\'email esistente' },
          { status: 400 },
        );
      }
      const hasExistingPhone = !!(existing.phonePrefix && existing.phoneNumber);
      if (hasExistingPhone && (newPrefix !== existing.phonePrefix || newNumber !== existing.phoneNumber)) {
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
        // that belongs to this card alone, and never over one it already has.
        // Otherwise the contact is saved on the card and the login stays as is.
        if (await isLoginOnlyForClient(supabaseAdmin, existing.user_id, existing.id)) {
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
            if (authError) throw authError;
          }
        }
      } else {
        // No-auth client being promoted to a logged-in client. Reuse a
        // cross-salon identity if one matches, otherwise create one.
        resolvedUserId = await findExistingUserId(supabaseAdmin, {
          email: addingEmail ? newEmail! : null,
          phonePrefix: addingPhone ? newPrefix! : null,
          phoneNumber: addingPhone ? newNumber! : null,
        });

        if (!resolvedUserId) {
          const password = typeof body.password === 'string' && body.password.length > 0
            ? body.password
            : Math.random().toString(36).slice(2, 14);
          const phoneE164 = addingPhone ? toE164(newPrefix!, newNumber!) : null;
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
    const msg = error instanceof Error ? error.message : 'Unknown error';
    console.error('Error patching client:', msg);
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

    const { id, ids } = await request.json();
    const targetIds: string[] = Array.isArray(ids) && ids.length > 0 ? ids : (id ? [id] : []);
    if (targetIds.length === 0) {
      return NextResponse.json({ success: false, error: 'Client ID is required' }, { status: 400 });
    }

    const supabaseAdmin = createAdminClient();

    // Look up user_ids for each target client (for orphan cleanup afterwards)
    const { data: clientsData, error: lookupError } = await supabaseAdmin
      .from('clients')
      .select('id, user_id, firstName, lastName')
      .in('id', targetIds)
      .eq('salon_id', profile.salon_id);
    if (lookupError) throw lookupError;

    if (!clientsData || clientsData.length === 0) {
      return NextResponse.json({ success: false, error: 'Client not found' }, { status: 404 });
    }

    const userIdsToCheck = clientsData
      .map((c: { user_id: string | null }) => c.user_id)
      .filter((u): u is string => !!u);

    // 1. Collect all fiche IDs for these clients so we can cascade manually
    const { data: clientFiches, error: fichesLookupError } = await supabaseAdmin
      .from('fiches')
      .select('id')
      .in('client_id', targetIds)
      .eq('salon_id', profile.salon_id);
    if (fichesLookupError) throw fichesLookupError;

    const ficheIds = (clientFiches ?? []).map((f: { id: string }) => f.id);

    // 2. Delete fiche_services for those fiches (FK → fiches)
    if (ficheIds.length > 0) {
      const { error: ficheServicesError } = await supabaseAdmin
        .from('fiche_services')
        .delete()
        .in('fiche_id', ficheIds);
      if (ficheServicesError) throw ficheServicesError;
    }

    // 3. Delete fiches (FK → clients)
    const { error: fichesError } = await supabaseAdmin
      .from('fiches')
      .delete()
      .in('client_id', targetIds)
      .eq('salon_id', profile.salon_id);
    if (fichesError) throw fichesError;

    // 4. Delete client rows
    const { error: dbError } = await supabaseAdmin
      .from('clients')
      .delete()
      .in('id', targetIds)
      .eq('salon_id', profile.salon_id);
    if (dbError) throw dbError;

    // Delete a login only when nothing else uses it: the same person may own or
    // work in a salon, be a platform admin, or be a client of another salon.
    for (const userId of new Set(userIdsToCheck)) {
      if (await isAuthUserOrphaned(supabaseAdmin, userId)) {
        await supabaseAdmin.auth.admin.deleteUser(userId);
      }
    }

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
    const msg = error instanceof Error
      ? error.message
      : (error && typeof error === 'object' && 'message' in error)
        ? String(error.message)
        : 'Unknown error';
    console.error('Error deleting client:', msg);
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
