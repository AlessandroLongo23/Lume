import { supabase } from '@/lib/supabase/client';
import { capture } from '@/lib/posthog/analytics';
import { Fiche } from '@/lib/types/Fiche';
import { FicheService } from '@/lib/types/FicheService';
import { FicheProduct } from '@/lib/types/FicheProduct';
import { FichePayment } from '@/lib/types/FichePayment';
import { Coupon } from '@/lib/types/Coupon';
import type { FichePaymentMethod } from '@/lib/types/fichePaymentMethod';
import type { CloseFicheResult, Json, SaveFicheResult, Tables } from '@/lib/supabase/types';
import { useFichesStore } from '@/lib/stores/fiches';
import { useFicheServicesStore } from '@/lib/stores/fiche_services';
import { useFicheProductsStore } from '@/lib/stores/fiche_products';
import { useFichePaymentsStore } from '@/lib/stores/fiche_payments';
import { useCouponsStore } from '@/lib/stores/coupons';

/**
 * Saving, closing and deleting a fiche. Each is one database transaction, so a
 * fiche is never left with half its lines, or closed without its payments. A leaf module
 * like `loadFicheById`: it writes to five stores, which must not import each other.
 */

const PENDING_TTL_MS = 1500; // covers the 300ms realtime debounce + roundtrip

export type FicheHeaderPatch = Partial<
  Pick<Tables<'fiches'>, 'client_id' | 'datetime' | 'note' | 'total_override' | 'miscela' | 'tecnica'>
>;

export interface FicheServiceLineInput {
  /** Missing on a line that is being added. */
  id?: string;
  service_id: string | null;
  name: string;
  operator_id: string | null;
  start_time: string;
  end_time: string;
  duration: number;
  list_price: number;
  final_price: number;
  abbonamento_id: string | null;
}

export interface FicheProductLineInput {
  /** Missing on a line that is being added. */
  id?: string;
  product_id: string | null;
  quantity: number;
  list_price: number;
  /** Total of the line, all pieces included. */
  final_price: number;
}

export interface SaveFicheInput {
  /** Null to create a fiche; then `fiche` must hold every field. */
  ficheId: string | null;
  /** On an edit, only the fields that changed. */
  fiche: FicheHeaderPatch;
  /** On an edit, only the lines added or changed. */
  services: FicheServiceLineInput[];
  products: FicheProductLineInput[];
  removedServiceIds?: string[];
  removedProductIds?: string[];
  /** Why a closed fiche was edited; goes to its history. */
  reason?: string;
}

export interface SavedFiche {
  fiche: Fiche;
  services: FicheService[];
  products: FicheProduct[];
}

export interface CloseFicheInput {
  ficheId: string;
  payments: { method: FichePaymentMethod; amount: number }[];
  coupons: { coupon_id: string; amount: number }[];
  /** yyyy-mm-dd: the day the revenue counts on. Null = the day of the appointment. */
  revenueDate: string | null;
  receiptIssued: boolean;
}

const ERROR_MESSAGES: Record<string, string> = {
  not_authorized: 'Non sei autorizzato a modificare questa fiche.',
  client_not_found: 'Il cliente non esiste più. Scegline un altro.',
  fiche_not_found: 'Questa fiche non esiste più: è stata eliminata da un altro dispositivo.',
  line_missing:
    'Un servizio o un prodotto di questa fiche è stato tolto da un altro dispositivo. Chiudi e riapri la fiche.',
  line_delete_denied: 'Solo il titolare può togliere servizi o prodotti da una fiche chiusa.',
  already_closed: 'Questa fiche è già stata chiusa da un altro dispositivo.',
  fiche_cancelled: 'Questo appuntamento è stato annullato: non si può incassare.',
  coupon_not_valid: 'Il coupon scelto non è più valido. Toglilo e riprova.',
  coupon_balance: 'Il saldo della gift card è cambiato. Controlla il totale e riprova.',
  total_mismatch: 'Il totale è cambiato. Controlla i servizi e riprova.',
};

function toItalianError(error: { message: string; code?: string }, fallback: string): Error {
  const known = ERROR_MESSAGES[error.message];
  if (known) return new Error(known);
  // Raised by update_fiche_with_audit() with an English text.
  if (error.code === 'P0002') return new Error(ERROR_MESSAGES.fiche_not_found);
  if (error.code === '42501') return new Error(ERROR_MESSAGES.not_authorized);
  return new Error(fallback);
}

/** Ignores the realtime echo of what this device just wrote, until it has passed. */
async function withoutEcho<T>(ficheId: string | null, run: () => Promise<T>): Promise<T> {
  const token = ficheId ?? crypto.randomUUID();
  const mark = (on: boolean) => {
    const next = (ids: Set<string>) => {
      const copy = new Set(ids);
      if (on) copy.add(token);
      else copy.delete(token);
      return { pendingMutationIds: copy };
    };
    useFichesStore.setState((s) => next(s.pendingMutationIds));
    useFicheServicesStore.setState((s) => next(s.pendingMutationIds));
  };
  mark(true);
  try {
    const result = await run();
    setTimeout(() => mark(false), PENDING_TTL_MS);
    return result;
  } catch (error) {
    mark(false);
    throw error;
  }
}

function storeFiche(fiche: Fiche) {
  useFichesStore.setState((s) => ({
    fiches: s.fiches.some((f) => f.id === fiche.id)
      ? s.fiches.map((f) => (f.id === fiche.id ? fiche : f))
      : [...s.fiches, fiche],
  }));
}

export async function saveFiche(input: SaveFicheInput): Promise<SavedFiche> {
  return withoutEcho(input.ficheId, async () => {
    const { data, error } = await supabase.rpc('save_fiche', {
      p_fiche_id: input.ficheId,
      p_fiche: input.fiche,
      p_services: input.services as unknown as Json,
      p_products: input.products as unknown as Json,
      p_removed_service_ids: input.removedServiceIds ?? [],
      p_removed_product_ids: input.removedProductIds ?? [],
      p_reason: input.reason,
    });
    if (error) throw toItalianError(error, 'Impossibile salvare la fiche. Riprova.');

    const rows = data as unknown as SaveFicheResult;
    const saved: SavedFiche = {
      fiche: new Fiche(rows.fiche),
      services: rows.services.map((row) => new FicheService(row)),
      products: rows.products.map((row) => new FicheProduct(row)),
    };
    const id = saved.fiche.id;
    storeFiche(saved.fiche);
    useFicheServicesStore.setState((s) => ({
      fiche_services: [...s.fiche_services.filter((fs) => fs.fiche_id !== id), ...saved.services],
    }));
    useFicheProductsStore.setState((s) => ({
      fiche_products: [...s.fiche_products.filter((fp) => fp.fiche_id !== id), ...saved.products],
    }));
    if (!input.ficheId) capture('fiche_created', { fiche_id: id });
    return saved;
  });
}

export async function closeFiche(input: CloseFicheInput): Promise<Fiche> {
  return withoutEcho(input.ficheId, async () => {
    const { data, error } = await supabase.rpc('close_fiche', {
      p_fiche_id: input.ficheId,
      p_payments: input.payments,
      p_coupons: input.coupons,
      p_revenue_date: input.revenueDate ?? undefined,
      p_receipt_issued: input.receiptIssued,
    });
    if (error) {
      // The coupon on screen is out of date: load the current balances.
      if (error.message.startsWith('coupon_')) void useCouponsStore.getState().fetchCoupons();
      throw toItalianError(error, 'Impossibile chiudere la fiche. Riprova.');
    }

    const rows = data as unknown as CloseFicheResult;
    const fiche = new Fiche(rows.fiche);
    storeFiche(fiche);
    useFichePaymentsStore.setState((s) => ({
      fiche_payments: [
        ...s.fiche_payments.filter((p) => p.fiche_id !== fiche.id),
        ...rows.payments.map((row) => new FichePayment(row)),
      ],
    }));
    useCouponsStore.setState((s) => {
      const updated = new Map(rows.coupons.map((row) => [row.id, new Coupon(row)]));
      return {
        coupons: s.coupons.map((c) => updated.get(c.id) ?? c),
        redemptions: [...s.redemptions.filter((r) => r.fiche_id !== fiche.id), ...rows.redemptions],
      };
    });
    return fiche;
  });
}

export async function deleteFiche(ficheId: string): Promise<void> {
  // The lines, payments and coupons go with the fiche. When the role may not
  // delete it the database answers with no rows, not with an error.
  const { data, error } = await supabase.from('fiches').delete().eq('id', ficheId).select('id');
  if (error) throw new Error('Impossibile eliminare la fiche.');
  if (data.length === 0) throw new Error('Solo il titolare può eliminare una fiche.');

  useFichesStore.setState((s) => ({ fiches: s.fiches.filter((f) => f.id !== ficheId) }));
  useFicheServicesStore.setState((s) => ({
    fiche_services: s.fiche_services.filter((fs) => fs.fiche_id !== ficheId),
  }));
  useFicheProductsStore.setState((s) => ({
    fiche_products: s.fiche_products.filter((fp) => fp.fiche_id !== ficheId),
  }));
  useFichePaymentsStore.setState((s) => ({
    fiche_payments: s.fiche_payments.filter((p) => p.fiche_id !== ficheId),
  }));
  const hadCoupons = useCouponsStore.getState().redemptions.some((r) => r.fiche_id === ficheId);
  if (hadCoupons) {
    useCouponsStore.setState((s) => ({ redemptions: s.redemptions.filter((r) => r.fiche_id !== ficheId) }));
    // The database put the amount back on the gift card.
    void useCouponsStore.getState().fetchCoupons();
  }
}
