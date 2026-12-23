'use client';

import { Gift, CreditCard, Sparkles, Calendar, Ban, Check } from 'lucide-react';
import { resolveCoupons, type CouponLines } from '@/lib/utils/coupon-eligibility';
import type { Coupon } from '@/lib/types/Coupon';
import { ListBox, ListRow } from '@/lib/components/shared/ui/list/ListBox';
import { Callout } from '@/lib/components/shared/ui/Callout';

interface CouponSuggestionsPanelProps {
  /** The client's usable coupons that cover at least one line of the fiche. */
  coupons: Coupon[];
  lines: CouponLines;
  /** What the client owes before coupons: they never take off more than this. */
  billTotal: number;
  selectedIds: string[];
  onSelectedIdsChange: (next: string[]) => void;
}

/** At most one 'gift' coupon and one 'gift_card' stack: choosing another one of the same kind replaces it. */
export function CouponSuggestionsPanel({
  coupons,
  lines,
  billTotal,
  selectedIds,
  onSelectedIdsChange,
}: CouponSuggestionsPanelProps) {
  if (coupons.length === 0) {
    return (
      <Callout icon={Sparkles}>
        Nessun coupon disponibile per questo cliente sui servizi/prodotti selezionati.
      </Callout>
    );
  }

  /** The selection with this coupon in place of any other of its kind. */
  const withCoupon = (coupon: Coupon) => [
    ...coupons.filter((c) => selectedIds.includes(c.id) && c.kind !== coupon.kind),
    coupon,
  ];

  const toggleCoupon = (coupon: Coupon) => {
    onSelectedIdsChange(
      selectedIds.includes(coupon.id)
        ? selectedIds.filter((id) => id !== coupon.id)
        : withCoupon(coupon).map((c) => c.id),
    );
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <Sparkles className="size-3.5 text-[var(--lume-text-muted)]" />
        <span className="text-xs font-medium text-[var(--lume-text-secondary)]">
          Coupon disponibili
        </span>
      </div>

      <ListBox role="list" aria-label="Coupon disponibili" className="surface-card">
        {coupons.map((c) => {
          const isPromo = c.kind === 'gift';
          const isSelected = selectedIds.includes(c.id);
          const previewAmount =
            resolveCoupons(withCoupon(c), lines, billTotal).find((a) => a.coupon.id === c.id)?.amount ?? 0;
          const blocked = previewAmount <= 0;

          const Icon = isPromo ? Gift : CreditCard;
          return (
            <ListRow
              key={c.id}
              asChild
              selected={isSelected}
              aria-pressed={isSelected}
              disabled={blocked && !isSelected}
              onClick={() => toggleCoupon(c)}
            >
              <button
                // ds-ignore: the row element ListRow renders through asChild; ListRow's own slots would mute the coloured icon and truncate this two-column layout
                type="button"
                className="gap-3 py-2.5"
              >
              <Icon className={`size-4 shrink-0 ${isPromo ? 'text-info-strong' : 'text-success-strong'}`} />
              <div className="flex flex-col min-w-0 flex-1">
                <div className="flex items-baseline gap-2">
                  <span className="text-sm font-medium text-[var(--lume-text)]">
                    {isPromo ? 'Coupon' : 'Gift card'} · {c.displayDiscount()}
                  </span>
                  {c.hasUnlimitedScope ? (
                    <span className="text-2xs text-[var(--lume-text-muted)]">tutto</span>
                  ) : (
                    <span className="text-2xs text-[var(--lume-text-muted)]">solo alcune voci</span>
                  )}
                </div>
                <div className="flex items-center gap-2 text-xs text-[var(--lume-text-secondary)]">
                  <Calendar className="size-3" />
                  <span>fino al {new Date(c.valid_until).toLocaleDateString('it-IT')}</span>
                  {blocked && (
                    <span className="flex items-center gap-1 text-warning-strong">
                      <Ban className="size-3" />
                      saldo o ambito a zero su questa fiche
                    </span>
                  )}
                </div>
              </div>
              <div className="flex flex-col items-end gap-0.5 shrink-0">
                <span className={`text-sm tabular-nums font-medium ${isSelected ? 'text-success-strong' : 'text-[var(--lume-text)]'}`}>
                  {previewAmount > 0 ? `− € ${previewAmount.toFixed(2)}` : '€ 0,00'}
                </span>
                {isSelected && (
                  <span className="flex items-center gap-1 text-2xs text-success-strong">
                    <Check className="size-3" /> applicato
                  </span>
                )}
              </div>
              </button>
            </ListRow>
          );
        })}
      </ListBox>

      <p className="text-2xs text-[var(--lume-text-muted)]">
        Massimo un coupon regalo + una gift card per fiche. Le gift card vengono applicate dopo gli altri sconti.
      </p>
    </div>
  );
}
