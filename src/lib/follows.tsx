import { supabase } from './supabase';

export type FollowEntry = {
  follow_id: string;
  created_at: string;
  identity_id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
};

async function fetchFromView(view: string): Promise<FollowEntry[]> {
  const { data, error } = await supabase.from(view).select('*').order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as FollowEntry[];
}

export const fetchFollowing = () => fetchFromView('my_following');
export const fetchFollowers = () => fetchFromView('my_followers');

function friendlyError(error: { message: string } | null, fallback: string): string {
  if (!error) return fallback;
  return error.message || fallback;
}

export async function followIdentity(username: string): Promise<{ error: string | null }> {
  const { error } = await supabase.rpc('follow_identity', {
    p_username: username.trim().toLowerCase(),
  });
  return { error: error ? friendlyError(error, 'Could not follow that person.') : null };
}

export async function unfollowIdentity(username: string): Promise<{ error: string | null }> {
  const { error } = await supabase.rpc('unfollow_identity', {
    p_username: username.trim().toLowerCase(),
  });
  return { error: error ? friendlyError(error, 'Could not unfollow that person.') : null };
}

export async function blockInPublic(username: string): Promise<{ error: string | null }> {
  const { error } = await supabase.rpc('block_identity', {
    p_space: 'public',
    p_username: username.trim().toLowerCase(),
  });
  return { error: error ? friendlyError(error, 'Could not block that person.') : null };
}

export async function fetchBlockedInPublic(): Promise<FollowEntry[]> {
  const { data, error } = await supabase
    .from('my_blocks')
    .select('block_id, created_at, identity_id, username, display_name')
    .eq('space', 'public')
    .order('created_at', { ascending: false });
  if (error) throw error;
  // Reuse the FollowEntry shape; block_id stands in where follow_id would be.
  return (data ?? []).map((row: any) => ({ ...row, follow_id: row.block_id, avatar_url: null }));
}

export async function unblockInPublic(identityId: string): Promise<{ error: string | null }> {
  const { error } = await supabase.rpc('unblock_identity', { p_blocked_identity_id: identityId });
  return { error: error ? friendlyError(error, 'Could not remove that block.') : null };
}
