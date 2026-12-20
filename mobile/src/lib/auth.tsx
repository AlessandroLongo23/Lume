import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './supabase';
import { ApiError, claimInvite } from './api';

type AuthState = {
  session: Session | null;
  /** True until the stored session has been read at launch. */
  loading: boolean;
};

const AuthContext = createContext<AuthState>({ session: null, loading: true });

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ session: null, loading: true });

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setState({ session: data.session, loading: false }));
    const { data } = supabase.auth.onAuthStateChange((_event, session) => setState({ session, loading: false }));
    return () => data.subscription.unsubscribe();
  }, []);

  const value = useMemo(() => state, [state]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);

/** Reads the invite token out of a scanned QR or an opened link (…/app/attiva?t=… or lume://attiva?t=…). */
export function tokenFromScan(data: string): string | null {
  const match = data.match(/[?&]t=([A-Za-z0-9_-]{20,64})/);
  if (match) return match[1];
  return /^[A-Za-z0-9_-]{20,64}$/.test(data.trim()) ? data.trim() : null;
}

/** First access: trade the salon's single-use code for a session. No email, no password. */
export async function signInWithInvite(token: string): Promise<void> {
  const { token_hash } = await claimInvite(token);
  const { error } = await supabase.auth.verifyOtp({ token_hash, type: 'email' });
  if (error) throw new ApiError('Non è stato possibile entrare. Chiedi al salone un nuovo codice.', 401);
}

/** "333 123 4567" with prefix "+39" → "+393331234567". */
export const e164 = (prefix: string, number: string) => `${prefix}${number.replace(/\D/g, '')}`;

/**
 * Returning on a new phone: a 6-digit code on WhatsApp (or SMS). Only numbers
 * already invited by a salon can sign in this way, so no account is created.
 */
export async function sendPhoneCode(phone: string, channel: 'whatsapp' | 'sms'): Promise<void> {
  const { error } = await supabase.auth.signInWithOtp({ phone, options: { channel, shouldCreateUser: false } });
  if (!error) return;
  if (error.code === 'otp_disabled' || /signups not allowed/i.test(error.message)) {
    throw new ApiError(
      "Questo numero non è ancora collegato a un salone. Alla prossima visita chiedi il codice per l'app.",
      404,
      'unknown_number',
    );
  }
  if (error.status === 429) throw new ApiError('Hai chiesto troppi codici. Aspetta un minuto e riprova.', 429);
  throw new ApiError('Non siamo riusciti a inviare il codice. Riprova.', error.status ?? 500);
}

export async function verifyPhoneCode(phone: string, code: string): Promise<void> {
  const { error } = await supabase.auth.verifyOtp({ phone, token: code, type: 'sms' });
  if (error) throw new ApiError('Codice errato o scaduto. Controlla e riprova.', 401);
}

export const signOut = () => supabase.auth.signOut();
