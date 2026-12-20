import 'react-native-url-polyfill/auto';
import { AppState, Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { createClient } from '@supabase/supabase-js';

/**
 * On Android the emulator usually reaches the Mac at 10.0.2.2. When that
 * alias doesn't work, forward the ports instead (`adb reverse tcp:54431
 * tcp:54431`, same for 3100) and set EXPO_PUBLIC_ANDROID_HOST=127.0.0.1.
 */
const ANDROID_HOST = process.env.EXPO_PUBLIC_ANDROID_HOST || '10.0.2.2';
function hostUrl(url: string | undefined): string {
  if (!url) throw new Error('Missing EXPO_PUBLIC_* URL: copy mobile/.env.example to mobile/.env.local');
  return Platform.OS === 'android' ? url.replace('127.0.0.1', ANDROID_HOST).replace('localhost', ANDROID_HOST) : url;
}

export const SUPABASE_URL = hostUrl(process.env.EXPO_PUBLIC_SUPABASE_URL);
export const API_URL = hostUrl(process.env.EXPO_PUBLIC_API_URL);

/**
 * Photo URLs come from the database as stored. Uploads made against the local
 * stack are saved as http://127.0.0.1:54431/storage/…, which a phone or the
 * Android emulator can't reach; point them at the same host the app uses for
 * Supabase. Production URLs (https://…supabase.co) pass through unchanged.
 */
const LOCAL_ORIGIN = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?(?=\/storage\/)/;
export function mediaUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  return LOCAL_ORIGIN.test(url) ? url.replace(LOCAL_ORIGIN, SUPABASE_URL.replace(/\/$/, '')) : url;
}

/**
 * Session storage in the OS keychain/keystore. SecureStore values should stay
 * under 2 KB and a Supabase session is often larger, so values are split into
 * numbered chunks with a count under the base key.
 */
const CHUNK = 1800;
const keyOf = (k: string) => k.replace(/[^A-Za-z0-9._-]/g, '_');
const secureStorage = {
  async getItem(key: string) {
    const count = Number(await SecureStore.getItemAsync(keyOf(key)));
    if (!count) return null;
    const parts = await Promise.all(Array.from({ length: count }, (_, i) => SecureStore.getItemAsync(`${keyOf(key)}.${i}`)));
    return parts.some((p) => p === null) ? null : parts.join('');
  },
  async setItem(key: string, value: string) {
    await secureStorage.removeItem(key);
    const parts = value.match(new RegExp(`[\\s\\S]{1,${CHUNK}}`, 'g')) ?? [''];
    await Promise.all(parts.map((p, i) => SecureStore.setItemAsync(`${keyOf(key)}.${i}`, p)));
    await SecureStore.setItemAsync(keyOf(key), String(parts.length));
  },
  async removeItem(key: string) {
    const count = Number(await SecureStore.getItemAsync(keyOf(key)));
    await Promise.all(Array.from({ length: count || 0 }, (_, i) => SecureStore.deleteItemAsync(`${keyOf(key)}.${i}`)));
    await SecureStore.deleteItemAsync(keyOf(key));
  },
};

export const supabase = createClient(SUPABASE_URL, process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '', {
  auth: {
    // SecureStore has no web build; the web target is only a design preview, so it keeps the session in localStorage.
    storage: Platform.OS === 'web' ? undefined : secureStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});

// Refresh tokens only while the app is in the foreground.
AppState.addEventListener('change', (state) => {
  if (state === 'active') supabase.auth.startAutoRefresh();
  else supabase.auth.stopAutoRefresh();
});
