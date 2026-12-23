'use client';

import { useState, useEffect, useMemo } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { format, parse, isValid } from 'date-fns';
import { it } from 'date-fns/locale';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { DURATION, EASE_GLIDE, EASE_OUT } from '@/lib/const/motion';
import { Trash2, Mail, Phone, UserX, Archive, ArchiveRestore, Gift, CreditCard, Plane, KeyRound, Globe, MessageCircle } from 'lucide-react';
import { WHATSAPP_REMINDERS_LIVE } from '@/lib/whatsapp/config';
import { emitTourEvent } from '@/lib/tutorials/tourEvents';
import { useClientsStore } from '@/lib/stores/clients';
import { useClientRatingsStore } from '@/lib/stores/client_ratings';
import { useCouponsStore } from '@/lib/stores/coupons';
import { useSalonSettingsStore } from '@/lib/stores/salonSettings';
import { SwitchRow } from '@/lib/components/shared/ui/forms/SwitchRow';
import { trackRecent } from '@/lib/components/shell/commandMenu/recents';
import { messagePopup } from '@/lib/components/shared/ui/messagePopup/messagePopup';
import { ConfirmDialog } from '@/lib/components/shared/ui/modals/ConfirmDialog';
import {
  DetailHero,
  DetailSection,
  DetailHeroActions,
  DetailChip,
  HeroAvatar,
  ContactRow,
} from '@/lib/components/shared/ui/detail';
import { StatusDot } from '@/lib/components/shared/ui/StatusDot';
import { DeleteClientModal } from '@/lib/components/admin/clients/DeleteClientModal';
import { ClientForm, validateBirthDate, type ClientFormValue, type ClientFormErrors } from '@/lib/components/admin/clients/ClientForm';
import { TreatmentHistory } from '@/lib/components/admin/clients/TreatmentHistory';
import { FicheHistory } from '@/lib/components/admin/clients/FicheHistory';
import { ClientAppAccess } from '@/lib/components/admin/clients/ClientAppAccess';
import { EmptyState } from '@/lib/components/shared/ui/EmptyState';
import type { Client } from '@/lib/types/Client';
import { formatNationalNumber } from '@/lib/utils/phone';
import { useClientPhoto } from '@/lib/hooks/useClientPhoto';

const STAR_TO_PERCENTILE: Record<number, string> = {
  5: 'Top 20%',
  4: 'Top 40%',
  3: 'Top 60%',
  2: 'Top 80%',
  1: 'Bottom 20%',
};

function formatEur(amount: number): string {
  return new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(amount);
}

function clientToDraft(client: Client): ClientFormValue {
  const birthDate = client.birthDate
    ? (() => {
        const d = new Date(client.birthDate);
        return isValid(d) ? format(d, 'dd/MM/yyyy') : '';
      })()
    : '';
  return {
    firstName: client.firstName,
    lastName: client.lastName,
    gender: client.gender,
    email: client.email ?? '',
    phonePrefix: client.phonePrefix ?? '+39',
    // Grouped as the field writes it, so opening the form is not a change.
    phoneNumber: formatNationalNumber(client.phonePrefix ?? '+39', client.phoneNumber ?? ''),
    password: '',
    birthDate,
    isTourist: client.isTourist,
    photoUrl: client.photoUrl ?? null,
    color: client.color ?? null,
  };
}

export default function ClientDetailPage() {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const clients = useClientsStore((s) => s.clients);
  const isLoading = useClientsStore((s) => s.isLoading);
  const updateClient = useClientsStore((s) => s.updateClient);
  const updateClientContact = useClientsStore((s) => s.updateClientContact);
  const archiveClient = useClientsStore((s) => s.archiveClient);
  const restoreClient = useClientsStore((s) => s.restoreClient);
  const rating = useClientRatingsStore((s) => (params.id ? s.ratings[params.id as string] : undefined));
  const allCoupons = useCouponsStore((s) => s.coupons);

  const [client, setClient] = useState<Client | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showDelete, setShowDelete] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState<ClientFormValue>({});
  const [errors, setErrors] = useState<ClientFormErrors>({});
  const [saving, setSaving] = useState(false);
  const [discardConfirm, setDiscardConfirm] = useState<{ action: () => void } | null>(null);

  const clientId = params.id as string;
  const photo = useClientPhoto(client?.photoUrl);

  const hadEmail = !!client?.email;
  const hadPhone = !!(client?.phonePrefix && client?.phoneNumber);

  const isDirty = useMemo(() => {
    if (!isEditing || !client) return false;
    const baseline = clientToDraft(client);
    const keys: (keyof ClientFormValue)[] = ['firstName', 'lastName', 'gender', 'email', 'phonePrefix', 'phoneNumber', 'password', 'birthDate', 'isTourist', 'photoUrl', 'color'];
    return keys.some((k) => (draft[k] ?? '') !== (baseline[k] ?? ''));
  }, [isEditing, draft, client]);

  useEffect(() => {
    if (!isDirty) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [isDirty]);

  useEffect(() => {
    if (!isLoading) {
      const found = clients.find((c) => c.id === clientId);
      if (found) {
        setClient(found);
      } else {
        setError('Cliente non trovato');
      }
    }
  }, [clients, clientId, isLoading]);

  useEffect(() => {
    if (!client) return;
    const fullName = `${client.firstName ?? ''} ${client.lastName ?? ''}`.trim() || 'Cliente';
    trackRecent({
      type: 'client',
      id: client.id,
      label: fullName,
      subtitle: client.email ?? (client.getPhoneNumber() || undefined),
      href: `/admin/clienti/${client.id}`,
    });
    emitTourEvent('client:detail-open');
  }, [client]);

  // Auto-enter edit mode when arrived via "Modifica X" command (?edit=<id>).
  useEffect(() => {
    if (!client) return;
    if (searchParams.get('edit') !== client.id) return;
    setDraft(clientToDraft(client));
    setErrors({});
    setIsEditing(true);
    router.replace(`/admin/clienti/${client.id}`);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- only respond when client lands or query changes; intentionally excludes router.
  }, [client, searchParams]);

  // Scroll to the Scheda tecnica section when arrived via #scheda anchor.
  useEffect(() => {
    if (!client || isEditing) return;
    if (typeof window === 'undefined' || window.location.hash !== '#scheda') return;
    const el = document.getElementById('scheda');
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [client, isEditing]);

  const handleEnterEdit = () => {
    if (!client) return;
    setDraft(clientToDraft(client));
    setErrors({});
    setIsEditing(true);
  };

  const exitEditMode = () => {
    setIsEditing(false);
    setDraft({});
    setErrors({});
  };

  const handleCancel = () => {
    if (isDirty) {
      setDiscardConfirm({ action: exitEditMode });
      return;
    }
    exitEditMode();
  };

  const handleBack = () => {
    const goBack = () => router.push('/admin/clienti');
    if (isEditing && isDirty) {
      setDiscardConfirm({ action: goBack });
      return;
    }
    goBack();
  };

  const handleSave = async () => {
    if (!client) return;

    const newErrors: ClientFormErrors = {};
    if (!draft.firstName?.trim()) newErrors.firstName = 'Inserisci un nome';
    if (!draft.lastName?.trim()) newErrors.lastName = 'Inserisci un cognome';
    if (draft.birthDate) {
      const err = validateBirthDate(draft.birthDate);
      if (err) newErrors.birthDate = err;
    }
    setErrors(newErrors);
    if (Object.values(newErrors).some(Boolean)) {
      messagePopup.getState().error('Correggi gli errori nel form');
      return;
    }

    let formattedBirthDate: string | null = null;
    if (draft.birthDate) {
      const parsed = parse(draft.birthDate, 'dd/MM/yyyy', new Date());
      if (isValid(parsed)) formattedBirthDate = format(parsed, 'yyyy-MM-dd');
    }

    const addingEmail = !hadEmail && !!draft.email;
    const addingPhone = !hadPhone && !!(draft.phonePrefix && draft.phoneNumber);

    setSaving(true);
    try {
      if (addingEmail || addingPhone) {
        await updateClientContact(client.id, {
          ...(addingEmail ? { email: draft.email! } : {}),
          ...(addingPhone ? { phonePrefix: draft.phonePrefix!, phoneNumber: draft.phoneNumber! } : {}),
        });
      }

      // Contacts go only through updateClientContact above. Send just the edited
      // fields: `client` is the copy from before the save, and writing it back
      // would wipe the email or phone that was just added.
      const { email: _email, phonePrefix: _prefix, phoneNumber: _number, password: _password, ...rest } = draft;
      void _email; void _prefix; void _number; void _password;

      await updateClient(client.id, {
        ...rest,
        birthDate: formattedBirthDate,
      });
      messagePopup.getState().success('Cliente aggiornato con successo!');
      setIsEditing(false);
      setDraft({});
      setErrors({});
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Errore durante l'aggiornamento.";
      messagePopup.getState().error(msg);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleArchive = async () => {
    if (!client) return;
    try {
      if (client.isArchived) {
        await restoreClient(client.id);
        messagePopup.getState().success('Cliente ripristinato.');
      } else {
        await archiveClient(client.id);
        messagePopup.getState().success('Cliente archiviato.');
        router.push('/admin/clienti');
      }
    } catch {
      messagePopup.getState().error("Errore durante l'operazione.");
    }
  };

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center p-12">
        <div className="size-8 border-2 border-active border-t-[var(--lume-text-secondary)] rounded-full animate-spin motion-reduce:animate-none" />
        <p className="mt-4 text-sm text-[var(--lume-text-secondary)]">Caricamento...</p>
      </div>
    );
  }

  if (error || !client) {
    return (
      <div className="p-6">
        <EmptyState
          icon={UserX}
          title="Cliente non trovato"
          description="Il cliente non esiste o è stato rimosso."
          secondaryAction={{ label: 'Torna alla lista clienti', onClick: () => router.push('/admin/clienti') }}
        />
      </div>
    );
  }

  const initials = `${client.firstName?.[0] ?? ''}${client.lastName?.[0] ?? ''}`.toUpperCase();
  const genderLabel = client.gender === 'M' ? 'Uomo' : client.gender === 'F' ? 'Donna' : null;
  const formattedBirth = client.birthDate
    ? (() => {
        const d = new Date(client.birthDate);
        return isValid(d) ? format(d, 'd MMM yyyy', { locale: it }) : null;
      })()
    : null;

  return (
    <>
      <DeleteClientModal
        isOpen={showDelete}
        onClose={() => setShowDelete(false)}
        selectedClient={client}
        onDeleted={() => router.push('/admin/clienti')}
      />

      <ConfirmDialog
        isOpen={discardConfirm !== null}
        onClose={() => setDiscardConfirm(null)}
        onConfirm={() => {
          discardConfirm?.action();
          setDiscardConfirm(null);
        }}
        title="Scartare le modifiche?"
        description="Le modifiche non salvate andranno perse."
        confirmLabel="Scarta"
        tone="warning"
      />

      <div className="flex flex-col" data-tour="cliente-page">
        <DetailHero
          dataTour="cliente-hero"
          onBack={handleBack}
          avatar={<HeroAvatar initials={initials} photoUrl={photo} />}
          title={`${client.firstName} ${client.lastName}`}
          chips={
            <>
              {client.isArchived && <StatusDot tone="warning" className="text-xs">Archiviato</StatusDot>}
              {client.isTourist && (
                <span className="inline-flex items-center gap-1.5 text-xs text-[var(--lume-text)]">
                  <Plane className="size-3.5 text-[var(--lume-text-muted)]" aria-hidden />
                  Turista
                </span>
              )}
              {client.user_id === null && !isEditing && !client.isArchived && (
                <DetailChip
                  icon={KeyRound}
                  onClick={handleEnterEdit}
                  title="Aggiungi email o telefono per creare l'accesso"
                >
                  Senza account · Aggiungi credenziali
                </DetailChip>
              )}
              {client.user_id === null && (isEditing || client.isArchived) && (
                <span className="inline-flex items-center gap-1.5 text-xs text-[var(--lume-text-secondary)]">
                  <KeyRound className="size-3.5 text-[var(--lume-text-muted)]" aria-hidden />
                  Senza account
                </span>
              )}
              {client.hasIncompleteContact && client.user_id !== null && (
                <StatusDot tone="warning" className="text-xs">Dati incompleti</StatusDot>
              )}
            </>
          }
          meta={
            <>
              {genderLabel && <span>{genderLabel}</span>}
              {genderLabel && formattedBirth && <span aria-hidden>·</span>}
              {formattedBirth && <span>nato il {formattedBirth}</span>}
            </>
          }
          aside={
            !isEditing && (
              <div className="flex flex-col gap-1 max-w-70">
                <ContactRow
                  icon={Mail}
                  value={client.email}
                  emptyLabel="Nessuna email"
                  onCopy={(v) => {
                    navigator.clipboard.writeText(v);
                    messagePopup.getState().success('Email copiata negli appunti');
                  }}
                />
                <ContactRow
                  icon={Phone}
                  value={client.getPhoneNumber() || null}
                  emptyLabel="Nessun telefono"
                  onCopy={(v) => {
                    navigator.clipboard.writeText(v.replace(/\s+/g, ''));
                    messagePopup.getState().success('Numero copiato negli appunti');
                  }}
                />
              </div>
            )
          }
          actions={
            <DetailHeroActions
              editDataTour="cliente-edit"
              isEditing={isEditing}
              isLocked={client.isArchived}
              saving={saving}
              isDirty={isDirty}
              onEdit={handleEnterEdit}
              onCancel={handleCancel}
              onSave={handleSave}
              menuItems={[
                {
                  label: client.isArchived ? 'Ripristina' : 'Archivia',
                  icon: client.isArchived ? ArchiveRestore : Archive,
                  onClick: handleToggleArchive,
                },
                { label: 'Elimina', icon: Trash2, onClick: () => setShowDelete(true), destructive: true },
              ]}
            />
          }
        />

        <div className="px-6 lg:px-10 py-8 max-w-5xl w-full mx-auto">
          <AnimatePresence mode="wait" initial={false}>
            {isEditing ? (
              <motion.div
                key="edit"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: DURATION.base, ease: EASE_OUT }}
              >
                <DetailSection label="Modifica dati">
                  <ClientForm
                    value={draft}
                    onChange={setDraft}
                    errors={errors}
                    lockEmail={hadEmail}
                    lockPhone={hadPhone}
                    salonId={client.salon_id}
                    clientId={client.id}
                  />
                </DetailSection>
              </motion.div>
            ) : (
              <motion.div
                key="view"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: DURATION.base, ease: EASE_OUT }}
                className="flex flex-col gap-12"
              >
                <DetailSection index={0} label="Valutazione · ultimi 12 mesi">
                  <div className="grid grid-cols-1 sm:grid-cols-2 shadow-[inset_0_1px_0_var(--lume-line),inset_0_-1px_0_var(--lume-line)]">
                    <RatingStat
                      label="Spesa totale"
                      value={rating ? formatEur(rating.total_spent) : '—'}
                      stars={rating?.spend_stars ?? 0}
                      tone="success"
                      percentile={rating ? STAR_TO_PERCENTILE[rating.spend_stars] : undefined}
                    />
                    <RatingStat
                      label="Visite"
                      value={rating ? String(rating.visit_count) : '—'}
                      stars={rating?.visit_stars ?? 0}
                      tone="info"
                      percentile={rating ? STAR_TO_PERCENTILE[rating.visit_stars] : undefined}
                      className="sm:shadow-[inset_1px_0_0_var(--lume-line)] max-sm:shadow-[inset_0_1px_0_var(--lume-line)] sm:pl-6"
                    />
                  </div>
                  {!rating && (
                    <p className="mt-4 text-sm text-[var(--lume-text-muted)]">
                      Nessuna visita negli ultimi 12 mesi.
                    </p>
                  )}
                </DetailSection>

                <DetailSection index={1} label="Storico fiche" dataTour="cliente-storico">
                  <FicheHistory clientId={client.id} />
                </DetailSection>

                <DetailSection index={2} label="Scheda tecnica" id="scheda">
                  <TreatmentHistory clientId={client.id} />
                </DetailSection>

                <DetailSection index={3} label="Coupon e gift card">
                  <ClientCouponsList clientId={clientId} allCoupons={allCoupons} />
                </DetailSection>

                <DetailSection index={4} label="Prenotazioni online">
                  <OnlineBookingToggle client={client} setClient={setClient} />
                  {WHATSAPP_REMINDERS_LIVE && <WhatsAppConsentToggle client={client} setClient={setClient} />}
                </DetailSection>

                <DetailSection index={5} label="App Lume">
                  <ClientAppAccess client={client} />
                </DetailSection>

                <DetailSection index={6} label="Note" dataTour="cliente-note">
                  {client.note ? (
                    <p className="text-sm text-[var(--lume-text)] whitespace-pre-wrap leading-relaxed max-w-prose">
                      {client.note}
                    </p>
                  ) : (
                    <p className="text-sm text-[var(--lume-text-muted)]">
                      Nessuna nota
                    </p>
                  )}
                </DetailSection>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </>
  );
}

// ---------------------------------------------------------------------------
// Coupons list
// ---------------------------------------------------------------------------

function ClientCouponsList({
  clientId,
  allCoupons,
}: {
  clientId: string;
  allCoupons: ReturnType<typeof useCouponsStore.getState>['coupons'];
}) {
  const reduceMotion = useReducedMotion();
  const coupons = useMemo(
    () =>
      allCoupons
        .filter((c) => c.recipient_client_id === clientId || c.purchaser_client_id === clientId)
        .sort((a, b) => {
          if (a.isUsable !== b.isUsable) return a.isUsable ? -1 : 1;
          return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
        }),
    [allCoupons, clientId],
  );

  if (coupons.length === 0) {
    return (
      <p className="text-sm text-[var(--lume-text-muted)]">
        Nessun coupon o gift card.
      </p>
    );
  }

  return (
    <ul className="divide-y divide-line shadow-[inset_0_1px_0_var(--lume-line),inset_0_-1px_0_var(--lume-line)]">
      {coupons.map((c, i) => {
        const isCard = c.kind === 'gift_card';
        const Icon = isCard ? CreditCard : Gift;
        const status = c.displayStatus();
        const statusTone =
          status === 'attivo' ? 'success' : status === 'esaurito' ? 'warning' : 'neutral';
        const isAsRecipient = c.recipient_client_id === clientId;
        return (
          <motion.li
            key={c.id}
            className="py-3 flex items-center gap-3"
            initial={reduceMotion ? false : { opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: DURATION.base, ease: EASE_GLIDE, delay: i * 0.03 }}
          >
            <Icon className={`size-4 shrink-0 ${isCard ? 'text-success-strong' : 'text-info-strong'}`} aria-hidden />
            <div className="flex flex-col min-w-0 flex-1">
              <div className="flex items-baseline gap-2 flex-wrap">
                <span className="text-sm font-medium text-[var(--lume-text)]">
                  {isCard ? 'Gift card' : 'Coupon'} · {c.displayDiscount()}
                </span>
                <span className="text-xs text-[var(--lume-text-muted)]">
                  {isAsRecipient ? 'destinatario' : 'acquirente'}
                </span>
              </div>
              <span className="text-xs text-[var(--lume-text-secondary)]">
                Valido fino al <span className="tabular-nums">{new Date(c.valid_until).toLocaleDateString('it-IT')}</span>
              </span>
            </div>
            <StatusDot tone={statusTone} className="text-xs">{status}</StatusDot>
          </motion.li>
        );
      })}
    </ul>
  );
}

// ---------------------------------------------------------------------------
// Online booking toggle (per-client whitelist for "selected" access mode)
// ---------------------------------------------------------------------------

function OnlineBookingToggle({
  client,
  setClient,
}: {
  client: Client;
  setClient: (c: Client) => void;
}) {
  const settings = useSalonSettingsStore((s) => s.settings);
  const updateClient = useClientsStore((s) => s.updateClient);
  const [saving, setSaving] = useState(false);

  const bookingEnabled = settings?.booking_enabled ?? false;
  const accessMode = settings?.booking_config?.access_mode ?? 'public';
  const isSelectedMode = accessMode === 'selected';

  // Outside `selected` mode the per-client flag is ignored by the server
  // (see is_client_allowed_to_book). We still let owners flip it ahead of
  // time so a future switch to `selected` doesn't require touching every
  // row — but we say so plainly here.
  const helperText = !bookingEnabled
    ? 'Le prenotazioni online sono disattivate per il salone. Il flag verrà usato quando le attivi.'
    : isSelectedMode
      ? client.can_book_online
        ? 'Questo cliente può prenotare online dalla vetrina pubblica.'
        : "Questo cliente NON può prenotare online — verrà bloccato all'invio."
      : `Modalità "${accessMode === 'public' ? 'aperta a tutti' : 'solo clienti esistenti'}" attiva: il flag non viene attualmente consultato.`;

  async function handleToggle() {
    setSaving(true);
    try {
      const updated = await updateClient(client.id, { can_book_online: !client.can_book_online });
      setClient(updated);
      useClientsStore.setState((s) => ({
        clients: s.clients.map((c) => (c.id === client.id ? updated : c)),
      }));
    } catch {
      messagePopup.getState().error("Errore durante l'aggiornamento.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <SwitchRow
      label={
        <span className="inline-flex items-center gap-2">
          <Globe className="size-3.5 text-[var(--lume-text-muted)]" aria-hidden />
          Può prenotare online
        </span>
      }
      description={helperText}
      checked={client.can_book_online}
      onChange={handleToggle}
      disabled={saving || client.isArchived}
      className="surface-card gap-6 px-4 py-3"
    />
  );
}

// ---------------------------------------------------------------------------
// WhatsApp consent for appointment reminders
// ---------------------------------------------------------------------------

function WhatsAppConsentToggle({
  client,
  setClient,
}: {
  client: Client;
  setClient: (c: Client) => void;
}) {
  const salonName = useSalonSettingsStore((s) => s.settings?.name) ?? 'il salone';
  const updateClient = useClientsStore((s) => s.updateClient);
  const [saving, setSaving] = useState(false);
  const hasPhone = client.hasPhone();

  async function handleToggle() {
    setSaving(true);
    try {
      const next = !client.whatsapp_opt_in;
      const updated = await updateClient(client.id, {
        whatsapp_opt_in: next,
        whatsapp_opt_in_at: next ? new Date().toISOString() : null,
        whatsapp_opt_in_source: next ? 'scheda' : null,
      });
      setClient(updated);
      useClientsStore.setState((s) => ({
        clients: s.clients.map((c) => (c.id === client.id ? updated : c)),
      }));
    } catch {
      messagePopup.getState().error("Errore durante l'aggiornamento.");
    } finally {
      setSaving(false);
    }
  }

  const description = !hasPhone
    ? 'Aggiungi un numero di cellulare per inviare i promemoria su WhatsApp.'
    : client.whatsapp_opt_in && client.whatsapp_opt_in_at
      ? `Consenso registrato il ${new Date(client.whatsapp_opt_in_at).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' })}.`
      : `Attiva solo se il cliente ha accettato di ricevere su WhatsApp i promemoria di ${salonName}, inviati tramite Lume.`;

  return (
    <SwitchRow
      label={
        <span className="inline-flex items-center gap-2">
          <MessageCircle className="size-3.5 text-[var(--lume-text-muted)]" aria-hidden />
          Promemoria su WhatsApp
        </span>
      }
      description={description}
      checked={client.whatsapp_opt_in}
      onChange={handleToggle}
      disabled={saving || client.isArchived || (!hasPhone && !client.whatsapp_opt_in)}
      className="surface-card gap-6 px-4 py-3"
    />
  );
}

// ---------------------------------------------------------------------------
// Rating stat: big number, small label, one quiet five-step meter
// ---------------------------------------------------------------------------

function RatingStat({
  label,
  value,
  stars,
  percentile,
  tone,
  className = '',
}: {
  label: string;
  value: string;
  stars: number;
  percentile?: string;
  tone: 'success' | 'info';
  className?: string;
}) {
  const filled = tone === 'success' ? 'bg-success-strong' : 'bg-info-strong';
  return (
    <div className={`flex flex-col gap-2 py-5 ${className}`}>
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-xs text-[var(--lume-text-secondary)]">{label}</span>
        {percentile && (
          <span className="text-xs text-[var(--lume-text-muted)] sm:pr-6">{percentile}</span>
        )}
      </div>
      <p className="text-headline font-normal leading-tight tracking-tight tabular-nums text-[var(--lume-text)]">{value}</p>
      <div className="flex items-center gap-1 max-w-48" role="img" aria-label={`${stars} su 5`}>
        {[1, 2, 3, 4, 5].map((i) => (
          <span
            key={i}
            className={`h-1 flex-1 rounded-full ${i <= stars ? filled : 'bg-active'}`}
          />
        ))}
      </div>
    </div>
  );
}
