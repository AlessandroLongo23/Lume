'use client';

import { useState, type FormEvent } from 'react';
import { AtSign } from 'lucide-react';
import { AuthCard } from '@/lib/components/auth/AuthCard';
import { Button } from '@/lib/components/shared/ui/Button';
import { Callout } from '@/lib/components/shared/ui/Callout';
import { FormInput } from '@/lib/components/shared/ui/forms/FormInput';
import { TextLink } from '@/lib/components/shared/ui/TextLink';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSent, setIsSent] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setIsLoading(true);
    try {
      const res = await fetch('/api/auth/password-reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const result = await res.json();
      if (res.ok) setIsSent(true);
      else setError(result.error ?? 'Richiesta non riuscita. Riprova.');
    } catch {
      setError('Errore di rete. Riprova.');
    } finally {
      setIsLoading(false);
    }
  }

  if (isSent) {
    return (
      <AuthCard
        title="Controlla la tua email"
        subtitle={<>Se <strong className="font-medium text-[var(--lume-text)]">{email.trim()}</strong> ha un account Lume, riceverai tra poco un link per scegliere una nuova password. Il link vale un&apos;ora.</>}
      >
        <Button variant="secondary" size="lg" className="w-full" onClick={() => setIsSent(false)}>
          Non è arrivata? Riprova
        </Button>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title="Password dimenticata?"
      subtitle="Scrivi la tua email: ti mandiamo un link per sceglierne una nuova."
      footer={<TextLink href="/login">Torna all&apos;accesso</TextLink>}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <FormInput
          label="Email"
          type="email"
          size="lg"
          placeholder="nome@salone.it"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          icon={<AtSign className="size-4" />}
          autoComplete="email"
          required
        />
        {error && <Callout tone="danger" title={error} />}
        <Button type="submit" variant="primary" size="lg" loading={isLoading} className="w-full">
          Invia il link
        </Button>
      </form>
    </AuthCard>
  );
}
