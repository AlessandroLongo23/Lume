'use client';

import { useEffect, useState } from 'react';
import { Save, Loader2, Phone } from 'lucide-react';
import { SettingsCard } from './SettingsCard';
import { Button } from '@/lib/components/shared/ui/Button';
import { usePreferencesStore } from '@/lib/stores/preferences';
import { useSubscriptionStore } from '@/lib/stores/subscription';
import { messagePopup } from '@/lib/components/shared/ui/messagePopup/messagePopup';
import { PhoneNumber } from '@/lib/components/shared/ui/forms/PhoneNumber';
import { FormInput } from '@/lib/components/shared/ui/forms/FormInput';
import { Field } from '@/lib/components/shared/ui/forms/Field';
import { PhotoField } from '@/lib/components/shared/ui/forms/PhotoField';
import { uploadSalonMedia, removeSalonMedia } from '@/lib/media/uploadSalonMedia';
import { applyAvatarLocally } from '@/lib/media/applyAvatar';

function getInitials(first: string, last: string, email: string): string {
  const a = (first || '').charAt(0);
  const b = (last || '').charAt(0);
  const init = (a + b).trim().toUpperCase();
  if (init) return init;
  return (email.charAt(0) || '?').toUpperCase();
}

export function ProfiloPanel() {
  const isLoading = usePreferencesStore((s) => s.isLoading);
  const firstName = usePreferencesStore((s) => s.firstName);
  const lastName = usePreferencesStore((s) => s.lastName);
  const email = usePreferencesStore((s) => s.email);
  const avatarUrl = usePreferencesStore((s) => s.avatarUrl);
  const phonePrefix = usePreferencesStore((s) => s.phonePrefix);
  const phoneNumber = usePreferencesStore((s) => s.phoneNumber);
  const updateProfile = usePreferencesStore((s) => s.updateProfile);

  const [first, setFirst] = useState(firstName);
  const [last, setLast] = useState(lastName);
  const [prefix, setPrefix] = useState(phonePrefix);
  const [phone, setPhone] = useState(phoneNumber);
  const [saving, setSaving] = useState(false);

  useEffect(() => { setFirst(firstName); }, [firstName]);
  useEffect(() => { setLast(lastName); }, [lastName]);
  useEffect(() => { setPrefix(phonePrefix); }, [phonePrefix]);
  useEffect(() => { setPhone(phoneNumber); }, [phoneNumber]);

  const isDirty =
    first.trim() !== firstName ||
    last.trim() !== lastName ||
    prefix !== phonePrefix ||
    phone.trim() !== phoneNumber;

  const onSaveName = async () => {
    if (!isDirty) return;
    const f = first.trim();
    const l = last.trim();
    if (!f || !l) {
      messagePopup.getState().error('Nome e cognome sono obbligatori');
      return;
    }
    setSaving(true);
    try {
      await updateProfile({
        first_name: f,
        last_name: l,
        phone_prefix: prefix,
        phone_number: phone.trim(),
      });
      // Mirror into the subscription store so the sidebar user card stays in sync.
      useSubscriptionStore.setState({ firstName: f, lastName: l });
      messagePopup.getState().success('Profilo aggiornato');
    } catch {
      messagePopup.getState().error('Errore durante il salvataggio');
    } finally {
      setSaving(false);
    }
  };

  // One photo per person: the media route writes the profile and every
  // operator row linked to this user, so the client app shows it too.
  const onUploadAvatar = async (file: File) => {
    const url = await uploadSalonMedia('avatar', file);
    await applyAvatarLocally({}, url);
    messagePopup.getState().success('Immagine aggiornata');
  };

  const onRemoveAvatar = async () => {
    await removeSalonMedia('avatar');
    await applyAvatarLocally({}, null);
    messagePopup.getState().success('Immagine rimossa');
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
        title="Immagine del profilo"
        description="Una foto con il viso al centro. Se lavori anche come operatore, è la foto che i clienti vedono nell'app."
      >
        <PhotoField
          shape="circle"
          url={avatarUrl}
          initials={getInitials(first, last, email)}
          alt="Immagine del profilo"
          onUpload={onUploadAvatar}
          onRemove={onRemoveAvatar}
        />
      </SettingsCard>

      <SettingsCard title="Informazioni personali">
        <div className="grid gap-4 sm:grid-cols-2">
          <FormInput
            id="first-name"
            label="Nome"
            maxLength={80}
            value={first}
            onChange={(e) => setFirst(e.target.value)}
          />
          <FormInput
            id="last-name"
            label="Cognome"
            maxLength={80}
            value={last}
            onChange={(e) => setLast(e.target.value)}
          />
          <FormInput
            fieldClassName="sm:col-span-2"
            id="email"
            label="Email"
            type="email"
            value={email}
            disabled
            hint="Modifica l'email dalla sezione Account."
          />
          <Field className="sm:col-span-2" label="Telefono" labelIcon={Phone}>
            {({ id }) => (
              <PhoneNumber
                id={id}
                prefixCode={prefix}
                phoneNumber={phone}
                onChange={(nextPrefix, number) => { setPrefix(nextPrefix); setPhone(number); }}
              />
            )}
          </Field>
        </div>

        <div className="mt-5 flex justify-end">
          <Button
            variant="primary"
            leadingIcon={Save}
            loading={saving}
            disabled={!isDirty}
            onClick={onSaveName}
          >
            {saving ? 'Salvataggio…' : 'Salva'}
          </Button>
        </div>
      </SettingsCard>
    </div>
  );
}
