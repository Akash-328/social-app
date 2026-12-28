import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import * as SQLite from 'expo-sqlite';
import { Platform } from 'react-native';

import { clearPhotos } from './media';

/**
 * Copies of chats and unsent messages, kept in an encrypted database on the phone.
 * The key lives in the phone's secure storage. (Expo Go and web do not encrypt.)
 */
const PREFIX = 'cache:';
const DB_NAME = 'local.db';
const KEY_NAME = 'local-db-key';

async function encryptionKey() {
  let key = await SecureStore.getItemAsync(KEY_NAME);
  if (!key) {
    key = Array.from(Crypto.getRandomBytes(32), (b) => b.toString(16).padStart(2, '0')).join('');
    await SecureStore.setItemAsync(KEY_NAME, key);
  }
  return key;
}

async function connect(key: string) {
  const db = await SQLite.openDatabaseAsync(DB_NAME);
  try {
    await db.execAsync(`PRAGMA key = "x'${key}'"`);
    await db.execAsync('CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
    return db;
  } catch (error) {
    await db.closeAsync();
    throw error;
  }
}

/** Moves what older versions saved without encryption, including unsent messages. */
async function moveOldData(db: SQLite.SQLiteDatabase) {
  const keys = (await AsyncStorage.getAllKeys()).filter((key) => key.startsWith(PREFIX));
  for (const key of keys) {
    const value = await AsyncStorage.getItem(key);
    if (value) {
      await db.runAsync('INSERT OR IGNORE INTO kv VALUES (?, ?)', key.slice(PREFIX.length), value);
    }
    await AsyncStorage.removeItem(key);
  }
}

let opening: Promise<SQLite.SQLiteDatabase> | null = null;

function database() {
  opening ??= (async () => {
    const key = await encryptionKey();
    let db: SQLite.SQLiteDatabase;
    try {
      db = await connect(key);
    } catch {
      // Unreadable (for example restored without its key): it is only a copy, so start again.
      await SQLite.deleteDatabaseAsync(DB_NAME);
      db = await connect(key);
    }
    await moveOldData(db);
    return db;
  })().catch((error) => {
    opening = null;
    throw error;
  });
  return opening;
}

const web = Platform.OS === 'web';

export async function readCache<T>(key: string): Promise<T | null> {
  try {
    const text = web
      ? await AsyncStorage.getItem(PREFIX + key)
      : (await (await database()).getFirstAsync<{ value: string }>('SELECT value FROM kv WHERE key = ?', key))?.value;
    return text ? (JSON.parse(text) as T) : null;
  } catch {
    return null;
  }
}

export function writeCache(key: string, value: unknown): void {
  const text = JSON.stringify(value);
  const save = web
    ? AsyncStorage.setItem(PREFIX + key, text)
    : database().then((db) => db.runAsync('INSERT OR REPLACE INTO kv VALUES (?, ?)', key, text));
  void save.catch((error) => console.warn('Could not save on this phone:', error));
}

/** Used on sign-out so the next person never sees the previous one's chats. */
export async function clearCache(): Promise<void> {
  if (Platform.OS !== 'web') clearPhotos();
  try {
    if (!web) await (await database()).runAsync('DELETE FROM kv');
    const keys = await AsyncStorage.getAllKeys();
    await AsyncStorage.multiRemove(keys.filter((key) => key.startsWith(PREFIX)));
  } catch (error) {
    console.warn('Could not clear saved chats:', error);
  }
}
