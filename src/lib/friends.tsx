import { supabase } from './supabase';

export type FriendEntry = {
  friendship_id: string;
  created_at: string;
  identity_id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
};

async function fetchFromView(view: string): Promise<FriendEntry[]> {
  const { data, error } = await supabase.from(view).select('*').order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as FriendEntry[];
}

export const fetchFriends = () => fetchFromView('my_friends');
export const fetchIncomingRequests = () => fetchFromView('my_incoming_friend_requests');
export const fetchOutgoingRequests = () => fetchFromView('my_outgoing_friend_requests');

export async function fetchBlockedInPersonal(): Promise<FriendEntry[]> {
  const { data, error } = await supabase
    .from('my_blocks')
    .select('block_id, created_at, identity_id, username, display_name')
    .eq('space', 'personal')
    .order('created_at', { ascending: false });
  if (error) throw error;
  // Reuse the FriendEntry shape; block_id stands in where friendship_id would be.
  return (data ?? []).map((row: any) => ({ ...row, friendship_id: row.block_id, avatar_url: null }));
}

/** Turns a database error message into something safe and plain to show. */
function friendlyError(error: { message: string } | null, fallback: string): string {
  if (!error) return fallback;
  // Our RPC functions raise plain-language messages on purpose. Pass those straight through.
  return error.message || fallback;
}

export async function sendFriendRequest(username: string): Promise<{ error: string | null }> {
  const { error } = await supabase.rpc('send_friend_request', {
    p_addressee_username: username.trim().toLowerCase(),
  });
  return { error: error ? friendlyError(error, 'Could not send the request.') : null };
}

export async function respondToRequest(
  friendshipId: string,
  accept: boolean
): Promise<{ error: string | null }> {
  const { error } = await supabase.rpc('respond_friend_request', {
    p_friendship_id: friendshipId,
    p_accept: accept,
  });
  return { error: error ? friendlyError(error, 'Could not respond to that request.') : null };
}

export async function removeFriendship(friendshipId: string): Promise<{ error: string | null }> {
  const { error } = await supabase.rpc('remove_friendship', { p_friendship_id: friendshipId });
  return { error: error ? friendlyError(error, 'Could not remove that connection.') : null };
}

export async function blockInPersonal(username: string): Promise<{ error: string | null }> {
  const { error } = await supabase.rpc('block_identity', {
    p_space: 'personal',
    p_username: username.trim().toLowerCase(),
  });
  return { error: error ? friendlyError(error, 'Could not block that person.') : null };
}

export async function unblock(blockedIdentityId: string): Promise<{ error: string | null }> {
  const { error } = await supabase.rpc('unblock_identity', { p_blocked_identity_id: blockedIdentityId });
  return { error: error ? friendlyError(error, 'Could not remove that block.') : null };
}

export type SearchResult = {
  identity_id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  relation: 'none' | 'outgoing' | 'incoming' | 'friends';
  friendship_id: string | null;
};

export async function searchPeople(query: string): Promise<SearchResult[]> {
  const { data, error } = await supabase.rpc('search_personal_people', { p_query: query });
  if (error) throw error;
  return (data ?? []) as SearchResult[];
}
