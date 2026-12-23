import 'server-only';
import Papa from 'papaparse';
import * as XLSX from 'xlsx';

export interface ParsedFile {
  headers: string[];
  rows: Record<string, string>[];
}

/**
 * Parses a CSV or XLSX (or XLS) buffer into a uniform shape: array of headers
 * plus array of row objects keyed by those headers. All values are coerced to
 * strings so downstream transforms have a single type to handle.
 *
 * For workbooks, pass `sheetName` to read a specific sheet: the onboarding
 * bulk-import flow splits multi-sheet workbooks into one import_jobs row per
 * sheet. Without a name the first sheet is read; an unknown name throws, so a
 * wrong sheet is never imported in its place.
 */
export function parseFile(buffer: ArrayBuffer, filename: string, sheetName?: string | null): ParsedFile {
  const ext = filename.toLowerCase().split('.').pop();

  if (ext === 'csv' || ext === 'tsv' || ext === 'txt') {
    return parseCsv(buffer);
  }

  if (ext === 'xlsx' || ext === 'xls') {
    return parseXlsx(buffer, sheetName);
  }

  throw new Error(`Estensione file non supportata: ${ext ?? '(sconosciuta)'}`);
}

function parseCsv(buffer: ArrayBuffer): ParsedFile {
  const text = decodeText(buffer);
  // A header without any delimiter means one column: there is nothing to detect,
  // and a comma inside a value ("Taglio, piega") must not split it.
  const headerLine = text.trimStart().split(/\r\n|\r|\n/, 1)[0];
  const singleColumn = !/[,;\t|]/.test(headerLine);
  const result = Papa.parse<Record<string, string>>(text, {
    header: true,
    skipEmptyLines: 'greedy',
    dynamicTyping: false,
    transformHeader: (h) => h.trim(),
    ...(singleColumn ? { delimiter: NO_DELIMITER } : {}),
  });
  const fatal = result.errors.find((e) => e.type === 'Quotes');
  if (fatal) throw new Error(`CSV non valido: ${fatal.message}`);
  const headers = (result.meta.fields ?? []).filter((h) => h && h.length > 0);
  const rows = (result.data ?? []).map((r) => stringifyRow(r));
  return { headers, rows };
}

/** Unit separator: a character that no exported list contains. */
const NO_DELIMITER = '\u001F';

/**
 * Decodes a text export. Windows programs save CSVs as Windows-1252, where an
 * accented letter is a single byte that is not valid UTF-8. Such a file yields
 * replacement characters and no accented letters; a UTF-8 file with one broken
 * byte still yields its accents, and stays UTF-8.
 */
function decodeText(buffer: ArrayBuffer): string {
  const utf8 = new TextDecoder('utf-8').decode(buffer);
  const broken = utf8.match(/\uFFFD/g)?.length ?? 0;
  if (broken === 0) return utf8;
  const accented = utf8.match(/[^\x00-\x7F\uFFFD]/g)?.length ?? 0;
  return broken > accented ? new TextDecoder('windows-1252').decode(buffer) : utf8;
}

/** Reads a workbook keeping each cell's number format, which tells dates from numbers. */
export function readWorkbook(buffer: ArrayBuffer): XLSX.WorkBook {
  return XLSX.read(buffer, { type: 'array', cellDates: false, cellNF: true });
}

function parseXlsx(buffer: ArrayBuffer, sheetName?: string | null): ParsedFile {
  const wb = readWorkbook(buffer);
  const target = sheetName || wb.SheetNames[0];
  if (!target) throw new Error('Foglio Excel vuoto');
  if (!wb.Sheets[target]) throw new Error(`Foglio "${target}" non trovato nel file Excel`);
  return parseSheet(wb, target);
}

/**
 * Parses one sheet of a workbook from `readWorkbook` into the same `ParsedFile`
 * shape that CSV produces. Used by `parseXlsx` and by `splitWorkbook`.
 *
 * Numeric cells are written from their stored value, never from the text Excel
 * displays: that text depends on the cell's format (5 April 1990 as "4/5/90",
 * a phone number as "3.93331E+11", 1200 as "1,200").
 */
export function parseSheet(wb: XLSX.WorkBook, sheetName: string): ParsedFile {
  const date1904 = Boolean(wb.Workbook?.WBProps?.date1904);
  const sheet: XLSX.WorkSheet = {};
  for (const [address, cell] of Object.entries(wb.Sheets[sheetName])) {
    const isNumber = !address.startsWith('!') && cell.t === 'n' && typeof cell.v === 'number';
    sheet[address] = isNumber ? { t: 's', v: numericCellText(cell, date1904) } : cell;
  }
  const json = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
    defval: '',
    raw: true,
    blankrows: false,
  });
  if (json.length === 0) return { headers: [], rows: [] };
  const headers = Object.keys(json[0]).map((h) => h.trim()).filter(Boolean);
  const rows = json.map((r) => stringifyRow(r));
  return { headers, rows };
}

/**
 * Text for a numeric cell, in the notation the transforms read without guessing:
 * dates as gg/mm/aaaa, times as h:mm, other numbers with a comma as the decimal
 * separator and no thousands separator.
 */
function numericCellText(cell: XLSX.CellObject, date1904: boolean): string {
  const value = cell.v as number;
  const format = typeof cell.z === 'string' ? cell.z : 'General';

  if (XLSX.SSF.is_date(format)) {
    // Only the first section counts, without colours, locales and quoted text.
    // [h] and [mm] are elapsed time, so those brackets stay.
    const tokens = format.split(';')[0].replace(/"[^"]*"|\\.|\[(?!h+\]|m+\]|s+\])[^\]]*\]/gi, '');
    const isTime = /[hs]/i.test(tokens) && !/[dy]/i.test(tokens);
    if (isTime) {
      const minutes = Math.round(value * 24 * 60);
      return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`;
    }
    // Reads year, month and day straight from the serial number: no Date, so no time zone.
    const date = XLSX.SSF.parse_date_code(value, { date1904 });
    if (date) {
      const pad = (n: number) => String(n).padStart(2, '0');
      const day = `${pad(date.d)}/${pad(date.m)}/${date.y}`;
      return date.H || date.M ? `${day} ${pad(date.H)}:${pad(date.M)}` : day;
    }
  }

  // A format of zeros only ("0000000000") pads codes and phone numbers with leading zeros.
  if (/^0{2,}$/.test(format) && Number.isInteger(value)) return String(value).padStart(format.length, '0');

  // Excel keeps 15 significant digits; the rest is floating-point noise.
  return String(Number(value.toPrecision(15))).replace('.', ',');
}

function stringifyRow(r: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(r)) {
    const key = k.trim();
    if (!key) continue;
    if (v == null) out[key] = '';
    else if (typeof v === 'string') out[key] = v;
    else out[key] = String(v);
  }
  return out;
}
