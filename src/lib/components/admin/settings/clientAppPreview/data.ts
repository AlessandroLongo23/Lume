import type { PPerson, PProduct, PService } from './parts';
import type { Salon } from './screens';

/**
 * Turns the salon's rows into what the preview shows, with the same filters
 * and order as client_app_catalog. Shared by the admin page (rows from the
 * stores) and the public /anteprima page (rows from the database), so both
 * show exactly the same thing.
 */

type Named = { id: string; name: string | null };
type ServiceRow = { id: string; name: string | null; category_id: string | null; duration: number | null; price: number | null; imageUrl: string | null; description: string | null; bookable_online: boolean; archived_at: string | null };
type ProductRow = { id: string; name: string | null; manufacturer_id: string | null; product_category_id: string | null; sell_price: number | null; imageUrl: string | null; quantity_ml: number | null; description: string | null; is_for_retail: boolean | null; stock_quantity: number | null; archived_at: string | null };
type OperatorRow = { id: string; firstName: string | null; avatar_url: string | null; archived_at: string | null };

export type PreviewData = { svc: PService[]; prod: PProduct[]; team: PPerson[] };

export type SalonRow = {
  name: string;
  cover_url: string | null;
  address: string | null;
  city: string | null;
  phone: string | null;
  operating_hours: unknown;
  booking_enabled: boolean;
  booking_config: { allow_operator_choice?: boolean; require_approval?: boolean; cancel_window_hours?: number } | null;
};

const byCategoryThenName = (a: { category: string | null; name: string }, b: { category: string | null; name: string }) =>
  (a.category ?? '~').localeCompare(b.category ?? '~') || a.name.localeCompare(b.name);

export function buildPreviewData(input: {
  services: ServiceRow[];
  serviceCategories: Named[];
  products: ProductRow[];
  productCategories: Named[];
  manufacturers: Named[];
  operators: OperatorRow[];
  trackInventory: boolean;
}): PreviewData {
  const name = (list: Named[]) => new Map(list.map((x) => [x.id, x.name ?? '']));
  const scat = name(input.serviceCategories);
  const pcat = name(input.productCategories);
  const brand = name(input.manufacturers);

  const svc: PService[] = input.services
    .filter((s) => !s.archived_at && s.name)
    .map((s) => ({
      id: s.id,
      name: s.name!,
      category: (s.category_id && scat.get(s.category_id)) || null,
      duration: s.duration,
      price: s.price ?? 0,
      image: s.imageUrl,
      description: s.description,
      bookable: s.bookable_online,
    }))
    .sort(byCategoryThenName);

  const prod: PProduct[] = input.products
    .filter((p) => !p.archived_at && p.is_for_retail && p.name)
    .map((p) => ({
      id: p.id,
      name: p.name!,
      brand: (p.manufacturer_id && brand.get(p.manufacturer_id)) || null,
      category: (p.product_category_id && pcat.get(p.product_category_id)) || null,
      price: p.sell_price,
      image: p.imageUrl,
      sizeMl: p.quantity_ml,
      description: p.description,
      available: !input.trackInventory || (p.stock_quantity ?? 0) > 0,
    }))
    .sort(byCategoryThenName);

  const team: PPerson[] = input.operators
    .filter((o) => !o.archived_at)
    .map((o) => ({ id: o.id, name: o.firstName || 'Operatore', avatar: o.avatar_url }))
    .sort((a, b) => a.name.localeCompare(b.name));

  return { svc, prod, team };
}

export function buildSalon(row: SalonRow): Salon {
  const hours = Array.isArray(row.operating_hours) ? (row.operating_hours as Salon['hours']) : [];
  return {
    name: row.name,
    cover: row.cover_url,
    address: [row.address, row.city].filter(Boolean).join(', '),
    phone: row.phone,
    hours,
    bookingEnabled: row.booking_enabled,
    operatorChoice: row.booking_config?.allow_operator_choice !== false,
    requireApproval: !!row.booking_config?.require_approval,
    cancelHours: row.booking_config?.cancel_window_hours ?? 24,
  };
}
