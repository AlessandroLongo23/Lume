import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getSessionUser } from '@/lib/auth/session';
import { createAdminClient } from '@/lib/supabase/admin';

/**
 * The signed-in person's upcoming appointments in every salon where they are
 * a client.
 *
 * Read with the service role, because a client who is not staff has no policy
 * on `clients`. Ownership is the `user_id` filter in step 1: step 2 only uses
 * the ids found there.
 */
export async function GET() {
  try {
    const supabase = await createClient();
    const user = await getSessionUser(supabase);

    if (!user) {
      return NextResponse.json({ error: 'Non autenticato' }, { status: 401 });
    }

    // Step 1: find all client records linked to this auth user, with salon info
    const admin = createAdminClient();
    const { data: clientRows, error: clientError } = await admin
      .from('clients')
      .select('id, salon_id, salons(id, name)')
      .eq('user_id', user.id);

    if (clientError) {
      console.error('client-dashboard clients query error:', clientError);
      return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
    }

    if (!clientRows?.length) {
      return NextResponse.json([]);
    }

    // Build a map from client_id → salon info for enriching fiche results
    const clientSalonMap = new Map(
      clientRows.map((c) => [c.id, c.salons ?? { id: c.salon_id, name: 'Salone' }] as const),
    );

    const clientIds = clientRows.map((c) => c.id);

    // Step 2: fetch upcoming fiches for those client IDs
    const { data: fiches, error: fichesError } = await admin
      .from('fiches')
      .select('id, datetime, status, client_id')
      .in('client_id', clientIds)
      .gte('datetime', new Date().toISOString())
      .order('datetime', { ascending: true });

    if (fichesError) {
      console.error('client-dashboard fiches query error:', fichesError);
      return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
    }

    // Step 3: enrich each fiche with the salon name
    const result = (fiches ?? []).map((f) => {
      const salon = clientSalonMap.get(f.client_id);
      return {
        id:        f.id,
        datetime:  f.datetime,
        status:    f.status,
        salonId:   salon?.id   ?? null,
        salonName: salon?.name ?? 'Salone',
      };
    });

    return NextResponse.json(result);
  } catch (error) {
    console.error('client-dashboard error:', error);
    return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
  }
}
