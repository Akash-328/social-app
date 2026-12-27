import { useCallback, useEffect, useMemo, useState } from 'react';

import { readCache, writeCache } from './cache';
import { supabase } from './supabase';

export type Member = { id: string; name: string; username: string; admin: boolean };

type Info = { id: string; members: Member[]; description: string };
// Kept while the app runs, so names are there on the very first frame.
const seen = new Map<string, Info>();

/** Members of a group, loaded once per group and again only when asked. */
export function useGroupMembers(conversationId: string | undefined, isGroup: boolean) {
  const [info, setInfo] = useState<Info | null>(null);

  const reload = useCallback(async () => {
    if (!conversationId || !isGroup) return;
    const [{ data: rows }, { data: group }] = await Promise.all([
      supabase.from('conversation_participants').select('*').eq('conversation_id', conversationId),
      supabase.from('conversations').select('*').eq('id', conversationId).maybeSingle(),
    ]);
    if (!rows) return;
    const { data: people } = await supabase
      .from('identities')
      .select('id, username, display_name')
      .in('id', rows.map((r) => r.identity_id));
    if (!people) return;
    const admins = new Set(rows.filter((r) => r.role === 'admin').map((r) => r.identity_id));
    const next: Info = {
      id: conversationId,
      description: group?.description ?? '',
      members: people
        .map((p) => ({
          id: p.id,
          username: p.username,
          name: p.display_name || p.username,
          admin: admins.has(p.id),
        }))
        .sort((a, b) => Number(b.admin) - Number(a.admin) || a.name.localeCompare(b.name)),
    };
    seen.set(conversationId, next);
    setInfo(next);
    writeCache(`group:${conversationId}`, next);
  }, [conversationId, isGroup]);

  useEffect(() => {
    if (!conversationId || !isGroup) return;
    // Names saved on the phone first, then fresh ones from the server.
    void readCache<Info>(`group:${conversationId}`).then((saved) => {
      if (saved) setInfo((current) => (current?.id === saved.id ? current : saved));
    });
    void reload();
  }, [conversationId, isGroup, reload]);

  const current =
    info && info.id === conversationId ? info : ((conversationId && seen.get(conversationId)) || null);
  const members = useMemo(() => current?.members ?? [], [current]);
  return { members, description: current?.description ?? '', loaded: current !== null, reload };
}

/** The same person always gets the same name colour. */
export function nameColor(id: string) {
  const palette = ['#E5534B', '#C9771A', '#2E9E5B', '#1F8FBF', '#7A5AF0', '#C2479A'];
  return palette[[...id].reduce((sum, c) => sum + c.charCodeAt(0), 0) % palette.length];
}