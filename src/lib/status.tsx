import { supabase } from './supabase';

export type Status = {
  id: string;
  body: string;
  created_at: string;
  expires_at: string;
  author_identity_id: string;
  author_username: string;
  author_display_name: string;
  author_avatar_url: string | null;
  media_path: string | null;
};

export async function fetchVisibleStatuses(): Promise<Status[]> {
  const { data, error } = await supabase.from('visible_statuses').select('*');
  if (error) throw error;
  return (data ?? []) as Status[];
}

export async function createStatus(body: string): Promise<{ error: string | null }> {
  const { error } = await supabase.rpc('create_status', { p_body: body.trim() });
  return { error: error ? error.message || 'Could not post that status.' : null };
}
