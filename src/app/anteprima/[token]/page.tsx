import type { Metadata, Viewport } from 'next';
import { createAdminClient } from '@/lib/supabase/admin';
import { readPreviewToken } from '@/lib/clientApp/previewLink';
import { AuthCard, AuthShell } from '@/lib/components/auth/AuthCard';
import { buildPreviewData, buildSalon, type SalonRow } from '@/lib/components/admin/settings/clientAppPreview/data';
import { FullScreenPreview } from '@/lib/components/admin/settings/clientAppPreview/FullScreenPreview';

export const metadata: Metadata = {
  title: "Anteprima dell'app",
  robots: { index: false, follow: false },
};

// The preview fills the phone, under its own status bar and home indicator.
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover' };

/**
 * /anteprima/<token>: the client-app preview on a real phone, opened from the
 * QR on the admin's "App clienti" page. The signed token names one salon and
 * expires after 24 hours; the page reads only that salon's listino, photos,
 * team and hours (what clients see anyway) with the service role, and no
 * client data.
 */
export default async function AnteprimaPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const salonId = readPreviewToken(decodeURIComponent(token));

  if (!salonId) {
    return (
      <AuthShell backToHome={false}>
        <AuthCard title="Link scaduto" subtitle="Questo link all'anteprima dura 24 ore. Riapri il codice QR dalla pagina App clienti in Impostazioni.">
          {null}
        </AuthCard>
      </AuthShell>
    );
  }

  const admin = createAdminClient();
  const [salon, services, serviceCategories, products, productCategories, manufacturers, operators] = await Promise.all([
    admin
      .from('salons')
      .select('name, cover_url, address, city, phone, operating_hours, booking_enabled, booking_config, track_inventory')
      .eq('id', salonId)
      .maybeSingle(),
    admin.from('services').select('id, name, category_id, duration, price, "imageUrl", description, bookable_online, archived_at').eq('salon_id', salonId),
    admin.from('service_categories').select('id, name').eq('salon_id', salonId),
    admin
      .from('products')
      .select('id, name, manufacturer_id, product_category_id, sell_price, "imageUrl", quantity_ml, description, is_for_retail, stock_quantity, archived_at')
      .eq('salon_id', salonId),
    admin.from('product_categories').select('id, name').eq('salon_id', salonId),
    admin.from('manufacturers').select('id, name').eq('salon_id', salonId),
    admin.from('operators').select('id, "firstName", avatar_url, archived_at').eq('salon_id', salonId),
  ]);

  if (!salon.data) {
    return (
      <AuthShell backToHome={false}>
        <AuthCard title="Salone non trovato" subtitle="Riapri il codice QR dalla pagina App clienti in Impostazioni.">
          {null}
        </AuthCard>
      </AuthShell>
    );
  }

  const data = buildPreviewData({
    services: services.data ?? [],
    serviceCategories: serviceCategories.data ?? [],
    products: products.data ?? [],
    productCategories: productCategories.data ?? [],
    manufacturers: manufacturers.data ?? [],
    operators: operators.data ?? [],
    trackInventory: !!salon.data.track_inventory,
  });

  return <FullScreenPreview salon={buildSalon(salon.data as SalonRow)} data={data} />;
}
