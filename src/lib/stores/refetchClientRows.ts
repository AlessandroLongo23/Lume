import { useAbbonamentiStore } from '@/lib/stores/abbonamenti';
import { useCouponsStore } from '@/lib/stores/coupons';
import { useFichesStore } from '@/lib/stores/fiches';
import { useFichePaymentsStore } from '@/lib/stores/fiche_payments';
import { useFicheProductsStore } from '@/lib/stores/fiche_products';
import { useFicheServicesStore } from '@/lib/stores/fiche_services';

/**
 * Reloads what goes away with a client (appointments, packages, coupons).
 * Realtime does not report deletions, so without this the calendar keeps
 * drawing them until the page is reloaded.
 */
export async function refetchClientRows(): Promise<void> {
  await Promise.all([
    useFichesStore.getState().fetchFiches(),
    useFicheServicesStore.getState().fetchFicheServices(),
    useFicheProductsStore.getState().fetchFicheProducts(),
    useFichePaymentsStore.getState().fetchFichePayments(),
    useAbbonamentiStore.getState().fetchAbbonamenti(),
    useCouponsStore.getState().fetchCoupons(),
    useCouponsStore.getState().fetchRedemptions(),
  ]);
}
