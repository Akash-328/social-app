import { supabase } from './supabase';

export type FollowEntry = {
  follow_id: string;
  created_at: string;
  identity_id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
};

export type FollowCounts = {
  followers: number;
  following: number;
};

export type FollowRelationship = {
  isFollowing: boolean; // viewer follows profile
  followsMe: boolean;   // profile follows viewer
};

async function fetchFromView(view: string): Promise<FollowEntry[]> {
  const { data, error } = await supabase
    .from(view)
    .select('*')
    .order('created_at', { ascending: false });

  if (error) throw error;
  return (data ?? []) as FollowEntry[];
}

export const fetchFollowing = () => fetchFromView('my_following');
export const fetchFollowers = () => fetchFromView('my_followers');

/** Follower and following totals for any Public identity. */
export async function fetchProfileFollowCounts(
  identityId: string
): Promise<FollowCounts> {
  const [followersResult, followingResult] = await Promise.all([
    supabase
      .from('follows')
      .select('*', { count: 'exact', head: true })
      .eq('followed_identity_id', identityId),
    supabase
      .from('follows')
      .select('*', { count: 'exact', head: true })
      .eq('follower_identity_id', identityId),
  ]);

  if (followersResult.error) throw followersResult.error;
  if (followingResult.error) throw followingResult.error;

  return {
    followers: followersResult.count ?? 0,
    following: followingResult.count ?? 0,
  };
}

async function fetchConnectionPeople(
  column: 'follower_identity_id' | 'followed_identity_id',
  identityId: string
): Promise<FollowEntry[]> {
  const otherColumn =
    column === 'follower_identity_id'
      ? 'followed_identity_id'
      : 'follower_identity_id';

  const { data: followRows, error: followError } = await supabase
    .from('follows')
    .select(`id, created_at, ${otherColumn}`)
    .eq(column, identityId)
    .order('created_at', { ascending: false });

  if (followError) throw followError;
  if (!followRows || followRows.length === 0) return [];

  const personIds = followRows.map(
    (row: Record<string, unknown>) => row[otherColumn] as string
  );

  const { data: people, error: peopleError } = await supabase
    .from('identities')
    .select('id, username, display_name, avatar_url')
    .eq('space', 'public')
    .in('id', personIds);

  if (peopleError) throw peopleError;

  const peopleMap = new Map(
    (people ?? []).map((person) => [person.id, person])
  );

  // Preserve newest-follow-first order from follows.
  return followRows.flatMap((row: Record<string, unknown>) => {
    const person = peopleMap.get(row[otherColumn] as string);
    if (!person) return [];

    return [
      {
        follow_id: row.id as string,
        created_at: row.created_at as string,
        identity_id: person.id,
        username: person.username,
        display_name: person.display_name ?? '',
        avatar_url: person.avatar_url ?? null,
      },
    ];
  });
}

/** Followers of a specific profile (not limited to the signed-in user). */
export const fetchIdentityFollowers = (identityId: string) =>
  fetchConnectionPeople('followed_identity_id', identityId);

/** Following list of a specific profile (not limited to the signed-in user). */
export const fetchIdentityFollowing = (identityId: string) =>
  fetchConnectionPeople('follower_identity_id', identityId);

/** Both directions of follow state between the viewer and the viewed profile. */
export async function fetchFollowRelationship(
  viewerIdentityId: string,
  profileIdentityId: string
): Promise<FollowRelationship> {
  if (!viewerIdentityId || viewerIdentityId === profileIdentityId) {
    return { isFollowing: false, followsMe: false };
  }

  const [followingResult, followedByResult] = await Promise.all([
    supabase
      .from('follows')
      .select('id')
      .eq('follower_identity_id', viewerIdentityId)
      .eq('followed_identity_id', profileIdentityId)
      .maybeSingle(),
    supabase
      .from('follows')
      .select('id')
      .eq('follower_identity_id', profileIdentityId)
      .eq('followed_identity_id', viewerIdentityId)
      .maybeSingle(),
  ]);

  if (followingResult.error) throw followingResult.error;
  if (followedByResult.error) throw followedByResult.error;

  return {
    isFollowing: followingResult.data !== null,
    followsMe: followedByResult.data !== null,
  };
}

function friendlyError(error: { message: string } | null, fallback: string): string {
  if (!error) return fallback;
  return error.message || fallback;
}

export async function followIdentity(
  username: string
): Promise<{ error: string | null }> {
  const { error } = await supabase.rpc('follow_identity', {
    p_username: username.trim().toLowerCase(),
  });

  return {
    error: error ? friendlyError(error, 'Could not follow that person.') : null,
  };
}

export async function unfollowIdentity(
  username: string
): Promise<{ error: string | null }> {
  const { error } = await supabase.rpc('unfollow_identity', {
    p_username: username.trim().toLowerCase(),
  });

  return {
    error: error ? friendlyError(error, 'Could not unfollow that person.') : null,
  };
}

/** Removes a follower from the signed-in user's own Public profile via RPC. */
export async function removeFollower(
  followerIdentityId: string
): Promise<{ error: string | null }> {
  const { error } = await supabase.rpc('remove_follower', {
    p_follower_identity_id: followerIdentityId,
  });

  return {
    error: error ? friendlyError(error, 'Could not remove that follower.') : null,
  };
}

export async function blockInPublic(
  username: string
): Promise<{ error: string | null }> {
  const { error } = await supabase.rpc('block_identity', {
    p_space: 'public',
    p_username: username.trim().toLowerCase(),
  });

  return {
    error: error ? friendlyError(error, 'Could not block that person.') : null,
  };
}

export async function fetchBlockedInPublic(): Promise<FollowEntry[]> {
  const { data, error } = await supabase
    .from('my_blocks')
    .select('block_id, created_at, identity_id, username, display_name')
    .eq('space', 'public')
    .order('created_at', { ascending: false });

  if (error) throw error;

  // Reuse the FollowEntry shape; block_id stands in where follow_id would be.
  return (data ?? []).map((row: any) => ({
    ...row,
    follow_id: row.block_id,
    avatar_url: null,
  }));
}

export async function unblockInPublic(
  identityId: string
): Promise<{ error: string | null }> {
  const { error } = await supabase.rpc('unblock_identity', {
    p_blocked_identity_id: identityId,
  });

  return {
    error: error ? friendlyError(error, 'Could not remove that block.') : null,
  };
}