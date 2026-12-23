'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Lock } from 'lucide-react';
import { supabase } from '@/lib/supabase/client';
import { useWorkspaceStore } from '@/lib/stores/workspace';
import { isSecondFactorPending } from '@/lib/auth/pendingSecondFactor';
import { AuthCard } from '@/lib/components/auth/AuthCard';
import { SecondFactorForm } from '@/lib/components/auth/SecondFactorForm';
import { Button } from '@/lib/components/shared/ui/Button';
import { Callout } from '@/lib/components/shared/ui/Callout';
import { FormInput } from '@/lib/components/shared/ui/forms/FormInput';
import { TextLink } from '@/lib/components/shared/ui/TextLink';

const LINK_EXPIRED = 'Questo link è scaduto o è già stato usato.';

/**
 * Opened from the reset email. The token is spent when the new password is
 * sent, not when the page opens: mail programs open links to scan them, and
 * that would use it up before the person gets here.
 */
export default function ResetPasswordPage() {
  const router = useRouter();
  const tokenRef = useRef<string | null>(null);
  const signedInRef = useRef(false);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsCode, setNeedsCode] = useState(false);

  useEffect(() => {
    const token = new URLSearchParams(window.location.hash.slice(1)).get('token');
    if (!token) return;
    tokenRef.current = token;
    // Keep the token out of the browser history.
    window.history.replaceState(null, '', window.location.pathname);
  }, []);

  async function savePassword() {
    const { error: updateError } = await supabase.auth.updateUser({ password });
    if (updateError && updateError.code !== 'same_password') {
      setNeedsCode(false);
      setIsLoading(false);
      setError(
        updateError.code === 'weak_password'
          ? "Questa password è troppo facile da indovinare. Scegline un'altra."
          : 'Impossibile aggiornare la password. Riprova.',
      );
      return;
    }
    const result = await useWorkspaceStore.getState().resolve();
    router.push(result.redirect);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (password.length < 8) {
      setError('La password deve contenere almeno 8 caratteri.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Le password non corrispondono.');
      return;
    }

    setIsLoading(true);
    if (!signedInRef.current) {
      if (!tokenRef.current) {
        setError(LINK_EXPIRED);
        setIsLoading(false);
        return;
      }
      const { error: linkError } = await supabase.auth.verifyOtp({
        type: 'recovery',
        token_hash: tokenRef.current,
      });
      if (linkError) {
        setError(LINK_EXPIRED);
        setIsLoading(false);
        return;
      }
      signedInRef.current = true;
    }

    if (await isSecondFactorPending()) {
      setNeedsCode(true);
      return;
    }
    await savePassword();
  }

  async function handleBack() {
    await supabase.auth.signOut({ scope: 'local' });
    router.push('/login');
  }

  if (needsCode) return <SecondFactorForm onVerified={savePassword} onCancel={handleBack} />;

  return (
    <AuthCard
      title="Scegli una nuova password"
      subtitle="Dopo averla salvata entri subito nel tuo account."
      footer={<TextLink href="/forgot-password">Richiedi un nuovo link</TextLink>}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <FormInput
          label="Nuova password"
          type="password"
          size="lg"
          placeholder="Almeno 8 caratteri"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          icon={<Lock className="size-4" />}
          autoComplete="new-password"
          minLength={8}
          required
        />
        <FormInput
          label="Conferma password"
          type="password"
          size="lg"
          placeholder="Ripeti la password"
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          icon={<Lock className="size-4" />}
          autoComplete="new-password"
          minLength={8}
          required
        />
        {error && <Callout tone="danger" title={error} />}
        <Button type="submit" variant="primary" size="lg" loading={isLoading} className="w-full">
          Salva e accedi
        </Button>
      </form>
    </AuthCard>
  );
}
