import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getCallerProfile } from '@/lib/gateway/getCallerProfile';
import { isSalonStaff } from '@/lib/auth/roles';
import { createPreviewToken } from '@/lib/clientApp/previewLink';
import { requestOrigin } from '@/lib/clientApp/origin';

/**
 * POST /api/settings/app-preview-link
 *
 * A 24-hour link to the client-app preview of the caller's salon, shown as a
 * QR on the "App clienti" page so staff can try the app on their own phone.
 * Read-only for everyone who opens it; no write happens here.
 */
export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const caller = await getCallerProfile(supabase);
  if (!caller || !isSalonStaff(caller.role)) {
    return NextResponse.json({ error: 'Non autorizzato' }, { status: 403 });
  }
  const { token, expiresAt } = createPreviewToken(caller.salon_id);
  return NextResponse.json({
    url: `${requestOrigin(request)}/anteprima/${token}`,
    expiresAt: new Date(expiresAt).toISOString(),
  });
}
