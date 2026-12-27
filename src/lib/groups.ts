import { useCallback, useEffect, useState } from 'react';

import { supabase } from './supabase';

export type Member = { id: string; name: string; username: string; admin: boolean };

/** Members of a group, loaded once per group and again only when asked. */
export function useGroupMembers(conversationId: string | undefined, isGroup: boolean) {
  const [members, setMembers] = useState<Member[]>([]);
  const [description, setDescription] = useState('');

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
    setMembers(
      people
        .map((p) => ({
          id: p.id,
          username: p.username,
          name: p.display_name || p.username,
          admin: admins.has(p.id),
        }))
        .sort((a, b) => Number(b.admin) - Number(a.admin) || a.name.localeCompare(b.name))
    );
    setDescription(group?.description ?? '');
  }, [conversationId, isGroup]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { members, description, reload };
}

/** The same person always gets the same name colour. */
export function nameColor(id: string) {
  const palette = ['#E5534B', '#C9771A', '#2E9E5B', '#1F8FBF', '#7A5AF0', '#C2479A'];
  return palette[[...id].reduce((sum, c) => sum + c.charCodeAt(0), 0) % palette.length];
}