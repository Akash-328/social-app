
import type { SpaceType } from './identities';
import { readCache, writeCache } from './cache';
import { pickAndCompressPhoto } from './photos';
import { supabase } from './supabase';

export const BIO_MAX_LENGTH = 140;

const AVATAR_CACHE_TTL_MS = 50 * 60 * 1000;

let savedLinksLoaded: Promise<void> | null = null;

const avatarUrlCache = new Map<
  string,
  { url: string; expiresAt: number }
>();

const pendingAvatarRequests = new Map<
  string,
  Promise<string | null>
>();

async function fetchAvatarSignedUrl(path: string): Promise<string | null> {
  const { data, error } = await supabase.storage
    .from('avatars')
    .createSignedUrl(path, 3600);

  if (error || !data?.signedUrl) {
    console.warn('Avatar URL error:', error?.message);
    return null;
  }

  avatarUrlCache.set(path, {
    url: data.signedUrl,
    expiresAt: Date.now() + AVATAR_CACHE_TTL_MS,
  });

  return data.signedUrl;
}

/** Picks, compresses, and uploads a new avatar for one identity. Returns its storage path. */
export async function pickAndUploadAvatar(
  identityId: string
): Promise<{ path: string | null; error: string | null }> {
  const picked = await pickAndCompressPhoto();

  if (picked === null) return { path: null, error: null };
  if (!picked.photo) return { path: null, error: picked.error };

  const path = `${identityId}/${Date.now()}-${Math.random().toString(36).slice(2)}.jpg`;

  const { error } = await supabase.storage
    .from('avatars')
    .upload(path, picked.photo.arrayBuffer, {
      contentType: 'image/jpeg',
    });

  if (error) {
    return { path: null, error: error.message || 'Could not upload that photo.' };
  }

  return { path, error: null };
}

export async function createAvatarSignedUrl(
  path: string
): Promise<string | null> {
  const urls = await createAvatarSignedUrls([path]);
  return urls.get(path) ?? null;
}

/** Reuses cached URLs and avoids duplicate simultaneous requests. */
export async function createAvatarSignedUrls(
  paths: string[]
): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  // Reuse links saved from the last run, so photos come from the phone's image cache.
  savedLinksLoaded ??= readCache<[string, { url: string; expiresAt: number }][]>('avatar-links').then(
    (saved) => {
      for (const [path, entry] of saved ?? []) {
        if (!avatarUrlCache.has(path)) avatarUrlCache.set(path, entry);
      }
    }
  );
  await savedLinksLoaded;
  const now = Date.now();

  const uniquePaths = [...new Set(paths.filter(Boolean))];

  const missingPaths: string[] = [];

  for (const path of uniquePaths) {
    const cached = avatarUrlCache.get(path);

    if (cached && cached.expiresAt > now) {
      result.set(path, cached.url);
    } else {
      avatarUrlCache.delete(path);
      missingPaths.push(path);
    }
  }

  const newPaths = missingPaths.filter(
    (path) => !pendingAvatarRequests.has(path)
  );

  const newRequests = newPaths.map((path) => {
    const request = fetchAvatarSignedUrl(path);
    pendingAvatarRequests.set(path, request);
    return request;
  });

  await Promise.all(newRequests);

  for (const path of newPaths) {
    pendingAvatarRequests.delete(path);
  }

  const pendingPaths = missingPaths.filter(
    (path) => pendingAvatarRequests.has(path)
  );

  await Promise.all(
    pendingPaths.map((path) => pendingAvatarRequests.get(path))
  );

  for (const path of missingPaths) {
    const cached = avatarUrlCache.get(path);
    if (cached && cached.expiresAt > Date.now()) {
      result.set(path, cached.url);
    }
  }

  if (missingPaths.length > 0) writeCache('avatar-links', [...avatarUrlCache]);

  return result;
}

/** Updates display name, bio, and (optionally) the avatar for one identity you own. */
export async function updateProfile(
  identityId: string,
  updates: { displayName: string; bio: string; avatarPath?: string }
): Promise<{ error: string | null }> {
  if (updates.bio.length > BIO_MAX_LENGTH) {
    return { error: `Bio must be ${BIO_MAX_LENGTH} characters or fewer.` };
  }

  const payload: Record<string, unknown> = {
    display_name: updates.displayName.trim(),
    bio: updates.bio.trim(),
  };

  if (updates.avatarPath) {
    payload.avatar_url = updates.avatarPath;
  }

  const { error } = await supabase
    .from('identities')
    .update(payload)
    .eq('id', identityId);

  return {
    error: error ? error.message || 'Could not update your profile.' : null,
  };
}

export type { SpaceType };
