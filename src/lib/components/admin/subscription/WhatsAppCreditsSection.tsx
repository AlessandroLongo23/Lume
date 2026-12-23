'use client';

import { useState } from 'react';
import { MessageCircle } from 'lucide-react';
import { useSubscriptionStore } from '@/lib/stores/subscription';
import { Button } from '@/lib/components/shared/ui/Button';
import { Callout } from '@/lib/components/shared/ui/Callout';
import { Stat, StatRow } from '@/lib/components/shared/ui/StatRow';
import { messagePopup } from '@/lib/components/shared/ui/messagePopup/messagePopup';
import { formatCents } from '@/lib/stripe/tiers';
import {
  WHATSAPP_MONTHLY_ALLOWANCE,
  WHATSAPP_PACKS,
  WHATSAPP_PACKS_ON_SALE,
  WHATSAPP_PACK_ORDER,
  type WhatsAppPackId,
} from '@/lib/stripe/whatsappPacks';

/** "0,048" */
const perMessage = (cents: number, credits: number) =>
  (cents / credits / 100).toLocaleString('it-IT', { minimumFractionDigits: 3, maximumFractionDigits: 3 });

/**
 * WhatsApp reminder credits: the monthly allowance every plan includes, the
 * credits bought in packs, and the packs on sale. Until reminders are live
 * (WHATSAPP_PACKS_ON_SALE) only platform admins see it, with purchases off.
 */
export function WhatsAppCreditsSection({ justBought = false }: { justBought?: boolean }) {
  const role      = useSubscriptionStore((s) => s.role);
  const isAdmin   = useSubscriptionStore((s) => s.isAdmin);
  const included  = useSubscriptionStore((s) => s.whatsappIncluded);
  const purchased = useSubscriptionStore((s) => s.whatsappPurchased);
  const [loadingPack, setLoadingPack] = useState<WhatsAppPackId | null>(null);

  if (!WHATSAPP_PACKS_ON_SALE && !isAdmin) return null;
  const canBuy = WHATSAPP_PACKS_ON_SALE && role !== 'operator';

  const buy = async (pack: WhatsAppPackId) => {
    setLoadingPack(pack);
    try {
      const res = await fetch('/api/stripe/whatsapp-pack', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pack }),
      });
      const data = await res.json();
      if (data.url) {
        window.location.assign(data.url);
        return;
      }
      messagePopup.getState().error(data.error ?? 'Errore durante il checkout.');
    } catch {
      messagePopup.getState().error('Errore durante il checkout.');
    }
    setLoadingPack(null);
  };

  return (
    <section className="surface-card overflow-hidden">
      <div className="p-6">
        <div className="flex items-start gap-3">
          <MessageCircle className="size-5 shrink-0 mt-0.5 text-[var(--lume-text-secondary)]" aria-hidden />
          <div>
            <h3 className="text-lg font-medium tracking-tight text-[var(--lume-text)]">Messaggi WhatsApp</h3>
            <p className="mt-1 text-sm text-[var(--lume-text-secondary)] max-w-md">
              Ogni piano comprende {WHATSAPP_MONTHLY_ALLOWANCE} promemoria al mese. Oltre, si usano i messaggi
              dei pacchetti, che non scadono.
            </p>
          </div>
        </div>

        {!WHATSAPP_PACKS_ON_SALE && (
          <Callout tone="info" className="mt-5">
            Visibile solo agli admin: i pacchetti vanno in vendita quando i promemoria WhatsApp sono attivi.
          </Callout>
        )}
        {justBought && (
          <Callout tone="success" className="mt-5" title="Pacchetto acquistato.">
            I messaggi compaiono nel saldo appena Stripe conferma il pagamento.
          </Callout>
        )}

        <StatRow className="mt-6 grid-cols-2!">
          <Stat label="Inclusi, questo mese" value={`${included}/${WHATSAPP_MONTHLY_ALLOWANCE}`} />
          <Stat label="Dai pacchetti" value={String(purchased)} />
        </StatRow>
      </div>

      <ul className="border-t border-line divide-y divide-line">
        {WHATSAPP_PACK_ORDER.map((id) => {
          const pack = WHATSAPP_PACKS[id];
          return (
            <li key={id} className="flex items-center justify-between gap-3 px-6 py-3">
              <div className="min-w-0">
                <div className="text-sm font-medium text-[var(--lume-text)]">
                  <span className="tabular-nums">{pack.credits.toLocaleString('it-IT')}</span> messaggi
                </div>
                <div className="tabular-nums text-xs text-[var(--lume-text-secondary)]">
                  {formatCents(pack.priceCents)} € · {perMessage(pack.priceCents, pack.credits)} € a messaggio
                </div>
              </div>
              <Button
                variant="secondary"
                size="sm"
                loading={loadingPack === id}
                disabled={!canBuy || (loadingPack !== null && loadingPack !== id)}
                onClick={() => void buy(id)}
              >
                Acquista
              </Button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
