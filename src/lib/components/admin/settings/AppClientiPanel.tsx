'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Loader2 } from 'lucide-react';
import { SettingsCard } from './SettingsCard';
import { ClientAppPreview } from './clientAppPreview/ClientAppPreview';
import { StatusDot } from '@/lib/components/shared/ui/StatusDot';
import { TextLink } from '@/lib/components/shared/ui/TextLink';
import { Button } from '@/lib/components/shared/ui/Button';
import { useSalonSettingsStore } from '@/lib/stores/salonSettings';
import { useServicesStore } from '@/lib/stores/services';
import { useProductsStore } from '@/lib/stores/products';
import { useOperatorsStore } from '@/lib/stores/operators';
import { useOperatorServicesStore } from '@/lib/stores/operatorServices';
import { supabase } from '@/lib/supabase/client';
import type { BookingAccessMode } from '@/lib/types/Salon';

/** How many missing items a row names before "e altri N". */
const NAMED = 5;

const ACCESS_LABEL: Record<BookingAccessMode, string> = {
  public: 'aperte a tutti',
  clients_only: 'solo clienti esistenti',
  selected: 'solo clienti selezionati',
};

type Missing = { id: string; name: string; href: string };

/**
 * One line of the checklist: a dot and a sentence saying what is ready or
 * what is missing, the items that still need it (each a link to its page) and
 * one action that opens the screen where it gets fixed.
 */
function CheckRow({
  ok,
  label,
  detail,
  missing = [],
  action,
}: {
  ok: boolean;
  label: string;
  detail?: React.ReactNode;
  missing?: Missing[];
  action?: { href: string; label: string };
}) {
  const shown = missing.slice(0, NAMED);
  const rest = missing.length - shown.length;
  return (
    <li className="flex flex-col gap-2 py-3 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
      <div className="min-w-0 flex flex-col gap-1">
        <StatusDot tone={ok ? 'success' : 'warning'} className="whitespace-normal">
          {label}
        </StatusDot>
        {detail && <p className="pl-3 text-sm text-[var(--lume-text-secondary)]">{detail}</p>}
        {shown.length > 0 && (
          <p className="pl-3 text-sm text-[var(--lume-text-secondary)]">
            {shown.map((m, i) => (
              <span key={m.id}>
                {i > 0 && ', '}
                <TextLink href={m.href} quiet>{m.name}</TextLink>
              </span>
            ))}
            {rest > 0 && ` e altri ${rest}`}
          </p>
        )}
      </div>
      {action && !ok && (
        <Button variant="secondary" size="sm" asChild className="self-start shrink-0">
          <Link href={action.href}>{action.label}</Link>
        </Button>
      )}
    </li>
  );
}

function count(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`;
}

export function AppClientiPanel() {
  const settings = useSalonSettingsStore((s) => s.settings);
  const settingsLoading = useSalonSettingsStore((s) => s.isLoading);
  const services = useServicesStore((s) => s.services);
  const servicesLoading = useServicesStore((s) => s.isLoading);
  const products = useProductsStore((s) => s.products);
  const productsLoading = useProductsStore((s) => s.isLoading);
  const operators = useOperatorsStore((s) => s.operators);
  const operatorsLoading = useOperatorsStore((s) => s.isLoading);
  const rules = useOperatorServicesStore((s) => s.items);
  const rulesLoaded = useOperatorServicesStore((s) => s.isLoaded);
  const fetchRules = useOperatorServicesStore((s) => s.fetchItems);

  const [linkedClients, setLinkedClients] = useState<number | null>(null);

  useEffect(() => {
    if (!rulesLoaded) void fetchRules();
  }, [rulesLoaded, fetchRules]);

  useEffect(() => {
    let cancelled = false;
    supabase
      .from('clients')
      .select('id', { count: 'exact', head: true })
      .not('user_id', 'is', null)
      .is('archived_at', null)
      .then(({ count: n }) => {
        if (!cancelled) setLinkedClients(n ?? 0);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const data = useMemo(() => {
    // What the client app lists: every active service (bookable or not), retail
    // products, active operators. Same filters as the client_app_catalog RPC.
    const activeServices = services.filter((s) => !s.isArchived && s.name);
    const bookable = activeServices.filter((s) => s.bookable_online);
    const serviceHref = (s: (typeof services)[number]) => `/admin/servizi/${s.category_id}/${s.id}`;
    const servicesNoPhoto = activeServices.filter((s) => !s.imageUrl).map((s) => ({ id: s.id, name: s.name, href: serviceHref(s) }));
    const servicesNoText = activeServices
      .filter((s) => !s.description?.trim())
      .map((s) => ({ id: s.id, name: s.name, href: `${serviceHref(s)}?edit=${s.id}` }));

    const retail = products.filter((p) => !p.isArchived && p.is_for_retail && p.name);
    const productHref = (id: string) => `/admin/magazzino/prodotti/${id}`;
    const productsNoPhoto = retail.filter((p) => !p.imageUrl).map((p) => ({ id: p.id, name: p.name, href: productHref(p.id) }));
    const productsNoText = retail
      .filter((p) => !p.description?.trim())
      .map((p) => ({ id: p.id, name: p.name, href: `${productHref(p.id)}?edit=${p.id}` }));

    // A service with no rows in operator_services can be done by anyone.
    const allowed = new Map<string, Set<string>>();
    for (const r of rules) {
      if (!allowed.has(r.service_id)) allowed.set(r.service_id, new Set());
      allowed.get(r.service_id)!.add(r.operator_id);
    }
    const team = operators.filter((o) => !o.isArchived);
    const operatorName = (o: (typeof operators)[number]) => `${o.firstName ?? ''} ${o.lastName ?? ''}`.trim() || 'Operatore';
    const operatorHref = (id: string) => `/admin/operatori/${id}`;
    const teamNoPhoto = team.filter((o) => !o.avatar_url).map((o) => ({ id: o.id, name: operatorName(o), href: operatorHref(o.id) }));
    const teamNoServices = team
      .filter((o) => !bookable.some((s) => !allowed.has(s.id) || allowed.get(s.id)!.has(o.id)))
      .map((o) => ({ id: o.id, name: operatorName(o), href: operatorHref(o.id) }));

    return { activeServices, bookable, servicesNoPhoto, servicesNoText, retail, productsNoPhoto, productsNoText, team, teamNoPhoto, teamNoServices };
  }, [services, products, operators, rules]);

  if (settingsLoading || servicesLoading || productsLoading || operatorsLoading || !settings) {
    return (
      <div className="flex items-center justify-center h-48">
        <Loader2 className="size-5 animate-spin motion-reduce:animate-none text-[var(--lume-text-muted)]" />
      </div>
    );
  }

  const hasHours = settings.operating_hours.some((d) => d.isOpen && d.shifts.length > 0);
  const cfg = settings.booking_config ?? {};
  const access = ACCESS_LABEL[cfg.access_mode ?? 'public'];
  const cancelHours = cfg.cancel_window_hours ?? 24;
  const address = [settings.address, settings.city].filter(Boolean).join(', ');

  const todo =
    Number(!settings.cover_url) + Number(!address) + Number(!settings.phone) + Number(!hasHours) +
    Number(data.servicesNoPhoto.length > 0) + Number(data.servicesNoText.length > 0) +
    Number(data.productsNoPhoto.length > 0) + Number(data.productsNoText.length > 0) +
    Number(data.teamNoPhoto.length > 0) + Number(data.teamNoServices.length > 0) +
    Number(!settings.booking_enabled) + Number(data.bookable.length === 0);

  return (
    <div className="flex flex-col gap-6">
      <p className="text-sm text-[var(--lume-text-secondary)]">
        {todo === 0
          ? "Tutto pronto: l'app mostra il salone completo."
          : `${count(todo, 'cosa da sistemare', 'cose da sistemare')}. L'app funziona anche così: dove manca una foto mostra un segnaposto.`}
        {linkedClients !== null && (
          <>
            {' '}
            {linkedClients === 0
              ? "Nessun cliente ha ancora collegato l'app."
              : `${count(linkedClients, 'cliente ha', 'clienti hanno')} collegato l'app.`}
          </>
        )}
      </p>

      <SettingsCard
        title="Come la vedono i clienti"
        description="L'app con le foto, i servizi, i prodotti e il team del tuo salone. Si aggiorna appena cambi qualcosa."
      >
        <div className="py-2">
          <ClientAppPreview />
        </div>
      </SettingsCard>

      <SettingsCard title="Il salone" description="La prima schermata dell'app: foto, nome, indirizzo, telefono e orari.">
        <ul className="divide-y divide-line">
          <CheckRow
            ok={!!settings.cover_url}
            label={settings.cover_url ? 'Foto di copertina caricata' : 'Manca la foto di copertina'}
            action={{ href: '/admin/impostazioni/salone/branding', label: 'Carica la foto' }}
          />
          <CheckRow
            ok={!!address}
            label={address ? `Indirizzo: ${address}` : "Manca l'indirizzo"}
            action={{ href: '/admin/impostazioni/salone/anagrafica', label: "Aggiungi l'indirizzo" }}
          />
          <CheckRow
            ok={!!settings.phone}
            label={settings.phone ? `Telefono: ${settings.phone}` : 'Manca il telefono'}
            action={{ href: '/admin/impostazioni/salone/anagrafica', label: 'Aggiungi il telefono' }}
          />
          <CheckRow
            ok={hasHours}
            label={hasHours ? 'Orari di apertura impostati' : 'Mancano gli orari di apertura'}
            action={{ href: '/admin/impostazioni/salone/orari', label: 'Imposta gli orari' }}
          />
        </ul>
      </SettingsCard>

      <SettingsCard
        title="Servizi"
        description={`${count(data.activeServices.length, 'servizio nel listino', 'servizi nel listino')}, ${count(data.bookable.length, 'prenotabile', 'prenotabili')} online. Ogni servizio appare con foto e descrizione.`}
      >
        <ul className="divide-y divide-line">
          <CheckRow
            ok={data.bookable.length > 0}
            label={data.bookable.length > 0 ? `${count(data.bookable.length, 'servizio prenotabile', 'servizi prenotabili')} dall'app` : "Nessun servizio si può prenotare dall'app"}
            action={{ href: '/admin/impostazioni/salone/prenotazioni', label: 'Scegli i servizi' }}
          />
          <CheckRow
            ok={data.servicesNoPhoto.length === 0}
            label={data.servicesNoPhoto.length === 0 ? 'Tutti i servizi hanno una foto' : `${count(data.servicesNoPhoto.length, 'servizio', 'servizi')} senza foto`}
            missing={data.servicesNoPhoto}
          />
          <CheckRow
            ok={data.servicesNoText.length === 0}
            label={data.servicesNoText.length === 0 ? 'Tutti i servizi hanno una descrizione' : `${count(data.servicesNoText.length, 'servizio', 'servizi')} senza descrizione`}
            missing={data.servicesNoText}
          />
        </ul>
      </SettingsCard>

      <SettingsCard
        title="Prodotti"
        description={`Nell'app compaiono solo i prodotti destinati alla rivendita: ${data.retail.length}.`}
      >
        {data.retail.length === 0 ? (
          <p className="text-sm text-[var(--lume-text-secondary)]">
            Nessun prodotto in vendita, quindi l&apos;app non mostra la sezione prodotti. Per mostrarne uno, attiva &ldquo;Destinato alla rivendita&rdquo; nella sua scheda in{' '}
            <TextLink href="/admin/magazzino">Magazzino</TextLink>.
          </p>
        ) : (
          <ul className="divide-y divide-line">
            <CheckRow
              ok={data.productsNoPhoto.length === 0}
              label={data.productsNoPhoto.length === 0 ? 'Tutti i prodotti hanno una foto' : `${count(data.productsNoPhoto.length, 'prodotto', 'prodotti')} senza foto`}
              missing={data.productsNoPhoto}
            />
            <CheckRow
              ok={data.productsNoText.length === 0}
              label={data.productsNoText.length === 0 ? 'Tutti i prodotti hanno una descrizione' : `${count(data.productsNoText.length, 'prodotto', 'prodotti')} senza descrizione`}
              missing={data.productsNoText}
            />
          </ul>
        )}
      </SettingsCard>

      <SettingsCard title="Team" description={`${count(data.team.length, 'operatore', 'operatori')} nella sezione "Il team" e nella scelta dell'operatore.`}>
        <ul className="divide-y divide-line">
          <CheckRow
            ok={data.teamNoPhoto.length === 0}
            label={data.teamNoPhoto.length === 0 ? 'Tutti gli operatori hanno una foto' : `${count(data.teamNoPhoto.length, 'operatore', 'operatori')} senza foto`}
            detail={data.teamNoPhoto.length > 0 ? "Senza foto l'app mostra le iniziali." : undefined}
            missing={data.teamNoPhoto}
          />
          <CheckRow
            ok={data.teamNoServices.length === 0}
            label={
              data.teamNoServices.length === 0
                ? 'Ogni operatore ha almeno un servizio prenotabile'
                : `${count(data.teamNoServices.length, 'operatore', 'operatori')} senza servizi prenotabili`
            }
            detail={data.teamNoServices.length > 0 ? "I clienti non possono sceglierli quando prenotano dall'app." : undefined}
            missing={data.teamNoServices}
            action={{ href: '/admin/impostazioni/salone/prenotazioni', label: 'Assegna i servizi' }}
          />
        </ul>
      </SettingsCard>

      <SettingsCard title="Prenotazioni" description="Le regole che l'app applica quando un cliente prenota o disdice.">
        <ul className="divide-y divide-line">
          <CheckRow
            ok={settings.booking_enabled}
            label={settings.booking_enabled ? `Prenotazioni attive, ${access}` : "Prenotazioni spente: l'app mostra il listino ma non fa prenotare"}
            detail={
              settings.booking_enabled
                ? [
                    cfg.allow_operator_choice === false ? "Il cliente non sceglie l'operatore" : "Il cliente può scegliere l'operatore",
                    cfg.require_approval ? 'ogni prenotazione va approvata' : 'le prenotazioni sono confermate subito',
                    `si può disdire fino a ${count(cancelHours, 'ora', 'ore')} prima`,
                  ].join(', ') + '.'
                : undefined
            }
            action={{ href: '/admin/impostazioni/salone/prenotazioni', label: 'Attiva le prenotazioni' }}
          />
        </ul>
        {settings.booking_enabled && (
          <p className="mt-3 text-sm text-[var(--lume-text-secondary)]">
            <TextLink href="/admin/impostazioni/salone/prenotazioni">Modifica le regole</TextLink>
          </p>
        )}
      </SettingsCard>
    </div>
  );
}
