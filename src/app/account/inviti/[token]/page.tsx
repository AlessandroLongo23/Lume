import { createClient } from '@/lib/supabase/server';
import { getSessionUser } from '@/lib/auth/session';
import { AuthShell } from '@/lib/components/auth/AuthCard';
import { ClaimInviteClient } from './ClaimInviteClient';
import { createAdminClient } from '@/lib/supabase/admin';

interface Props {
  params: Promise<{ token: string }>;
}

export default async function ClaimInvitePage({ params }: Props) {
  const { token } = await params;

  const supabaseAdmin = createAdminClient();

  const { data: invite } = await supabaseAdmin
    .from('pending_membership_invites')
    .select('id, email, salon_id, expires_at, claimed_at, declined_at')
    .eq('token', token)
    .maybeSingle<{
      id: string;
      email: string;
      salon_id: string;
      expires_at: string;
      claimed_at: string | null;
      declined_at: string | null;
    }>();

  let salonName = 'il salone';
  if (invite) {
    const { data: salon } = await supabaseAdmin
      .from('salons')
      .select('name')
      .eq('id', invite.salon_id)
      .single<{ name: string }>();
    salonName = salon?.name ?? 'il salone';
  }

  const supabase = await createClient();
  const user = await getSessionUser(supabase);

  type InviteState =
    | 'invalid'
    | 'expired'
    | 'already_claimed'
    | 'declined'
    | 'wrong_user'
    | 'ready';
  let state: InviteState;

  if (!invite) {
    state = 'invalid';
  } else if (invite.claimed_at) {
    state = 'already_claimed';
  } else if (invite.declined_at || new Date(invite.expires_at) < new Date()) {
    state = 'expired';
  } else if (user && user.email?.toLowerCase() !== invite.email.toLowerCase()) {
    state = 'wrong_user';
  } else {
    state = 'ready';
  }

  return (
    <AuthShell backToHome={false}>
      <ClaimInviteClient
        token={token}
        salonName={salonName}
        email={invite?.email ?? ''}
        state={state}
        isLoggedIn={!!user}
        currentUserEmail={user?.email ?? null}
      />
    </AuthShell>
  );
}
