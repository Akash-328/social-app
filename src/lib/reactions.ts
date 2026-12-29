import { useCallback, useEffect, useMemo, useState } from 'react';

import { readCache, writeCache } from './cache';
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
  // What was on screen last time, shown until the server answers.
  const [saved, setSaved] = useState<{ id: string; rows: Record<string, Row> } | null>(null);
  const [loadedId, setLoadedId] = useState<string | null>(null);
  const keyOf = (row: Row) => `${row.message_id}:${row.identity_id}`;

  useEffect(() => {
    setRows({});
    if (!conversationId) return;
    let active = true;
    void readCache<Record<string, Row>>(`reactions:${conversationId}`).then((cached) => {
      if (active && cached) setSaved({ id: conversationId, rows: cached });
    });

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
        setLoadedId(conversationId);
      });

    return () => {
      active = false;
      setLoadedId(null);
      void supabase.removeChannel(channel);
    };
  }, [conversationId]);

  const loaded = loadedId !== null && loadedId === conversationId;
  const visible = useMemo(
    // Once loaded, only the server's answer counts, so removed reactions do not come back.
    () => (loaded || saved?.id !== conversationId ? rows : { ...saved?.rows, ...rows }),
    [loaded, saved, rows, conversationId]
  );

  useEffect(() => {
    if (loaded) writeCache(`reactions:${conversationId}`, rows);
  }, [loaded, rows, conversationId]);

  // One short line of text per message, so only changed bubbles redraw.
  const { summaries, mine } = useMemo(() => {
    const grouped = new Map<string, string[]>();
    const mine = new Map<string, string>();
    for (const row of Object.values(visible)) {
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
  }, [visible, myIdentityId]);

  /** Adds or replaces my reaction. Choosing the same one again removes it. */
  const react = useCallback(
    async (messageId: string, emoji: string) => {
      if (!myIdentityId) return null;
      const next = mine.get(messageId) === emoji ? null : emoji;
      const key = `${messageId}:${myIdentityId}`;
      const previous = visible[key];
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