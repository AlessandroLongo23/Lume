import { NextRequest, NextResponse } from 'next/server';
import { Resend } from 'resend';
import { createClient } from '@/lib/supabase/server';
import { getSessionUser } from '@/lib/auth/session';
import { getCallerProfile } from '@/lib/gateway/getCallerProfile';
import { LUME_SENDER } from '@/lib/email/sender';

const NOT_SENT = 'Non siamo riusciti a ricevere i file. Riprova tra qualche minuto.';

interface MigrationFile {
  fileName: string;
  fileBase64: string;
}

function isMigrationFile(value: unknown): value is MigrationFile {
  const file = value as Partial<MigrationFile> | null;
  return typeof file?.fileName === 'string' && typeof file.fileBase64 === 'string' && file.fileBase64 !== '';
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * POST /api/migration  { files: [{ fileName, fileBase64 }] }
 *
 * Emails the files to the Lume team, who import them by hand. The email is the
 * only copy, so the answer is a success only once Resend has accepted it.
 */
export async function POST(request: NextRequest) {
  try {
    const body: { files?: unknown } | null = await request.json().catch(() => null);
    const files = body?.files;

    if (!Array.isArray(files) || files.length === 0 || !files.every(isMigrationFile)) {
      return NextResponse.json({ error: 'I file non sono leggibili. Sceglili di nuovo e riprova.' }, { status: 400 });
    }

    // Securely resolve user identity from the session cookie
    const supabase = await createClient();
    const user = await getSessionUser(supabase);

    if (!user) {
      return NextResponse.json({ error: 'Accedi di nuovo per inviare i file.' }, { status: 401 });
    }

    const to = process.env.NOTIFICATION_EMAIL;
    const apiKey = process.env.RESEND_API_KEY;
    if (!to || !apiKey) {
      console.error(`[migration] ${to ? 'RESEND_API_KEY' : 'NOTIFICATION_EMAIL'} is not set, files not forwarded`);
      return NextResponse.json({ error: NOT_SENT }, { status: 503 });
    }

    const caller = await getCallerProfile(supabase);
    const salonId = caller?.salon_id ?? 'N/A';
    const timestamp = new Date().toLocaleString('it-IT', { timeZone: 'Europe/Rome' });

    const html = `
<!DOCTYPE html>
<html lang="it">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
<body style="margin:0;padding:0;background:#f4f4f5;font-family:'Segoe UI',Arial,sans-serif;">
  <table align="center" width="600" cellpadding="0" cellspacing="0" style="margin:32px auto;border-radius:12px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,0.08);background:#ffffff;">
    <tr>
      <td style="background:#6366f1;padding:32px 40px;">
        <h1 style="margin:0;color:#ffffff;font-size:22px;font-weight:600;letter-spacing:-0.5px;">
          Lume: richiesta migrazione dati
        </h1>
        <p style="margin:6px 0 0;color:rgba(255,255,255,0.75);font-size:14px;">${timestamp}</p>
      </td>
    </tr>
    <tr>
      <td style="padding:32px 40px;">
        <table width="100%" cellpadding="0" cellspacing="0">
          <tr>
            <td style="padding-bottom:24px;">
              <p style="margin:0 0 8px;font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:1px;color:#71717a;">Identità utente</p>
              <table cellpadding="0" cellspacing="0">
                <tr>
                  <td style="padding:4px 0;font-size:14px;color:#3f3f46;width:90px;">User ID</td>
                  <td style="padding:4px 0;font-size:13px;color:#18181b;font-family:monospace;font-weight:600;">${user.id}</td>
                </tr>
                <tr>
                  <td style="padding:4px 0;font-size:14px;color:#3f3f46;">Email</td>
                  <td style="padding:4px 0;font-size:14px;color:#18181b;">${escapeHtml(user.email ?? 'N/A')}</td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding-bottom:24px;border-top:1px solid #f0f0f0;padding-top:24px;">
              <p style="margin:0 0 8px;font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:1px;color:#71717a;">Salone da importare</p>
              <div style="display:inline-block;padding:8px 16px;border-radius:8px;background:#eef2ff;border:1px solid #c7d2fe;">
                <span style="font-size:15px;font-family:monospace;font-weight:700;color:#4f46e5;">${salonId}</span>
              </div>
              <p style="margin:8px 0 0;font-size:12px;color:#71717a;">Usa questo salon_id per eseguire gli script SQL di seed.</p>
            </td>
          </tr>
          <tr>
            <td style="border-top:1px solid #f0f0f0;padding-top:24px;">
              <p style="margin:0 0 8px;font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:1px;color:#71717a;">File allegati (${files.length})</p>
              ${files.map((f, i) => `<p style="margin:${i > 0 ? '4px' : '0'} 0 0;font-size:14px;color:#18181b;">${escapeHtml(f.fileName)}</p>`).join('')}
            </td>
          </tr>
        </table>
      </td>
    </tr>
    <tr>
      <td style="padding:16px 40px;background:#fafafa;border-top:1px solid #f0f0f0;">
        <p style="margin:0;font-size:12px;color:#a1a1aa;text-align:center;">Notifica automatica da Lume · lumeapp.it</p>
      </td>
    </tr>
  </table>
</body>
</html>`;

    const fileList = files.map((f) => `  - ${f.fileName}`).join('\n');
    const text = `Lume: richiesta migrazione dati\n\nData: ${timestamp}\n\nUser ID: ${user.id}\nEmail: ${user.email ?? 'N/A'}\nSalon ID (usa questo per il seed SQL): ${salonId}\n\nFile allegati (${files.length}):\n${fileList}`;

    // Resend reports a refused email in `error`, it does not throw.
    const { error } = await new Resend(apiKey).emails.send({
      from: LUME_SENDER,
      to: [to],
      subject: `[Lume Migration] Dati da importare, salon ${salonId}`,
      html,
      text,
      attachments: files.map((f) => ({ filename: f.fileName, content: f.fileBase64 })),
    });
    if (error) {
      console.error('[migration] Resend error:', error.message);
      return NextResponse.json({ error: NOT_SENT }, { status: 502 });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('[migration] Unexpected error:', error);
    return NextResponse.json({ error: NOT_SENT }, { status: 500 });
  }
}
