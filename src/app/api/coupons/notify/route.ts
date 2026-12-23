import { NextRequest, NextResponse } from 'next/server';
import { Resend } from 'resend';
import { createClient as createServerClient } from '@/lib/supabase/server';
import { getCallerProfile } from '@/lib/gateway/getCallerProfile';
import { isSalonStaff } from '@/lib/auth/roles';
import { salonSender } from '@/lib/email/sender';
import { loadSenderSalon } from '@/lib/server/loadSenderSalon';
import { createAdminClient } from '@/lib/supabase/admin';
import { romeDate } from '@/lib/utils/rome-time';

const resend = new Resend(process.env.RESEND_API_KEY);

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export async function POST(request: NextRequest) {
  try {
    const supabase = await createServerClient();
    const caller = await getCallerProfile(supabase);
    if (!caller || !isSalonStaff(caller.role)) {
      return NextResponse.json({ success: false, error: 'Non autorizzato' }, { status: 403 });
    }

    const { to, firstName, kind, validUntil, message } = await request.json() as {
      to: string;
      firstName?: string;
      kind: 'gift' | 'gift_card';
      validUntil: string;
      message: string;
    };

    if (!to || !message || !validUntil) {
      return NextResponse.json({ success: false, error: 'Campi obbligatori mancanti' }, { status: 400 });
    }
    const salon = await loadSenderSalon(createAdminClient(), caller.salon_id);

    const safeFirstName = escapeHtml(firstName ?? '');
    const safeSalon = escapeHtml(salon.name);
    const safeMessage = escapeHtml(message).replace(/\n/g, '<br/>');
    const safeUntil = romeDate(new Date(validUntil));

    const heading = kind === 'gift_card' ? 'Hai ricevuto una gift card!' : 'Hai ricevuto un coupon!';

    const html = `
      <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif; margin: 0; padding: 0; background:#f4f4f4;">
        <table align="center" border="0" cellpadding="0" cellspacing="0" width="600" style="border-collapse: collapse; margin-top:24px; background:#ffffff; border-radius:8px; overflow:hidden;">
          <tr><td style="padding:32px 28px; background:#6366F1; color:#ffffff;">
            <h1 style="margin:0; font-size:22px; font-weight:600;">${heading}</h1>
            <p style="margin:6px 0 0; font-size:14px; opacity:0.9;">da ${safeSalon}</p>
          </td></tr>
          <tr><td style="padding:28px;">
            <p style="margin:0 0 16px; font-size:16px; color:#18181b;">Ciao ${safeFirstName || ''},</p>
            <p style="margin:0 0 20px; font-size:15px; line-height:1.6; color:#3f3f46;">${safeMessage}</p>
            <p style="margin:0 0 8px; font-size:13px; color:#71717a;"><strong>Valido fino al:</strong> ${safeUntil}</p>
            <p style="margin:24px 0 0; font-size:13px; color:#a1a1aa;">Mostra questa email al salone per riscattare il tuo regalo.</p>
          </td></tr>
        </table>
      </body>
    `;

    const subject = kind === 'gift_card'
      ? `Hai ricevuto una gift card da ${salon.name}`
      : `Hai ricevuto un coupon da ${salon.name}`;

    const { error } = await resend.emails.send({
      ...salonSender(salon),
      to: [to],
      subject,
      html,
    });

    if (error) {
      console.error({ error });
      return NextResponse.json({ success: false, error: 'Invio email fallito' }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Unknown error';
    console.error('Error sending coupon notification:', error);
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
