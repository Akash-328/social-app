import { supabase } from './supabase';

export type SavedPublicPostRow = {
  post_id: string;
  created_at: string;
};

/**
 * Returns the given identity's saved post IDs, most recently saved first.
 * RLS guarantees callers can only read their own identity's saved rows.
 */
export async function fetchSavedPublicPosts(
  identityId: string
): Promise<SavedPublicPostRow[]> {
  const { data, error } = await supabase
    .from('saved_public_posts')
    .select('post_id, created_at')
    .eq('identity_id', identityId)
    .order('created_at', { ascending: false });

  if (error) throw error;
  return (data ?? []) as SavedPublicPostRow[];
}

/** Saves a published post once; saving an already-saved post succeeds quietly. */
export async function savePublicPost(
  identityId: string,
  postId: string
): Promise<{ error: string | null }> {
  const { error } = await supabase
    .from('saved_public_posts')
    .insert({ identity_id: identityId, post_id: postId });

  // Postgres unique-violation: the row is already saved, so the goal is met.
  if (error && error.code !== '23505') {
    return { error: error.message || 'Could not save this post.' };
  }

  return { error: null };
}

/** Removes a saved post from the identity's Saved list. */
export async function unsavePublicPost(
  identityId: string,
  postId: string
): Promise<{ error: string | null }> {
  const { error } = await supabase
    .from('saved_public_posts')
    .delete()
    .eq('identity_id', identityId)
    .eq('post_id', postId);

  if (error) {
    return { error: error.message || 'Could not remove this saved post.' };
  }

  return { error: null };
}