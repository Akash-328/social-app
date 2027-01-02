import { supabase } from './supabase';

export async function fetchFollowing(me: string): Promise<string[]> {
  const { data } = await supabase.from('interest_follows').select('followed_identity_id').eq('follower_identity_id', me);
  return (data ?? []).map((row) => row.followed_identity_id as string);
}

export async function fetchFollowCounts(identityId: string) {
  const { data } = await supabase.rpc('interest_follow_counts', { p_identity: identityId });
  const row = data?.[0];
  return { followers: Number(row?.followers ?? 0), following: Number(row?.following ?? 0) };
}

export async function setFollowing(me: string, them: string, follow: boolean) {
  const { error } = follow
    ? await supabase.from('interest_follows').insert({ follower_identity_id: me, followed_identity_id: them })
    : await supabase.from('interest_follows').delete().eq('follower_identity_id', me).eq('followed_identity_id', them);
  return error ? (follow ? 'Could not follow this person.' : 'Could not unfollow.') : null;
}

export async function fetchBlocked(me: string): Promise<{ id: string; name: string }[]> {
  const { data } = await supabase.from('blocks').select('blocked_identity_id').eq('space', 'interest').eq('blocker_identity_id', me);
  const ids = (data ?? []).map((row) => row.blocked_identity_id as string);
  if (!ids.length) return [];
  const names = await supabase.from('identities').select('id, username').in('id', ids);
  return ids.map((id) => ({ id, name: names.data?.find((n) => n.id === id)?.username ?? 'unknown' }));
}

export async function blockPerson(username: string) {
  const { error } = await supabase.rpc('block_identity', { p_space: 'interest', p_username: username });
  return error ? 'Could not block this person.' : null;
}

export async function unblockPerson(id: string) {
  const { error } = await supabase.rpc('unblock_identity', { p_blocked_identity_id: id });
  return error ? 'Could not unblock this person.' : null;
}
