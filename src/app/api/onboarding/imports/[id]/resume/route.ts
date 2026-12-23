import { NextRequest, NextResponse, after } from 'next/server';
import { createClient as createServerClient } from '@/lib/supabase/server';
import { getCallerProfile } from '@/lib/gateway/getCallerProfile';
import { isOwner } from '@/lib/auth/roles';
import { claimOnboarding } from '@/lib/imports/core/importRun';
import { runOnboarding } from '@/lib/imports/onboarding/runOnboarding';
import { createAdminClient } from '@/lib/supabase/admin';

export const maxDuration = 300;

/**
 * How long the tab that is uploading has to finish and call /start. After that
 * nobody is coming, and the import goes on with the files that arrived.
 */
const UPLOAD_WINDOW_MS = 15 * 60 * 1000;

/**
 * POST /api/onboarding/imports/:id/resume
 *
 * Continues an onboarding whose run is gone, for example killed at the time
 * limit. The page posts here on load and every 30 seconds while the import is in
 * progress. `claimOnboarding` lets one run through: while another is alive the
 * answer is `resumed: false` and nothing starts.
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
      .select('id, salon_id, status, created_at')
      .eq('id', id)
      .maybeSingle();
    if (!parent) {
      return NextResponse.json({ success: false, error: 'Not found' }, { status: 404 });
    }
    if (parent.salon_id !== profile.salon_id) {
      return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 });
    }

    const isUploading = parent.status === 'uploading' || parent.status === 'pending';
    if (isUploading && Date.now() - new Date(parent.created_at).getTime() < UPLOAD_WINDOW_MS) {
      return NextResponse.json({ success: true, resumed: false });
    }

    const startedAt = await claimOnboarding(
      admin,
      id,
      isUploading ? { from: ['uploading', 'pending'], status: 'classifying' } : undefined,
    );
    if (startedAt) after(() => runOnboarding(id, profile.salon_id, startedAt));
    return NextResponse.json({ success: true, resumed: startedAt !== null });
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Unknown error';
    console.error('[onboarding/imports/:id/resume] error:', msg);
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
