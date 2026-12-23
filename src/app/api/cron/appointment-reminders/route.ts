import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { sendDueReminders } from '@/lib/reminders/sendDueReminders';

// Every 15 minutes: sends the appointment reminders that came due (see
// src/lib/reminders/sendDueReminders.ts). Idempotent: a fiche is claimed
// before sending, so overlapping runs never send twice.
//
// Triggered by Vercel Cron (vercel.json), which sends the CRON_SECRET bearer.
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(request: NextRequest) {
  const auth = request.headers.get('authorization');
  if (!process.env.CRON_SECRET || auth !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    return NextResponse.json(await sendDueReminders(createAdminClient()));
  } catch (e) {
    console.error('appointment-reminders failed', e);
    return NextResponse.json({ error: 'failed' }, { status: 500 });
  }
}
