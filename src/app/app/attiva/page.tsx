import type { Metadata } from 'next';
import { AuthCard, AuthShell } from '@/lib/components/auth/AuthCard';
import { Button } from '@/lib/components/shared/ui/Button';

export const metadata: Metadata = {
  title: "Attiva l'app Lume",
  robots: { index: false, follow: false },
};

/**
 * Where an app invite link lands when it is opened outside the app: a QR code
 * scanned with the phone camera, or the link the salon sent on WhatsApp.
 * "Apri nell'app" hands the token to the installed app through its URL
 * scheme; otherwise the client installs it first and taps the link again.
 * The token is never checked or used here, only passed through.
 */
export default async function AttivaAppPage({ searchParams }: { searchParams: Promise<{ t?: string }> }) {
  const { t } = await searchParams;
  const token = typeof t === 'string' && /^[A-Za-z0-9_-]{20,64}$/.test(t) ? t : null;

  return (
    <AuthShell backToHome={false}>
      <AuthCard
        title={token ? "Apri l'app Lume" : 'Link non valido'}
        subtitle={
          token
            ? "Il salone ti ha invitato. Apri il link nell'app e sei dentro, senza email né password."
            : 'Questo link è incompleto. Chiedi al salone di mandartene uno nuovo.'
        }
      >
        {token && (
          <div className="flex flex-col gap-3">
            <Button variant="primary" size="lg" asChild className="w-full">
              <a href={`lume://attiva?t=${encodeURIComponent(token)}`}>Apri nell&apos;app</a>
            </Button>
            <p className="text-sm text-[var(--lume-text-secondary)]">
              Non hai ancora l&apos;app? Installala, poi torna qui e tocca di nuovo «Apri nell&apos;app».
            </p>
            <div className="grid grid-cols-2 gap-2">
              <Button variant="secondary" asChild>
                <a href="https://apps.apple.com/" rel="noreferrer">App Store</a>
              </Button>
              <Button variant="secondary" asChild>
                <a href="https://play.google.com/store" rel="noreferrer">Google Play</a>
              </Button>
            </div>
          </div>
        )}
      </AuthCard>
    </AuthShell>
  );
}
