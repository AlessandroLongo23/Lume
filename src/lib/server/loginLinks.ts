import 'server-only';
import type { AdminClient } from '@/lib/supabase/admin';

export interface LoginLinks {
  /** Owner, operator, member of a salon, or anyone with a staff profile. */
  isStaff: boolean;
  /** Client cards that use this login, in any salon. */
  cards: { id: string; salon_id: string }[];
}

/** Everything a login gives access to. Throws when a lookup fails: "unknown" must not read as "nothing". */
export async function loginLinks(admin: AdminClient, userId: string): Promise<LoginLinks> {
  const [cards, ...staff] = await Promise.all([
    admin.from('clients').select('id, salon_id').eq('user_id', userId),
    admin.from('operators').select('id', { count: 'exact', head: true }).eq('user_id', userId),
    admin.from('salons').select('id', { count: 'exact', head: true }).eq('owner_id', userId),
    admin.from('profiles').select('id', { count: 'exact', head: true }).eq('id', userId),
    admin.from('user_salon_memberships').select('id', { count: 'exact', head: true }).eq('user_id', userId),
  ]);
  if (cards.error) throw cards.error;
  for (const { error } of staff) if (error) throw error;
  return { isStaff: staff.some(({ count }) => (count ?? 0) > 0), cards: cards.data };
}

/** The login registered with this email, else the one with this phone number. */
export async function findLogin(
  admin: AdminClient,
  { email, phone }: { email: string | null; phone: string | null },
): Promise<string | null> {
  if (email) {
    const { data, error } = await admin.rpc('find_auth_user_by_email', { p_email: email });
    if (error) throw error;
    if (data) return data;
  }
  if (phone) {
    const { data, error } = await admin.rpc('app_find_auth_user_by_phone', { p_phone: phone });
    if (error) throw error;
    if (data) return data;
  }
  return null;
}
