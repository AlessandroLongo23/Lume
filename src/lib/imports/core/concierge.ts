import 'server-only';
import { Resend } from 'resend';
import type { AdminClient } from '@/lib/supabase/admin';
import { LUME_SENDER } from '@/lib/email/sender';

/**
 * Tells the Lume team that a file needs a manual import. Never throws: the file
 * stays in Storage and the job stays in 'needs_concierge', so a missing address
 * or a refused email is logged as an error and the import goes on.
 */
export async function forwardToConcierge(supabase: AdminClient, jobId: string): Promise<void> {
  try {
    const to = process.env.NOTIFICATION_EMAIL;
    const apiKey = process.env.RESEND_API_KEY;
    if (!to || !apiKey) {
      throw new Error(`${to ? 'RESEND_API_KEY' : 'NOTIFICATION_EMAIL'} is not set, nobody was notified`);
    }

    const { data: job, error: jobError } = await supabase
      .from('import_jobs')
      .select('salon_id, created_by, storage_path, source_filename, source_sheet_name, source_size_bytes, entity, onboarding_id, failure_reason')
      .eq('id', jobId)
      .single();
    if (jobError) throw new Error(jobError.message);

    const { data: signed } = await supabase.storage.from('imports').createSignedUrl(job.storage_path, 60 * 60 * 24 * 7);

    // Resend reports a refused email in `error`, it does not throw.
    const { error } = await new Resend(apiKey).emails.send({
      from: LUME_SENDER,
      to: [to],
      subject: `[Lume Migration, needs_concierge] salon ${job.salon_id}`,
      text: [
        'Un import automatico non è andato a buon fine e richiede un intervento manuale.',
        '',
        `Salon ID:   ${job.salon_id}`,
        `Created by: ${job.created_by}`,
        `Job ID:     ${jobId}`,
        `Onboarding: ${job.onboarding_id ?? 'no'}`,
        `Entity:     ${job.entity ?? 'non riconosciuta'}`,
        `Filename:   ${job.source_filename}`,
        `Sheet:      ${job.source_sheet_name ?? 'n/a'}`,
        `Size:       ${job.source_size_bytes ?? 'n/a'} bytes`,
        `Reason:     ${job.failure_reason ?? 'n/a'}`,
        '',
        `Download (7 giorni): ${signed?.signedUrl ?? '(unavailable)'}`,
      ].join('\n'),
    });
    if (error) throw new Error(error.message);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`[concierge] notice not sent for import job ${jobId}:`, msg);
  }
}
