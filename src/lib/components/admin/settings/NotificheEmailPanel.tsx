'use client';

import { useEffect, useState } from 'react';
import { Save, Loader2, Eye } from 'lucide-react';
import { SwitchRow } from '@/lib/components/shared/ui/forms/SwitchRow';
import { Button } from '@/lib/components/shared/ui/Button';
import { Field } from '@/lib/components/shared/ui/forms/Field';
import { FormInput } from '@/lib/components/shared/ui/forms/FormInput';
import { NumberInput } from '@/lib/components/shared/ui/forms/NumberInput';
import { SettingsCard } from './SettingsCard';
import { BookingEmailPreviewModal } from './BookingEmailPreviewModal';
import { useSalonSettingsStore } from '@/lib/stores/salonSettings';
import { messagePopup } from '@/lib/components/shared/ui/messagePopup/messagePopup';
import type { SalonEmailNotifications } from '@/lib/types/Salon';
import { WHATSAPP_REMINDERS_LIVE } from '@/lib/whatsapp/config';
import { WHATSAPP_MONTHLY_ALLOWANCE } from '@/lib/stripe/whatsappPacks';

interface FormState {
  sender_name: string;
  reply_to: string;
  appointment_reminder_enabled: boolean;
  appointment_reminder_hours: number;
  appointment_reminder_whatsapp: boolean;
}

const DEFAULT_REMINDER_HOURS = 24;

function fromSettings(en: SalonEmailNotifications | undefined): FormState {
  return {
    sender_name: en?.sender_name ?? '',
    reply_to: en?.reply_to ?? '',
    appointment_reminder_enabled: en?.appointment_reminder?.enabled ?? false,
    appointment_reminder_hours: en?.appointment_reminder?.hours_before ?? DEFAULT_REMINDER_HOURS,
    appointment_reminder_whatsapp: en?.appointment_reminder?.whatsapp ?? false,
  };
}

export function NotificheEmailPanel() {
  const isLoading = useSalonSettingsStore((s) => s.isLoading);
  const isLoaded = useSalonSettingsStore((s) => s.isLoaded);
  const settings = useSalonSettingsStore((s) => s.settings);
  const updateSettings = useSalonSettingsStore((s) => s.updateSettings);

  const [form, setForm] = useState<FormState>(() => fromSettings(settings?.email_notifications));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showPreview, setShowPreview] = useState(false);

  useEffect(() => {
    if (isLoaded) setForm(fromSettings(settings?.email_notifications));
  }, [isLoaded, settings?.email_notifications]);

  const setField = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setError(null);
  };

  const onSave = async () => {
    const replyTo = form.reply_to.trim();
    if (replyTo && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(replyTo)) {
      setError("Email di risposta non valida");
      return;
    }
    if (
      !Number.isInteger(form.appointment_reminder_hours) ||
      form.appointment_reminder_hours < 1 ||
      form.appointment_reminder_hours > 168
    ) {
      setError('Ore promemoria non valide (1–168)');
      return;
    }

    setSaving(true);
    try {
      const payload: SalonEmailNotifications = {
        sender_name: form.sender_name.trim() || undefined,
        reply_to: replyTo || undefined,
        appointment_reminder: {
          enabled: form.appointment_reminder_enabled,
          hours_before: form.appointment_reminder_hours,
          whatsapp: form.appointment_reminder_whatsapp,
        },
      };
      await updateSettings({ email_notifications: payload });
      messagePopup.getState().success('Notifiche email salvate');
    } catch {
      messagePopup.getState().error('Errore durante il salvataggio');
    } finally {
      setSaving(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-48">
        <Loader2 className="size-5 animate-spin text-[var(--lume-text-muted)]" />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <SettingsCard
        title="Email prenotazioni online"
        description="Le email automatiche inviate ai clienti quando prenotano, vengono approvati o rifiutati. Usano i colori e il logo del tuo salone."
      >
        <div className="flex items-center justify-between gap-4">
          <p className="text-sm text-[var(--lume-text-secondary)]">
            Anteprima delle 6 varianti (conferma, in attesa, approvata, rifiutata, annullata, promemoria).
          </p>
          <Button
            variant="secondary"
            leadingIcon={Eye}
            onClick={() => setShowPreview(true)}
            disabled={!settings}
          >
            Visualizza anteprima
          </Button>
        </div>
      </SettingsCard>

      <SettingsCard
        title="Mittente"
        description="Il nome che i clienti vedono nelle email del salone e l'indirizzo a cui arrivano le loro risposte."
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <FormInput
            id="sender-name"
            label="Nome mittente"
            maxLength={80}
            value={form.sender_name}
            onChange={(e) => setField('sender_name', e.target.value)}
            placeholder={settings?.name ?? 'Nome del salone'}
          />
          <FormInput
            id="reply-to"
            label="Email di risposta"
            type="email"
            maxLength={200}
            value={form.reply_to}
            onChange={(e) => setField('reply_to', e.target.value)}
            placeholder="info@ilmiosalone.it"
          />
        </div>
      </SettingsCard>

      <SettingsCard
        title="Promemoria appuntamento"
        description="Inviato al cliente prima dell'appuntamento, con un link per disdire fino all'orario: se disdice, l'appuntamento si annulla e ricevi una notifica."
      >
        <SwitchRow
          label="Attiva promemoria"
          description="Configura sotto le ore di anticipo."
          checked={form.appointment_reminder_enabled}
          onChange={() => setField('appointment_reminder_enabled', !form.appointment_reminder_enabled)}
        />
        <div className={`mt-4 transition-opacity ${form.appointment_reminder_enabled ? '' : 'opacity-50 pointer-events-none'}`}>
          <Field label="Ore di anticipo" className="w-44">
            {({ id, describedBy, invalid }) => (
              <NumberInput
                id={id}
                aria-describedby={describedBy}
                aria-invalid={invalid}
                suffix="ore prima"
                min={1}
                max={168}
                value={form.appointment_reminder_hours}
                onChange={(v) => setField('appointment_reminder_hours', v ?? 1)}
                disabled={!form.appointment_reminder_enabled}
              />
            )}
          </Field>
          {WHATSAPP_REMINDERS_LIVE && (
            <SwitchRow
              className="mt-4"
              label="Invia su WhatsApp"
              description={`Ai clienti che hanno dato il consenso nella scheda. Gli altri lo ricevono per email. ${WHATSAPP_MONTHLY_ALLOWANCE} messaggi al mese sono inclusi nel piano.`}
              checked={form.appointment_reminder_whatsapp}
              onChange={() => setField('appointment_reminder_whatsapp', !form.appointment_reminder_whatsapp)}
            />
          )}
        </div>
      </SettingsCard>

      {error && <p className="px-1 text-xs text-danger-strong">{error}</p>}

      <div className="flex justify-end">
        <Button variant="primary" leadingIcon={Save} loading={saving} onClick={onSave}>
          {saving ? 'Salvataggio…' : 'Salva'}
        </Button>
      </div>

      <BookingEmailPreviewModal isOpen={showPreview} onClose={() => setShowPreview(false)} />
    </div>
  );
}
