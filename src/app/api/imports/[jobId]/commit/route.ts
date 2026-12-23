import { NextRequest, NextResponse, after } from 'next/server';
import { createClient as createServerClient } from '@/lib/supabase/server';
import { getCallerProfile } from '@/lib/gateway/getCallerProfile';
import { isSalonStaff } from '@/lib/auth/roles';
import { claimJob } from '@/lib/imports/core/importRun';
import { runCommitImport } from '@/lib/imports/core/runCommit';
import { getEntityConfig } from '@/lib/imports/entities/registry';
import { createAdminClient } from '@/lib/supabase/admin';
import { isJsonObject, type JsonObject } from '@/lib/supabase/json';
import type { Json } from '@/lib/supabase/types';

export const maxDuration = 300; // covers per-row insert of up to ~10k rows

/**
 * Applies the user's edits to the mappings stored on the job. Null when they
 * were made on another file: the columns must be exactly the stored ones. A
 * smartTransform can only be dropped, its rules always come from the job.
 */
function mergeMappings(stored: Json | undefined, edited: unknown[], destFields: readonly string[]): JsonObject[] | null {
  if (!Array.isArray(stored) || stored.length !== edited.length) return null;
  const bySource = new Map(
    (edited as Json[]).filter(isJsonObject).map((m) => [m.sourceColumn, m]),
  );
  const merged: JsonObject[] = [];
  for (const m of stored) {
    if (!isJsonObject(m)) return null;
    const edit = bySource.get(m.sourceColumn);
    if (!edit) return null;
    const { destField, confidence } = edit;
    const isKnownField = destField === null || (typeof destField === 'string' && destFields.includes(destField));
    if (!isKnownField || typeof confidence !== 'number') return null;
    const { smartTransform, ...column } = m;
    merged.push({
      ...column,
      destField,
      confidence,
      ...(smartTransform && edit.smartTransform ? { smartTransform } : {}),
    });
  }
  return merged;
}

/**
 * POST /api/imports/[jobId]/commit  { mappings } | { resume: true }
 *
 * With `mappings`, confirms the user-edited column map and runs the dedup +
 * per-row insert in the background via after(). The UI watches the import_jobs
 * row over Realtime to follow progress.
 *
 * With `resume`, continues a commit the platform killed at the time limit, with
 * the mappings already confirmed. The review page posts it while the import is
 * in progress; as long as a run is alive the answer is `resumed: false`.
 */
export async function POST(
  request: NextRequest,
  ctx: { params: Promise<{ jobId: string }> },
) {
  try {
    const supabase = await createServerClient();
    const profile = await getCallerProfile(supabase);

    if (!profile || !isSalonStaff(profile.role)) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 403 });
    }

    const { jobId } = await ctx.params;
    const body = await request.json();
    const resume = body?.resume === true;
    const edited: unknown[] | null = Array.isArray(body?.mappings) ? body.mappings : null;
    if (!resume && !edited) return NextResponse.json({ success: false, error: 'mappings mancante' }, { status: 400 });

    const admin = createAdminClient();
    const { data: job, error } = await admin
      .from('import_jobs')
      .select('id, salon_id, entity, mapping_json')
      .eq('id', jobId)
      .single();

    if (error || !job) return NextResponse.json({ success: false, error: 'Job non trovato' }, { status: 404 });
    if (job.salon_id !== profile.salon_id) {
      return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 });
    }
    if (!job.entity) return NextResponse.json({ success: false, error: 'File non ancora riconosciuto' }, { status: 409 });

    if (resume || !edited) {
      const run = await claimJob(admin, jobId, { from: [], to: 'committing' });
      if (run) after(() => runCommitImport(jobId, run));
      return NextResponse.json({ success: true, resumed: run !== null });
    }

    const stored = isJsonObject(job.mapping_json) ? job.mapping_json.mappings : undefined;
    const mappings = mergeMappings(stored, edited, getEntityConfig(job.entity).destFields);
    if (!mappings) {
      return NextResponse.json(
        { success: false, error: "L'abbinamento delle colonne non corrisponde a questo file. Ricarica la pagina e riprova." },
        { status: 409 },
      );
    }

    // The user-confirmed mappings are stored by the same update that claims the job.
    const run = await claimJob(admin, jobId, {
      from: ['awaiting_review', 'partial_failure'],
      to: 'committing',
      mapping: { mappings, confirmedByUser: true },
    });
    if (!run) {
      return NextResponse.json({ success: false, error: "L'importazione è già partita o non è più disponibile" }, { status: 409 });
    }
    after(() => runCommitImport(jobId, run));

    return NextResponse.json({ success: true });
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Unknown error';
    console.error('[imports/commit] error:', msg);
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
