import { NextResponse } from 'next/server';
import { createClient as createServerClient } from '@/lib/supabase/server';
import { getCallerProfile } from '@/lib/gateway/getCallerProfile';
import { getStripe } from '@/lib/stripe/client';
import { canManageSalon } from '@/lib/auth/roles';
import { createAdminClient } from '@/lib/supabase/admin';

export async function POST() {
  try {
    const caller = await getCallerProfile(await createServerClient());
    if (!caller || !canManageSalon(caller.role)) {
      return NextResponse.json({ error: 'Solo il titolare può riattivare l\'abbonamento.' }, { status: 403 });
    }
    const supabaseAdmin = createAdminClient();

    const { data: salon } = await supabaseAdmin
      .from('salons')
      .select('stripe_subscription_id')
      .eq('id', caller.salon_id)
      .single();

    if (!salon?.stripe_subscription_id) {
      return NextResponse.json({ error: 'Nessun abbonamento da riattivare.' }, { status: 400 });
    }

    await getStripe().subscriptions.update(salon.stripe_subscription_id, {
      cancel_at_period_end: false,
    });

    // Stamp the most recent open cancellation row as reactivated for retention reporting.
    const { data: latest } = await supabaseAdmin
      .from('subscription_cancellations')
      .select('id')
      .eq('salon_id', caller.salon_id)
      .is('reactivated_at', null)
      .order('canceled_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (latest?.id) {
      await supabaseAdmin
        .from('subscription_cancellations')
        .update({ reactivated_at: new Date().toISOString() })
        .eq('id', latest.id);
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('Reactivate error:', error);
    return NextResponse.json({ error: 'Errore durante la riattivazione dell\'abbonamento.' }, { status: 500 });
  }
}
