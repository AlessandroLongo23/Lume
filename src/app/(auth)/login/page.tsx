'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AnimatePresence, motion } from 'motion/react';
import { AtSign, Lock } from 'lucide-react';
import { supabase } from '@/lib/supabase/client';
import { useWorkspaceStore } from '@/lib/stores/workspace';
import { FormInput } from '@/lib/components/shared/ui/forms/FormInput';
import { Button } from '@/lib/components/shared/ui/Button';
import { Callout } from '@/lib/components/shared/ui/Callout';
import { TextLink } from '@/lib/components/shared/ui/TextLink';
import { AuthCard } from '@/lib/components/auth/AuthCard';
import { SecondFactorForm } from '@/lib/components/auth/SecondFactorForm';
import { isSecondFactorPending } from '@/lib/auth/pendingSecondFactor';
import { DURATION } from '@/lib/const/motion';
import { isEmailLike, normalizeLoginPhone } from '@/lib/utils/phone';
import { sameSitePath } from '@/lib/utils/same-site-path';

const AUTH_ERRORS: Record<string, string> = {
  'Invalid login credentials': 'Email o password non corretti.',
  'Email not confirmed':       'Conferma la tua email prima di accedere.',
  'Too many requests':         'Troppi tentativi. Riprova tra qualche minuto.',
};

function mapError(message: string): string {
  for (const [key, italian] of Object.entries(AUTH_ERRORS)) {
    if (message.includes(key)) return italian;
  }
  return 'Accesso non riuscito. Riprova.';
}

// The fields enter in CSS (`enter-rise`, globals.css), staggered by 50ms, so
// the form is visible from the first paint and not only after hydration.
export default function LoginPage() {
  const router = useRouter();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword]   = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError]         = useState<string | null>(null);
  const [needsCode, setNeedsCode] = useState(false);

  // Someone who closed the page before the code is sent back here signed in
  // half-way: go straight to the code.
  useEffect(() => {
    isSecondFactorPending().then((pending) => { if (pending) setNeedsCode(true); });
  }, []);

  async function enter() {
    const result = await useWorkspaceStore.getState().resolve();
    const next = sameSitePath(new URLSearchParams(window.location.search).get('next'), window.location.origin);
    router.push(next ?? result.redirect);
  }

  async function handleBack() {
    await supabase.auth.signOut({ scope: 'local' });
    setPassword('');
    setNeedsCode(false);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setIsLoading(true);

    const trimmed = identifier.trim();
    const credentials = isEmailLike(trimmed)
      ? { email: trimmed, password }
      : (() => {
          const phone = normalizeLoginPhone(trimmed);
          return phone ? { phone, password } : null;
        })();

    if (!credentials) {
      setError('Inserisci un\'email o un numero di telefono valido.');
      setIsLoading(false);
      return;
    }

    const { error: authError } = await supabase.auth.signInWithPassword(credentials);

    if (authError) {
      setError(mapError(authError.message));
      setIsLoading(false);
      return;
    }

    if (await isSecondFactorPending()) {
      setNeedsCode(true);
      setIsLoading(false);
      return;
    }
    await enter();
  }

  if (needsCode) return <SecondFactorForm onVerified={enter} onCancel={handleBack} />;

  return (
    <AuthCard
      title="Bentornato"
      subtitle="Accedi al tuo gestionale"
      footer={<>Non hai un account?{' '}<TextLink href="/register">Inizia la prova gratuita</TextLink></>}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="enter-rise [--enter-y:0.375rem]">
          <FormInput
            label="Email o telefono"
            type="text"
            placeholder="nome@salone.it oppure 3331234567"
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            icon={<AtSign className="size-4 text-[var(--lume-text-muted)]" />}
            size="lg"
            required
            autoComplete="username"
          />
        </div>

        <div className="enter-rise [--enter-y:0.375rem] [--enter-delay:50ms]">
          <FormInput
            label="Password"
            type="password"
            placeholder="••••••••"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            icon={<Lock className="size-4 text-[var(--lume-text-muted)]" />}
            size="lg"
            required
            autoComplete="current-password"
          />
          <p className="mt-2 text-right text-sm">
            <TextLink href="/forgot-password">Password dimenticata?</TextLink>
          </p>
        </div>

        <AnimatePresence>
          {error && (
            <motion.div
              className="overflow-hidden"
              initial={{ opacity: 0, height: 0, marginTop: 0 }}
              animate={{ opacity: 1, height: 'auto', marginTop: 16 }}
              exit={{ opacity: 0, height: 0, marginTop: 0 }}
              transition={{ duration: DURATION.slow }}
            >
              <Callout tone="danger" title={error} />
            </motion.div>
          )}
        </AnimatePresence>

        <div className="enter-rise [--enter-y:0.375rem] [--enter-delay:100ms]">
          <Button type="submit" variant="primary" size="lg" loading={isLoading} className="mt-2 w-full">
            Accedi
          </Button>
        </div>
      </form>
    </AuthCard>
  );
}
