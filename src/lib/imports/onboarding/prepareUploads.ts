import 'server-only';
import type { AdminClient } from '@/lib/supabase/admin';
import { stableId } from '../core/importRun';
import { isWorkbook, splitWorkbook } from '../core/splitWorkbook';

/**
 * Takes the onboarding's files from 'uploading' to 'queued'. Files that never
 * reached Storage are marked failed without stopping the others. A workbook with
 * several sheets is replaced by one job per sheet, so each sheet is recognised
 * and mapped on its own.
 *
 * Safe to run again after an interruption: only 'uploading' files are touched,
 * and the per-sheet jobs have fixed ids.
 */
export async function prepareUploads(supabase: AdminClient, onboardingId: string): Promise<void> {
  const { data: files, error } = await supabase
    .from('import_jobs')
    .select('id, salon_id, created_by, storage_path, source_filename')
    .eq('onboarding_id', onboardingId)
    .eq('status', 'uploading');
  if (error) throw new Error(`Lettura dei file caricati non riuscita: ${error.message}`);

  // The status condition keeps a file cancelled in the meantime as it is.
  const leaveUploading = (id: string, patch: { status: string; failure_reason?: string; source_sheet_name?: string }) =>
    supabase.from('import_jobs').update(patch).eq('id', id).eq('status', 'uploading');

  for (const file of files) {
    const segments = file.storage_path.split('/');
    const name = segments.pop()!;
    const { data: listing } = await supabase.storage.from('imports').list(segments.join('/'), { search: name });
    if (!listing?.some((f) => f.name === name)) {
      await leaveUploading(file.id, { status: 'failed', failure_reason: 'Upload non completato' });
      continue;
    }

    const sheetNames = isWorkbook(file.source_filename) ? await readSheetNames(supabase, file.storage_path) : [];
    if (sheetNames.length <= 1) {
      await leaveUploading(file.id, {
        status: 'queued',
        // The only sheet with data is not always the first one.
        ...(sheetNames.length === 1 ? { source_sheet_name: sheetNames[0] } : {}),
      });
      continue;
    }

    const { error: insertError } = await supabase.from('import_jobs').upsert(
      sheetNames.map((sheetName) => ({
        id: stableId(file.id, sheetName),
        salon_id: file.salon_id,
        created_by: file.created_by,
        source_filename: file.source_filename,
        source_size_bytes: null,
        storage_path: file.storage_path,
        status: 'queued',
        onboarding_id: onboardingId,
        source_sheet_name: sheetName,
      })),
      { onConflict: 'id', ignoreDuplicates: true },
    );
    if (insertError) throw new Error(`Suddivisione dei fogli non riuscita: ${insertError.message}`);
    await supabase.from('import_jobs').delete().eq('id', file.id);
  }
}

/** Names of the sheets that hold data. An unreadable workbook has none: the classifier reports it later. */
async function readSheetNames(supabase: AdminClient, path: string): Promise<string[]> {
  try {
    const { data: blob } = await supabase.storage.from('imports').download(path);
    return blob ? splitWorkbook(await blob.arrayBuffer()).map((s) => s.sheetName) : [];
  } catch (err) {
    console.warn('[prepareUploads] sheet listing failed', { path, err: String(err) });
    return [];
  }
}
