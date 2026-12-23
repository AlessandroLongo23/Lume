import 'server-only';
import { randomBytes } from 'node:crypto';
import type { AdminClient } from '@/lib/supabase/admin';
import { sendMembershipInviteEmail } from '@/lib/email/membershipInvite';

const MAX_INVITES_PER_HOUR = 10;

export type InviteResult = 'sent' | 'rate_limited';

/**
 * Replaces any open invite for this address with a new one and emails it.
 * Throws when the row can't be written or the email can't be sent.
 */
export async function issueMembershipInvite(
  admin: AdminClient,
  params: {
    salonId: string;
    email: string;
    invitedBy: string;
    firstName: string | null;
    /** Site the owner is on; the link in the email opens there. */
    origin: string;
  },
): Promise<InviteResult> {
  const email = params.email.trim().toLowerCase();

  const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const { count, error: countError } = await admin
    .from('pending_membership_invites')
    .select('id', { count: 'exact', head: true })
    .eq('salon_id', params.salonId)
    .gte('created_at', since);
  if (countError) throw countError;
  if ((count ?? 0) >= MAX_INVITES_PER_HOUR) return 'rate_limited';

  const { error: revokeError } = await admin
    .from('pending_membership_invites')
    .update({ declined_at: new Date().toISOString() })
    .eq('salon_id', params.salonId)
    .eq('email', email)
    .is('claimed_at', null)
    .is('declined_at', null);
  if (revokeError) throw revokeError;

  const token = randomBytes(32).toString('base64url');
  const { error: insertError } = await admin
    .from('pending_membership_invites')
    .insert({
      token,
      salon_id:    params.salonId,
      email,
      target_role: 'operator',
      invited_by:  params.invitedBy,
    });
  if (insertError) throw insertError;

  const [{ data: salon }, { data: inviter }] = await Promise.all([
    admin.from('salons').select('name').eq('id', params.salonId).single(),
    admin.from('profiles').select('first_name, last_name').eq('id', params.invitedBy).maybeSingle(),
  ]);

  await sendMembershipInviteEmail({
    toEmail:     email,
    toFirstName: params.firstName || 'Operatore',
    ownerName:   [inviter?.first_name, inviter?.last_name].filter(Boolean).join(' ') || 'Il titolare del salone',
    salonName:   salon?.name ?? 'il salone',
    token,
    baseUrl:     params.origin,
  });
  return 'sent';
}
