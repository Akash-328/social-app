import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';

import { fetchIncomingRequests } from './friends';
import { supabase } from './supabase';

/** Calls onChange whenever one of my friend requests or friendships changes. */
export function useFriendshipChanges(onChange: () => void) {
  const latest = useRef(onChange);
  useEffect(() => {
    latest.current = onChange;
  });

  useEffect(() => {
    // A unique name lets several screens listen at the same time.
    const channel = supabase
      .channel(`friendships:${Date.now()}-${Math.random()}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'friendships' }, () =>
        latest.current()
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, []);
}

/** How many friend requests are waiting for my answer. */
export function useIncomingRequestCount() {
  const [count, setCount] = useState(0);

  const refresh = useCallback(async () => {
    try {
      setCount((await fetchIncomingRequests()).length);
    } catch {
      // Keep the last number if the network drops.
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh])
  );
  useFriendshipChanges(refresh);

  return count;
}
