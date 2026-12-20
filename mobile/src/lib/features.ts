/**
 * Switches for parts of the app that are built but not in use yet.
 *
 * phoneLogin: signing in again with the phone number and a WhatsApp code
 * (screens (auth)/telefono and (auth)/codice). It needs Twilio, which costs
 * per code, so while Lume has one salon it stays off: a client who changes
 * phone or signs out asks the salon for a new code (QR at the desk or the
 * WhatsApp link from the client page). Turn on with EXPO_PUBLIC_PHONE_LOGIN=1.
 */
export const features = {
  phoneLogin: process.env.EXPO_PUBLIC_PHONE_LOGIN === '1',
} as const;
