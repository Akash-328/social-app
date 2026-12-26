import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { supabase } from './supabase';

const HEARTBEAT_MS = 20_000;
const REFRESH_MS = 10_000;
const ONLINE_WITHIN_SECONDS = 45;

/** Records "I am here" while the app is open on screen. */
export function usePresenceHeartbeat() {
  useEffect(() => {
    const beat = () => {
      if (AppState.currentState === 'active') void supabase.rpc('touch_presence').then();
    };
    beat();
    const timer = setInterval(beat, HEARTBEAT_MS);
    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') beat();
      // Leaving the app shows as offline straight away.
      else if (state === 'background') void supabase.rpc('go_offline').then();
    });
    return () => {
      clearInterval(timer);
      appState.remove();
    };
  }, []);
}

function describe(lastSeen: string, secondsAgo: number): string {
  if (secondsAgo <= ONLINE_WITHIN_SECONDS) return 'online';
  const date = new Date(lastSeen);
  const time = date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return `last seen ${time}`;
  if (date.toDateString() === yesterday.toDateString()) return `last seen yesterday ${time}`;
  return `last seen ${date.toLocaleDateString([], { day: 'numeric', month: 'short' })}`;
}

/** "online" or "last seen ..." for the other person in an open one-to-one chat. */
export function usePeerPresence(conversationId: string | undefined) {
  const [label, setLabel] = useState<string | null>(null);

  useEffect(() => setLabel(null), [conversationId]);

  useFocusEffect(
    useCallback(() => {
      if (!conversationId) return;
      let active = true;
      const load = async () => {
        if (AppState.currentState !== 'active') return;
        const { data, error } = await supabase.rpc('get_peer_presence', {
          p_conversation_id: conversationId,
        });
        if (!active || error) return;
        const row = Array.isArray(data) ? data[0] : null;
        setLabel(row ? describe(row.last_seen_at, row.seconds_ago) : null);
      };
      void load();
      const timer = setInterval(load, REFRESH_MS);
      const appState = AppState.addEventListener('change', load);
      return () => {
        active = false;
        clearInterval(timer);
        appState.remove();
      };
    }, [conversationId])
  );

  return label;
}
