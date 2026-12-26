import { useCallback, useEffect, useMemo, useState } from 'react';

import { supabase } from './supabase';

export const QUICK_REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🙏'];
export const MORE_REACTIONS = [
  '😀', '😁', '🤣', '😊', '😍', '🥰', '😘', '😎', '🤩', '🥳',
  '😉', '🙂', '🙃', '😅', '😇', '🤔', '🤨', '😐', '🙄', '😏',
  '😴', '🤯', '😳', '🥺', '😭', '😤', '😠', '😡', '🤬', '😱',
  '🤗', '🤭', '🤫', '🫡', '💀', '👀', '👎', '👌', '✌️', '🤝',
  '👏', '🙌', '💪', '🫶', '💔', '💯', '🔥', '✨', '🎉', '✅',
  '❌', '⭐', '🌹', '🎂', '☕', '🍕', '🏆', '🚀', '🤡', '🫠',
];

type Row = { message_id: string; identity_id: string; emoji: string | null };

/** Live reactions for one chat. */
export function useReactions(conversationId: string | undefined, myIdentityId: string | undefined) {
  const [rows, setRows] = useState<Record<string, Row>>({});
  const keyOf = (row: Row) => `${row.message_id}:${row.identity_id}`;

  useEffect(() => {
    setRows({});
    if (!conversationId) return;
    let active = true;

    const channel = supabase
      .channel(`reactions:${conversationId}:${Date.now()}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'message_reactions',
          filter: `conversation_id=eq.${conversationId}`,
        },
        (payload) => {
          const row = payload.new as Row;
          if (row?.message_id) setRows((current) => ({ ...current, [keyOf(row)]: row }));
        }
      )
      .subscribe();

    void supabase
      .from('message_reactions')
      .select('message_id, identity_id, emoji')
      .eq('conversation_id', conversationId)
      .not('emoji', 'is', null)
      .order('updated_at', { ascending: false })
      .limit(1000)
      .then(({ data }) => {
        if (!active || !data) return;
        // Anything that arrived live while loading is newer, so it wins.
        setRows((current) => ({
          ...Object.fromEntries((data as Row[]).map((row) => [keyOf(row), row])),
          ...current,
        }));
      });

    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, [conversationId]);

  // One short line of text per message, so only changed bubbles redraw.
  const { summaries, mine } = useMemo(() => {
    const grouped = new Map<string, string[]>();
    const mine = new Map<string, string>();
    for (const row of Object.values(rows)) {
      if (!row.emoji) continue;
      grouped.set(row.message_id, [...(grouped.get(row.message_id) ?? []), row.emoji]);
      if (row.identity_id === myIdentityId) mine.set(row.message_id, row.emoji);
    }
    const summaries = new Map<string, string>();
    for (const [id, list] of grouped) {
      const unique = [...new Set(list)].slice(0, 4).join('');
      summaries.set(id, list.length > 1 ? `${unique} ${list.length}` : unique);
    }
    return { summaries, mine };
  }, [rows, myIdentityId]);

  /** Adds or replaces my reaction. Choosing the same one again removes it. */
  const react = useCallback(
    async (messageId: string, emoji: string) => {
      if (!myIdentityId) return null;
      const next = mine.get(messageId) === emoji ? null : emoji;
      const key = `${messageId}:${myIdentityId}`;
      const previous = rows[key];
      const row = { message_id: messageId, identity_id: myIdentityId, emoji: next };
      // Show it at once, and undo if the server says no.
      setRows((current) => ({ ...current, [key]: row }));
      const { error } = await supabase.rpc('set_message_reaction', {
        p_message_id: messageId,
        p_emoji: next,
      });
      if (!error) return null;
      setRows((current) => ({ ...current, [key]: previous ?? { ...row, emoji: null } }));
      return error.message;
    },
    [mine, rows, myIdentityId]
  );

  return { summaries, mine, react };
}
