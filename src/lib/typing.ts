import type { RealtimeChannel } from '@supabase/supabase-js';
import { useEffect, useRef, useState } from 'react';

import { supabase } from './supabase';

const SEND_EVERY_MS = 2_000;
const FORGET_AFTER_MS = 4_000;

type Signal = { from: string; name: string; typing: boolean };

/**
 * Sends "I am typing" while the draft changes, and returns the text to show
 * when others are typing. Nothing is saved in the database.
 */
export function useTyping({
  conversationId,
  myIdentityId,
  myName,
  draft,
  isGroup,
  enabled,
}: {
  conversationId: string | undefined;
  myIdentityId: string | undefined;
  myName: string;
  draft: string;
  isGroup: boolean;
  enabled: boolean;
}) {
  const [typers, setTypers] = useState<Record<string, string>>({});
  const channelRef = useRef<RealtimeChannel | null>(null);
  const lastSent = useRef(0);

  useEffect(() => {
    if (!conversationId || !myIdentityId) return;
    const timers = new Map<string, ReturnType<typeof setTimeout>>();

    const forget = (from: string) => {
      clearTimeout(timers.get(from));
      timers.delete(from);
      setTypers((current) => {
        if (!(from in current)) return current;
        const { [from]: _, ...rest } = current;
        return rest;
      });
    };

    // Private: the database only lets members of this chat send or listen.
    const channel = supabase
      .channel(`typing:${conversationId}`, { config: { private: true } })
      .on('broadcast', { event: 'typing' }, ({ payload }) => {
        const { from, name, typing } = payload as Signal;
        if (from === myIdentityId) return;
        if (!typing) return forget(from);
        clearTimeout(timers.get(from));
        timers.set(from, setTimeout(() => forget(from), FORGET_AFTER_MS));
        setTypers((current) => (current[from] === name ? current : { ...current, [from]: name }));
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') channelRef.current = channel;
      });

    return () => {
      timers.forEach(clearTimeout);
      channelRef.current = null;
      lastSent.current = 0;
      setTypers({});
      void supabase.removeChannel(channel);
    };
  }, [conversationId, myIdentityId]);

  useEffect(() => {
    const channel = channelRef.current;
    if (!channel || !myIdentityId || !enabled) return;
    const typing = draft.trim().length > 0;
    const now = Date.now();
    if (typing ? now - lastSent.current < SEND_EVERY_MS : lastSent.current === 0) return;
    lastSent.current = typing ? now : 0;
    void channel.send({
      type: 'broadcast',
      event: 'typing',
      payload: { from: myIdentityId, name: myName, typing } satisfies Signal,
    });
  }, [draft, enabled, myIdentityId, myName]);

  const names = Object.values(typers);
  if (names.length === 0) return null;
  if (!isGroup) return 'typing…';
  return names.length === 1 ? `${names[0]} is typing…` : `${names.length} people are typing…`;
}
