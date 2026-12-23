import { NextRequest, NextResponse } from 'next/server';
import { createClient as createServerClient } from '@/lib/supabase/server';
import { getCallerProfile } from '@/lib/gateway/getCallerProfile';
import { isSalonStaff } from '@/lib/auth/roles';
import { OPEN_JOB_STATUSES } from '@/lib/imports/core/importRun';
import { createAdminClient } from '@/lib/supabase/admin';

/**
 * POST /api/imports/[jobId]/cancel: the user abandons the import.
 * Marks the job cancelled and removes the uploaded file from Storage. A run in
 * progress sees the new status at its next write and stops there; the rows it
 * already added stay.
 */
export async function POST(
  _request: NextRequest,
  ctx: { params: Promise<{ jobId: string }> },
) {
  try {
    const supabase = await createServerClient();
    const profile = await getCallerProfile(supabase);

    if (!profile || !isSalonStaff(profile.role)) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 403 });
    }

    const { jobId } = await ctx.params;
    const admin = createAdminClient();

    const { data: job } = await admin
      .from('import_jobs')
      .select('id, salon_id, storage_path')
      .eq('id', jobId)
      .single();

    if (!job) return NextResponse.json({ success: false, error: 'Job non trovato' }, { status: 404 });
    if (job.salon_id !== profile.salon_id) {
      return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 });
    }
    // Conditional, so an import that finishes in the meantime stays finished.
    const { data: cancelled, error: cancelError } = await admin
      .from('import_jobs')
      .update({ status: 'cancelled', completed_at: new Date().toISOString() })
      .eq('id', jobId)
      .not('status', 'in', '(completed,partial_failure)')
      .select('id');
    if (cancelError) throw new Error(cancelError.message);
    if (cancelled.length === 0) {
      return NextResponse.json({ success: false, error: "L'importazione è già terminata" }, { status: 409 });
    }

    // The sheets of one workbook share the uploaded file: keep it while another needs it.
    if (job.storage_path !== 'pending') {
      const { count, error: siblingsError } = await admin
        .from('import_jobs')
        .select('id', { count: 'exact', head: true })
        .eq('storage_path', job.storage_path)
        .in('status', [...OPEN_JOB_STATUSES, 'needs_concierge']);
      if (!siblingsError && count === 0) await admin.storage.from('imports').remove([job.storage_path]);
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Unknown error';
    console.error('[imports/cancel] error:', msg);
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
