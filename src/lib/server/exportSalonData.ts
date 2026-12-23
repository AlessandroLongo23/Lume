import 'server-only';
import type { AdminClient } from '@/lib/supabase/admin';
import { fetchAllPages } from '@/lib/supabase/paginate';

// Tenant tables exported under GDPR Art. 20 (right to data portability), core
// entities first and history last. Every table with a salon_id belongs here,
// except invites to the client app and the caller's own session rows
// (user_active_salon, super_admin_impersonation).
const TENANT_TABLES = [
  // Core entities
  'clients',
  'operators',
  'operator_services',
  'services',
  'service_categories',
  'products',
  'product_categories',
  'manufacturers',
  'suppliers',
  // Operational
  'fiches',
  'fiche_services',
  'fiche_products',
  'fiche_payments',
  'fiche_edits',
  'orders',
  'order_products',
  'operator_unavailabilities',
  'salon_closures',
  // Loyalty + financial
  'coupons',
  'coupon_redemptions',
  'abbonamenti',
  'spese',
  'obiettivi',
  // History
  'product_price_history',
  'service_price_history',
  'service_products',
  'activity_log',
  // Tenancy + identity
  'profiles',
  'user_salon_memberships',
  'pending_membership_invites',
  // Compliance
  'legal_acceptances',
  'data_subject_requests',
  'subscription_cancellations',
  // Messages
  'notifications',
  'whatsapp_credit_transactions',
  // Workflows
  'import_jobs',
  'onboarding_imports',
] as const;

export interface SalonExport {
  exportedAt: string;
  generator: string;
  salonId: string;
  salon: Record<string, unknown> | null;
  tables: Record<string, Record<string, unknown>[]>;
  errors: { table: string; message: string }[];
}

/**
 * Builds a complete data dump of a salon, suitable for GDPR Art. 20 portability.
 * Uses the service-role client to bypass RLS — the caller MUST gate access
 * to the salon owner / authorised admin before calling this.
 */
export async function exportSalonData(salonId: string, admin: AdminClient): Promise<SalonExport> {
  const errors: { table: string; message: string }[] = [];

  const { data: salonRow, error: salonErr } = await admin
    .from('salons')
    .select('*')
    .eq('id', salonId)
    .maybeSingle();
  if (salonErr) errors.push({ table: 'salons', message: salonErr.message });

  const tables: Record<string, Record<string, unknown>[]> = {};

  for (const table of TENANT_TABLES) {
    // Supabase returns at most 1000 rows per request, so every table is paged.
    const { data, error } = await fetchAllPages<Record<string, unknown>>((from, to) =>
      admin.from(table).select('*').eq('salon_id', salonId).order('id').range(from, to),
    );
    if (error) errors.push({ table, message: error });
    tables[table] = data;
  }

  return {
    exportedAt: new Date().toISOString(),
    generator: 'Lume — GDPR Art. 20 Data Portability Export v1',
    salonId,
    salon: salonRow as Record<string, unknown> | null,
    tables,
    errors,
  };
}
