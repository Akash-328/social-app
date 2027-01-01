import { readCache, writeCache } from './cache';
import { startOrGetConversation } from './messaging';
import { queueMessage } from './outbox';
import { pickAndCompressPhoto } from './photos';
import type { Status } from './status';
import { supabase } from './supabase';

const BUCKET = 'status-media';
const urls = new Map<string, { url: string; until: number }>();

/** Temporary links for story photos, reused while they are still valid. */
export async function storyPhotoUrls(statuses: Status[]): Promise<Map<string, string>> {
  const paths = statuses.map((s) => s.media_path).filter((p): p is string => Boolean(p));
  const missing = paths.filter((p) => (urls.get(p)?.until ?? 0) < Date.now());
  if (missing.length > 0) {
    const { data } = await supabase.storage.from(BUCKET).createSignedUrls(missing, 3600);
    for (const item of data ?? []) {
      if (item.path && item.signedUrl) urls.set(item.path, { url: item.signedUrl, until: Date.now() + 3_000_000 });
    }
  }
  return new Map(paths.flatMap((p) => (urls.has(p) ? [[p, urls.get(p)!.url] as const] : [])));
}

export async function pickStoryPhoto() {
  return pickAndCompressPhoto();
}

export async function postStoryPhoto(identityId: string, bytes: ArrayBuffer, caption: string) {
  const path = `${identityId}/${Date.now()}-${Math.floor(Math.random() * 1e9)}.jpg`;
  const upload = await supabase.storage.from(BUCKET).upload(path, bytes, { contentType: 'image/jpeg' });
  if (upload.error) return 'Could not upload. Check your connection.';
  const { error } = await supabase.rpc('create_photo_status', { p_path: path, p_caption: caption.trim() });
  return error ? error.message : null;
}

/** Which stories this phone has already shown (decides the ring colour). */
export async function readSeen(identityId: string): Promise<Set<string>> {
  return new Set((await readCache<string[]>(`seen-stories:${identityId}`)) ?? []);
}

export function saveSeen(identityId: string, seen: Set<string>) {
  writeCache(`seen-stories:${identityId}`, [...seen].slice(-300));
}

export type Viewer = { identity_id: string; name: string; viewed_at: string; reaction: string | null };

/** Records that I watched a friend's story, with a reaction if I chose one. */
export async function viewStory(statusId: string, reaction?: string) {
  const { error } = await supabase.rpc('view_status', { p_status_id: statusId, p_reaction: reaction ?? null });
  return error?.message ?? null;
}

export async function fetchViewers(statusId: string): Promise<Viewer[]> {
  const { data, error } = await supabase.rpc('status_viewers', { p_status_id: statusId });
  if (error) throw error;
  return (data ?? []) as Viewer[];
}

export async function deleteStory(status: Status) {
  const { error } = await supabase.rpc('delete_status', { p_status_id: status.id });
  if (error) return error.message;
  if (status.media_path) await supabase.storage.from(BUCKET).remove([status.media_path]);
  return null;
}

/** A reply arrives as a normal private message that names the story. */
export async function replyToStory(status: Status, myIdentityId: string, text: string) {
  const chat = await startOrGetConversation(status.author_username);
  if (!chat.conversationId) return chat.error;
  const about = status.body ? `“${status.body.slice(0, 40)}”` : 'your story';
  // Same send path as the chat screen: shows at once and retries if offline.
  queueMessage(chat.conversationId, myIdentityId, `Replied to ${about}:\n${text}`, null);
  return null;
}
