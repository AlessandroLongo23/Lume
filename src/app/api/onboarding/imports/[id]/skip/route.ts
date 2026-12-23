import { NextRequest, NextResponse } from 'next/server';
import { createClient as createServerClient } from '@/lib/supabase/server';
import { getCallerProfile } from '@/lib/gateway/getCallerProfile';
import { isOwner } from '@/lib/auth/roles';
import { OPEN_JOB_STATUSES } from '@/lib/imports/core/importRun';
import { createAdminClient } from '@/lib/supabase/admin';

/**
 * POST /api/onboarding/imports/:id/skip
 *
 * Marks the onboarding as skipped and stamps salons.onboarded_at +
 * onboarding_dismissed_at so the resolveWorkspace gate stops redirecting
 * the owner here. The "Importa i tuoi dati" sidebar entry can still bring
 * them back if they change their mind.
 *
 * Also cancels a running import. The run re-reads the parent before each file
 * and each job before each batch of rows, so it stops there; the rows already
 * added stay. Every write of the run is conditional, so it cannot bring the
 * import back to 'completed'.
 */
export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const supabase = await createServerClient();
    const profile = await getCallerProfile(supabase);
    if (!profile || !isOwner(profile.role)) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 403 });
    }

    const { id } = await params;
    const admin = createAdminClient();

    const { data: parent } = await admin
      .from('onboarding_imports')
      .select('id, salon_id')
      .eq('id', id)
      .maybeSingle();
    if (!parent) {
      return NextResponse.json({ success: false, error: 'Not found' }, { status: 404 });
    }
    if (parent.salon_id !== profile.salon_id) {
      return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 });
    }

    const now = new Date().toISOString();
    // An import that finished before the cancel arrived stays finished.
    const { error: skipError } = await admin
      .from('onboarding_imports')
      .update({ status: 'skipped', completed_at: now })
      .eq('id', id)
      .not('status', 'in', '(completed,failed)');
    if (skipError) throw new Error(skipError.message);

    // After the parent: a run that finds its file cancelled must not take another.
    const { error: jobsError } = await admin
      .from('import_jobs')
      .update({ status: 'cancelled', completed_at: now })
      .eq('onboarding_id', id)
      .in('status', OPEN_JOB_STATUSES);
    if (jobsError) throw new Error(jobsError.message);

    await admin
      .from('salons')
      .update({ onboarded_at: now, onboarding_dismissed_at: now })
      .eq('id', profile.salon_id);

    return NextResponse.json({ success: true });
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Unknown error';
    console.error('[onboarding/imports/:id/skip] error:', msg);
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
