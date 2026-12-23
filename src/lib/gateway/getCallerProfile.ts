import 'server-only';
import type { createClient as createServerClient } from '@/lib/supabase/server';
import type { ProfileRole } from '@/lib/auth/roles';
import { getSessionUser } from '@/lib/auth/session';
import { createAdminClient } from '@/lib/supabase/admin';

export type CallerProfile = {
  id:        string;
  salon_id:  string;
  role:      ProfileRole;
};

/**
 * Resolves the effective profile for the current request.
 *
 * Resolution order mirrors public.get_user_salon_id() so server-side reads
 * agree with what RLS sees:
 *   1. Platform admin inside a salon (super_admin_impersonation) → role 'admin'.
 *   2. The active salon, when the user still belongs to it.
 *   3. The primary membership, then the earliest one.
 * The role is the one held in that salon.
 *
 * Returns null when no salon can be resolved (admin outside any salon, user
 * without memberships) and when the session still owes the two-factor code.
 * Callers should 403 in that case.
 */
export async function getCallerProfile(
  supabase: Awaited<ReturnType<typeof createServerClient>>,
): Promise<CallerProfile | null> {
  const user = await getSessionUser(supabase);
  if (!user) return null;

  const admin = createAdminClient();
  const { data: profile } = await admin
    .from('profiles')
    .select('is_platform_admin')
    .eq('id', user.id)
    .maybeSingle();

  if (profile?.is_platform_admin) {
    const { data: impersonation } = await admin
      .from('super_admin_impersonation')
      .select('salon_id')
      .eq('user_id', user.id)
      .maybeSingle();
    if (impersonation) return { id: user.id, salon_id: impersonation.salon_id, role: 'admin' };
  }

  const [{ data: active }, { data: memberships }] = await Promise.all([
    admin.from('user_active_salon').select('salon_id').eq('user_id', user.id).maybeSingle(),
    admin
      .from('user_salon_memberships')
      .select('salon_id, role')
      .eq('user_id', user.id)
      .order('is_primary', { ascending: false })
      .order('joined_at', { ascending: true }),
  ]);

  const membership = memberships?.find((m) => m.salon_id === active?.salon_id) ?? memberships?.[0];
  if (!membership) return null;

  return {
    id:       user.id,
    salon_id: membership.salon_id,
    role:     membership.role === 'owner' ? 'owner' : 'operator',
  };
}
