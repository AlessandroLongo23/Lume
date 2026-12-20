'use client';

import { useId, useMemo, useState } from 'react';
import { format } from 'date-fns';
import { it } from 'date-fns/locale';
import { MessageCircle, QrCode, Smartphone } from 'lucide-react';
import { Button } from '@/lib/components/shared/ui/Button';
import { Modal } from '@/lib/components/shared/ui/modals/Modal';
import { DialogFooter, DialogHeader } from '@/lib/components/shared/ui/modals/dialogParts';
import { StatusDot } from '@/lib/components/shared/ui/StatusDot';
import { messagePopup } from '@/lib/components/shared/ui/messagePopup/messagePopup';
import { useSalonSettingsStore } from '@/lib/stores/salonSettings';
import type { Client } from '@/lib/types/Client';
import { qrPath } from '@/lib/utils/qr';

type Invite = { url: string; expiresAt: string; phone: string; firstName: string | null };

/**
 * "App Lume" on the client page. Shows whether the client has linked the app
 * and lets staff hand over access without email: a single-use QR code to scan
 * at the desk, or the same link sent on WhatsApp from the salon phone.
 */
export function ClientAppAccess({ client }: { client: Client }) {
  const [invite, setInvite] = useState<Invite | null>(null);
  const [loading, setLoading] = useState(false);
  const linked = Boolean(client.user_id);
  const hasPhone = Boolean(client.phoneNumber);
  const name = client.firstName || 'il cliente';

  async function createInvite() {
    setLoading(true);
    try {
      const res = await fetch(`/api/clients/${client.id}/app-invite`, { method: 'POST' });
      const body = await res.json();
      if (!res.ok) {
        messagePopup.getState().error(body.error ?? "Non è stato possibile creare l'invito.");
        return;
      }
      setInvite(body as Invite);
    } catch {
      messagePopup.getState().error("Non è stato possibile creare l'invito.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="surface-card flex flex-col gap-4 px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-start gap-3">
        <Smartphone className="mt-0.5 size-4 shrink-0 text-[var(--lume-text-muted)]" aria-hidden />
        <div className="flex flex-col gap-1">
          {linked ? (
            <StatusDot tone="success" className="text-sm font-medium text-[var(--lume-text)]">Collegato all&apos;app</StatusDot>
          ) : (
            <StatusDot tone="muted" className="text-sm font-medium text-[var(--lume-text)]">Non ancora collegato</StatusDot>
          )}
          <p className="text-sm text-[var(--lume-text-secondary)]">
            {linked
              ? `${name} vede i suoi appuntamenti e può prenotare dall'app. Se cambia telefono o esce dall'app, premi «Nuovo codice» e faglielo inquadrare o mandaglielo su WhatsApp.`
              : !hasPhone
                ? "Aggiungi il numero di telefono: serve al cliente per entrare nell'app."
                : `Mostra il codice a ${name}: lo inquadra con il telefono ed è dentro, senza email né password.`}
          </p>
        </div>
      </div>
      <Button
        variant="secondary"
        leadingIcon={QrCode}
        onClick={createInvite}
        loading={loading}
        disabled={!hasPhone || client.isArchived}
        className="shrink-0 self-start sm:self-center"
      >
        {linked ? 'Nuovo codice' : 'Mostra codice'}
      </Button>

      <InviteModal invite={invite} clientName={name} onClose={() => setInvite(null)} />
    </div>
  );
}

function InviteModal({ invite, clientName, onClose }: { invite: Invite | null; clientName: string; onClose: () => void }) {
  const titleId = useId();
  const salonName = useSalonSettingsStore((s) => s.settings?.name) || 'il salone';

  const qr = useMemo(() => (invite ? qrPath(invite.url) : null), [invite]);

  const whatsappHref = invite
    ? `https://wa.me/${invite.phone.replace(/\D/g, '')}?text=${encodeURIComponent(
        `Ciao ${clientName}! Ecco il tuo accesso all'app di ${salonName}. Installa l'app Lume, poi apri questo link dal telefono: ${invite.url}`,
      )}`
    : '#';

  return (
    <Modal isOpen={invite !== null} onClose={onClose} classes="max-w-md" labelledBy={titleId}>
      <>
        <DialogHeader
          titleId={titleId}
          title={`Invita ${clientName} nell'app`}
          subtitle="Il codice vale una volta sola."
          onClose={onClose}
        />
        {invite && qr && (
          <div className="flex flex-col items-center gap-5 px-6 pb-2">
            {/* The QR stays black on white in both themes so every camera reads it:
                --lume-scrim and --lume-on-scrim are the two roles fixed to pure black and white. */}
            <div className="rounded-xl bg-[var(--lume-on-scrim)] p-4 edge">
              <svg
                viewBox={`0 0 ${qr.size} ${qr.size}`}
                className="size-56 fill-[var(--lume-scrim)]"
                shapeRendering="crispEdges"
                role="img"
                aria-label="Codice QR per l'app"
              >
                <path d={qr.d} />
              </svg>
            </div>
            <ol className="flex w-full flex-col gap-2 text-sm text-[var(--lume-text-secondary)]">
              <li className="flex gap-2">
                <span className="tabular-nums text-[var(--lume-text-muted)]">1.</span>
                <span>{clientName} installa l&apos;app Lume da App Store o Google Play.</span>
              </li>
              <li className="flex gap-2">
                <span className="tabular-nums text-[var(--lume-text-muted)]">2.</span>
                <span>Nell&apos;app tocca «Ho un codice del salone» e inquadra questo codice.</span>
              </li>
            </ol>
            <p className="w-full text-xs text-[var(--lume-text-muted)]">
              Scade {format(new Date(invite.expiresAt), "EEEE d MMMM 'alle' HH:mm", { locale: it })}.
              Non è a negozio? Mandaglielo su WhatsApp dal telefono del salone.
            </p>
          </div>
        )}
        <DialogFooter
          start={
            <Button variant="ghost" leadingIcon={MessageCircle} asChild>
              <a href={whatsappHref} target="_blank" rel="noreferrer">Invia su WhatsApp</a>
            </Button>
          }
        >
          <Button variant="primary" onClick={onClose}>Fatto</Button>
        </DialogFooter>
      </>
    </Modal>
  );
}
