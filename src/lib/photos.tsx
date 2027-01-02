
import { decode as decodeBase64 } from 'base64-arraybuffer';
import * as FileSystem from 'expo-file-system/legacy';
import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import * as MediaLibrary from 'expo-media-library/legacy';

import { keepSentPhoto } from './media';
import { supabase } from './supabase';

export const MAX_PHOTO_BYTES = 5 * 1024 * 1024; // 5 MB, matches the storage bucket's own limit
export const MAX_PHOTO_BYTES_LABEL = '5 MB';

export type PreparedPhoto = {
  arrayBuffer: ArrayBuffer;
  width: number;
  height: number;
  uri?: string;
};

/** Resizes and compresses a picked photo, trying progressively harder until it
 * fits under the limit. Returns null if the user cancelled the picker. */
export async function pickAndCompressPhoto(): Promise<
  { photo: PreparedPhoto; error: null } | { photo: null; error: string } | null
> {
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) {
    return { photo: null, error: 'Photo access was not allowed. Check your phone\'s app permissions.' };
  }

  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    quality: 1,
  });
  if (result.canceled || !result.assets[0]) return null;

  const uri = result.assets[0].uri;

  // Try a few compression levels, stopping at the first that fits.
  for (const quality of [0.7, 0.5, 0.3]) {
    const manipulated = await ImageManipulator.manipulateAsync(
      uri,
      [{ resize: { width: 1600 } }],
      { compress: quality, format: ImageManipulator.SaveFormat.JPEG }
    );

    // fetch(...).arrayBuffer() can silently produce a broken file when uploaded
    // from React Native. Reading as base64 and decoding it is the reliable way.
    const base64 = await FileSystem.readAsStringAsync(manipulated.uri, {
      encoding: FileSystem.EncodingType.Base64,
    });
    const arrayBuffer = decodeBase64(base64);

    if (arrayBuffer.byteLength <= MAX_PHOTO_BYTES) {
      return {
        photo: {
          arrayBuffer,
          width: manipulated.width,
          height: manipulated.height,
          uri: manipulated.uri,
        },
        error: null,
      };
    }
  }

  return {
    photo: null,
    error: `This photo is too large even after compressing. The limit is ${MAX_PHOTO_BYTES_LABEL}. Try a different photo.`,
  };
}

/** Uploads a compressed photo to the conversation's folder in storage, returning its path. */
async function uploadPhoto(
  conversationId: string,
  photo: PreparedPhoto
): Promise<{ path: string | null; error: string | null }> {
  const path = `${conversationId}/${Date.now()}-${Math.random().toString(36).slice(2)}.jpg`;

  const { error } = await supabase.storage
    .from('message-photos')
    .upload(path, photo.arrayBuffer, { contentType: 'image/jpeg' });

  if (error) {
    return { path: null, error: error.message || 'Could not upload that photo.' };
  }
  return { path, error: null };
}

/** Picks, compresses, and uploads a photo, then sends it as a message. Returns
 * the new message id, or an error. Returns null if the user cancelled. */
export async function pickAndSendPhoto(
  conversationId: string
): Promise<{ messageId: string | null; error: string | null } | null> {
  const picked = await pickAndCompressPhoto();
  if (picked === null) return null; // cancelled
  if (!picked.photo) return { messageId: null, error: picked.error };

  const { path, error: uploadError } = await uploadPhoto(conversationId, picked.photo);
  if (uploadError || !path) {
    return { messageId: null, error: uploadError ?? 'Could not upload that photo.' };
  }

  const { data, error: rpcError } = await supabase.rpc('send_photo_message', {
    p_conversation_id: conversationId,
    p_storage_path: path,
    p_width: picked.photo.width,
    p_height: picked.photo.height,
  });

  if (rpcError) {
    return { messageId: null, error: rpcError.message || 'Could not send that photo.' };
  }
  const messageId = data as string;
  const sentUri = picked.photo.uri;
  if (sentUri) {
    await keepSentPhoto(messageId, sentUri);
    // A tiny blurry preview for the others to see before they download.
    try {
      const tiny = await ImageManipulator.manipulateAsync(sentUri, [{ resize: { width: 24 } }], {
        compress: 0.4,
        format: ImageManipulator.SaveFormat.JPEG,
        base64: true,
      });
      await supabase.rpc('set_photo_preview', {
        p_message_id: messageId,
        p_preview: tiny.base64,
        p_byte_size: picked.photo.arrayBuffer.byteLength,
      });
    } catch (e) {
      console.warn('Could not add a photo preview:', e);
    }
  }
  return { messageId, error: null };
}

export async function fetchAttachment(
  messageId: string
): Promise<{ storagePath: string; width: number | null; height: number | null } | null> {
  const { data, error } = await supabase
    .from('message_attachments')
    .select('storage_path, width, height')
    .eq('message_id', messageId)
    .maybeSingle();
  if (error || !data) return null;
  return { storagePath: data.storage_path, width: data.width, height: data.height };
}

export async function fetchAttachmentsForMessages(
  messageIds: string[]
): Promise<Map<string, { storagePath: string; width: number | null; height: number | null }>> {
  if (messageIds.length === 0) return new Map();
  const { data, error } = await supabase
    .from('message_attachments')
    .select('message_id, storage_path, width, height')
    .in('message_id', messageIds);
  if (error || !data) return new Map();

  const map = new Map<string, { storagePath: string; width: number | null; height: number | null }>();
  for (const row of data as any[]) {
    map.set(row.message_id, { storagePath: row.storage_path, width: row.width, height: row.height });
  }
  return map;
}

/** Downloads a photo from its viewable URL and saves it to the phone's gallery. */
export async function savePhotoToGallery(url: string): Promise<{ error: string | null }> {
  // true = write-only access. We only ever save a photo, never read the
  // gallery, and this avoids needing permissions Expo Go doesn't declare.
  const permission = await MediaLibrary.requestPermissionsAsync(true);
  if (!permission.granted) {
    return { error: 'Photo-saving access was not allowed. Check your phone\'s app permissions.' };
  }

  try {
    // A photo already saved in the app needs no download.
    const uri = url.startsWith('file:')
      ? url
      : (await FileSystem.downloadAsync(url, `${FileSystem.cacheDirectory}${Date.now()}.jpg`)).uri;
    await MediaLibrary.saveToLibraryAsync(uri);
    return { error: null };
  } catch (e) {
    console.error('Failed to save photo:', e);
    return { error: 'Could not save that photo.' };
  }
}

/** One signed URL per path, valid for an hour, so photo bubbles can load the image. */
export async function createSignedUrls(paths: string[]): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  if (paths.length === 0) return map;

  const { data, error } = await supabase.storage
    .from('message-photos')
    .createSignedUrls(paths, 3600);
  if (error || !data) return map;

  for (const entry of data) {
    if (entry.signedUrl && entry.path) map.set(entry.path, entry.signedUrl);
  }
  return map;
}
