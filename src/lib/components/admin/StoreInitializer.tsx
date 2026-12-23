'use client';

import { useCallback, useEffect } from 'react';
import { useClientsStore } from '@/lib/stores/clients';
import { useOperatorsStore } from '@/lib/stores/operators';
import { useFichesStore } from '@/lib/stores/fiches';
import { useFicheServicesStore } from '@/lib/stores/fiche_services';
import { useOrdersStore } from '@/lib/stores/orders';
import { useProductsStore } from '@/lib/stores/products';
import { useProductCategoriesStore } from '@/lib/stores/product_categories';
import { useServicesStore } from '@/lib/stores/services';
import { useServiceCategoriesStore } from '@/lib/stores/service_categories';
import { useClientRatingsStore } from '@/lib/stores/client_ratings';
import { useClientStatsStore } from '@/lib/stores/client_stats';
import { useManufacturersStore } from '@/lib/stores/manufacturers';
import { useSuppliersStore } from '@/lib/stores/suppliers';
import { useReviewsStore } from '@/lib/stores/reviews';
import { useCouponsStore } from '@/lib/stores/coupons';
import { useAbbonamentiStore } from '@/lib/stores/abbonamenti';
import { useFicheProductsStore } from '@/lib/stores/fiche_products';
import { useFichePaymentsStore } from '@/lib/stores/fiche_payments';
import { useFicheEditsStore } from '@/lib/stores/fiche_edits';
import { useSubscriptionStore } from '@/lib/stores/subscription';
import { usePreferencesStore } from '@/lib/stores/preferences';
import { useSalonSettingsStore } from '@/lib/stores/salonSettings';
import { useWorkspaceStore } from '@/lib/stores/workspace';
import { useSpeseStore } from '@/lib/stores/spese';
import { useObiettiviStore } from '@/lib/stores/obiettivi';
import { useFeedbackStore } from '@/lib/stores/feedback';
import { useCalendarDragStore } from '@/lib/stores/calendarDrag';
import { useOperatorUnavailabilitiesStore } from '@/lib/stores/operatorUnavailabilities';
import { useNotificationsStore } from '@/lib/stores/notifications';
import { useSalonClosuresStore } from '@/lib/stores/salonClosures';
import { useRealtimeStore } from '@/lib/hooks/useRealtimeStore';

const NOTIFICATIONS_REFRESH_MS = 5 * 60_000;

export function StoreInitializer() {
  const fetchClients = useClientsStore((s) => s.fetchClients);
  const fetchOperators = useOperatorsStore((s) => s.fetchOperators);
  const fetchFiches = useFichesStore((s) => s.fetchFiches);
  const fetchFicheServices = useFicheServicesStore((s) => s.fetchFicheServices);
  const fetchOrders = useOrdersStore((s) => s.fetchOrders);
  const fetchProducts = useProductsStore((s) => s.fetchProducts);
  const fetchProductCategories = useProductCategoriesStore((s) => s.fetchProductCategories);
  const fetchServices = useServicesStore((s) => s.fetchServices);
  const fetchServiceCategories = useServiceCategoriesStore((s) => s.fetchServiceCategories);
  const fetchClientRatings = useClientRatingsStore((s) => s.fetchClientRatings);
  const fetchClientStats = useClientStatsStore((s) => s.fetchClientStats);
  const fetchManufacturers = useManufacturersStore((s) => s.fetchManufacturers);
  const fetchSuppliers = useSuppliersStore((s) => s.fetchSuppliers);
  const fetchMyReview = useReviewsStore((s) => s.fetchMyReview);
  const fetchCoupons = useCouponsStore((s) => s.fetchCoupons);
  const fetchCouponRedemptions = useCouponsStore((s) => s.fetchRedemptions);
  const fetchAbbonamenti = useAbbonamentiStore((s) => s.fetchAbbonamenti);
  const fetchFicheProducts = useFicheProductsStore((s) => s.fetchFicheProducts);
  const fetchFichePayments = useFichePaymentsStore((s) => s.fetchFichePayments);
  const fetchFicheEdits = useFicheEditsStore((s) => s.fetchFicheEdits);
  const fetchSubscription = useSubscriptionStore((s) => s.fetchSubscription);
  const fetchPreferences = usePreferencesStore((s) => s.fetchPreferences);
  const fetchSalonSettings = useSalonSettingsStore((s) => s.fetchSettings);
  const fetchSpese = useSpeseStore((s) => s.fetchSpese);
  const fetchObiettivi = useObiettiviStore((s) => s.fetchObiettivi);
  const fetchFeedback = useFeedbackStore((s) => s.fetchEntries);
  const fetchOperatorUnavailabilities = useOperatorUnavailabilitiesStore((s) => s.fetchItems);
  const fetchNotifications = useNotificationsStore((s) => s.fetchNotifications);
  const fetchClosures = useSalonClosuresStore((s) => s.fetchClosures);
  const activeSalonId = useWorkspaceStore((s) => s.activeSalonId);
  const resolve = useWorkspaceStore((s) => s.resolve);

  useEffect(() => {
    resolve();
    Promise.all([
      fetchClients(),
      fetchOperators(),
      fetchFiches(),
      fetchFicheServices(),
      fetchOrders(),
      fetchProducts(),
      fetchProductCategories(),
      fetchServices(),
      fetchServiceCategories(),
      fetchClientRatings(),
      fetchClientStats(),
      fetchManufacturers(),
      fetchSuppliers(),
      fetchMyReview(),
      fetchCoupons(),
      fetchCouponRedemptions(),
      fetchAbbonamenti(),
      fetchFicheProducts(),
      fetchFichePayments(),
      fetchFicheEdits(),
      fetchSubscription(),
      fetchPreferences(),
      fetchSalonSettings(),
      fetchSpese(),
      fetchObiettivi(),
      fetchFeedback(),
      fetchOperatorUnavailabilities(),
      fetchNotifications(),
      fetchClosures(),
    ]);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Realtime misses what is written while the computer sleeps, such as the
  // birthdays added before the salon opens.
  useEffect(() => {
    const timer = setInterval(fetchNotifications, NOTIFICATIONS_REFRESH_MS);
    return () => clearInterval(timer);
  }, [fetchNotifications]);

  // Skip the realtime refetch while the calendar drag is active OR while we
  // have pending optimistic mutations on this table — prevents the optimistic
  // update from being clobbered by the server echo before persistence settles.
  const onFichesChange = useCallback(() => {
    if (useCalendarDragStore.getState().active) return;
    if (useFichesStore.getState().pendingMutationIds.size > 0) return;
    fetchFiches();
    fetchClientRatings();
    fetchClientStats();
  }, [fetchFiches, fetchClientRatings, fetchClientStats]);
  const onFicheServicesChange = useCallback(() => {
    if (useCalendarDragStore.getState().active) return;
    if (useFicheServicesStore.getState().pendingMutationIds.size > 0) return;
    fetchFicheServices();
    fetchClientRatings();
    fetchClientStats();
  }, [fetchFicheServices, fetchClientRatings, fetchClientStats]);
  const onFicheProductsChange = useCallback(() => { fetchFicheProducts(); fetchClientRatings(); fetchClientStats(); }, [fetchFicheProducts, fetchClientRatings, fetchClientStats]);

  // Realtime subscriptions — re-fetch store when any row changes (filtered to current salon)
  useRealtimeStore('clients', fetchClients, activeSalonId);
  useRealtimeStore('operators', fetchOperators, activeSalonId);
  useRealtimeStore('fiches', onFichesChange, activeSalonId);
  useRealtimeStore('fiche_services', onFicheServicesChange, activeSalonId);
  useRealtimeStore('fiche_products', onFicheProductsChange, activeSalonId);
  useRealtimeStore('orders', fetchOrders, activeSalonId);
  useRealtimeStore('products', fetchProducts, activeSalonId);
  useRealtimeStore('product_categories', fetchProductCategories, activeSalonId);
  useRealtimeStore('services', fetchServices, activeSalonId);
  useRealtimeStore('service_categories', fetchServiceCategories, activeSalonId);
  useRealtimeStore('manufacturers', fetchManufacturers, activeSalonId);
  useRealtimeStore('suppliers', fetchSuppliers, activeSalonId);
  // Reviews are platform-wide (one per user, not per-salon) — no salon_id filter.
  useRealtimeStore('reviews', fetchMyReview);
  useRealtimeStore('coupons', fetchCoupons, activeSalonId);
  useRealtimeStore('coupon_redemptions', fetchCouponRedemptions, activeSalonId);
  useRealtimeStore('abbonamenti', fetchAbbonamenti, activeSalonId);
  useRealtimeStore('fiche_payments', fetchFichePayments, activeSalonId);
  useRealtimeStore('fiche_edits', fetchFicheEdits, activeSalonId);
  useRealtimeStore('operator_unavailabilities', fetchOperatorUnavailabilities, activeSalonId);
  useRealtimeStore('notifications', fetchNotifications, activeSalonId);
  useRealtimeStore('salon_closures', fetchClosures, activeSalonId);
  // Feedback is global — no salon_id filter.
  useRealtimeStore('feedback_entries', fetchFeedback);
  useRealtimeStore('feedback_upvotes', fetchFeedback);

  return null;
}
