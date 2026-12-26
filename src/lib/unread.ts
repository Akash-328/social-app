import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';

import { subscribeToConversationList } from './messaging';
import { supabase } from './supabase';

/** Number of unread messages per chat, keyed by conversation id. */
export function useUnreadCounts(myIdentityId: string | undefined) {
  const [counts, setCounts] = useState<Record<string, number>>({});
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('get_unread_counts');
    if (error) return;
    const rows = (data ?? []) as { conversation_id: string; unread: number }[];
    setCounts(Object.fromEntries(rows.map((row) => [row.conversation_id, row.unread])));
  }, []);

  // Reload when coming back from a chat.
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  useEffect(() => {
    if (!myIdentityId) return;
    // A burst of changes becomes one request.
    const schedule = () => {
      clearTimeout(timer.current);
      timer.current = setTimeout(load, 400);
    };
    const unsubscribeMessages = subscribeToConversationList(schedule);
    const channel = supabase
      .channel(`unread:${Date.now()}:${Math.random()}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'conversation_participants',
          filter: `identity_id=eq.${myIdentityId}`,
        },
        schedule
      )
      .subscribe();

    return () => {
      clearTimeout(timer.current);
      unsubscribeMessages();
      void supabase.removeChannel(channel);
    };
  }, [myIdentityId, load]);

  return counts;
}
