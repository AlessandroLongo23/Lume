import { PageHeader } from '@/lib/components/shared/ui/PageHeader';
import { LEGACY_PRICE_CENTS } from '@/lib/stripe/config';
import { TIERS, isPlanTier } from '@/lib/stripe/tiers';
import { DashboardPage, type DashboardData } from './DashboardPage';
import { createAdminClient } from '@/lib/supabase/admin';
import { fetchAllPages } from '@/lib/supabase/paginate';

export const dynamic = 'force-dynamic';

type SalonRow = {
  id:                   string;
  name:                 string;
  logo_url:             string | null;
  subscription_status:  string;
  subscription_plan:    string | null;
  subscription_tier:    string | null;
  trial_ends_at:        string;
  subscription_ends_at: string | null;
  created_at:           string;
  is_test:              boolean;
};

type FicheServiceRow = {
  salon_id:    string;
  final_price: number;
  start_time:  string;
};

const DAY_MS = 24 * 60 * 60 * 1000;

export default async function Page() {
  const supabase = createAdminClient();

  const now = new Date();
  const day60Ago = new Date(now.getTime() - 60 * DAY_MS);

  const [salonsRes, ficheServicesRes] = await Promise.all([
    supabase
      .from('salons')
      .select('id, name, logo_url, subscription_status, subscription_plan, subscription_tier, trial_ends_at, subscription_ends_at, created_at, is_test')
      .returns<SalonRow[]>(),
    // Paged: Supabase returns at most 1000 rows per request.
    fetchAllPages<FicheServiceRow>((from, to) =>
      supabase
        .from('fiche_services')
        .select('salon_id, final_price, start_time')
        .gte('start_time', day60Ago.toISOString())
        .order('id')
        .range(from, to),
    ),
  ]);

  const data = computeDashboard(salonsRes.data ?? [], ficheServicesRes.data, now);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Dashboard"
        subtitle="Panoramica della piattaforma"
      />
      <DashboardPage data={data} />
    </div>
  );
}

function computeDashboard(
  salons: SalonRow[],
  ficheServices: FicheServiceRow[],
  now: Date,
): DashboardData {
  const realSalons      = salons.filter((s) => !s.is_test);
  const testSalonIds    = new Set(salons.filter((s) => s.is_test).map((s) => s.id));
  const realFicheServices = ficheServices.filter((f) => !testSalonIds.has(f.salon_id));

  const day30Ago = new Date(now.getTime() - 30 * DAY_MS);
  const day60Ago = new Date(now.getTime() - 60 * DAY_MS);

  // ── Status + plan counts ─────────────────────────────────────────────
  const statusCounts: Record<string, number> = {};
  for (const s of realSalons) {
    statusCounts[s.subscription_status] = (statusCounts[s.subscription_status] ?? 0) + 1;
  }
  const activeSalons = realSalons.filter((s) => s.subscription_status === 'active');
  const activeMonthly = activeSalons.filter((s) => s.subscription_plan === 'monthly').length;
  const activeYearly  = activeSalons.filter((s) => s.subscription_plan === 'yearly').length;

  // ── MRR (cents) — monthly = raw, yearly = raw/12 ─────────────────────
  const mrrOf = (pool: SalonRow[]) =>
    pool.reduce((sum, s) => {
      const tier = isPlanTier(s.subscription_tier) ? TIERS[s.subscription_tier] : null;
      if (s.subscription_plan === 'monthly') return sum + (tier?.monthlyCents ?? LEGACY_PRICE_CENTS.monthly);
      if (s.subscription_plan === 'yearly')  return sum + Math.round((tier?.yearlyCents ?? LEGACY_PRICE_CENTS.yearly) / 12);
      return sum;
    }, 0);

  const mrrCents    = mrrOf(activeSalons);
  const mrrAgoCents = mrrOf(activeSalons.filter((s) => new Date(s.created_at) < day30Ago));
  const mrrTrendPct = mrrAgoCents > 0 ? ((mrrCents - mrrAgoCents) / mrrAgoCents) * 100 : null;

  // ── Paying salons trend ──────────────────────────────────────────────
  const payingAgo      = activeSalons.filter((s) => new Date(s.created_at) < day30Ago).length;
  const payingTrendPct = payingAgo > 0 ? ((activeSalons.length - payingAgo) / payingAgo) * 100 : null;

  // ── Signups (30d / prev 30d) ─────────────────────────────────────────
  const signups30 = realSalons.filter((s) => new Date(s.created_at) >= day30Ago).length;
  const signupsPrev = realSalons.filter((s) => {
    const d = new Date(s.created_at);
    return d >= day60Ago && d < day30Ago;
  }).length;
  const signupsTrendPct =
    signupsPrev > 0 ? ((signups30 - signupsPrev) / signupsPrev) * 100 : null;

  // ── Signups by month (last 6 months) ─────────────────────────────────
  const monthLabels = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];
  const monthlySignups = [];
  let cumulative = realSalons.filter((s) =>
    new Date(s.created_at) < new Date(now.getFullYear(), now.getMonth() - 5, 1),
  ).length;
  for (let i = 5; i >= 0; i--) {
    const mStart = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const mEnd   = new Date(now.getFullYear(), now.getMonth() - i + 1, 1);
    const ms = realSalons.filter((s) => {
      const d = new Date(s.created_at);
      return d >= mStart && d < mEnd;
    });
    cumulative += ms.length;
    monthlySignups.push({
      month:    monthLabels[mStart.getMonth()],
      count:    ms.length,
      monthly:  ms.filter((s) => s.subscription_plan === 'monthly').length,
      yearly:   ms.filter((s) => s.subscription_plan === 'yearly').length,
      total:    cumulative,
    });
  }

  // ── GMV (last 30d) ──────────────────────────────────────────────────
  let gmv30 = 0, gmvPrev = 0;
  for (const f of realFicheServices) {
    const d = new Date(f.start_time);
    const price = f.final_price ?? 0;
    if (d >= day30Ago) gmv30 += price;
    else if (d >= day60Ago) gmvPrev += price;
  }
  const gmvTrendPct = gmvPrev > 0 ? ((gmv30 - gmvPrev) / gmvPrev) * 100 : null;

  // ── Top 5 salons by revenue (30d) ────────────────────────────────────
  const revenueBySalon = new Map<string, number>();
  for (const f of realFicheServices) {
    if (new Date(f.start_time) < day30Ago) continue;
    revenueBySalon.set(f.salon_id, (revenueBySalon.get(f.salon_id) ?? 0) + (f.final_price ?? 0));
  }
  const salonById = new Map(realSalons.map((s) => [s.id, s]));
  const topSalons = [...revenueBySalon.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([id, revenue]) => {
      const s = salonById.get(id);
      return {
        id,
        name:    s?.name ?? 'Sconosciuto',
        logoUrl: s?.logo_url ?? null,
        status:  s?.subscription_status ?? 'unknown',
        revenueCents: Math.round(revenue * 100),
      };
    });

  // ── Trials ending within 7 days ─────────────────────────────────────
  const trialsEnding = realSalons
    .filter((s) => s.subscription_status === 'trialing')
    .map((s) => ({
      id:           s.id,
      name:         s.name,
      logoUrl:      s.logo_url,
      trialEndsAt:  s.trial_ends_at,
      daysLeft:     Math.ceil((new Date(s.trial_ends_at).getTime() - now.getTime()) / DAY_MS),
    }))
    .filter((t) => t.daysLeft <= 7 && t.daysLeft >= 0)
    .sort((a, b) => a.daysLeft - b.daysLeft);

  // ── Recent signups (last 5) ─────────────────────────────────────────
  const recentSignups = [...realSalons]
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .slice(0, 5)
    .map((s) => ({
      id:        s.id,
      name:      s.name,
      logoUrl:   s.logo_url,
      status:    s.subscription_status,
      plan:      s.subscription_plan,
      createdAt: s.created_at,
    }));

  return {
    mrrCents,
    mrrTrendPct,
    arrCents: mrrCents * 12,
    payingCount: activeSalons.length,
    payingTrendPct,
    signups30,
    signupsTrendPct,
    gmvCents: Math.round(gmv30 * 100),
    gmvTrendPct,
    totalSalons: realSalons.length,
    statusCounts,
    activeMonthly,
    activeYearly,
    monthlySignups,
    trialsEnding,
    topSalons,
    recentSignups,
  };
}
