import 'server-only';
import { loadParsedFile } from '../core/loadParsedFile';
import { classifyFileOrSheet, type ClassificationResult } from '../core/classifier';
import { forwardToConcierge } from '../core/concierge';
import {
  claimJob,
  holdsOnboarding,
  updateClaimedJob,
  updateClaimedOnboarding,
  type ActiveJobStatus,
  type JobRun,
} from '../core/importRun';
import { MAX_READ_ATTEMPTS, runProcessImport } from '../core/runProcess';
import { runCommitImport } from '../core/runCommit';
import { isEntitySupported } from '../entities/registry';
import { prepareUploads } from './prepareUploads';
import { COMMIT_WAVES } from './types';
import type { ImportEntity } from '../entities/types';
import type { OnboardingSummary } from '@/lib/types/OnboardingImport';
import type { TablesUpdate } from '@/lib/supabase/types';
import { createAdminClient, type AdminClient } from '@/lib/supabase/admin';

const CLASSIFIER_SAMPLE_SIZE = 10;
const CLASSIFY_CONCURRENCY = 4;
const PROCESS_CONCURRENCY = 2;

interface ChildRow {
  id: string;
  storage_path: string;
  source_filename: string;
  source_sheet_name: string | null;
  entity: string | null;
  status: string;
  auto_commit_eligible: boolean;
  processed_rows: number;
}

/**
 * In-process orchestrator for the onboarding bulk-import flow. Runs inside
 * `after()` from the API route: the browser is redirected to the progress
 * screen immediately and watches the parent row.
 *
 * Phase 0: take the uploaded files in (missing ones fail, workbooks are split)
 * Phase A: classify every child
 * Phase B: for every supported child, run runProcessImport (parse + map)
 * Phase C: wave-by-wave commit using runCommitImport
 *
 * The caller claims the onboarding with `claimOnboarding` and passes the
 * `startedAt` it got. Each phase picks up only the children that still need it,
 * including those a killed run left in 'parsing' or 'committing', so a new run
 * continues where the last one stopped. Before every file the run checks that it
 * still holds the onboarding: after a cancel it stops there, and the parent
 * keeps the status the cancel gave it.
 */
export async function runOnboarding(onboardingId: string, salonId: string, startedAt: string): Promise<void> {
  const supabase = createAdminClient();
  const log = (msg: string, meta?: Record<string, unknown>) =>
    console.log(`[runOnboarding ${onboardingId.slice(0, 8)}] ${msg}`, meta ?? '');
  const isHeld = () => holdsOnboarding(supabase, onboardingId, startedAt);
  const report = (patch: TablesUpdate<'onboarding_imports'>) =>
    updateClaimedOnboarding(supabase, onboardingId, startedAt, patch);

  /** Claims one file and works on it. An error leaves the file pending and does not stop the others. */
  async function withClaim(child: ChildRow, to: ActiveJobStatus, work: (run: JobRun) => Promise<void>): Promise<void> {
    try {
      if (!(await isHeld())) return;
      const from = [to === 'parsing' ? 'queued' : 'awaiting_review'];
      const run = await claimJob(supabase, child.id, { from, to, startedAt });
      if (run) await work(run);
    } catch (err) {
      log('file skipped', { jobId: child.id.slice(0, 8), err: String(err) });
    }
  }

  try {
    log('start');
    await prepareUploads(supabase, onboardingId);

    // ── Phase A: classify ──────────────────────────────────────────────────
    let children = await fetchChildren(supabase, onboardingId);
    if (children.length === 0) {
      await report({ status: 'failed', failure_reason: 'Nessun file da classificare.' });
      return;
    }

    // Sibling sheet names per filename (helps the classifier disambiguate
    // tabs like "Categorie" inside a multi-sheet workbook).
    const siblingsByFile = new Map<string, string[]>();
    for (const c of children) {
      if (!c.source_sheet_name) continue;
      const list = siblingsByFile.get(c.source_filename) ?? [];
      list.push(c.source_sheet_name);
      siblingsByFile.set(c.source_filename, list);
    }

    const toClassify = children.filter((c) => !c.entity && (c.status === 'queued' || c.status === 'parsing'));
    let classifiedCount = children.length - toClassify.length;
    if (toClassify.length > 0) {
      const held = await report({
        status: 'classifying',
        file_count: children.length,
        classified_count: classifiedCount,
      });
      if (!held) return log('stopped before classifying');
    }

    await runConcurrent(toClassify, CLASSIFY_CONCURRENCY, (child) =>
      withClaim(child, 'parsing', async (run) => {
        const siblings = (siblingsByFile.get(child.source_filename) ?? []).filter((s) => s !== child.source_sheet_name);
        const result = await classifyChild(supabase, child, siblings, run);
        await applyClassification(supabase, child.id, run, result);
        log('classified', { jobId: child.id.slice(0, 8), entity: result.entity, confidence: result.confidence });
        classifiedCount++;
        await report({ classified_count: classifiedCount });
      }),
    );

    // ── Phase B: process (parse + map) ─────────────────────────────────────
    // Re-read children: entity is filled in by classification.
    children = await fetchChildren(supabase, onboardingId);
    const toProcess = children.filter((c) => isSupported(c) && (c.status === 'queued' || c.status === 'parsing'));
    if (toProcess.length > 0 && !(await report({ status: 'mapping' }))) return log('stopped before mapping');

    await runConcurrent(toProcess, PROCESS_CONCURRENCY, (child) =>
      withClaim(child, 'parsing', (run) => runProcessImport(child.id, run)),
    );

    // ── Phase C: commit in waves ───────────────────────────────────────────
    children = await fetchChildren(supabase, onboardingId);
    const toCommit = children.filter((c) => isSupported(c) && isCommitPending(c));
    if (toCommit.length > 0 && !(await report({ status: 'committing' }))) return log('stopped before committing');

    for (const waveEntities of COMMIT_WAVES) {
      // Different entities write to different tables and can run in parallel.
      // Files of the same entity go one after the other: each must see the rows
      // of the previous one to skip its duplicates.
      const groups = waveEntities
        .map((entity) => toCommit.filter((c) => c.entity === entity))
        .filter((group) => group.length > 0);
      if (groups.length === 0) continue;

      await runConcurrent(groups, PROCESS_CONCURRENCY, async (group) => {
        for (const child of group) {
          await withClaim(child, 'committing', (run) => runCommitImport(child.id, run));
        }
      });

      // Counted from every file, so a resumed import keeps what earlier runs added.
      const { summary, total } = tally(await fetchChildren(supabase, onboardingId));
      if (!(await report({ committed_count: total, summary_json: summary }))) return log('stopped while committing');
    }

    // ── Outcome ────────────────────────────────────────────────────────────
    children = await fetchChildren(supabase, onboardingId);
    const count = (...statuses: string[]) => children.filter((c) => statuses.includes(c.status)).length;

    if (count('queued', 'parsing') > 0 || children.some(isCommitPending)) {
      // A file failed to start, or a commit from the review page holds it. Give
      // up the claim: the next resume picks up from here.
      await report({ started_at: null });
      return log('files still pending');
    }

    const { summary, total } = tally(children);
    const imported = count('completed', 'partial_failure');
    const waiting = count('awaiting_review');
    const concierge = count('needs_concierge');
    const failed = count('failed');
    const outcome: TablesUpdate<'onboarding_imports'> = {
      committed_count: total,
      summary_json: { ...summary, unclassifiedFiles: concierge },
    };

    if (waiting > 0 && imported === 0) {
      // Nothing auto-committable: the deferred-review banner prompts the user to
      // confirm each file. The claim is given up so a later visit can close it.
      await report({ ...outcome, status: 'reviewing', started_at: null });
      return log('done', { status: 'reviewing' });
    }

    const completedAt = new Date().toISOString();
    if (imported === 0 && concierge === 0) {
      // Either every file failed, or the user cancelled them one by one.
      const status = failed > 0 ? 'failed' : 'skipped';
      await report({
        status,
        ...(failed > 0 ? { failure_reason: 'Non sono riuscito a importare nessuno dei file.' } : {}),
        completed_at: completedAt,
      });
      return log('done', { status });
    }

    const status = waiting + concierge + failed === 0 ? 'completed' : 'partial_failure';
    const held = await report({
      ...outcome,
      status,
      completed_at: completedAt,
      ...(imported === 0
        ? { failure_reason: "Nessun file riconosciuto automaticamente: il team Lume completerà l'importazione." }
        : {}),
    });
    if (!held) return log('stopped at the end');

    if (imported > 0) {
      await supabase.from('salons').update({ onboarded_at: completedAt }).eq('id', salonId).is('onboarded_at', null);
    }
    log('done', { status, total, summary });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`[runOnboarding ${onboardingId.slice(0, 8)}] FAILED:`, msg);
    await report({ status: 'failed', failure_reason: msg, completed_at: new Date().toISOString() });
  }
}

async function fetchChildren(supabase: AdminClient, onboardingId: string): Promise<ChildRow[]> {
  const { data, error } = await supabase
    .from('import_jobs')
    .select('id, storage_path, source_filename, source_sheet_name, entity, status, auto_commit_eligible, processed_rows')
    .eq('onboarding_id', onboardingId)
    .order('id');
  if (error) throw new Error(`Lettura dei file dell'importazione non riuscita: ${error.message}`);
  return data;
}

function isSupported(child: ChildRow): boolean {
  return child.entity !== null && isEntitySupported(child.entity);
}

/** Files the commit phase still has to finish. The other files in review wait for the user. */
function isCommitPending(child: ChildRow): boolean {
  return child.status === 'committing' || (child.status === 'awaiting_review' && child.auto_commit_eligible);
}

function tally(children: ChildRow[]): { summary: OnboardingSummary; total: number } {
  const summary: OnboardingSummary = {};
  let total = 0;
  for (const c of children) {
    if (!c.entity || c.processed_rows === 0) continue;
    const entity = c.entity as ImportEntity;
    summary[entity] = (summary[entity] ?? 0) + c.processed_rows;
    total += c.processed_rows;
  }
  return { summary, total };
}

/**
 * Never throws. `loadParsedFile` handles every supported source type uniformly:
 * CSV/XLSX parsed inline, PDFs extracted via Claude. The PDF extraction caches
 * its result alongside the source, so the later entity-aware processing pass
 * reuses it without a second LLM call.
 */
async function classifyChild(
  supabase: AdminClient,
  child: ChildRow,
  siblings: string[],
  run: JobRun,
): Promise<ClassificationResult> {
  if (run.attempt > MAX_READ_ATTEMPTS) {
    return { entity: 'unknown', confidence: 0, reason: 'Il file è troppo pesante per la lettura automatica.' };
  }
  try {
    const parsed = await loadParsedFile(supabase, child);
    return await classifyFileOrSheet({
      filename: child.source_filename,
      sheetName: child.source_sheet_name,
      siblingSheets: siblings,
      headers: parsed.headers,
      sampleRows: parsed.rows.slice(0, CLASSIFIER_SAMPLE_SIZE),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { entity: 'unknown', confidence: 0, reason: `Classificazione fallita: ${msg.slice(0, 120)}` };
  }
}

/** Queues a recognised file for processing, or hands it to the team and notifies them. */
async function applyClassification(
  supabase: AdminClient,
  jobId: string,
  run: JobRun,
  result: ClassificationResult,
): Promise<void> {
  if (result.entity !== 'unknown' && isEntitySupported(result.entity)) {
    await updateClaimedJob(supabase, jobId, run, {
      status: 'queued',
      entity: result.entity,
      mapping_json: { classification: result },
    });
    return;
  }
  const handedOff = await updateClaimedJob(supabase, jobId, run, {
    status: 'needs_concierge',
    mapping_json: { classification: result },
    failure_reason: result.reason,
  });
  if (handedOff) await forwardToConcierge(supabase, jobId);
}

/**
 * Pool-style concurrency: at most `concurrency` callbacks run in parallel,
 * the next item starts as soon as one finishes. Avoids the all-at-once
 * hammer pattern Promise.all gives you on large arrays.
 */
async function runConcurrent<T>(
  items: T[],
  concurrency: number,
  fn: (item: T) => Promise<void>,
): Promise<void> {
  const queue = items.slice();
  const workers = Array.from({ length: Math.min(concurrency, queue.length) }, async () => {
    while (queue.length > 0) {
      const item = queue.shift();
      if (item === undefined) return;
      await fn(item);
    }
  });
  await Promise.all(workers);
}
