import type { PreparedPhoto } from './photos';
import { supabase } from './supabase';

// Pins people upload for everyone. The files are private, so each view needs a temporary link.
const BUCKET = 'community-pins';
const PREFIX = 'cpin:';

export type CommunityPin = { id: string; title: string; url: string; source: string; credit: string; term: string; ref: string; own: boolean; by: string };

/** Turns saved "cpin:" references (also found in likes) into working links. */
export async function signPins<T extends { url: string; ref?: string }>(pins: T[]): Promise<T[]> {
  const paths = pins.filter((p) => p.url.startsWith(PREFIX)).map((p) => p.url.slice(PREFIX.length));
  if (!paths.length) return pins;
  const { data } = await supabase.storage.from(BUCKET).createSignedUrls(paths, 86400);
  const links = new Map((data ?? []).map((d) => [d.path, d.signedUrl]));
  return pins.map((p) =>
    p.url.startsWith(PREFIX) ? { ...p, ref: p.url, url: links.get(p.url.slice(PREFIX.length)) ?? '' } : p
  );
}

export async function fetchCommunityPins(myIdentityId: string | undefined): Promise<CommunityPin[]> {
  const { data, error } = await supabase
    .from('community_pins')
    .select('id, identity_id, title, topic, image_path, identities(username)')
    .order('created_at', { ascending: false })
    .limit(100);
  if (error) throw error;
  return signPins(
    (data ?? []).map((row: any) => ({
      id: row.id,
      title: row.title,
      url: PREFIX + row.image_path,
      ref: PREFIX + row.image_path,
      source: '',
      credit: row.identities?.username ?? '',
      term: row.topic,
      own: row.identity_id === myIdentityId,
      by: row.identity_id,
    }))
  );
}

export async function uploadCommunityPin(identityId: string, photo: PreparedPhoto, title: string, topic: string) {
  const path = `${identityId}/${Date.now()}.jpg`;
  const up = await supabase.storage.from(BUCKET).upload(path, photo.arrayBuffer, { contentType: 'image/jpeg' });
  if (up.error) return up.error.message;
  const { error } = await supabase
    .from('community_pins')
    .insert({ identity_id: identityId, title: title.trim(), topic: topic.trim().toLowerCase(), image_path: path });
  if (error) await supabase.storage.from(BUCKET).remove([path]);
  return error?.message ?? null;
}

export async function deleteCommunityPin(id: string, ref: string) {
  const { error } = await supabase.from('community_pins').delete().eq('id', id);
  if (!error) await supabase.storage.from(BUCKET).remove([ref.slice(PREFIX.length)]);
  return error?.message ?? null;
}
