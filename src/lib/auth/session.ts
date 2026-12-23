import type { SupabaseClient, User } from '@supabase/supabase-js';

/**
 * True when this account has two-factor on and the session stopped after the
 * password. `user` must come from auth.getUser(), which reads the factors from
 * the server; a user object kept in the browser can be out of date.
 */
export async function needsSecondFactor(supabase: SupabaseClient, user: User): Promise<boolean> {
  if (!user.factors?.some((factor) => factor.status === 'verified')) return false;
  const { data } = await supabase.auth.getClaims();
  return data?.claims.aal !== 'aal2';
}

/**
 * The signed-in user, or null when nobody is signed in or the session still
 * owes the two-factor code. Server code must use this in place of
 * auth.getUser(), which accepts a session that only gave the password.
 */
export async function getSessionUser(supabase: SupabaseClient): Promise<User | null> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  return (await needsSecondFactor(supabase, user)) ? null : user;
}
