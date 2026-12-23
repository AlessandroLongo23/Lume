import { NextRequest, NextResponse } from 'next/server';
import { createClient as createServerClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getCallerProfile } from '@/lib/gateway/getCallerProfile';
import { canManageSalon } from '@/lib/auth/roles';
import { getStripe } from '@/lib/stripe/client';
import { ensureStripeCustomer } from '@/lib/stripe/customer';
import { resolveWhatsAppPackPriceId } from '@/lib/stripe/prices';
import { WHATSAPP_PACKS, WHATSAPP_PACKS_ON_SALE, isWhatsAppPackId } from '@/lib/stripe/whatsappPacks';
import { requestOrigin } from '@/lib/utils/request-origin';

/**
 * Stripe Checkout (one-time payment) for a WhatsApp message pack.
 * Body: { pack: 'wa_250' | 'wa_600' | 'wa_1500' }.
 *
 * The webhook grants the credits on checkout.session.completed, reading the
 * pack from the session metadata set here and the credit count from
 * WHATSAPP_PACKS on the server.
 */
export async function POST(request: NextRequest) {
  try {
    if (!WHATSAPP_PACKS_ON_SALE) {
      return NextResponse.json({ error: 'I pacchetti WhatsApp non sono ancora disponibili.' }, { status: 403 });
    }

    const caller = await getCallerProfile(await createServerClient());
    if (!caller || !canManageSalon(caller.role)) {
      return NextResponse.json({ error: 'Solo il titolare può acquistare pacchetti.' }, { status: 403 });
    }

    const body = await request.json().catch(() => ({}));
    const pack: unknown = body?.pack;
    if (!isWhatsAppPackId(pack)) {
      return NextResponse.json({ error: 'Pacchetto non valido.' }, { status: 400 });
    }

    const admin = createAdminClient();
    const { data: salon } = await admin
      .from('salons')
      .select('id, name, owner_id, stripe_customer_id')
      .eq('id', caller.salon_id)
      .single();
    if (!salon) return NextResponse.json({ error: 'Salone non trovato.' }, { status: 404 });

    const stripe = getStripe();
    const customerId = await ensureStripeCustomer(admin, salon);
    const origin = requestOrigin(request);
    const session = await stripe.checkout.sessions.create({
      customer: customerId,
      mode: 'payment',
      line_items: [{ price: await resolveWhatsAppPackPriceId(pack), quantity: 1 }],
      success_url: `${origin}/admin/subscribe?whatsapp=ok`,
      cancel_url: `${origin}/admin/subscribe`,
      metadata: { salon_id: salon.id, kind: 'whatsapp_pack', whatsapp_pack: pack },
      // A business purchase: issue an invoice and collect the VAT number.
      invoice_creation: {
        enabled: true,
        invoice_data: { description: `${WHATSAPP_PACKS[pack].credits} messaggi WhatsApp per i promemoria` },
      },
      tax_id_collection: { enabled: true },
      billing_address_collection: 'required',
      customer_update: { name: 'auto', address: 'auto' },
    });

    return NextResponse.json({ url: session.url });
  } catch (error) {
    console.error('WhatsApp pack checkout error:', error);
    return NextResponse.json({ error: 'Errore durante il checkout.' }, { status: 500 });
  }
}
