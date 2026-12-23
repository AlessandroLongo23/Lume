import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';

// Daily, before the salons open: puts the day's client birthdays in the
// notification bell. See supabase/migrations/2026_12_23_birthday_notifications.sql.
// Running it twice on the same day adds nothing.
//
// Triggered by Vercel Cron (vercel.json), which sends the CRON_SECRET bearer.
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(request: NextRequest) {
  const auth = request.headers.get('authorization');
  if (!process.env.CRON_SECRET || auth !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { data, error } = await createAdminClient().rpc('notify_birthdays');
  if (error) {
    console.error('birthday-notifications failed', error);
    return NextResponse.json({ error: 'failed' }, { status: 500 });
  }
  return NextResponse.json({ added: data });
}
