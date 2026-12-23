import { NextRequest, NextResponse, after } from 'next/server';
import { createClient as createServerClient } from '@/lib/supabase/server';
import { getCallerProfile } from '@/lib/gateway/getCallerProfile';
import { isOwner } from '@/lib/auth/roles';
import { claimOnboarding, updateClaimedOnboarding } from '@/lib/imports/core/importRun';
import { prepareUploads } from '@/lib/imports/onboarding/prepareUploads';
import { runOnboarding } from '@/lib/imports/onboarding/runOnboarding';
import { createAdminClient } from '@/lib/supabase/admin';

export const maxDuration = 300;

/**
 * POST /api/onboarding/imports/start  { onboardingId }
 *
 * Claims the onboarding, takes the uploaded files in (see `prepareUploads`) and
 * runs the import in the background.
 */
export async function POST(request: NextRequest) {
  try {
    const supabase = await createServerClient();
    const profile = await getCallerProfile(supabase);
    if (!profile || !isOwner(profile.role)) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 403 });
    }

    const body = await request.json();
    const onboardingId = typeof body?.onboardingId === 'string' ? body.onboardingId : '';
    if (!onboardingId) {
      return NextResponse.json({ success: false, error: 'onboardingId mancante' }, { status: 400 });
    }

    const admin = createAdminClient();

    // Auth-check the parent
    const { data: parent } = await admin
      .from('onboarding_imports')
      .select('id, salon_id')
      .eq('id', onboardingId)
      .maybeSingle();
    if (!parent) {
      return NextResponse.json({ success: false, error: 'Onboarding non trovato' }, { status: 404 });
    }
    if (parent.salon_id !== profile.salon_id) {
      return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 });
    }

    const startedAt = await claimOnboarding(admin, onboardingId, { from: ['uploading'], status: 'classifying' });
    if (!startedAt) {
      return NextResponse.json({ success: false, error: "L'importazione è già partita" }, { status: 409 });
    }

    // Before the response, so that a failed upload is reported on the upload screen.
    await prepareUploads(admin, onboardingId);
    const { data: files, error: filesError } = await admin
      .from('import_jobs')
      .select('status')
      .eq('onboarding_id', onboardingId);
    if (filesError) throw new Error(filesError.message);
    if (files.every((f) => f.status === 'failed')) {
      await updateClaimedOnboarding(admin, onboardingId, startedAt, {
        status: 'failed',
        failure_reason: 'Nessun file caricato',
      });
      return NextResponse.json({ success: false, error: 'Nessun file caricato' }, { status: 400 });
    }

    // Run classify → process → commit in the background. The browser is
    // redirected to the progress screen immediately and watches the parent
    // row via polling.
    after(() => runOnboarding(onboardingId, profile.salon_id, startedAt));

    return NextResponse.json({ success: true, fileCount: files.length });
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Unknown error';
    console.error('[onboarding/imports/start] error:', msg);
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
