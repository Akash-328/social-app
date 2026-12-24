
import { decode as decodeBase64 } from 'base64-arraybuffer';
import * as FileSystem from 'expo-file-system/legacy';
import * as ImagePicker from 'expo-image-picker';

import { pickAndCompressPhoto } from './photos';
import { supabase } from './supabase';

const BUCKET = 'public-post-media';
const MAX_MEDIA_BYTES = 8 * 1024 * 1024;
const SIGNED_URL_SECONDS = 60 * 60;

export type PublicPostMediaType = 'image' | 'video';

export type PreparedPublicMedia = {
  type: PublicPostMediaType;
  arrayBuffer: ArrayBuffer;
  mimeType: string;
  extension: string;
  fileSizeBytes: number;
  width: number | null;
  height: number | null;
  durationMs: number | null;
  uri?: string;
};

export type PublicPostMedia = {
  id: string;
  post_id: string;
  media_type: PublicPostMediaType;
  storage_path: string;
  mime_type: string;
  file_size_bytes: number;
  duration_ms: number | null;
  width: number | null;
  height: number | null;
  position: number;
  alt_text: string | null;
  created_at: string;
};

export type PublishedPublicPost = {
  id: string;
  media: PublicPostMedia[];
};

function makeUuid(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (character) => {
    const random = Math.floor(Math.random() * 16);
    const value = character === 'x' ? random : (random & 0x3) | 0x8;
    return value.toString(16);
  });
}

function getErrorMessage(error: unknown, fallback: string): string {
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message.trim()) return message;
  }

  return fallback;
}

async function readPickedFile(
  uri: string,
  fallbackError: string
): Promise<{ arrayBuffer: ArrayBuffer; fileSizeBytes: number } | { error: string }> {
  try {
    const info = await FileSystem.getInfoAsync(uri);

    if (!info.exists || !('size' in info) || typeof info.size !== 'number') {
      return { error: 'Could not read the selected file.' };
    }

    if (info.size > MAX_MEDIA_BYTES) {
      return {
        error: 'This file is larger than 8 MB. Please choose a smaller file.',
      };
    }

    const base64 = await FileSystem.readAsStringAsync(uri, {
      encoding: FileSystem.EncodingType.Base64,
    });

    const arrayBuffer = decodeBase64(base64);

    if (arrayBuffer.byteLength > MAX_MEDIA_BYTES) {
      return {
        error: 'This file is larger than 8 MB. Please choose a smaller file.',
      };
    }

    return {
      arrayBuffer,
      fileSizeBytes: arrayBuffer.byteLength,
    };
  } catch (error) {
    return {
      error: getErrorMessage(error, fallbackError),
    };
  }
}

/** Picks and prepares a compressed image using the existing photo pipeline. */
export async function pickPublicPostImage(): Promise<
  { media: PreparedPublicMedia; error: null } |
  { media: null; error: string } |
  null
> {
  try {
    const picked = await pickAndCompressPhoto();

    if (picked === null) return null;
    if (!picked.photo) return { media: null, error: picked.error };

    if (picked.photo.arrayBuffer.byteLength > MAX_MEDIA_BYTES) {
      return {
        media: null,
        error: 'This image is larger than 8 MB. Please choose a smaller image.',
      };
    }

    return {
      media: {
        type: 'image',
        arrayBuffer: picked.photo.arrayBuffer,
        mimeType: 'image/jpeg',
        extension: 'jpg',
        fileSizeBytes: picked.photo.arrayBuffer.byteLength,
        width: picked.photo.width,
        height: picked.photo.height,
        durationMs: null,
        uri: picked.photo.uri,
      },
      error: null,
    };
  } catch (error) {
    return {
      media: null,
      error: getErrorMessage(error, 'Could not prepare that image.'),
    };
  }
}

/** Picks an animated GIF and uploads its original bytes without compression. */
export async function pickPublicPostGif(): Promise<
  { media: PreparedPublicMedia; error: null } |
  { media: null; error: string } |
  null
> {
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();

  if (!permission.granted) {
    return {
      media: null,
      error: 'Photo access was not allowed. Check your phone app permissions.',
    };
  }

  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: false,
    quality: 1,
  });

  if (result.canceled || !result.assets[0]) return null;

  const asset = result.assets[0];
  const mimeType = asset.mimeType?.toLowerCase() || '';
  const fileName = asset.fileName?.toLowerCase() || '';

  if (mimeType !== 'image/gif' && !fileName.endsWith('.gif')) {
    return {
      media: null,
      error: 'Please choose a GIF file.',
    };
  }

  const file = await readPickedFile(asset.uri, 'Could not prepare that GIF.');

  if ('error' in file) {
    return { media: null, error: file.error };
  }

  return {
    media: {
      type: 'image',
      arrayBuffer: file.arrayBuffer,
      mimeType: 'image/gif',
      extension: 'gif',
      fileSizeBytes: file.fileSizeBytes,
      width: asset.width || null,
      height: asset.height || null,
      durationMs: null,
      uri: asset.uri,
    },
    error: null,
  };
}

/** Picks one video and reads it safely for the private Storage upload. */
export async function pickPublicPostVideo(): Promise<
  { media: PreparedPublicMedia; error: null } |
  { media: null; error: string } |
  null
> {
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();

  if (!permission.granted) {
    return {
      media: null,
      error: 'Video access was not allowed. Check your phone app permissions.',
    };
  }

  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['videos'],
    allowsEditing: false,
    quality: 1,
  });

  if (result.canceled || !result.assets[0]) return null;

  const asset = result.assets[0];
  const mimeType = (asset.mimeType || 'video/mp4').toLowerCase();

  if (!['video/mp4', 'video/quicktime', 'video/webm'].includes(mimeType)) {
    return {
      media: null,
      error: 'Please choose an MP4, MOV or WebM video.',
    };
  }

  const file = await readPickedFile(asset.uri, 'Could not prepare that video.');

  if ('error' in file) {
    return { media: null, error: file.error };
  }

  const extension =
    mimeType === 'video/quicktime'
      ? 'mov'
      : mimeType === 'video/webm'
        ? 'webm'
        : 'mp4';

  return {
    media: {
      type: 'video',
      arrayBuffer: file.arrayBuffer,
      mimeType,
      extension,
      fileSizeBytes: file.fileSizeBytes,
      width: asset.width || null,
      height: asset.height || null,
      durationMs:
        typeof asset.duration === 'number'
          ? Math.round(asset.duration)
          : null,
      uri: asset.uri,
    },
    error: null,
  };
}

/**
 * Creates a draft, uploads optional media, saves its metadata,
 * and publishes only after all steps succeed.
 */
export async function publishPublicPost(
  identityId: string,
  body: string,
  media?: PreparedPublicMedia | null
): Promise<{ post: PublishedPublicPost | null; error: string | null }> {
  const trimmedBody = body.trim();

  if (!identityId) {
    return { post: null, error: 'Your Public identity could not be found.' };
  }

  if (trimmedBody.length > 5000) {
    return { post: null, error: 'Posts must be 5,000 characters or fewer.' };
  }

  if (!trimmedBody && !media) {
    return {
      post: null,
      error: 'Write something or attach a photo, GIF or video.',
    };
  }

  if (media && media.fileSizeBytes > MAX_MEDIA_BYTES) {
    return {
      post: null,
      error: 'The selected media exceeds the 8 MB upload limit.',
    };
  }

  let postId: string | null = null;
  let storagePath: string | null = null;

  try {
    const { data: draft, error: draftError } = await supabase
      .from('public_posts')
      .insert({
        identity_id: identityId,
        body: trimmedBody,
        is_published: false,
      })
      .select('id')
      .single();

    if (draftError || !draft) {
      throw new Error(
        getErrorMessage(draftError, 'Could not create your post.')
      );
    }

    postId = draft.id;

    const savedMedia: PublicPostMedia[] = [];

    if (media) {
      const mediaId = makeUuid();
      storagePath = `${postId}/${mediaId}.${media.extension}`;

      const { error: uploadError } = await supabase.storage
        .from(BUCKET)
        .upload(storagePath, media.arrayBuffer, {
          contentType: media.mimeType,
          upsert: false,
        });

      if (uploadError) {
        throw new Error(
          getErrorMessage(uploadError, 'Could not upload your media.')
        );
      }

      const { data: mediaRow, error: mediaError } = await supabase
        .from('public_post_media')
        .insert({
          id: mediaId,
          post_id: postId,
          media_type: media.type,
          storage_path: storagePath,
          mime_type: media.mimeType,
          file_size_bytes: media.fileSizeBytes,
          duration_ms: media.durationMs,
          width: media.width,
          height: media.height,
          position: 0,
          alt_text: null,
        })
        .select('*')
        .single();

      if (mediaError || !mediaRow) {
        throw new Error(
          getErrorMessage(mediaError, 'Could not save media details.')
        );
      }

      savedMedia.push(mediaRow as PublicPostMedia);
    }

    const { error: publishError } = await supabase
      .from('public_posts')
      .update({ is_published: true })
      .eq('id', postId);

    if (publishError) {
      throw new Error(
        getErrorMessage(publishError, 'Could not publish your post.')
      );
    }

    return {
      post: { id: postId!, media: savedMedia },
      error: null,
    };
  } catch (error) {
    if (storagePath) {
      await supabase.storage.from(BUCKET).remove([storagePath]);
    }

    if (postId) {
      await supabase.from('public_posts').delete().eq('id', postId);
    }

    return {
      post: null,
      error: getErrorMessage(error, 'Something went wrong while publishing.'),
    };
  }
}

/** Loads media metadata for a group of posts. */
export async function fetchPublicPostMedia(
  postIds: string[]
): Promise<Map<string, PublicPostMedia[]>> {
  const result = new Map<string, PublicPostMedia[]>();

  if (postIds.length === 0) return result;

  const { data, error } = await supabase
    .from('public_post_media')
    .select('*')
    .in('post_id', postIds)
    .order('position', { ascending: true });

  if (error || !data) return result;

  for (const row of data as PublicPostMedia[]) {
    const existing = result.get(row.post_id) || [];
    existing.push(row);
    result.set(row.post_id, existing);
  }

  return result;
}

/** Creates temporary viewing URLs for media in the private Public-post bucket. */
export async function createPublicPostMediaUrls(
  paths: string[]
): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  const uniquePaths = [...new Set(paths)].filter(Boolean);

  if (uniquePaths.length === 0) return result;

  const { data, error } = await supabase.storage
    .from(BUCKET)
    .createSignedUrls(uniquePaths, SIGNED_URL_SECONDS);

  if (error || !data) return result;

  for (const item of data) {
    if (item.path && item.signedUrl) {
      result.set(item.path, item.signedUrl);
    }
  }

  return result;
}
