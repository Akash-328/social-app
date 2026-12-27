import AsyncStorage from '@react-native-async-storage/async-storage';

const PREFIX = 'cache:';

/** Small on-phone copies of data, so screens can show something at once. */
export async function readCache<T>(key: string): Promise<T | null> {
  try {
    const text = await AsyncStorage.getItem(PREFIX + key);
    return text ? (JSON.parse(text) as T) : null;
  } catch {
    return null;
  }
}

export function writeCache(key: string, value: unknown): void {
  void AsyncStorage.setItem(PREFIX + key, JSON.stringify(value)).catch(() => {});
}

/** Used on sign-out so the next person never sees the previous one's chats. */
export async function clearCache(): Promise<void> {
  try {
    const keys = await AsyncStorage.getAllKeys();
    await AsyncStorage.multiRemove(keys.filter((key) => key.startsWith(PREFIX)));
  } catch {
    // Nothing useful to do; the keys are per user anyway.
  }
}
