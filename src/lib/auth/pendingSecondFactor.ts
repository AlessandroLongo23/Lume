import { supabase } from '@/lib/supabase/client';

/** Browser side: the password was accepted and the two-factor code is still missing. */
export async function isSecondFactorPending(): Promise<boolean> {
  const { data } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  return data?.currentLevel === 'aal1' && data.nextLevel === 'aal2';
}
