import { NextResponse } from 'next/server';
import type Stripe from 'stripe';
import { createClient as createServerClient } from '@/lib/supabase/server';
import { getStripe } from '@/lib/stripe/client';
import { canManageSalon } from '@/lib/auth/roles';
import { createAdminClient } from '@/lib/supabase/admin';

export async function POST() {
  try {
    const supabase = await createServerClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: 'Non autenticato' }, { status: 401 });
    }

    const supabaseAdmin = createAdminClient();
    const { data: profile } = await supabaseAdmin
      .from('profiles')
      .select('salon_id, role')
      .eq('id', user.id)
      .single();

    if (!profile || !profile.salon_id || !canManageSalon(profile.role)) {
      return NextResponse.json({ error: 'Solo il proprietario può gestire l\'abbonamento.' }, { status: 403 });
    }

    const { data: salon } = await supabaseAdmin
      .from('salons')
      .select('stripe_customer_id, stripe_subscription_id, subscription_status')
      .eq('id', profile.salon_id)
      .single();

    if (!salon?.stripe_customer_id) {
      return NextResponse.json({ error: 'Nessun abbonamento attivo.' }, { status: 400 });
    }

    const origin = process.env.NEXT_PUBLIC_APP_URL || '';
    const stripe = getStripe();

    // Plan and interval changes go through /api/stripe/change-plan, which
    // knows the operator tiers; the portal is for card, invoices and VAT data.
    const params: Stripe.BillingPortal.SessionCreateParams = {
      customer: salon.stripe_customer_id,
      return_url: `${origin}/admin/subscribe`,
    };

    const session = await stripe.billingPortal.sessions.create(params);

    return NextResponse.json({ url: session.url });
  } catch (error) {
    console.error('Portal error:', error);
    return NextResponse.json({ error: 'Errore durante l\'apertura del portale.' }, { status: 500 });
  }
}
