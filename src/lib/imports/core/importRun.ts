import 'server-only';
import { createHash, randomUUID } from 'node:crypto';
import type { AdminClient } from '@/lib/supabase/admin';
import type { TablesUpdate } from '@/lib/supabase/types';
import { isJsonObject, type JsonObject } from '@/lib/supabase/json';

/**
 * One run per import at a time, and recovery of the runs the platform kills.
 *
 * The import routes have `maxDuration = 300`: a run that started longer ago than
 * that, plus a margin for clock differences, cannot be alive. No heartbeat is
 * needed, only the time the run started:
 *  - onboarding_imports: `started_at`, which also identifies the run;
 *  - import_jobs: `mapping_json.run`, because the table has no spare column.
 *
 * A run is claimed with a conditional update, and every later write repeats the
 * condition. After a cancel, or once another run has taken over, the write
 * matches no row and the run stops.
 */
const RUN_LEASE_MS = 330_000;

/** Statuses of an import_jobs row while a run works on it. */
export type ActiveJobStatus = 'parsing' | 'committing';

/** Statuses of an import_jobs row that a cancel still has something to stop. */
export const OPEN_JOB_STATUSES = ['uploading', 'queued', 'parsing', 'awaiting_review', 'committing'] as const;

/** Statuses of an onboarding_imports row that a run may work on. */
const OPEN_ONBOARDING_STATUSES = ['classifying', 'mapping', 'reviewing', 'committing'] as const;

export interface JobRun {
  id: string;
  /** When the function that hosts the run started, not when it reached this job. */
  startedAt: string;
  /** 1 for the first run in this stage, +1 each time a killed run is taken over. */
  attempt: number;
}

function readRun(mapping: JsonObject): JobRun | null {
  const run = mapping.run;
  if (!isJsonObject(run)) return null;
  if (typeof run.id !== 'string' || typeof run.startedAt !== 'string') return null;
  return { id: run.id, startedAt: run.startedAt, attempt: typeof run.attempt === 'number' ? run.attempt : 1 };
}

function isLeaseOver(startedAt: string): boolean {
  return Date.now() - new Date(startedAt).getTime() > RUN_LEASE_MS;
}

interface ClaimJobOptions {
  /** Statuses in which the job waits for a run. */
  from: readonly string[];
  /** Status during the run. A job already in it is taken over once its run is dead. */
  to: ActiveJobStatus;
  /** Start of the hosting function. Defaults to now. */
  startedAt?: string;
  /** Merged into `mapping_json` by the same update. */
  mapping?: JsonObject;
}

/** Claims a job for one run. Returns null when it is not waiting, or another run holds it. */
export async function claimJob(
  supabase: AdminClient,
  jobId: string,
  { from, to, startedAt = new Date().toISOString(), mapping: extra }: ClaimJobOptions,
): Promise<JobRun | null> {
  const { data: job, error } = await supabase
    .from('import_jobs')
    .select('status, mapping_json, created_at')
    .eq('id', jobId)
    .single();
  if (error) throw new Error(`Lettura dell'importazione non riuscita: ${error.message}`);

  const mapping = isJsonObject(job.mapping_json) ? job.mapping_json : {};
  const previous = readRun(mapping);
  const isAbandoned = job.status === to && isLeaseOver(previous?.startedAt ?? job.created_at);
  if (!from.includes(job.status) && !isAbandoned) return null;

  const run: JobRun = { id: randomUUID(), startedAt, attempt: isAbandoned ? (previous?.attempt ?? 1) + 1 : 1 };
  const update = supabase
    .from('import_jobs')
    .update({ status: to, mapping_json: { ...mapping, ...extra, run: { ...run } } })
    .eq('id', jobId)
    .eq('status', job.status);
  const { data: claimed, error: claimError } = await (previous
    ? update.eq('mapping_json->run->>id', previous.id)
    : update.is('mapping_json->run->>id', null)
  ).select('id');
  if (claimError) throw new Error(`Avvio dell'importazione non riuscito: ${claimError.message}`);
  return claimed.length === 1 ? run : null;
}

/** Columns of import_jobs a run may write. The jsonb ones take any plain object. */
export type JobPatch = Omit<TablesUpdate<'import_jobs'>, JsonColumn> & { [K in JsonColumn]?: object | null };
type JsonColumn = 'mapping_json' | 'preview_json' | 'error_log';

/**
 * Writes to a job only while `run` still holds it. False means the job was
 * cancelled or taken over: stop. A failed request proves neither, so it is
 * logged and the run goes on.
 */
export async function updateClaimedJob(
  supabase: AdminClient,
  jobId: string,
  run: JobRun,
  patch: JobPatch,
): Promise<boolean> {
  const { data, error } = await supabase
    .from('import_jobs')
    .update(patch as TablesUpdate<'import_jobs'>)
    .eq('id', jobId)
    .in('status', ['parsing', 'committing'] satisfies ActiveJobStatus[])
    .eq('mapping_json->run->>id', run.id)
    .select('id');
  if (error) {
    console.error(`[import ${jobId.slice(0, 8)}] update error:`, error.message);
    return true;
  }
  return data.length === 1;
}

/**
 * Claims an onboarding for one run and returns its `started_at`, which every
 * later write must match. Null when the import is closed or a run is alive.
 */
export async function claimOnboarding(
  supabase: AdminClient,
  onboardingId: string,
  { from = OPEN_ONBOARDING_STATUSES, status }: { from?: readonly string[]; status?: string } = {},
): Promise<string | null> {
  const startedAt = new Date().toISOString();
  const deadBefore = new Date(Date.now() - RUN_LEASE_MS).toISOString();
  const { data, error } = await supabase
    .from('onboarding_imports')
    .update({ started_at: startedAt, ...(status ? { status } : {}) })
    .eq('id', onboardingId)
    .in('status', from)
    .or(`started_at.is.null,started_at.lt."${deadBefore}"`)
    .select('id');
  if (error) throw new Error(`Avvio dell'importazione non riuscito: ${error.message}`);
  return data.length === 1 ? startedAt : null;
}

/** Same contract as `updateClaimedJob`, for the onboarding row. */
export async function updateClaimedOnboarding(
  supabase: AdminClient,
  onboardingId: string,
  startedAt: string,
  patch: TablesUpdate<'onboarding_imports'>,
): Promise<boolean> {
  const { data, error } = await supabase
    .from('onboarding_imports')
    .update(patch)
    .eq('id', onboardingId)
    .in('status', OPEN_ONBOARDING_STATUSES)
    .eq('started_at', startedAt)
    .select('id');
  if (error) {
    console.error(`[onboarding ${onboardingId.slice(0, 8)}] update error:`, error.message);
    return true;
  }
  return data.length === 1;
}

/** True while the run started at `startedAt` still holds the onboarding. */
export async function holdsOnboarding(
  supabase: AdminClient,
  onboardingId: string,
  startedAt: string,
): Promise<boolean> {
  const { data, error } = await supabase
    .from('onboarding_imports')
    .select('id')
    .eq('id', onboardingId)
    .in('status', OPEN_ONBOARDING_STATUSES)
    .eq('started_at', startedAt);
  if (error) {
    console.error(`[onboarding ${onboardingId.slice(0, 8)}] read error:`, error.message);
    return true;
  }
  return data.length === 1;
}

/**
 * Same id for the same part of the same parent, on every run. A record inserted
 * by a killed run is recognised by its id, and the primary key refuses a second
 * copy.
 */
export function stableId(parentId: string, part: string): string {
  const hash = createHash('sha256').update(`${parentId}:${part}`).digest();
  hash[6] = (hash[6] & 0x0f) | 0x80; // UUID version 8: custom
  hash[8] = (hash[8] & 0x3f) | 0x80; // RFC 9562 variant
  const hex = hash.toString('hex');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20, 32)].join('-');
}
