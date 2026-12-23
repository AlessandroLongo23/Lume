import { randomBytes } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import type { BusinessType } from '@/lib/types/Salon';
import { requireAdmin } from '@/lib/gateway/requireAdmin';
import { createAdminClient } from '@/lib/supabase/admin';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Creates a salon for an owner, from the platform.
 *
 * Someone who already has a login keeps it, with their profile, their other
 * salons and the salon they are working in. A new owner gets a login with a
 * random password and sets their own from "Password dimenticata?".
 */
export async function POST(request: NextRequest) {
  const guard = await requireAdmin();
  if (guard.response) return guard.response;

  const body = await request.json().catch(() => ({})) as {
    name?: string; ownerEmail?: string; ownerFirstName?: string; ownerLastName?: string; businessType?: BusinessType;
  };
  const name = body.name?.trim();
  const email = body.ownerEmail?.trim().toLowerCase();
  const firstName = body.ownerFirstName?.trim();
  const lastName = body.ownerLastName?.trim();
  const { businessType } = body;

  if (!name || !email || !firstName || !lastName || !businessType) {
    return NextResponse.json({ error: 'Campi mancanti' }, { status: 400 });
  }
  if (!EMAIL_RE.test(email)) {
    return NextResponse.json({ error: 'Email non valida' }, { status: 400 });
  }

  const admin = createAdminClient();
  let createdUserId: string | null = null;
  let createdSalonId: string | null = null;

  try {
    // 1. The owner's login. auth.users is the only place where the email is
    //    certain: profiles.email can be changed by the person.
    const { data: existingId, error: findError } = await admin.rpc('find_auth_user_by_email', { p_email: email });
    if (findError) throw findError;

    let userId = existingId;
    if (!userId) {
      const { data: created, error: createError } = await admin.auth.admin.createUser({
        email,
        password:      randomBytes(32).toString('base64url'),
        email_confirm: true,
        user_metadata: { role: 'owner', firstName, lastName },
      });
      if (createError || !created.user) throw createError ?? new Error('createUser failed');
      userId = created.user.id;
      createdUserId = userId;
    }

    // 2. The salon.
    const { data: salon, error: salonError } = await admin
      .from('salons')
      .insert({ name, type: businessType, origin: 'word_of_mouth', owner_id: userId })
      .select('id')
      .single();
    if (salonError) throw salonError;
    createdSalonId = salon.id;

    // 3. The profile, only for someone who has none.
    const { error: profileError } = await admin
      .from('profiles')
      .upsert(
        { id: userId, salon_id: salon.id, first_name: firstName, last_name: lastName, email, role: 'owner' },
        { onConflict: 'id', ignoreDuplicates: true },
      );
    if (profileError) throw profileError;

    // 4. The membership, which is what gives access. It becomes the primary
    //    one only when the person has no other.
    const { data: primary, error: primaryError } = await admin
      .from('user_salon_memberships')
      .select('id')
      .eq('user_id', userId)
      .eq('is_primary', true)
      .maybeSingle();
    if (primaryError) throw primaryError;
    const { error: membershipError } = await admin
      .from('user_salon_memberships')
      .insert({ user_id: userId, salon_id: salon.id, role: 'owner', is_primary: !primary });
    if (membershipError) throw membershipError;

    // 5. The salon to open at sign-in, unless they already work in another.
    const { error: activeError } = await admin
      .from('user_active_salon')
      .upsert({ user_id: userId, salon_id: salon.id }, { onConflict: 'user_id', ignoreDuplicates: true });
    if (activeError) throw activeError;

    // 6. The owner's own operator card, as at registration.
    const { error: operatorError } = await admin
      .from('operators')
      .insert({ salon_id: salon.id, user_id: userId, firstName, lastName, email });
    if (operatorError) throw operatorError;

    return NextResponse.json({ id: salon.id }, { status: 201 });
  } catch (err) {
    console.error('Platform salon create failed:', err);
    if (createdSalonId) {
      const { error } = await admin.rpc('delete_salon', { p_salon_id: createdSalonId });
      if (error) console.error('Platform salon rollback failed:', error);
    }
    if (createdUserId) {
      const { error } = await admin.auth.admin.deleteUser(createdUserId);
      if (error) console.error('Platform owner rollback failed:', error);
    }
    return NextResponse.json({ error: 'Creazione fallita' }, { status: 500 });
  }
}
