import { createClient } from '@supabase/supabase-js';
import * as SecureStore from 'expo-secure-store';
import { AppState, Platform } from 'react-native';

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const supabasePublishableKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

if (!supabaseUrl || !supabasePublishableKey) {
  throw new Error(
    'Missing Supabase settings. Check that .env.local is in the top-level project folder ' +
      'and has both variables, then restart with: npx expo start --tunnel --clear'
  );
}

// The secure store accepts only small values (about 2 KB), and a login session can be larger.
// So the session is saved in pieces. 600 characters is at most 1,800 bytes, even for accented
// letters, so every piece stays under the limit.
const CHUNK_SIZE = 600;

function splitIntoPieces(value: string): string[] {
  const pieces: string[] = [];
  let start = 0;
  while (start < value.length) {
    let end = Math.min(start + CHUNK_SIZE, value.length);
    const lastUnit = value.charCodeAt(end - 1);
    // Never cut an emoji in half.
    if (end < value.length && lastUnit >= 0xd800 && lastUnit <= 0xdbff) end -= 1;
    pieces.push(value.slice(start, end));
    start = end;
  }
  return pieces.length > 0 ? pieces : [''];
}

/**
 * Stores the login session in the phone's secure store.
 * On Android this is backed by the system Keystore, and on iPhone by the Keychain,
 * so the saved login is encrypted by the operating system.
 */
class SecureSessionStore {
  private countKey(key: string) {
    return `${key}.count`;
  }

  private pieceKey(key: string, index: number) {
    return `${key}.${index}`;
  }

  async getItem(key: string): Promise<string | null> {
    const countText = await SecureStore.getItemAsync(this.countKey(key));
    if (!countText) return null;
    const count = Number(countText);
    if (!Number.isInteger(count) || count < 1) return null;

    // Read pieces in parallel; Promise.all preserves index order in its result array.
    const parts = await Promise.all(
      Array.from({ length: count }, (_, i) =>
        SecureStore.getItemAsync(this.pieceKey(key, i))
      )
    );

    if (parts.some((part) => part === null)) return null;
    return parts.join('');
  }

  async setItem(key: string, value: string): Promise<void> {
    await this.removeItem(key);
    const pieces = splitIntoPieces(value);
    for (let i = 0; i < pieces.length; i++) {
      await SecureStore.setItemAsync(this.pieceKey(key, i), pieces[i]);
    }
    // Saved last, so a half-saved session is never read back.
    await SecureStore.setItemAsync(this.countKey(key), String(pieces.length));
  }

  async removeItem(key: string): Promise<void> {
    const countText = await SecureStore.getItemAsync(this.countKey(key));
    const count = Number(countText ?? 0);
    // Removed first, so a half-removed session reads as signed out.
    await SecureStore.deleteItemAsync(this.countKey(key));
    for (let i = 0; i < count; i++) {
      await SecureStore.deleteItemAsync(this.pieceKey(key, i));
    }
  }
}

export const sessionStore = new SecureSessionStore();

export const supabase = createClient(supabaseUrl, supabasePublishableKey, {
  auth: {
    // Secure storage is for the phone app. The web preview uses the library default.
    storage: Platform.OS === 'web' ? undefined : sessionStore,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});

// Refresh the login only while the app is on screen.
if (Platform.OS !== 'web') {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') {
      supabase.auth.startAutoRefresh();
    } else {
      supabase.auth.stopAutoRefresh();
    }
  });
}