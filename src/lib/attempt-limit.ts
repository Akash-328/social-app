import * as SecureStore from 'expo-secure-store';
import { useCallback, useEffect, useState } from 'react';

const MAX_ATTEMPTS = 3;
const LOCK_MS = 5 * 60 * 1000;

type Saved = { count: number; last: number; until: number };

async function read(key: string): Promise<Saved> {
  try {
    const raw = await SecureStore.getItemAsync(key);
    if (raw) return JSON.parse(raw) as Saved;
  } catch {
    // Storage is only a convenience here. Supabase still enforces its own limits.
  }
  return { count: 0, last: 0, until: 0 };
}

/** After 3 attempts, locks for 5 minutes. The timer survives closing the app. */
export function useAttemptLimit(key: string) {
  const [until, setUntil] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(0);

  useEffect(() => {
    read(key).then((saved) => setUntil(saved.until));
  }, [key]);

  useEffect(() => {
    const tick = () => {
      const left = Math.max(0, Math.ceil((until - Date.now()) / 1000));
      setSecondsLeft(left);
      return left;
    };
    if (!tick()) return;
    const timer = setInterval(() => {
      if (!tick()) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [until]);

  const recordAttempt = useCallback(async () => {
    const saved = await read(key);
    const now = Date.now();
    const count = (now - saved.last > LOCK_MS ? 0 : saved.count) + 1;
    const locked = count >= MAX_ATTEMPTS;
    const next = { count: locked ? 0 : count, last: now, until: locked ? now + LOCK_MS : 0 };
    setUntil(next.until);
    try {
      await SecureStore.setItemAsync(key, JSON.stringify(next));
    } catch {
      // See above.
    }
  }, [key]);

  return { secondsLeft, recordAttempt };
}

export function formatWait(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
