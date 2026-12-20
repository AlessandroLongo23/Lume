'use client';

import { useId, useMemo, useState } from 'react';
import { format } from 'date-fns';
import { it } from 'date-fns/locale';
import { Copy, Smartphone } from 'lucide-react';
import { Button } from '@/lib/components/shared/ui/Button';
import { ToggleButton } from '@/lib/components/shared/ui/ToggleButton';
import { Modal } from '@/lib/components/shared/ui/modals/Modal';
import { DialogFooter, DialogHeader } from '@/lib/components/shared/ui/modals/dialogParts';
import { messagePopup } from '@/lib/components/shared/ui/messagePopup/messagePopup';
import { useSalonSettingsStore } from '@/lib/stores/salonSettings';
import { useServicesStore } from '@/lib/stores/services';
import { useProductsStore } from '@/lib/stores/products';
import { useOperatorsStore } from '@/lib/stores/operators';
import { useServiceCategoriesStore } from '@/lib/stores/service_categories';
import { useProductCategoriesStore } from '@/lib/stores/product_categories';
import { useManufacturersStore } from '@/lib/stores/manufacturers';
import { qrPath } from '@/lib/utils/qr';
import { SCALE } from './parts';
import { buildPreviewData, buildSalon } from './data';
import { PreviewApp, shortcutOf, usePreviewNav } from './PreviewApp';

/**
 * The client app, interactive, inside an iPhone frame on the "App clienti"
 * page: the owner sees at once how a new photo or description looks to
 * clients. "Provala sul tuo telefono" shows a QR that opens the same preview
 * full-screen on a real phone (a signed link valid 24 hours).
 */
export function ClientAppPreview() {
  const settings = useSalonSettingsStore((s) => s.settings);
  const services = useServicesStore((s) => s.services);
  const products = useProductsStore((s) => s.products);
  const operators = useOperatorsStore((s) => s.operators);
  const serviceCategories = useServiceCategoriesStore((s) => s.service_categories);
  const productCategories = useProductCategoriesStore((s) => s.product_categories);
  const manufacturers = useManufacturersStore((s) => s.manufacturers);
  const navState = usePreviewNav();
  const [link, setLink] = useState<{ url: string; expiresAt: string } | null>(null);
  const [loading, setLoading] = useState(false);

  const data = useMemo(
    () =>
      buildPreviewData({
        services,
        serviceCategories,
        products,
        productCategories,
        manufacturers,
        operators,
        trackInventory: settings?.track_inventory ?? false,
      }),
    [services, products, operators, serviceCategories, productCategories, manufacturers, settings?.track_inventory],
  );

  if (!settings) return null;
  const salon = buildSalon(settings);

  async function openQr() {
    setLoading(true);
    try {
      const res = await fetch('/api/settings/app-preview-link', { method: 'POST' });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error);
      setLink(body);
    } catch {
      messagePopup.getState().error("Non è stato possibile creare il link all'anteprima.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex flex-col items-center gap-4">
      {/* The device: bezel and island are the phone, not the app; --lume-scrim stays black in both themes. */}
      <div className="rounded-[calc(var(--radius-2xl)*2)] bg-[var(--lume-scrim)] p-2.5 shadow-float">
        <div
          role="region"
          aria-label="Anteprima interattiva dell'app clienti"
          className="relative w-[300px] h-[650px] overflow-hidden rounded-[calc(var(--radius-2xl)*1.6)] bg-[var(--lume-bg)] text-[var(--lume-text)] isolate"
        >
          <div className="absolute left-0 top-0 w-[393px] h-[852px] origin-top-left" style={{ transform: `scale(${SCALE})` }}>
            <PreviewApp salon={salon} data={data} mode="framed" navState={navState} />
          </div>
        </div>
      </div>
      <ToggleButton
        options={['home', 'listino', 'prenota', 'appuntamenti', 'profilo']}
        labels={['Home', 'Listino', 'Prenota', 'Appuntamenti', 'Profilo']}
        value={shortcutOf(navState.nav)}
        onChange={(v: string) => (v === 'prenota' ? navState.openBooking() : navState.tab(v as 'home' | 'listino' | 'appuntamenti' | 'profilo'))}
        ariaLabel="Vai a una schermata dell'anteprima"
      />
      <Button variant="secondary" leadingIcon={Smartphone} onClick={openQr} loading={loading}>
        Provala sul tuo telefono
      </Button>
      <p className="max-w-[340px] text-center text-xs text-[var(--lume-text-muted)]">
        Usala come l&apos;app: tocca, scorri, prenota. Foto, servizi, prodotti, team e orari sono quelli del tuo salone; la cliente e i suoi appuntamenti sono un esempio e nulla viene salvato.
      </p>
      <PhoneQrModal link={link} onClose={() => setLink(null)} />
    </div>
  );
}

function PhoneQrModal({ link, onClose }: { link: { url: string; expiresAt: string } | null; onClose: () => void }) {
  const titleId = useId();
  const qr = useMemo(() => (link ? qrPath(link.url) : null), [link]);
  return (
    <Modal isOpen={link !== null} onClose={onClose} classes="max-w-md" labelledBy={titleId}>
      <>
        <DialogHeader titleId={titleId} title="Provala sul tuo telefono" subtitle="Inquadra il codice con la fotocamera: si apre l'anteprima a tutto schermo." onClose={onClose} />
        {link && qr && (
          <div className="flex flex-col items-center gap-5 px-6 pb-2">
            {/* Black on white in both themes so every camera reads it: --lume-scrim and --lume-on-scrim are the two roles fixed to pure black and white. */}
            <div className="rounded-xl bg-[var(--lume-on-scrim)] p-4 edge">
              <svg viewBox={`0 0 ${qr.size} ${qr.size}`} className="size-56 fill-[var(--lume-scrim)]" shapeRendering="crispEdges" role="img" aria-label="Codice QR dell'anteprima">
                <path d={qr.d} />
              </svg>
            </div>
            <p className="w-full text-sm text-[var(--lume-text-secondary)]">
              Mostra quello che vedono i clienti: listino, foto, team e orari. Puoi passare il telefono a un collaboratore per un parere. Nulla viene salvato.
            </p>
            {link.url.startsWith('http://') && (
              <p className="w-full text-xs text-[var(--lume-text-muted)]">
                Versione di prova: il telefono deve essere collegato alla stessa rete Wi-Fi di questo computer.
              </p>
            )}
            <p className="w-full text-xs text-[var(--lume-text-muted)]">
              Il link vale fino a {format(new Date(link.expiresAt), "EEEE d MMMM 'alle' HH:mm", { locale: it })}.
            </p>
          </div>
        )}
        <DialogFooter
          start={
            <Button
              variant="ghost"
              leadingIcon={Copy}
              onClick={() => {
                if (!link) return;
                navigator.clipboard.writeText(link.url);
                messagePopup.getState().success('Link copiato');
              }}
            >
              Copia link
            </Button>
          }
        >
          <Button variant="primary" onClick={onClose}>Fatto</Button>
        </DialogFooter>
      </>
    </Modal>
  );
}
