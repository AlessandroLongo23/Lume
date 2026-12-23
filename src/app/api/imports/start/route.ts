import { NextRequest, NextResponse, after } from 'next/server';
import { createClient as createServerClient } from '@/lib/supabase/server';
import { getCallerProfile } from '@/lib/gateway/getCallerProfile';
import { isSalonStaff } from '@/lib/auth/roles';
import { claimJob } from '@/lib/imports/core/importRun';
import { runProcessImport } from '@/lib/imports/core/runProcess';
import { createAdminClient } from '@/lib/supabase/admin';

export const maxDuration = 300; // seconds — covers parse + LLM call + DB writes

/**
 * POST /api/imports/start  { jobId }
 *
 * Verifies the file was uploaded, claims the job, and runs the parse + LLM
 * mapping in the background via after(). The browser is redirected to the
 * review page immediately and watches Realtime updates on the import_jobs row
 * to know when the preview is ready.
 *
 * The review page posts here again while the job is being read. The claim turns
 * that into a no-op (409) unless the previous run was killed by the time limit.
 */
export async function POST(request: NextRequest) {
  try {
    const supabase = await createServerClient();
    const profile = await getCallerProfile(supabase);

    if (!profile || !isSalonStaff(profile.role)) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 403 });
    }

    const body = await request.json();
    const jobId = typeof body?.jobId === 'string' ? body.jobId : '';
    if (!jobId) return NextResponse.json({ success: false, error: 'jobId mancante' }, { status: 400 });

    const admin = createAdminClient();
    const { data: job, error } = await admin
      .from('import_jobs')
      .select('id, salon_id, onboarding_id, storage_path')
      .eq('id', jobId)
      .single();

    if (error || !job) return NextResponse.json({ success: false, error: 'Job non trovato' }, { status: 404 });
    if (job.salon_id !== profile.salon_id) {
      return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 });
    }
    if (job.onboarding_id) {
      return NextResponse.json({ success: false, error: "Il file fa parte dell'importazione iniziale" }, { status: 409 });
    }

    // Verify the upload landed by listing the parent folder
    const folder = job.storage_path.split('/').slice(0, -1).join('/');
    const filename = job.storage_path.split('/').pop()!;
    const { data: listing } = await admin.storage.from('imports').list(folder, { search: filename });
    const found = (listing ?? []).some((f) => f.name === filename);
    if (!found) {
      return NextResponse.json({ success: false, error: 'File non caricato' }, { status: 400 });
    }

    const run = await claimJob(admin, jobId, { from: ['uploading', 'queued'], to: 'parsing' });
    if (!run) return NextResponse.json({ success: false, error: 'Lettura del file già avviata' }, { status: 409 });

    // Run the heavy work after the response is sent. Realtime drives the UI.
    after(() => runProcessImport(jobId, run));

    return NextResponse.json({ success: true });
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Unknown error';
    console.error('[imports/start] error:', msg);
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
