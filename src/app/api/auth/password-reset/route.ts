import { after, NextResponse, type NextRequest } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { clientIp, HOUR, withinRateLimits } from '@/lib/server/rateLimit';
import { sendPasswordResetEmail } from '@/lib/email/passwordReset';
import { requestOrigin } from '@/lib/utils/request-origin';

/**
 * Emails a link to choose a new password. Body: { email }.
 *
 * The answer is the same whether or not the address has an account, and the
 * lookup runs after the response, so neither the text nor the timing tells who
 * uses Lume.
 */
export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ error: "Inserisci un'email valida." }, { status: 400 });
  }

  const admin = createAdminClient();
  const allowed = await withinRateLimits(admin, [
    { name: 'password-reset:ip', value: clientIp(request), max: 20, windowSeconds: HOUR },
    { name: 'password-reset:email', value: email, max: 3, windowSeconds: HOUR },
  ]);
  if (!allowed) {
    return NextResponse.json({ error: "Troppe richieste. Riprova tra un'ora." }, { status: 429 });
  }

  const origin = requestOrigin(request);
  after(async () => {
    const { data, error } = await admin.auth.admin.generateLink({ type: 'recovery', email });
    if (error) {
      if (error.code !== 'user_not_found') console.error('Password reset link failed:', error);
      return;
    }
    // In the fragment, so the token never reaches a server log.
    const resetUrl = `${origin}/reset-password#token=${encodeURIComponent(data.properties.hashed_token)}`;
    try {
      await sendPasswordResetEmail({ toEmail: email, resetUrl });
    } catch (sendError) {
      console.error('Password reset email failed:', sendError);
    }
  });

  return NextResponse.json({ success: true });
}
