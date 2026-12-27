import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { supabase } from './supabase';

export type MessageStatus = 'pending' | 'failed' | 'sent' | 'delivered' | 'read';

const channelName = (base: string) => `${base}:${Date.now()}:${Math.random()}`;

/** Tells senders their messages reached this phone. Runs while the app is open. */
export function useDeliveryReceipts() {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Several messages arriving together become one database call.
    const schedule = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (AppState.currentState === 'active') void supabase.rpc('mark_messages_delivered').then();
      }, 800);
    };

    schedule();
    const appState = AppState.addEventListener('change', schedule);
    const channel = supabase
      .channel(channelName('delivery'))
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, schedule)
      .subscribe();

    return () => {
      clearTimeout(timer);
      appState.remove();
      void supabase.removeChannel(channel);
    };
  }, []);
}

/** Marks a chat as read while it is on screen. */
export function useMarkRead(conversationId: string | undefined, latestIncomingId: string | undefined) {
  useFocusEffect(
    useCallback(() => {
      if (!conversationId || !latestIncomingId) return;
      const mark = () => {
        if (AppState.currentState !== 'active') return;
        void supabase.rpc('mark_conversation_read', { p_conversation_id: conversationId }).then();
      };
      mark();
      const appState = AppState.addEventListener('change', mark);
      return () => appState.remove();
    }, [conversationId, latestIncomingId])
  );
}

type Receipts = { deliveredAt: number; readAt: number };

/** How far EVERY other person in the chat has received and read. */
export function useReceipts(conversationId: string | undefined, myIdentityId: string | undefined) {
  const [receipts, setReceipts] = useState<Receipts>({ deliveredAt: 0, readAt: 0 });

  useEffect(() => {
    setReceipts({ deliveredAt: 0, readAt: 0 });
    if (!conversationId || !myIdentityId) return;
    let active = true;

    const load = async () => {
      const { data } = await supabase
        .from('conversation_participants')
        .select('identity_id, last_delivered_at, last_read_at')
        .eq('conversation_id', conversationId);
      if (!active || !data) return;
      const others = data.filter((row) => row.identity_id !== myIdentityId);
      const earliest = (times: (string | null)[]) =>
        times.length ? Math.min(...times.map((t) => (t ? Date.parse(t) : 0))) : 0;
      const deliveredAt = earliest(others.map((row) => row.last_delivered_at));
      const readAt = earliest(others.map((row) => row.last_read_at));
      // Keep the same object when nothing changed, so the chat is not redrawn.
      setReceipts((old) =>
        old.deliveredAt === deliveredAt && old.readAt === readAt ? old : { deliveredAt, readAt }
      );
    };

    void load();
    const channel = supabase
      .channel(channelName(`receipts:${conversationId}`))
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'conversation_participants',
          filter: `conversation_id=eq.${conversationId}`,
        },
        () => void load()
      )
      .subscribe();

    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, [conversationId, myIdentityId]);

  return receipts;
}

export function statusFor(createdAt: string, receipts: Receipts): MessageStatus {
  const sent = Date.parse(createdAt);
  if (sent <= receipts.readAt) return 'read';
  if (sent <= receipts.deliveredAt) return 'delivered';
  return 'sent';
}
