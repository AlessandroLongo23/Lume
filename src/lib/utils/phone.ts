import { prefixes } from '@/lib/const/prefixes';

const DEFAULT_PREFIX = '+39';

function stripNonDigits(input: string): string {
  return input.replace(/[^0-9]/g, '');
}

export function toE164(prefix: string | null | undefined, number: string | null | undefined): string | null {
  if (!prefix || !number) return null;
  const digits = stripNonDigits(number);
  const prefixDigits = stripNonDigits(prefix);
  if (!digits || !prefixDigits) return null;
  return `+${prefixDigits}${digits}`;
}

export function normalizeLoginPhone(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('+')) {
    const digits = stripNonDigits(trimmed);
    return digits ? `+${digits}` : null;
  }
  const digits = stripNonDigits(trimmed);
  if (!digits) return null;
  return `${DEFAULT_PREFIX}${digits}`;
}

export function isEmailLike(value: string): boolean {
  return value.includes('@');
}

/** Digits of a number as people write it: "333 123 4567" → "3331234567". */
export function phoneDigits(number: string): string {
  return stripNonDigits(number);
}

/** How many digits a national number has, read from the prefix's placeholder. */
function nationalLength(code: string): number {
  return stripNonDigits(prefixes.find((p) => p.code === code)?.placeholder ?? '000 000 0000').length;
}

/** A national number grouped the way its country writes it: "3331234567" → "333 123 4567". */
export function formatNationalNumber(code: string, number: string): string {
  const digits = stripNonDigits(number);
  const groups = digits.match(prefixes.find((p) => p.code === code)?.format ?? /$^/);
  return groups ? groups.slice(1).filter(Boolean).join(' ') : digits;
}

/** "+39 333 123 4567" from the saved prefix and digits; null when either is missing. */
export function formatPhone(prefix: string | null | undefined, number: string | null | undefined): string | null {
  if (!prefix || !number) return null;
  return `${prefix} ${formatNationalNumber(prefix, number)}`;
}

/**
 * Reads what was typed, pasted or autofilled in a phone field. A number with
 * its international prefix ("+39 333…", "0039 333…") selects that prefix and
 * keeps the rest. Without a sign, the prefix is dropped only when the whole
 * number arrived at once and is too long to be a national one: Italian mobiles
 * can start with 39 too, so digits typed one by one are never reinterpreted.
 */
export function readPhoneInput(
  raw: string,
  code: string,
  previousNumber: string,
): { code: string; number: string } {
  const text = raw.trim();
  const digits = stripNonDigits(text);
  const international = text.startsWith('+') ? digits : digits.startsWith('00') ? digits.slice(2) : null;

  if (international !== null) {
    const match = prefixes
      .filter((p) => international.startsWith(stripNonDigits(p.code)))
      .sort((a, b) => b.code.length - a.code.length)[0];
    if (match) {
      const rest = international.slice(stripNonDigits(match.code).length);
      return { code: match.code, number: formatNationalNumber(match.code, rest) };
    }
  }

  const own = stripNonDigits(code);
  const arrivedAtOnce = digits.length > stripNonDigits(previousNumber).length + 1;
  if (arrivedAtOnce && digits.length > nationalLength(code) && digits.startsWith(own)) {
    return { code, number: formatNationalNumber(code, digits.slice(own.length)) };
  }
  return { code, number: formatNationalNumber(code, digits) };
}
