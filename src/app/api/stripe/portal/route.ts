import { NextRequest, NextResponse } from 'next/server';
import type Stripe from 'stripe';
import { createClient as createServerClient } from '@/lib/supabase/server';
import { getCallerProfile } from '@/lib/gateway/getCallerProfile';
import { getStripe } from '@/lib/stripe/client';
import { canManageSalon } from '@/lib/auth/roles';
import { createAdminClient } from '@/lib/supabase/admin';
import { requestOrigin } from '@/lib/utils/request-origin';

export async function POST(request: NextRequest) {
  try {
    const caller = await getCallerProfile(await createServerClient());
    if (!caller || !canManageSalon(caller.role)) {
      return NextResponse.json({ error: 'Solo il titolare può gestire l\'abbonamento.' }, { status: 403 });
    }
    const supabaseAdmin = createAdminClient();

    const { data: salon } = await supabaseAdmin
      .from('salons')
      .select('stripe_customer_id')
      .eq('id', caller.salon_id)
      .single();

    if (!salon?.stripe_customer_id) {
      return NextResponse.json({ error: 'Nessun abbonamento attivo.' }, { status: 400 });
    }

    const stripe = getStripe();

    // Plan and interval changes go through /api/stripe/change-plan, which
    // knows the operator tiers; the portal is for card, invoices and VAT data.
    const params: Stripe.BillingPortal.SessionCreateParams = {
      customer: salon.stripe_customer_id,
      return_url: `${requestOrigin(request)}/admin/subscribe`,
    };

    const session = await stripe.billingPortal.sessions.create(params);

    return NextResponse.json({ url: session.url });
  } catch (error) {
    console.error('Portal error:', error);
    return NextResponse.json({ error: 'Errore durante l\'apertura del portale.' }, { status: 500 });
  }
}
