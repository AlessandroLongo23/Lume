'use client';

import { useEffect, useId, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, Check, CreditCard } from 'lucide-react';
import { useSubscriptionStore } from '@/lib/stores/subscription';
import { Button } from '@/lib/components/shared/ui/Button';
import { Callout } from '@/lib/components/shared/ui/Callout';
import { StatusDot } from '@/lib/components/shared/ui/StatusDot';
import { TabBar, TabButton } from '@/lib/components/shared/ui/Tabs';
import { Modal } from '@/lib/components/shared/ui/modals/Modal';
import { DialogFooter, DialogHeader } from '@/lib/components/shared/ui/modals/dialogParts';
import { messagePopup } from '@/lib/components/shared/ui/messagePopup/messagePopup';
import {
  TIERS,
  TIER_ORDER,
  formatCents,
  priceCents,
  tierForOperatorCount,
  tierRank,
  type BillingInterval,
  type PlanTier,
} from '@/lib/stripe/tiers';

const formatLongDate = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' }) : null;

const operatorsText = (n: number) => (n === 1 ? '1 operatore attivo' : `${n} operatori attivi`);

interface PlanPickerProps {
  /** 'subscribe': trial or expired, goes to Stripe Checkout. 'change': active subscription. */
  mode: 'subscribe' | 'change';
  /** Opened from "Nuovo operatore" on a full plan: highlight the next tier and return there after. */
  forExtraOperator?: boolean;
}

/**
 * The three operator tiers with a monthly/yearly switch. A tier smaller than
 * the salon's active operators is shown but not selectable.
 */
export function PlanPicker({ mode, forExtraOperator = false }: PlanPickerProps) {
  const role             = useSubscriptionStore((s) => s.role);
  const activeOperators  = useSubscriptionStore((s) => s.activeOperators);
  const requiredTier     = useSubscriptionStore((s) => s.requiredTier);
  const subscriptionTier = useSubscriptionStore((s) => s.subscriptionTier);
  const subscriptionPlan = useSubscriptionStore((s) => s.subscriptionPlan);
  const isOperator = role === 'operator';

  const currentInterval: BillingInterval | null = mode === 'change' ? subscriptionPlan : null;
  const [interval, setBillingInterval] = useState<BillingInterval>(currentInterval ?? 'monthly');
  const [changeTarget, setChangeTarget] = useState<PlanTier | null>(null);

  // The tier to point at: the one an extra operator needs, else the one the operators need.
  const suggestedTier = forExtraOperator ? tierForOperatorCount(activeOperators + 1) : requiredTier;

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-[var(--lume-text-secondary)]">
          Il prezzo dipende dagli operatori attivi. Oggi ne hai {activeOperators}.
        </p>
        <TabBar label="Fatturazione">
          <TabButton active={interval === 'monthly'} onClick={() => setBillingInterval('monthly')}>Mensile</TabButton>
          <TabButton active={interval === 'yearly'} onClick={() => setBillingInterval('yearly')}>
            Annuale · 2 mesi gratis
          </TabButton>
        </TabBar>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        {TIER_ORDER.map((tier) => (
          <TierCard
            key={tier}
            tier={tier}
            interval={interval}
            mode={mode}
            isOperator={isOperator}
            tooSmall={tierRank(tier) < tierRank(forExtraOperator ? suggestedTier : requiredTier)}
            isCurrent={mode === 'change' && tier === subscriptionTier && interval === currentInterval}
            isSuggested={tier === suggestedTier && !(mode === 'change' && tier === subscriptionTier && interval === currentInterval)}
            intervalLocked={currentInterval === 'yearly' && interval === 'monthly'}
            activeOperators={activeOperators}
            onChange={() => setChangeTarget(tier)}
          />
        ))}
      </div>

      <ChangePlanModal
        target={changeTarget}
        interval={interval}
        forExtraOperator={forExtraOperator}
        onClose={() => setChangeTarget(null)}
      />
    </section>
  );
}

function TierCard({
  tier, interval, mode, isOperator, tooSmall, isCurrent, isSuggested, intervalLocked, activeOperators, onChange,
}: {
  tier: PlanTier;
  interval: BillingInterval;
  mode: 'subscribe' | 'change';
  isOperator: boolean;
  tooSmall: boolean;
  isCurrent: boolean;
  isSuggested: boolean;
  intervalLocked: boolean;
  activeOperators: number;
  onChange: () => void;
}) {
  const info = TIERS[tier];
  const cents = priceCents(tier, interval);
  const [loading, setLoading] = useState(false);

  const subscribe = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/stripe/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ plan: interval, tier }),
      });
      const data = await res.json();
      if (data.url) window.location.href = data.url;
      else {
        messagePopup.getState().error(data.error ?? 'Errore durante il checkout.');
        setLoading(false);
      }
    } catch {
      messagePopup.getState().error('Errore durante il checkout.');
      setLoading(false);
    }
  };

  // The suggested plan carries the page's only indigo: its edge and its button.
  const cardClass = isSuggested && !tooSmall
    // ds-ignore: surface-card's fill and radius with an accent edge in place of its hairline; surface-card's own box-shadow would compete with the accent one
    ? 'rounded-xl bg-[var(--lume-surface-raised)] shadow-[inset_0_0_0_1.5px_var(--lume-accent)]'
    : 'surface-card';

  const action = () => {
    if (isOperator) return null;
    if (isCurrent) {
      return <Button variant="secondary" leadingIcon={Check} disabled className="mt-6">Il tuo piano</Button>;
    }
    if (tooSmall) {
      return (
        <p className="mt-6 text-sm text-[var(--lume-text-secondary)]">
          Hai {operatorsText(activeOperators)}: questo piano non basta.
        </p>
      );
    }
    if (mode === 'change' && intervalLocked) {
      return (
        <p className="mt-6 text-sm text-[var(--lume-text-secondary)]">
          Dall&apos;annuale puoi passare al mensile alla scadenza.
        </p>
      );
    }
    if (mode === 'change') {
      return (
        <Button
          variant={isSuggested ? 'primary' : 'secondary'}
          trailingIcon={ArrowRight}
          onClick={onChange}
          className="mt-6"
        >
          Passa a {info.name}
        </Button>
      );
    }
    return (
      <Button
        variant={isSuggested ? 'primary' : 'secondary'}
        leadingIcon={CreditCard}
        loading={loading}
        onClick={subscribe}
        className="mt-6"
      >
        Abbonati
      </Button>
    );
  };

  return (
    <div className={`flex flex-col p-6 ${cardClass} ${tooSmall ? 'opacity-60' : ''}`}>
      <div className="flex items-start justify-between gap-3">
        <h3 className="text-lg font-medium tracking-tight text-[var(--lume-text)]">{info.name}</h3>
        {isCurrent && <StatusDot tone="success" className="text-xs">Attivo</StatusDot>}
      </div>
      <p className="mt-1 text-sm text-[var(--lume-text-secondary)]">{info.operatorsLabel}</p>
      <div className="mt-6 flex items-baseline gap-1.5">
        <span className="tabular-nums text-3xl leading-none font-normal tracking-tight text-[var(--lume-text)]">
          {formatCents(cents)} €
        </span>
        <span className="text-sm text-[var(--lume-text-secondary)]">{interval === 'monthly' ? 'al mese' : "all'anno"}</span>
      </div>
      {interval === 'yearly' && (
        <p className="mt-1.5 tabular-nums text-xs text-[var(--lume-text-muted)]">
          {formatCents(Math.round(cents / 12))} € al mese
        </p>
      )}
      {action()}
    </div>
  );
}

interface Preview {
  /** Something is billed today; otherwise the new price starts at the renewal. */
  chargedNow: boolean;
  /** Monthly to yearly: the year starts today. */
  restartsToday: boolean;
  dueTodayCents: number;
  newPriceCents: number;
  /** End of the period already paid (or of the free month). */
  renewal: string | null;
}

function ChangePlanModal({
  target, interval, forExtraOperator, onClose,
}: {
  target: PlanTier | null;
  interval: BillingInterval;
  forExtraOperator: boolean;
  onClose: () => void;
}) {
  const titleId = useId();
  return (
    <Modal isOpen={target !== null} onClose={onClose} classes="max-w-md" labelledBy={titleId}>
      {target && (
        <ChangePlanBody
          key={`${target}-${interval}`}
          titleId={titleId}
          target={target}
          interval={interval}
          forExtraOperator={forExtraOperator}
          onClose={onClose}
        />
      )}
    </Modal>
  );
}

function ChangePlanBody({
  titleId, target, interval, forExtraOperator, onClose,
}: {
  titleId: string;
  target: PlanTier;
  interval: BillingInterval;
  forExtraOperator: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const fetchSubscription = useSubscriptionStore((s) => s.fetchSubscription);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/stripe/change-plan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tier: target, interval, preview: true }),
    })
      .then(async (res) => {
        const data = await res.json();
        if (cancelled) return;
        if (!res.ok) setError(data.error ?? 'Impossibile calcolare il nuovo prezzo.');
        else setPreview(data);
      })
      .catch(() => { if (!cancelled) setError('Impossibile calcolare il nuovo prezzo.'); });
    return () => { cancelled = true; };
  }, [target, interval]);

  const confirm = async () => {
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch('/api/stripe/change-plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tier: target, interval }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? 'Errore durante il cambio piano.');
        setSubmitting(false);
        return;
      }
      await fetchSubscription();
      messagePopup.getState().success(`Ora sei sul piano ${TIERS[target].name}.`);
      onClose();
      if (forExtraOperator) router.push('/admin/operatori?new=1');
    } catch {
      setError('Errore durante il cambio piano.');
      setSubmitting(false);
    }
  };

  const unit = interval === 'monthly' ? 'al mese' : "all'anno";
  const renewal = formatLongDate(preview?.renewal ?? null);

  return (
    <>
      <DialogHeader titleId={titleId} title={`Passa al piano ${TIERS[target].name}`} subtitle={TIERS[target].operatorsLabel} />
      <div className="flex flex-col gap-3 px-6 pt-3 pb-5 text-sm text-[var(--lume-text-secondary)]">
        {!preview && !error && <p>Calcolo il nuovo prezzo…</p>}
        {preview?.chargedNow && (
          <>
            <p>
              Oggi paghi <strong className="tabular-nums font-medium text-[var(--lume-text)]">{formatCents(preview.dueTodayCents)} €</strong>:{' '}
              {preview.restartsToday
                ? 'un anno intero da oggi, meno i giorni del mese già pagati.'
                : 'la differenza per i giorni che restano del periodo già pagato.'}
            </p>
            <p>
              {preview.restartsToday
                ? <>Tra un anno il rinnovo costa {formatCents(preview.newPriceCents)} €.</>
                : <>Poi {formatCents(preview.newPriceCents)} € {unit}{renewal ? <>, dal {renewal}</> : null}.</>}
            </p>
          </>
        )}
        {preview && !preview.chargedNow && (
          <p>
            Il nuovo prezzo, {formatCents(preview.newPriceCents)} € {unit}, si applica dal prossimo rinnovo
            {renewal ? <> ({renewal})</> : null}. Oggi non paghi nulla.
          </p>
        )}
        {error && <Callout tone="danger">{error}</Callout>}
      </div>
      <DialogFooter>
        <Button variant="secondary" size="sm" onClick={onClose}>Annulla</Button>
        <Button variant="primary" size="sm" onClick={confirm} loading={submitting} disabled={!preview}>
          {preview?.chargedNow ? `Paga ${formatCents(preview.dueTodayCents)} € e cambia` : 'Conferma'}
        </Button>
      </DialogFooter>
    </>
  );
}
