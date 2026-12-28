import { Directory, File, Paths } from 'expo-file-system';

import { createSignedUrls, fetchAttachment } from './photos';

/** Chat photos kept in the app's private folder, one file per message. */
const folder = () => new Directory(Paths.document, 'media');
const fileFor = (messageId: string) => new File(folder(), `${messageId}.jpg`);

const listeners = new Set<() => void>();
const changed = () => listeners.forEach((listener) => listener());

export function onMediaChange(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The saved file's address, or null if it has not been downloaded. */
export function savedPhoto(messageId: string): string | null {
  const file = fileFor(messageId);
  return file.exists ? file.uri : null;
}

function prepareFolder() {
  folder().create({ intermediates: true, idempotent: true });
}

export async function downloadPhoto(messageId: string) {
  const attachment = await fetchAttachment(messageId);
  if (!attachment) throw new Error('This photo is no longer available.');
  const url = (await createSignedUrls([attachment.storagePath])).get(attachment.storagePath);
  if (!url) throw new Error('Could not download. Check your connection.');

  prepareFolder();
  // Download beside the final file first, so a broken download is never shown.
  const partial = new File(folder(), `${messageId}.part`);
  if (partial.exists) partial.delete();
  await File.downloadFileAsync(url, partial);
  if (!fileFor(messageId).exists) await partial.move(fileFor(messageId));
  changed();
}

/** The sender already has the photo, so keep it without downloading. */
export async function keepSentPhoto(messageId: string, uri: string) {
  try {
    prepareFolder();
    if (!fileFor(messageId).exists) await new File(uri).copy(fileFor(messageId));
    changed();
  } catch (error) {
    console.warn('Could not keep the sent photo:', error);
  }
}

export function removePhoto(messageId: string) {
  try {
    const file = fileFor(messageId);
    if (file.exists) file.delete();
  } catch (error) {
    console.warn('Could not remove the saved photo:', error);
  }
}

/** Used on sign-out. */
export function clearPhotos() {
  try {
    if (folder().exists) folder().delete();
  } catch (error) {
    console.warn('Could not remove saved photos:', error);
  }
}
