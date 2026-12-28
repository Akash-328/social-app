import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from 'react-native';

import { downloadPhoto, onMediaChange, savedPhoto } from '../../lib/media';
import { supabase } from '../../lib/supabase';

type Preview = { preview: string | null; byte_size: number | null };
// Looked up once per app run.
const previews = new Map<string, Preview>();

const sizeLabel = (bytes: number) =>
  bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;

/** A photo in a chat: blurred with a download button until it is saved on the phone. */
export function ChatPhoto({
  messageId,
  onOpen,
  onLongPress,
}: {
  messageId: string;
  onOpen: (uri: string) => void;
  onLongPress: (pressY: number) => void;
}) {
  const [uri, setUri] = useState(() => savedPhoto(messageId));
  const [info, setInfo] = useState<Preview | undefined>(() => previews.get(messageId));
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    const check = () => setUri(savedPhoto(messageId));
    check();
    return onMediaChange(check);
  }, [messageId]);

  useEffect(() => {
    if (uri || previews.has(messageId)) return;
    let active = true;
    void supabase
      .from('message_attachments')
      .select('preview, byte_size')
      .eq('message_id', messageId)
      .maybeSingle()
      .then(({ data }) => {
        if (!data) return;
        // A brand new photo may not have its preview yet, so only keep a full one.
        if (data.preview) previews.set(messageId, data as Preview);
        if (active) setInfo(data as Preview);
      });
    return () => {
      active = false;
    };
  }, [messageId, uri]);

  async function download() {
    setBusy(true);
    setProblem(null);
    try {
      await downloadPhoto(messageId);
    } catch {
      setProblem('Failed. Tap to retry');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Pressable
      onPress={() => (uri ? onOpen(uri) : busy ? undefined : void download())}
      onLongPress={(event) => onLongPress(event.nativeEvent.pageY)}
      delayLongPress={250}
      accessibilityLabel={uri ? 'Open photo' : 'Download photo'}
      style={styles.box}>
      {uri ? (
        <Image source={{ uri }} style={StyleSheet.absoluteFill} resizeMode="cover" />
      ) : (
        <>
          {info?.preview ? (
            <Image
              source={{ uri: `data:image/jpeg;base64,${info.preview}` }}
              style={StyleSheet.absoluteFill}
              blurRadius={3}
              resizeMode="cover"
            />
          ) : null}
          <View style={styles.button}>
            {busy ? <ActivityIndicator color="#fff" /> : <Ionicons name="download-outline" size={22} color="#fff" />}
            <Text style={styles.label}>{problem ?? (info?.byte_size ? sizeLabel(info.byte_size) : 'Photo')}</Text>
          </View>
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  box: {
    width: 220,
    height: 220,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: '#3A3F47',
    alignItems: 'center',
    justifyContent: 'center',
  },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 22,
    backgroundColor: '#000000A0',
  },
  label: { color: '#fff', fontWeight: '600', fontSize: 13 },
});
