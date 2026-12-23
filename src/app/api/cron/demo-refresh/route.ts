import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';

// Daily: keeps the demo salon ("Test Salone Demo", used for prospect demos)
// around today's date: last week completed, the next two weeks booked. See
// supabase/migrations/2026_12_21_demo_roll_forward.sql. The function refuses
// any salon not flagged is_test.
//
// Triggered by Vercel Cron (vercel.json), which sends the CRON_SECRET bearer.
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** Same id as scripts/demo/create-demo-user.ts. */
const DEMO_SALON_ID = '984686e9-9765-40d2-aeb9-c62fbbd64e17';

export async function GET(request: NextRequest) {
  const auth = request.headers.get('authorization');
  if (!process.env.CRON_SECRET || auth !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { data, error } = await createAdminClient().rpc('demo_roll_forward', { p_salon_id: DEMO_SALON_ID });
  if (error) {
    console.error('demo-refresh failed', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ ok: true, result: data });
}
