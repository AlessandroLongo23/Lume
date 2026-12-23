'use client';

import { useState, type FormEvent } from 'react';
import { ShieldCheck } from 'lucide-react';
import { supabase } from '@/lib/supabase/client';
import { Button } from '@/lib/components/shared/ui/Button';
import { Callout } from '@/lib/components/shared/ui/Callout';
import { FormInput } from '@/lib/components/shared/ui/forms/FormInput';
import { TextLink } from '@/lib/components/shared/ui/TextLink';
import { AuthCard } from './AuthCard';

/**
 * The code step after the password, for accounts with two-factor on. On
 * success the current session is upgraded and `onVerified` takes over.
 */
export function SecondFactorForm({ onVerified, onCancel }: {
  onVerified: () => Promise<void> | void;
  onCancel: () => void;
}) {
  const [code, setCode] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function verify(): Promise<string | null> {
    const { data: factors, error: factorsError } = await supabase.auth.mfa.listFactors();
    const factor = factors?.totp[0];
    if (factorsError || !factor) return 'Verifica non riuscita. Riprova.';

    const { data: challenge, error: challengeError } = await supabase.auth.mfa.challenge({ factorId: factor.id });
    if (challengeError) return 'Verifica non riuscita. Riprova.';

    const { error: verifyError } = await supabase.auth.mfa.verify({
      factorId: factor.id,
      challengeId: challenge.id,
      code,
    });
    if (!verifyError) return null;
    return verifyError.code === 'over_request_rate_limit'
      ? 'Troppi tentativi. Riprova tra qualche minuto.'
      : "Codice non corretto. Controlla l'app e riprova.";
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setIsLoading(true);
    const failure = await verify();
    if (failure) {
      setError(failure);
      setCode('');
      setIsLoading(false);
      return;
    }
    await onVerified();
  }

  return (
    <AuthCard
      title="Inserisci il codice"
      subtitle="Apri l'app di autenticazione sul telefono e copia il codice a 6 cifre di Lume."
      footer={<>Non hai più accesso all&apos;app? Scrivi a <TextLink href="mailto:info@lumeapp.it">info@lumeapp.it</TextLink></>}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <FormInput
          label="Codice a 6 cifre"
          size="lg"
          inputMode="numeric"
          autoComplete="one-time-code"
          autoFocus
          maxLength={6}
          placeholder="000000"
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
          icon={<ShieldCheck className="size-4" />}
          className="tabular-nums tracking-widest"
          required
        />
        {error && <Callout tone="danger" title={error} />}
        <Button type="submit" variant="primary" size="lg" loading={isLoading} disabled={code.length !== 6} className="w-full">
          Accedi
        </Button>
        <Button variant="ghost" size="lg" disabled={isLoading} onClick={onCancel} className="w-full">
          Torna indietro
        </Button>
      </form>
    </AuthCard>
  );
}
