import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { clientIp, HOUR, withinRateLimits } from '@/lib/server/rateLimit';
import { phoneDigits } from '@/lib/utils/phone';

// Tells the booking wizard whether this phone or email may book, so the visitor
// knows before the summary. The answer reveals who is a client of the salon:
// it goes through here, counted per address, and not straight to the database.

const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/;

export async function POST(request: NextRequest) {
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ success: false, error: 'Richiesta non valida.' }, { status: 400 });
  }
  const { slug, phone, email } = body as Record<string, unknown>;
  const cleanSlug = typeof slug === 'string' ? slug.trim().toLowerCase() : '';
  const cleanPhone = typeof phone === 'string' ? phoneDigits(phone).slice(0, 15) : '';
  const cleanEmail = typeof email === 'string' ? email.trim().slice(0, 254) : '';
  if (!SLUG_RE.test(cleanSlug) || !cleanPhone) {
    return NextResponse.json({ success: false, error: 'Richiesta non valida.' }, { status: 400 });
  }

  const admin = createAdminClient();
  const allowed = await withinRateLimits(admin, [
    { name: 'booking-access:ip', value: clientIp(request), max: 20, windowSeconds: HOUR },
  ]);
  if (!allowed) {
    return NextResponse.json(
      { success: false, error: 'Troppi tentativi. Riprova tra un’ora o chiama il salone.' },
      { status: 429 },
    );
  }

  const { data: salon, error: salonError } = await admin
    .rpc('get_salon_by_slug', { p_slug: cleanSlug })
    .maybeSingle();
  if (salonError || !salon) {
    return NextResponse.json({ success: false, error: 'Salone non trovato.' }, { status: 404 });
  }

  const { data, error } = await admin.rpc('is_client_allowed_to_book', {
    p_salon_id: salon.id,
    p_phone: cleanPhone,
    p_email: cleanEmail || null,
  });
  if (error) {
    console.error('is_client_allowed_to_book failed:', error);
    return NextResponse.json(
      { success: false, error: "Impossibile verificare l'accesso. Riprova." },
      { status: 500 },
    );
  }
  return NextResponse.json({ success: true, allowed: data });
}
