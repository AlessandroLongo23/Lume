import 'server-only';
import { forwardToConcierge } from './concierge';
import { updateClaimedJob, type JobPatch, type JobRun } from './importRun';
import { loadParsedFile } from './loadParsedFile';
import { mapColumns, type MappingResult } from './llmMapper';
import { smartMapColumns } from './smartMapper';
import { getEntityConfig } from '../entities/registry';
import { evaluateAutoCommitEligibility } from '../onboarding/autoCommitEligibility';
import { createAdminClient } from '@/lib/supabase/admin';

const PREVIEW_ROW_COUNT = 20;

/**
 * Each attempt can pay for an AI call. A file that outlives the function this
 * many times goes to the team.
 */
export const MAX_READ_ATTEMPTS = 3;

/**
 * Stage 1 of the import pipeline. Runs inside the API route (after() boundary)
 * on a job already claimed with `claimJob`, updating the import_jobs row as it
 * progresses so the UI can stream state via Supabase Realtime. Every write
 * checks that the run still holds the job, so a cancelled job stays cancelled.
 *
 * Entity-agnostic: dispatches to the matching EntityImportConfig via the
 * registry. If column mapping can't satisfy the config's required fields
 * with confidence, the job is handed off to the existing concierge email
 * flow so the salon never gets stuck.
 */
export async function runProcessImport(jobId: string, run: JobRun): Promise<void> {
  const supabase = createAdminClient();
  const log = (msg: string, meta?: Record<string, unknown>) =>
    console.log(`[runProcessImport ${jobId.slice(0, 8)}] ${msg}`, meta ?? '');
  const report = (patch: JobPatch) => updateClaimedJob(supabase, jobId, run, patch);

  try {
    log('start', { attempt: run.attempt });
    if (run.attempt > MAX_READ_ATTEMPTS) {
      const handedOff = await report({
        status: 'needs_concierge',
        failure_reason: 'Il file è troppo pesante per la lettura automatica. Lo importa il team Lume.',
      });
      if (handedOff) await forwardToConcierge(supabase, jobId);
      return;
    }

    // 1. Download + parse
    const { data: job, error: jobErr } = await supabase
      .from('import_jobs')
      .select('storage_path, source_filename, source_sheet_name, entity')
      .eq('id', jobId)
      .single();
    if (jobErr || !job) throw new Error(`job ${jobId} not found: ${jobErr?.message}`);
    if (!job.entity) throw new Error(`job ${jobId} has no entity (not classified yet)`);

    const config = getEntityConfig(job.entity);

    const parsed = await loadParsedFile(supabase, job, config);
    log('parsed', { rows: parsed.rows.length, headers: parsed.headers.length, entity: job.entity });

    if (parsed.rows.length === 0) {
      await report({ status: 'failed', failure_reason: 'Il file non contiene righe utili.' });
      return;
    }

    // 2. Column mapping. Entities that opt into smart mode (products, services)
    //    send the full row data to Claude so it can detect splits like
    //    "Prezzo vendita / Non in vendita" → sellPrice + isForRetail. Others
    //    use the GDPR-bounded header-only flow (5 sample values per column).
    let mappingResult: MappingResult;
    if (config.smartModeEnabled) {
      try {
        mappingResult = await smartMapColumns(parsed.headers, parsed.rows, config);
        log('smart-mapped', {
          mappings: mappingResult.mappings.length,
          smartTransforms: mappingResult.mappings.filter((m) => m.smartTransform).length,
        });
      } catch (err) {
        log('smart mapping failed — falling back to simple mapper', { err: String(err) });
        mappingResult = await mapColumns(parsed.headers, parsed.rows.slice(0, 20), config);
        log('mapped (fallback)', { usedLLM: mappingResult.usedLLM, mappings: mappingResult.mappings.length });
      }
    } else {
      mappingResult = await mapColumns(parsed.headers, parsed.rows.slice(0, 20), config);
      log('mapped', { usedLLM: mappingResult.usedLLM, mappings: mappingResult.mappings.length });
    }

    if (!config.hasRequiredCoverage(mappingResult.mappings)) {
      log('no required-field coverage — routing to concierge');
      const handedOff = await report({
        status: 'needs_concierge',
        mapping_json: mappingResult,
        failure_reason: `${config.insufficientMappingReason} Il team Lume importerà il file manualmente entro 24 ore.`,
      });
      if (handedOff) await forwardToConcierge(supabase, jobId);
      return;
    }

    // 3. Build a 20-row preview using the same transform pipeline that commit will use
    const preview = parsed.rows.slice(0, PREVIEW_ROW_COUNT).map((r, i) => config.transformRow(r, mappingResult.mappings, i));
    const sourceSample = parsed.rows.slice(0, PREVIEW_ROW_COUNT);

    // Onboarding orchestrator reads `auto_commit_eligible` to decide which
    // children to commit without user review. Always set it — for the manual
    // per-entity flow it's harmless extra metadata.
    const eligibility = evaluateAutoCommitEligibility(mappingResult.mappings, config, mappingResult);

    await report({
      status: 'awaiting_review',
      total_rows: parsed.rows.length,
      mapping_json: mappingResult,
      auto_commit_eligible: eligibility.eligible,
      preview_json: {
        usedLLM: mappingResult.usedLLM,
        warnings: mappingResult.warnings,
        sample: preview,
        sourceSample,
        previewRowCount: preview.length,
      },
    });
    log('done — awaiting_review', { total: parsed.rows.length, previewOk: preview.filter((p) => p.ok).length, eligible: eligibility.eligible });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`[runProcessImport ${jobId.slice(0, 8)}] FAILED:`, msg);
    await report({ status: 'failed', failure_reason: msg });
  }
}
