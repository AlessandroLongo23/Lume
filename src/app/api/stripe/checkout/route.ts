import { NextRequest, NextResponse } from 'next/server';
import { createClient as createServerClient } from '@/lib/supabase/server';
import { getStripe } from '@/lib/stripe/client';
import { countActiveOperators, resolvePriceId } from '@/lib/stripe/prices';
import { isPlanTier, tierForOperatorCount, tierRank } from '@/lib/stripe/tiers';
import { canManageSalon } from '@/lib/auth/roles';
import { createAdminClient } from '@/lib/supabase/admin';

export async function POST(request: NextRequest) {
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

    // `plan` is the billing interval; `tier` is optional and may only be at or
    // above the tier the salon's active operators require.
    const { plan, tier: requestedTier } = await request.json();
    if (plan !== 'monthly' && plan !== 'yearly') {
      return NextResponse.json({ error: 'Piano non valido.' }, { status: 400 });
    }
    const requiredTier = tierForOperatorCount(await countActiveOperators(supabaseAdmin, profile.salon_id));
    const tier = isPlanTier(requestedTier) && tierRank(requestedTier) > tierRank(requiredTier)
      ? requestedTier
      : requiredTier;
    const priceId = await resolvePriceId(tier, plan);

    const { data: salon } = await supabaseAdmin
      .from('salons')
      .select('id, stripe_customer_id, name')
      .eq('id', profile.salon_id)
      .single();

    if (!salon) {
      return NextResponse.json({ error: 'Salone non trovato.' }, { status: 404 });
    }

    // Create or reuse Stripe Customer
    let customerId = salon.stripe_customer_id;
    if (!customerId) {
      const customer = await getStripe().customers.create({
        email: user.email,
        name: salon.name,
        metadata: { salon_id: salon.id },
      });
      customerId = customer.id;

      await supabaseAdmin
        .from('salons')
        .update({ stripe_customer_id: customerId })
        .eq('id', salon.id);
    }

    const origin = request.headers.get('origin') || process.env.NEXT_PUBLIC_APP_URL || '';

    const session = await getStripe().checkout.sessions.create({
      customer: customerId,
      mode: 'subscription',
      line_items: [{ price: priceId, quantity: 1 }],
      success_url: `${origin}/admin/subscribe?success=true`,
      cancel_url: `${origin}/admin/subscribe`,
      metadata: { salon_id: salon.id, tier },
      subscription_data: {
        metadata: { salon_id: salon.id },
      },
      // Italian salons are businesses: collect the VAT number on the invoice.
      tax_id_collection: { enabled: true },
      billing_address_collection: 'required',
      customer_update: { name: 'auto', address: 'auto' },
    });

    return NextResponse.json({ url: session.url });
  } catch (error) {
    console.error('Checkout error:', error);
    return NextResponse.json({ error: 'Errore durante la creazione del checkout.' }, { status: 500 });
  }
}
