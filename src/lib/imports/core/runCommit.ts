import 'server-only';
import { loadParsedFile } from './loadParsedFile';
import { resolveFkColumns } from './fkResolver';
import { stableId, updateClaimedJob, type JobPatch, type JobRun } from './importRun';
import { normalizeNameKey } from './transforms';
import { getEntityConfig } from '../entities/registry';
import type { ColumnMapping, DedupKeyConfig, FailedRow } from '../entities/types';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createAdminClient, type AdminClient } from '@/lib/supabase/admin';
import { fetchAllPages } from '@/lib/supabase/paginate';
import type { ImportJobMappingPayload } from '@/lib/types/ImportJob';
import type { Json } from '@/lib/supabase/types';

const PROGRESS_THROTTLE_MS = 250;

/** Untyped table builder: the entity config picks the destination table at runtime. */
function dynamicTable(supabase: AdminClient, table: string) {
  return (supabase as SupabaseClient).from(table);
}

interface ImportRow {
  /** Fixed by the job and by the row's position and content in the file: see `stableId`. */
  id: string;
  row: Record<string, unknown>;
}

/**
 * Stage 2 of the import pipeline. Runs inside the API route (after() boundary)
 * on a job already claimed with `claimJob`, using the mappings stored on it.
 *
 * Per-row inserts are intentional: Postgres rolls back the WHOLE multi-row
 * INSERT if any single row violates a constraint, so a single bad row would tank
 * a 500-row batch. Per-row gives us deterministic accounting.
 *
 * Safe to run again after a run was killed: rows it had inserted are recognised
 * by id and counted as imported. Every progress write checks that the run still
 * holds the job, so a cancel stops the inserts within PROGRESS_THROTTLE_MS.
 */
export async function runCommitImport(jobId: string, run: JobRun): Promise<void> {
  const supabase = createAdminClient();
  const log = (msg: string, meta?: Record<string, unknown>) =>
    console.log(`[runCommitImport ${jobId.slice(0, 8)}] ${msg}`, meta ?? '');

  try {
    // 1. Load + transform every row
    const { data: job, error: jobErr } = await supabase
      .from('import_jobs')
      .select('storage_path, source_filename, source_sheet_name, salon_id, entity, mapping_json')
      .eq('id', jobId)
      .single();
    if (jobErr || !job) throw new Error(`job ${jobId} not found: ${jobErr?.message}`);
    if (!job.entity) throw new Error(`job ${jobId} has no entity`);

    const mappings = readMappings(job.mapping_json);
    const config = getEntityConfig(job.entity);
    const salonId = job.salon_id;
    log('start', { mappings: mappings.length, attempt: run.attempt });

    const parsed = await loadParsedFile(supabase, job, config);
    log('parsed', { rows: parsed.rows.length });

    const transformed: ImportRow[] = [];
    const failures: FailedRow[] = [];
    for (let i = 0; i < parsed.rows.length; i++) {
      const r = config.transformRow(parsed.rows[i], mappings, i);
      if (r.ok) transformed.push({ id: stableId(jobId, `${i}:${JSON.stringify(parsed.rows[i])}`), row: r.row });
      else failures.push(r);
    }
    log('transformed', { ok: transformed.length, failed: failures.length });

    const report = (patch: JobPatch) => updateClaimedJob(supabase, jobId, run, patch);
    if (!(await report({ failed_rows: failures.length, error_log: null }))) return log('stopped before inserting');

    // 2. Resolve FK columns by auto-creating missing referenced records
    if (config.fkColumns?.length) {
      await resolveFkColumns(supabase, transformed.map((t) => t.row), config.fkColumns, salonId);
      log('fk-resolved', { columns: config.fkColumns.length });
    }

    // 3. Dedup against existing rows in this salon, on entity-defined keys
    const existing = await fetchExistingRows(supabase, config.table, config.dedupKeys, salonId);
    const { toInsert, alreadyImported, skipped } = dedupRows(transformed, existing, config.dedupKeys);
    log('deduped', { willInsert: toInsert.length, alreadyImported, skipped });

    // 4. Insert ROW BY ROW. Slow but bulletproof: one bad row only fails its own row.
    let imported = alreadyImported;
    let lastProgressAt = 0;
    for (const { id, row } of toInsert) {
      const now = Date.now();
      if (now - lastProgressAt >= PROGRESS_THROTTLE_MS) {
        lastProgressAt = now;
        const held = await report({ processed_rows: imported, skipped_rows: skipped, failed_rows: failures.length });
        if (!held) return log('stopped', { imported });
      }

      const payload = { ...config.buildInsertPayload(row, { salonId }), id };
      const { error: insErr } = await dynamicTable(supabase, config.table).insert(payload);
      // The id is taken only when another run of this job got there first.
      if (!insErr || (insErr.code === '23505' && insErr.details?.startsWith('Key (id)='))) {
        imported++;
        continue;
      }
      failures.push({
        ok: false,
        rowIndex: -(failures.length + 1), // negative to distinguish post-transform failures
        reason: `Insert: ${insErr.message}`,
        rawValues: rowToRawValues(row),
        partialRow: row,
      });
    }

    const finalStatus = failures.length === 0 ? 'completed' : 'partial_failure';
    const held = await report({
      status: finalStatus,
      processed_rows: imported,
      skipped_rows: skipped,
      failed_rows: failures.length,
      error_log: failures.length > 0 ? { rows: failures.slice(0, 500) } : null,
      completed_at: new Date().toISOString(),
    });
    log(held ? 'done' : 'stopped at the end', { status: finalStatus, imported, skipped, failed: failures.length });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`[runCommitImport ${jobId.slice(0, 8)}] FAILED:`, msg);
    await updateClaimedJob(supabase, jobId, run, {
      status: 'failed',
      failure_reason: msg,
      completed_at: new Date().toISOString(),
    });
  }
}

function readMappings(mappingJson: Json | null): ColumnMapping[] {
  // Written by runProcess, and checked by the commit route when the user edits it.
  const payload = mappingJson as unknown as ImportJobMappingPayload | null;
  if (!Array.isArray(payload?.mappings)) throw new Error('Abbinamento delle colonne mancante.');
  return payload.mappings;
}

/** Key for comparing two values, or null when there is nothing to compare. */
function dedupKeyOf(value: unknown, key: DedupKeyConfig): string | null {
  if (value == null) return null;
  const text = String(value);
  return (key.digitsOnly ? text.replace(/\D/g, '') : normalizeNameKey(text)) || null;
}

/**
 * All the salon's rows, with only the id and the key columns. Compared in memory
 * because PostgREST cannot filter on a normalised column.
 */
async function fetchExistingRows(
  supabase: AdminClient,
  table: string,
  dedupKeys: readonly DedupKeyConfig[],
  salonId: string,
): Promise<Record<string, unknown>[]> {
  const columns = ['id', ...dedupKeys.map((k) => k.column)].join(', ');
  const { data, error } = await fetchAllPages<Record<string, unknown>>((from, to) =>
    dynamicTable(supabase, table)
      .select(columns)
      .eq('salon_id', salonId)
      .order('id')
      .range(from, to)
      .overrideTypes<Record<string, unknown>[], { merge: false }>(),
  );
  // Going on without the existing rows would import every duplicate.
  if (error) throw new Error(`Lettura dei dati già presenti non riuscita: ${error}`);
  return data;
}

/** Splits the rows into new ones, ones a previous run of this job inserted, and duplicates. */
function dedupRows(
  rows: ImportRow[],
  existing: Record<string, unknown>[],
  dedupKeys: readonly DedupKeyConfig[],
): { toInsert: ImportRow[]; alreadyImported: number; skipped: number } {
  const existingIds = new Set(existing.map((r) => r.id));
  // Values already taken, per key column: first the salon's, then the file's own.
  const taken = dedupKeys.map((key) => {
    const values = new Set<string>();
    for (const r of existing) {
      const value = dedupKeyOf(r[key.column], key);
      if (value) values.add(value);
    }
    return { key, values };
  });

  const toInsert: ImportRow[] = [];
  let alreadyImported = 0;
  let skipped = 0;
  for (const item of rows) {
    if (existingIds.has(item.id)) {
      alreadyImported++;
      continue;
    }
    const keys = taken.map(({ key, values }) => ({ values, value: dedupKeyOf(item.row[key.rowField], key) }));
    if (keys.some(({ values, value }) => value !== null && values.has(value))) {
      skipped++;
      continue;
    }
    for (const { values, value } of keys) if (value !== null) values.add(value);
    toInsert.push(item);
  }
  return { toInsert, alreadyImported, skipped };
}

function rowToRawValues(r: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(r)) out[k] = v == null ? '' : String(v);
  return out;
}
