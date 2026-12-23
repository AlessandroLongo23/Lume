import type { Coupon } from '@/lib/types/Coupon';
import type { Service } from '@/lib/types/Service';
import type { Product } from '@/lib/types/Product';
import type { FicheServiceDraft, FicheProductDraft } from '@/lib/types/FicheDraft';
import { toCents } from '@/lib/utils/fiche-total';

interface ServiceLine extends FicheServiceDraft {
  category_id?: string;
}

interface ProductLine extends FicheProductDraft {
  product_category_id?: string;
}

export interface CouponLines {
  services: ServiceLine[];
  products: ProductLine[];
}

/** A coupon chosen for a fiche, with the euros it takes off this bill. */
export interface AppliedCoupon {
  coupon: Coupon;
  amount: number;
}

/**
 * Decorates fiche line items with their category ids (resolved against the
 * services / products catalogue) so eligibility checks can look at categories
 * without needing to re-query for every coupon.
 */
export function decorateLines(
  services: FicheServiceDraft[],
  products: FicheProductDraft[],
  catalogServices: Service[],
  catalogProducts: Product[],
): CouponLines {
  const svcMap = new Map(catalogServices.map((s) => [s.id, s]));
  const prdMap = new Map(catalogProducts.map((p) => [p.id, p]));
  return {
    services: services.map((s) => ({ ...s, category_id: (s.service_id && svcMap.get(s.service_id)?.category_id) || undefined })),
    products: products.map((p) => ({ ...p, product_category_id: (p.product_id && prdMap.get(p.product_id)?.product_category_id) || undefined })),
  };
}

/**
 * Whether the coupon covers this line. The four scopes are read together: a
 * coupon limited to services does not cover products, and the reverse. Only a
 * coupon with no scope at all covers everything.
 */
function lineMatches(coupon: Coupon, line: Partial<ServiceLine> & Partial<ProductLine>): boolean {
  const {
    scope_service_ids: serviceIds,
    scope_service_category_ids: serviceCategoryIds,
    scope_product_ids: productIds,
    scope_product_category_ids: productCategoryIds,
  } = coupon;
  const hasScope =
    !!serviceIds?.length ||
    !!serviceCategoryIds?.length ||
    !!productIds?.length ||
    !!productCategoryIds?.length;
  if (!hasScope) return true;

  if (line.service_id) {
    if (serviceIds?.includes(line.service_id)) return true;
    if (line.category_id && serviceCategoryIds?.includes(line.category_id)) return true;
  }
  if (line.product_id) {
    if (productIds?.includes(line.product_id)) return true;
    if (line.product_category_id && productCategoryIds?.includes(line.product_category_id)) return true;
  }
  return false;
}

/** True when at least one line item on the fiche falls within the coupon's scope. */
export function couponMatchesFiche(
  coupon: Coupon,
  { services, products }: CouponLines,
): boolean {
  return [...services, ...products].some((line) => lineMatches(coupon, line));
}

/** Sum of `final_price` across line items eligible under the coupon's scope (a product line's final_price is already the line total). */
export function eligibleSubtotal(
  coupon: Coupon,
  services: ServiceLine[],
  products: ProductLine[],
): number {
  let total = 0;
  for (const s of services) {
    if (lineMatches(coupon, s)) {
      total += s.final_price;
    }
  }
  for (const p of products) {
    if (lineMatches(coupon, p)) {
      total += p.final_price;
    }
  }
  return total;
}

/**
 * Returns the € amount the coupon should deduct from the bill, given the
 * eligible-line subtotal it is being applied against. Caller is responsible
 * for ordering: percentage/fixed coupons should be computed BEFORE gift
 * cards, then the gift card is computed against the post-discount total.
 */
export function computeDiscount(coupon: Coupon, applicableSubtotal: number): number {
  if (applicableSubtotal <= 0) return 0;

  if (coupon.kind === 'gift_card') {
    const remaining = coupon.remaining_value ?? 0;
    return Math.min(remaining, applicableSubtotal);
  }

  if (coupon.discount_type === 'fixed') {
    return Math.min(coupon.discount_value ?? 0, applicableSubtotal);
  }
  if (coupon.discount_type === 'percent') {
    const pct = coupon.discount_value ?? 0;
    return Math.min((applicableSubtotal * pct) / 100, applicableSubtotal);
  }
  // free_item — caller resolves which specific line is zeroed
  return 0;
}

/**
 * For a 'free_item' coupon, returns the unit price of the eligible line item
 * with the highest unit price (which is the value the coupon "is worth" on
 * this fiche). Returns 0 if no eligible item is on the fiche.
 */
export function freeItemDiscount(
  coupon: Coupon,
  services: ServiceLine[],
  products: ProductLine[],
): number {
  if (coupon.discount_type !== 'free_item') return 0;
  if (coupon.free_item_kind === 'service') {
    const candidate = services
      .filter((s) => s.service_id === coupon.free_item_id)
      .reduce((max, s) => Math.max(max, s.final_price), 0);
    return candidate;
  }
  if (coupon.free_item_kind === 'product') {
    const candidate = products
      .filter((p) => p.product_id === coupon.free_item_id)
      // one free piece: the line total divided by its quantity
      .reduce((max, p) => Math.max(max, p.final_price / (p.quantity || 1)), 0);
    return candidate;
  }
  return 0;
}

/** Euros this coupon takes off, given what the promo coupon already discounted. */
function couponAmount(coupon: Coupon, lines: CouponLines, promoDiscount: number): number {
  if (coupon.discount_type === 'free_item') return freeItemDiscount(coupon, lines.services, lines.products);
  const eligible = eligibleSubtotal(coupon, lines.services, lines.products);
  // A gift card pays what is left after the promo. Subtracting the whole promo
  // is on the safe side when the two cover different lines.
  const base = coupon.kind === 'gift_card' ? Math.max(0, eligible - promoDiscount) : eligible;
  return computeDiscount(coupon, base);
}

/**
 * The amounts to charge for the chosen coupons, recomputed from the current
 * lines every time: a price changed after the choice changes the discount too.
 * At most one 'gift' coupon and one 'gift_card' count, the promo first. Together
 * they never exceed `billTotal` (the agreed total, or the sum of the lines), so
 * a gift card is not charged for more than the bill.
 */
export function resolveCoupons(coupons: Coupon[], lines: CouponLines, billTotal: number): AppliedCoupon[] {
  const promo = coupons.find((c) => c.kind === 'gift');
  const card = coupons.find((c) => c.kind === 'gift_card');
  const applied: AppliedCoupon[] = [];
  let left = toCents(billTotal);
  let promoDiscount = 0;
  for (const coupon of [promo, card]) {
    if (!coupon) continue;
    const amount = toCents(Math.min(couponAmount(coupon, lines, promoDiscount), left));
    if (coupon === promo) promoDiscount = amount;
    if (amount <= 0) continue;
    applied.push({ coupon, amount });
    left = toCents(left - amount);
  }
  return applied;
}
