'use client';

import { useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { useSubscriptionStore } from '@/lib/stores/subscription';
import { useOperatorsStore } from '@/lib/stores/operators';
import { TIERS } from '@/lib/stripe/tiers';

/** The plans page, opened on the tier change an extra operator needs. */
export const OPERATOR_UPGRADE_HREF = '/admin/subscribe?upgrade=operatori';

/**
 * Guards "one more active operator" actions (new operator, restore an archived
 * one). When the salon's paid tier is full, it opens the plans page in place of
 * running the action. The operators API and a database trigger enforce the same
 * limit; this only spares the owner a form that would be refused.
 */
export function useOperatorLimitGate() {
  const router = useRouter();
  const subscriptionTier = useSubscriptionStore((s) => s.subscriptionTier);
  const operators = useOperatorsStore((s) => s.operators);

  const isFull = useCallback(() => {
    const limit = subscriptionTier ? TIERS[subscriptionTier].maxOperators : null;
    if (limit === null) return false;
    return operators.filter((o) => !o.isArchived).length >= limit;
  }, [subscriptionTier, operators]);

  return useCallback(
    (action: () => void) => {
      if (isFull()) router.push(OPERATOR_UPGRADE_HREF);
      else action();
    },
    [isFull, router],
  );
}
