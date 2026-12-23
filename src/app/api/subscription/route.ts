import { NextResponse } from 'next/server';
import { createClient as createServerClient } from '@/lib/supabase/server';
import { getSessionUser } from '@/lib/auth/session';
import { getCallerProfile } from '@/lib/gateway/getCallerProfile';
import { getStripe } from '@/lib/stripe/client';
import type Stripe from 'stripe';
import { createAdminClient } from '@/lib/supabase/admin';
import { countActiveOperators } from '@/lib/stripe/prices';
import { isPlanTier, tierForOperatorCount, tierRank } from '@/lib/stripe/tiers';
import { WHATSAPP_MONTHLY_ALLOWANCE } from '@/lib/stripe/whatsappPacks';

export async function GET() {
  try {
    const supabase = await createServerClient();
    const user = await getSessionUser(supabase);
    if (!user) {
      return NextResponse.json({ error: 'Non autenticato' }, { status: 401 });
    }

    const supabaseAdmin = createAdminClient();
    const { data: profile } = await supabaseAdmin
      .from('profiles')
      .select('first_name, last_name, email')
      .eq('id', user.id)
      .single();

    if (!profile) {
      return NextResponse.json({ error: 'Profilo non trovato' }, { status: 404 });
    }

    // Active salon and the role held there, resolved the same way RLS does.
    const caller = await getCallerProfile(supabase);
    if (!caller) {
      return NextResponse.json({ error: 'Salone non trovato' }, { status: 404 });
    }
    const salonId = caller.salon_id;
    const isAdmin = caller.role === 'admin';

    const { data: salon } = await supabaseAdmin
      .from('salons')
      .select('name, trial_ends_at, subscription_status, subscription_plan, subscription_tier, subscription_ends_at, whatsapp_credits, whatsapp_included_credits, whatsapp_included_month, referral_code, referral_extension_until, logo_url, stripe_customer_id, stripe_subscription_id')
      .eq('id', salonId)
      .single();

    if (!salon) {
      return NextResponse.json({ error: 'Salone non trovato' }, { status: 404 });
    }

    // Stripe-side details: payment method on file, scheduled cancel date, next charge amount.
    // Failures here must not break the page — fall back to nulls and log.
    let paymentMethod: { brand: string; last4: string } | null = null;
    let cancelAt: string | null = null;
    let nextChargeAmount: number | null = null;

    if (salon.stripe_subscription_id) {
      try {
        const subscription = await getStripe().subscriptions.retrieve(salon.stripe_subscription_id, {
          expand: ['default_payment_method'],
        });

        if (subscription.cancel_at) {
          cancelAt = new Date(subscription.cancel_at * 1000).toISOString();
        }

        const pm = subscription.default_payment_method as Stripe.PaymentMethod | string | null;
        if (pm && typeof pm !== 'string' && pm.card) {
          paymentMethod = { brand: pm.card.brand, last4: pm.card.last4 };
        }

        const item = subscription.items?.data?.[0];
        if (item?.price?.unit_amount != null) {
          nextChargeAmount = item.price.unit_amount / 100;
        }
      } catch (e) {
        console.error('Stripe subscription fetch failed:', e);
      }

      if (!paymentMethod && salon.stripe_customer_id) {
        try {
          const customer = await getStripe().customers.retrieve(salon.stripe_customer_id, {
            expand: ['invoice_settings.default_payment_method'],
          });
          if (customer && !customer.deleted) {
            const pm = customer.invoice_settings?.default_payment_method as Stripe.PaymentMethod | string | null;
            if (pm && typeof pm !== 'string' && pm.card) {
              paymentMethod = { brand: pm.card.brand, last4: pm.card.last4 };
            }
          }
        } catch (e) {
          console.error('Stripe customer fetch failed:', e);
        }
      }
    }

    // Fetch referrals with the referred salon name
    const { data: referralRows } = await supabaseAdmin
      .from('referral_credits')
      .select('id, status, created_at, earned_at, applied_at, new_period_end, referred_salon:referred_salon_id(name)')
      .eq('referrer_salon_id', salonId)
      .order('created_at', { ascending: false });

    type ReferralRow = {
      id: string;
      status: 'pending' | 'earned' | 'applied';
      created_at: string;
      earned_at: string | null;
      applied_at: string | null;
      new_period_end: string | null;
      referred_salon: { name: string } | { name: string }[] | null;
    };

    const referrals = ((referralRows ?? []) as unknown as ReferralRow[]).map((r) => {
      const salon = Array.isArray(r.referred_salon) ? r.referred_salon[0] : r.referred_salon;
      return {
        id:            r.id,
        salonName:     salon?.name ?? 'Salone',
        status:        r.status,
        createdAt:     r.created_at,
        earnedAt:      r.earned_at,
        appliedAt:     r.applied_at,
        newPeriodEnd:  r.new_period_end,
      };
    });

    const pendingCredits = referrals.filter((r) => r.status === 'pending').length;
    const earnedCredits  = referrals.filter((r) => r.status === 'earned' || r.status === 'applied').length;

    const now = new Date();
    const trialEnd = new Date(salon.trial_ends_at);
    const trialDaysLeft = Math.max(0, Math.ceil((trialEnd.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)));

    // A subscription enters Stripe `trialing` status while a referral credit
    // is active. Distinguish from the original signup trial so the UI shows
    // "credit applied" rather than "trial expiring."
    const referralExtensionUntil = salon.referral_extension_until;
    const isOnReferralCredit =
      salon.subscription_status === 'trialing' &&
      !!referralExtensionUntil &&
      new Date(referralExtensionUntil).getTime() > now.getTime();

    const isActive = salon.subscription_status === 'active' || isOnReferralCredit;
    const isTrialing = salon.subscription_status === 'trialing' && trialDaysLeft > 0 && !isOnReferralCredit;
    const isExpired = !isActive && !isTrialing;
    const showTrialWarning = isTrialing && trialDaysLeft <= 7;

    // Operator tiers: what the salon pays for, what its active operators
    // need, and the tier the next renewal drops to when it now has fewer
    // operators (the daily sync-plan-tiers job applies it before renewal).
    // WhatsApp: the month's allowance renews on the first message of a new
    // month, so a stale month reads as a full allowance.
    const currentMonth = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Rome' }).slice(0, 7);
    const whatsappIncluded = salon.whatsapp_included_month.slice(0, 7) < currentMonth
      ? WHATSAPP_MONTHLY_ALLOWANCE
      : salon.whatsapp_included_credits;

    const activeOperators = await countActiveOperators(supabaseAdmin, salonId);
    const requiredTier = tierForOperatorCount(activeOperators);
    const subscriptionTier = isPlanTier(salon.subscription_tier) ? salon.subscription_tier : null;
    const renewalTier = subscriptionTier && tierRank(requiredTier) < tierRank(subscriptionTier)
      ? requiredTier
      : null;

    return NextResponse.json({
      isTrialing,
      isActive,
      isExpired,
      trialDaysLeft,
      trialEndsAt: salon.trial_ends_at,
      showTrialWarning,
      subscriptionStatus: salon.subscription_status,
      subscriptionPlan: salon.subscription_plan,
      subscriptionEndsAt: salon.subscription_ends_at,
      cancelAt,
      paymentMethod,
      nextChargeAmount,
      referralCode: salon.referral_code,
      pendingCredits,
      earnedCredits,
      referralExtensionUntil,
      isOnReferralCredit,
      subscriptionTier,
      whatsappIncluded,
      whatsappPurchased: salon.whatsapp_credits,
      activeOperators,
      requiredTier,
      renewalTier,
      referrals,
      salonName: salon.name,
      logoUrl: salon.logo_url ?? null,
      role: caller.role,
      firstName: profile.first_name,
      lastName: profile.last_name,
      email: profile.email,
      isAdmin,
    });
  } catch (error) {
    console.error('Subscription status error:', error);
    return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
  }
}
