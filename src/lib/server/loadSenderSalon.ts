import 'server-only';
import type { AdminClient } from '@/lib/supabase/admin';
import type { SenderSalon } from '@/lib/email/sender';

/** The salon's name and email settings, for salonSender(). Throws when the salon cannot be read. */
export async function loadSenderSalon(admin: AdminClient, salonId: string): Promise<SenderSalon> {
  const { data, error } = await admin
    .from('salons')
    .select('name, email_notifications')
    .eq('id', salonId)
    .single();
  if (error) throw error;
  return data;
}
