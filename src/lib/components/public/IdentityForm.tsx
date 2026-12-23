'use client';

import { useState } from 'react';
import { Button } from '@/lib/components/shared/ui/Button';
import { Callout } from '@/lib/components/shared/ui/Callout';
import { Field } from '@/lib/components/shared/ui/forms/Field';
import { FormInput } from '@/lib/components/shared/ui/forms/FormInput';
import { PhoneNumber } from '@/lib/components/shared/ui/forms/PhoneNumber';
import { TextArea } from '@/lib/components/shared/ui/forms/TextArea';
import type { BookingIdentity } from '@/lib/booking/publicTypes';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Hint surfaced when the booking_config requires email — driven by either
// guest_email_required (owner's explicit preference) or require_approval
// (the only realistic channel to notify the visitor about an approval).
function shouldRequireEmail(
  guestEmailRequired: boolean,
  requireApproval: boolean,
): boolean {
  return guestEmailRequired || requireApproval;
}

export function IdentityForm({
  slug,
  accessMode,
  guestEmailRequired,
  requireApproval,
  initial,
  onSubmit,
}: {
  slug: string;
  accessMode: 'public' | 'clients_only' | 'selected';
  guestEmailRequired: boolean;
  requireApproval: boolean;
  /** What the visitor already typed, when they come back to change the time. */
  initial: BookingIdentity | null;
  onSubmit: (identity: BookingIdentity) => void;
}) {
  const [firstName, setFirstName] = useState(initial?.first_name ?? '');
  const [lastName, setLastName] = useState(initial?.last_name ?? '');
  const [phonePrefix, setPhonePrefix] = useState(initial?.phone_prefix ?? '+39');
  const [phone, setPhone] = useState(initial?.phone ?? '');
  const [email, setEmail] = useState(initial?.email ?? '');
  const [note, setNote] = useState(initial?.note ?? '');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const emailRequired = shouldRequireEmail(guestEmailRequired, requireApproval);

  const validate = (): string | null => {
    if (!firstName.trim()) return 'Inserisci il tuo nome.';
    if (!lastName.trim()) return 'Inserisci il tuo cognome.';
    if (!phone.replace(/\D/g, '')) return 'Inserisci un numero di telefono valido.';
    if (emailRequired && !email.trim()) {
      return requireApproval
        ? 'Email obbligatoria per riceverne la conferma.'
        : 'Email obbligatoria per questo salone.';
    }
    if (email.trim() && !EMAIL_RE.test(email.trim())) return "L'indirizzo email non sembra valido.";
    return null;
  };

  const handleSubmit = async () => {
    setError(null);
    const validationError = validate();
    if (validationError) {
      setError(validationError);
      return;
    }

    const cleanPhone = phone.replace(/\s/g, '');
    const cleanEmail = email.trim() || null;

    // Tell visitors the salon does not accept before they get to the summary.
    // The booking itself is checked again on the server.
    if (accessMode !== 'public') {
      setSubmitting(true);
      try {
        const res = await fetch('/api/public/bookings/access', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ slug, phone: cleanPhone, email: cleanEmail }),
        });
        const json = (await res.json()) as
          | { success: true; allowed: boolean }
          | { success: false; error: string };
        if (!json.success) {
          setError(json.error);
          return;
        }
        if (!json.allowed) {
          setError(
            'Il tuo contatto non risulta tra quelli abilitati alle prenotazioni online. Contatta il salone per assistenza.',
          );
          return;
        }
      } catch {
        setError("Impossibile verificare l'accesso. Controlla la connessione e riprova.");
        return;
      } finally {
        setSubmitting(false);
      }
    }

    onSubmit({
      first_name: firstName.trim(),
      last_name: lastName.trim(),
      phone_prefix: phonePrefix,
      phone: cleanPhone,
      email: cleanEmail,
      note: note.trim() || null,
    });
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <FormInput
          size="lg"
          label="Nome"
          required
          type="text"
          value={firstName}
          onChange={(e) => setFirstName(e.target.value)}
          placeholder="Mario"
          autoComplete="given-name"
        />
        <FormInput
          size="lg"
          label="Cognome"
          required
          type="text"
          value={lastName}
          onChange={(e) => setLastName(e.target.value)}
          placeholder="Rossi"
          autoComplete="family-name"
        />
      </div>

      <Field label="Telefono" required>
        {({ id }) => (
          <PhoneNumber
            size="lg"
            id={id}
            prefixCode={phonePrefix}
            phoneNumber={phone}
            onChange={(prefix, number) => { setPhonePrefix(prefix); setPhone(number); }}
          />
        )}
      </Field>

      <FormInput
        size="lg"
        label="Email"
        required={emailRequired}
        hint={
          emailRequired
            ? requireApproval
              ? 'Ti scriviamo qui non appena il salone conferma la prenotazione.'
              : undefined
            : 'Facoltativa: se la lasci, ti inviamo il riepilogo via email.'
        }
        type="email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        placeholder="mario.rossi@email.it"
        autoComplete="email"
      />

      <TextArea
        label="Note per il salone"
        hint="Facoltativo"
        value={note}
        onChange={(e) => setNote(e.target.value)}
        rows={3}
        maxLength={500}
        placeholder="Es. preferisco un colore caldo, allergie, ecc."
        // 16px text on phones so iOS does not zoom into the field on focus.
      />

      {error && <Callout tone="danger" title={error} />}

      <Button
        variant="primary"
        size="lg"
        onClick={handleSubmit}
        loading={submitting}
        className="w-full sm:w-auto sm:self-start px-6"
      >
        Vai al riepilogo
      </Button>
    </div>
  );
}
