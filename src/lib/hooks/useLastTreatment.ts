'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase/client';
import { FicheStatus } from '@/lib/types/ficheStatus';

export interface LastTreatment {
  datetime: string;
  miscela: string | null;
  tecnica: string | null;
  note: string | null;
}

interface Options {
  /** The fiche being looked at, left out of the search. */
  excludeFicheId?: string;
  /** Only treatments before this moment; now when omitted. */
  before?: Date | null;
}

/**
 * The client's most recent treatment (miscela, tecnica or note), read from the
 * database: the fiches store holds only the last 90 days, and a colour formula
 * matters long after that. `undefined` while loading, `null` when there is none
 * or the read failed.
 */
export function useLastTreatment(
  clientId: string | null | undefined,
  { excludeFicheId, before }: Options = {},
): LastTreatment | null | undefined {
  const beforeMs = before?.getTime() ?? null;
  const key = `${clientId ?? ''}|${excludeFicheId ?? ''}|${beforeMs ?? ''}`;
  const [state, setState] = useState<{ key: string; last: LastTreatment | null } | null>(null);

  useEffect(() => {
    if (!clientId) return;
    let cancelled = false;
    (async () => {
      let query = supabase
        .from('fiches')
        .select('datetime, miscela, tecnica, note')
        .eq('client_id', clientId)
        .neq('status', FicheStatus.CANCELLED)
        .lt('datetime', (beforeMs === null ? new Date() : new Date(beforeMs)).toISOString())
        .or('miscela.not.is.null,tecnica.not.is.null,note.not.is.null');
      if (excludeFicheId) query = query.neq('id', excludeFicheId);
      // A few rows, because older ones may hold only blanks.
      const { data, error } = await query.order('datetime', { ascending: false }).limit(10);
      if (error) console.error('Last treatment read failed:', error);
      if (cancelled) return;
      const last = data?.find((f) => f.miscela?.trim() || f.tecnica?.trim() || f.note?.trim()) ?? null;
      setState({ key, last });
    })();
    return () => { cancelled = true; };
  }, [clientId, excludeFicheId, beforeMs, key]);

  if (!clientId) return null;
  return state?.key === key ? state.last : undefined;
}
