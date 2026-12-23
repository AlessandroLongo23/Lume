import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getSessionUser } from '@/lib/auth/session';
import { resolveWorkspace } from '@/lib/gateway/resolveWorkspace';

export async function GET(request: Request) {
  const { origin } = new URL(request.url);

  const supabase = await createClient();
  const user = await getSessionUser(supabase);

  if (!user) {
    return NextResponse.redirect(`${origin}/login`);
  }

  const result = await resolveWorkspace(user.id);
  return NextResponse.redirect(`${origin}${result.redirect}`);
}
