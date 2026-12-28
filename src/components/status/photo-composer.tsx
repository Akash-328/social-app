import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { ActivityIndicator, Image, KeyboardAvoidingView, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { postStoryPhoto } from '../../lib/stories';

/** Preview of the chosen photo with a caption, before posting. */
export function PhotoStoryComposer({
  photo,
  identityId,
  onClose,
  onPosted,
}: {
  photo: { uri?: string; arrayBuffer: ArrayBuffer };
  identityId: string;
  onClose: () => void;
  onPosted: () => void;
}) {
  const [caption, setCaption] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function post() {
    setBusy(true);
    setError(null);
    const problem = await postStoryPhoto(identityId, photo.arrayBuffer, caption);
    setBusy(false);
    if (problem) return setError(problem);
    onPosted();
  }

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.screen}>
        <KeyboardAvoidingView style={styles.screen} behavior="padding">
          <Pressable onPress={onClose} hitSlop={12} style={styles.close} accessibilityLabel="Cancel">
            <Ionicons name="close" size={28} color="#fff" />
          </Pressable>
          <Image source={{ uri: photo.uri }} style={styles.screen} resizeMode="contain" />
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <View style={styles.row}>
            <TextInput
              value={caption}
              onChangeText={setCaption}
              placeholder="Add a caption"
              placeholderTextColor="#aaa"
              maxLength={1000}
              multiline
              style={styles.input}
            />
            <Pressable onPress={post} disabled={busy} style={styles.send} accessibilityLabel="Post status">
              {busy ? <ActivityIndicator color="#fff" /> : <Ionicons name="send" size={20} color="#fff" />}
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#000' },
  close: { padding: 12, alignSelf: 'flex-start' },
  error: { color: '#FF8A80', textAlign: 'center', padding: 6 },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: 10, padding: 12 },
  input: { flex: 1, color: '#fff', backgroundColor: '#222', borderRadius: 22, paddingHorizontal: 16, paddingVertical: 10, maxHeight: 100 },
  send: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: '#1FA088' },
});
