/**
 * What to tell the salon when delete_operators() refuses a card because it has
 * appointments ahead. Null for any other error. The count is in the detail.
 */
export function operatorHasAppointmentsMessage(error: { message: string; details?: string | null }): string | null {
  if (!error.message.includes('operator_has_appointments')) return null;
  const count = Number(error.details);
  const appointments = count === 1
    ? 'Ha ancora 1 appuntamento in agenda'
    : count > 1 ? `Ha ancora ${count} appuntamenti in agenda` : 'Ha ancora appuntamenti in agenda';
  return `${appointments}: spostali a un altro operatore o annullali, poi riprova.`;
}
