const stripNonDigits = (s: string) => s.replace(/[^0-9]/g, '');

/**
 * WhatsApp recipient ("393331234567") for an Italian mobile number, or null.
 * Italian mobiles start with 3 after the +39 prefix; a landline cannot receive
 * WhatsApp messages, so it is skipped and the reminder goes by email.
 */
export function italianMobileForWhatsApp(prefix: string | null, number: string | null): string | null {
  if (!number) return null;
  const p = stripNonDigits(prefix ?? '39').replace(/^00/, '');
  if (p !== '39') return null;
  let digits = stripNonDigits(number).replace(/^0039/, '');
  if (digits.startsWith('39') && digits.length >= 11) digits = digits.slice(2);
  if (!/^3\d{8,9}$/.test(digits)) return null;
  return `39${digits}`;
}
