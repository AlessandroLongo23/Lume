/** Every email to clients and staff leaves from this address; its domain is verified in Resend. */
const FROM_ADDRESS = 'noreply@lumeapp.it';

export const LUME_SENDER = `Lume <${FROM_ADDRESS}>`;

/** "Nome salone <noreply@lumeapp.it>", without the characters that would break the header. */
export function salonSender(salonName: string): string {
  const name = salonName.replace(/[<>()[\]\\,;:@"\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
  return name ? `${name} <${FROM_ADDRESS}>` : LUME_SENDER;
}
