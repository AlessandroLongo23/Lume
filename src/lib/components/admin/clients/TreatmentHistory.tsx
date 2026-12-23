'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { format } from 'date-fns';
import { it } from 'date-fns/locale';
import { NotebookText } from 'lucide-react';
import { supabase } from '@/lib/supabase/client';
import { fetchAllPages } from '@/lib/supabase/paginate';
import { Tooltip } from '@/lib/components/shared/ui/Tooltip';
import { tableClass, thClass, trClass, tdClass, cellNumClass, CellEmpty } from '@/lib/components/shared/ui/table/tableStyles';

interface TreatmentHistoryProps {
  clientId: string;
}

interface TreatmentEntry {
  id: string;
  datetime: string;
  miscela: string | null;
  tecnica: string | null;
  note: string | null;
}

/** Tagged with its client, so a `clientId` change reads as "loading" at once. */
interface LoadState {
  clientId: string;
  entries: TreatmentEntry[];
  error: string | null;
}

export function TreatmentHistory({ clientId }: TreatmentHistoryProps) {
  const router = useRouter();
  const [state, setState] = useState<LoadState | null>(null);

  // Read from the database, like FicheHistory: the fiches store holds only the
  // last 90 days, and a colour formula matters long after that.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data, error } = await fetchAllPages((from, to) =>
        supabase
          .from('fiches')
          .select('id, datetime, miscela, tecnica, note')
          .eq('client_id', clientId)
          .or('miscela.not.is.null,tecnica.not.is.null,note.not.is.null')
          .order('datetime', { ascending: false })
          .order('id')
          .range(from, to),
      );
      if (cancelled) return;
      setState({
        clientId,
        entries: error ? [] : data.filter((f) => f.miscela?.trim() || f.tecnica?.trim() || f.note?.trim()),
        error,
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [clientId]);

  if (state?.clientId !== clientId) {
    return (
      <div className="flex items-center justify-center py-10">
        <div className="size-6 border-2 border-active border-t-[var(--lume-text-secondary)] rounded-full animate-spin motion-reduce:animate-none" />
      </div>
    );
  }

  if (state.error) {
    return (
      <p className="text-sm text-[var(--lume-text-muted)]">
        Impossibile caricare lo storico dei trattamenti.
      </p>
    );
  }

  const { entries } = state;

  if (entries.length === 0) {
    return (
      <div className="flex items-center gap-3 py-4 shadow-[inset_0_1px_0_var(--lume-line),inset_0_-1px_0_var(--lume-line)]">
        <NotebookText className="size-4 shrink-0 text-[var(--lume-text-muted)]" aria-hidden />
        <div>
          <p className="text-sm text-[var(--lume-text)]">Nessuno storico trattamenti</p>
          <p className="text-xs text-[var(--lume-text-secondary)] mt-0.5">
            I trattamenti compilati nelle fiche compariranno qui.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="overflow-auto -mx-4">
      <table className={tableClass}>
        <thead>
          <tr>
            <th className={`${thClass()} w-36`}>Data</th>
            <th className={thClass()}>Miscela</th>
            <th className={thClass()}>Tecnica</th>
            <th className={thClass()}>Note</th>
          </tr>
        </thead>
        <tbody>
          {entries.map((f) => (
            <tr
              key={f.id}
              onClick={() => router.push(`/admin/fiches?edit=${f.id}`)}
              className={trClass()}
            >
              <td className={tdClass}>
                <span className={cellNumClass}>{format(new Date(f.datetime), 'dd/MM/yyyy', { locale: it })}</span>
              </td>
              <td className={`${tdClass} whitespace-normal text-[var(--lume-text)]`}>
                {f.miscela?.trim() || <CellEmpty />}
              </td>
              <td className={`${tdClass} whitespace-normal text-[var(--lume-text)]`}>
                {f.tecnica?.trim() || <CellEmpty />}
              </td>
              <Tooltip label={f.note || undefined}>
                <td className={`${tdClass} max-w-65 truncate`}>
                  {f.note?.trim() || <CellEmpty />}
                </td>
              </Tooltip>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
