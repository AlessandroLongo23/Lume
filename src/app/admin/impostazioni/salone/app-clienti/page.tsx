import { AppClientiPanel } from '@/lib/components/admin/settings/AppClientiPanel';

export default function AppClientiPage() {
  return (
    <>
      <div className="mb-6">
        <h2 className="text-lg font-medium tracking-tight text-[var(--lume-text)]">App clienti</h2>
        <p className="mt-1 text-sm text-[var(--lume-text-secondary)]">
          Cosa vedono i tuoi clienti nell&apos;app e cosa manca per mostrare il salone al meglio.
        </p>
      </div>
      <AppClientiPanel />
    </>
  );
}
