import { supabase } from './supabase';

export type Community = {
  community_id: string;
  slug: string;
  name: string;
  description: string;
};

export type MyCommunity = Community & {
  role: 'member' | 'moderator' | 'owner';
  joined_at: string;
};

function friendlyError(error: { message: string } | null, fallback: string): string {
  if (!error) return fallback;
  if (error.message.includes('community_slug_format')) {
    return 'Short name must be 3 to 20 characters: lowercase letters, numbers and underscore only (no spaces).';
  }
  return error.message || fallback;
}

/** Every community that exists, for browsing. */
export async function fetchAllCommunities(): Promise<Community[]> {
  const { data, error } = await supabase
    .from('communities')
    .select('id, slug, name, description')
    .order('name', { ascending: true });
  if (error) throw error;
  return (data ?? []).map((row: any) => ({
    community_id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
  }));
}

/** Only the communities the signed-in person's Interest identity belongs to. */
export async function fetchMyCommunities(): Promise<MyCommunity[]> {
  const { data, error } = await supabase
    .from('my_communities')
    .select('*')
    .order('joined_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as MyCommunity[];
}

export async function createCommunity(
  slug: string,
  name: string,
  description: string
): Promise<{ error: string | null }> {
  const { error } = await supabase.rpc('create_community', {
    p_slug: slug.trim().toLowerCase(),
    p_name: name.trim(),
    p_description: description.trim(),
  });
  return { error: error ? friendlyError(error, 'Could not create that community.') : null };
}

export async function joinCommunity(slug: string): Promise<{ error: string | null }> {
  const { error } = await supabase.rpc('join_community', { p_slug: slug.trim().toLowerCase() });
  return { error: error ? friendlyError(error, 'Could not join that community.') : null };
}

export async function leaveCommunity(slug: string): Promise<{ error: string | null }> {
  const { error } = await supabase.rpc('leave_community', { p_slug: slug.trim().toLowerCase() });
  return { error: error ? friendlyError(error, 'Could not leave that community.') : null };
}
