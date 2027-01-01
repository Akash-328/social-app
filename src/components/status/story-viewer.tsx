import { Ionicons } from '@expo/vector-icons';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Animated, Image, Keyboard, Modal, Platform, PanResponder, Pressable, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { deleteStory, fetchViewers, replyToStory, viewStory, type Viewer } from '../../lib/stories';
import type { Status } from '../../lib/status';

const DURATION = 5_000;

/** Full-screen stories. `groups` holds one list per person, oldest story first. */
export function StoryViewer({
  groups,
  start,
  photoUrls,
  myIdentityId,
  onDeleted,
  onSeen,
  onClose,
}: {
  groups: Status[][];
  start: number;
  photoUrls: Map<string, string>;
  myIdentityId: string | undefined;
  onDeleted: () => void;
  onSeen: (statusId: string) => void;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [position, setPosition] = useState({ group: start, index: 0 });
  const [ready, setReady] = useState(false);
  const [paused, setPaused] = useState(false);
  const progress = useRef(new Animated.Value(0)).current;
  const spent = useRef(0);
  const [viewers, setViewers] = useState<Viewer[]>([]);
  const [listOpen, setListOpen] = useState(false);
  const [typing, setTyping] = useState(false);
  const [reply, setReply] = useState('');
  const [notice, setNotice] = useState('');
  const [keyboard, setKeyboard] = useState(0);

  // A full-screen window does not move for the keyboard by itself.
  useEffect(() => {
    const shown = Keyboard.addListener('keyboardDidShow', (e) =>
      // Android reports the height without the navigation bar.
      setKeyboard(e.endCoordinates.height + (Platform.OS === 'android' ? insets.bottom : 0))
    );
    const hidden = Keyboard.addListener('keyboardDidHide', () => {
      setKeyboard(0);
      setTyping(false);
    });
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, [insets.bottom]);

  const stories = groups[position.group] ?? [];
  const story = stories[position.index];
  const uri = story?.media_path ? photoUrls.get(story.media_path) : undefined;

  const step = useCallback(
    (by: 1 | -1) => {
      let { group, index } = position;
      index += by;
      if (index >= (groups[group]?.length ?? 0)) {
        group += 1;
        index = 0;
      } else if (index < 0) {
        group -= 1;
        index = 0;
      }
      if (group >= groups.length) return onClose();
      setPosition({ group: Math.max(0, group), index });
    },
    [position, groups, onClose]
  );

  useEffect(() => {
    if (!story) return;
    spent.current = 0;
    progress.setValue(0);
    setReady(!story.media_path);
    onSeen(story.id);
    setViewers([]);
    setListOpen(false);
    setTyping(false);
    setReply('');
    setNotice('');
    if (story.author_identity_id === myIdentityId) {
      const id = story.id;
      void fetchViewers(id)
        .then((list) => setViewers(list))
        .catch(() => setNotice('Could not load viewers.'));
    } else {
      void viewStory(story.id);
    }
    // Fetch the next photo early so tapping forward feels instant.
    const next = stories[position.index + 1] ?? groups[position.group + 1]?.[0];
    const nextUrl = next?.media_path ? photoUrls.get(next.media_path) : undefined;
    if (nextUrl) void Image.prefetch(nextUrl);
  }, [story?.id]);

  // The timer runs only once the story is visible and not held.
  useEffect(() => {
    if (!ready || paused || typing || listOpen) return;
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: DURATION * (1 - spent.current),
      easing: (t) => t,
      useNativeDriver: false,
    });
    animation.start(({ finished }) => finished && step(1));
    return () => {
      progress.stopAnimation((value) => (spent.current = value));
    };
  }, [ready, paused, typing, listOpen, story?.id]);

  const close = useRef(onClose);
  close.current = onClose;
  const swipeDown = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, g) => g.dy > 20 && g.dy > Math.abs(g.dx) * 2,
      onPanResponderRelease: (_, g) => {
        if (g.dy > 90) close.current();
        else setPaused(false);
      },
    })
  ).current;

  if (!story) return null;
  const isMine = story.author_identity_id === myIdentityId;

  async function react(emoji: string) {
    const error = await viewStory(story.id, emoji);
    setNotice(error ? 'Could not send that reaction.' : `${emoji} sent`);
  }

  async function sendReply() {
    const text = reply.trim();
    if (!text || !myIdentityId) return;
    setReply('');
    const error = await replyToStory(story, myIdentityId, text);
    if (error) setReply(text);
    setNotice(error ?? 'Reply sent');
  }

  function confirmDelete() {
    setPaused(true);
    Alert.alert('Delete this story?', undefined, [
      { text: 'Cancel', style: 'cancel', onPress: () => setPaused(false) },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          const error = await deleteStory(story);
          if (error) {
            setPaused(false);
            return Alert.alert('My status', error);
          }
          onDeleted();
          onClose();
        },
      },
    ], { onDismiss: () => setPaused(false) });
  }
  const name = story.author_display_name || story.author_username;

  return (
    <Modal visible statusBarTranslucent navigationBarTranslucent animationType="fade" onRequestClose={onClose}>
      <View style={styles.screen} {...swipeDown.panHandlers}>
        {story.media_path ? (
          <>
            {uri ? (
              <Image
                key={story.id}
                source={{ uri }}
                style={StyleSheet.absoluteFill}
                resizeMode="contain"
                onLoad={() => setReady(true)}
              />
            ) : null}
            {!ready ? <ActivityIndicator color="#fff" style={StyleSheet.absoluteFill} /> : null}
          </>
        ) : (
          <View style={styles.textStory}>
            <Text style={styles.textStoryBody}>{story.body}</Text>
          </View>
        )}

        <Pressable
          style={StyleSheet.absoluteFill}
          onPressIn={() => setPaused(true)}
          onPressOut={() => setPaused(false)}
          onLongPress={() => {}}
          delayLongPress={250}
          onPress={(e) => step(e.nativeEvent.pageX < width / 3 ? -1 : 1)}
        />

        <View style={[styles.top, { paddingTop: insets.top + 8 }]} pointerEvents="box-none">
          <View style={styles.bars}>
            {stories.map((s, i) => (
              <View key={s.id} style={styles.bar}>
                <Animated.View
                  style={[
                    styles.fill,
                    {
                      width:
                        i < position.index
                          ? '100%'
                          : i > position.index
                            ? '0%'
                            : progress.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }),
                    },
                  ]}
                />
              </View>
            ))}
          </View>
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={styles.name}>{name}</Text>
              <Text style={styles.time}>
                {new Date(story.created_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
              </Text>
            </View>
            <Pressable onPress={onClose} hitSlop={12} accessibilityLabel="Close">
              <Ionicons name="close" size={26} color="#fff" />
            </Pressable>
          </View>
        </View>

        {story.media_path && story.body ? (
          <Text pointerEvents="none" style={[styles.caption, { bottom: insets.bottom + (isMine ? 60 : 116) }]}>
            {story.body}
          </Text>
        ) : null}

        <View pointerEvents="box-none" style={[styles.actions, { paddingBottom: (keyboard || insets.bottom) + 10 }]}>
          {notice ? <Text style={styles.notice}>{notice}</Text> : null}
          {isMine ? (
            <>
              {listOpen
                ? viewers.map((v) => (
                    <Text key={v.identity_id} style={styles.viewer}>
                      {v.reaction ?? '👁'}  {v.name}
                    </Text>
                  ))
                : null}
              <View style={styles.row}>
                <Pressable onPress={() => setListOpen((open) => !open)} hitSlop={10}>
                  <Text style={styles.name}>👁 Seen by {viewers.length}</Text>
                </Pressable>
                <Pressable onPress={confirmDelete} hitSlop={12} accessibilityLabel="Delete story">
                  <Ionicons name="trash-outline" size={24} color="#fff" />
                </Pressable>
              </View>
            </>
          ) : (
            <>
              <View style={styles.row}>
                {['❤️', '😂', '😮', '😢', '👏', '🔥'].map((emoji) => (
                  <Pressable key={emoji} onPress={() => void react(emoji)} hitSlop={8}>
                    <Text style={styles.emoji}>{emoji}</Text>
                  </Pressable>
                ))}
              </View>
              <View style={styles.row}>
                <TextInput
                  value={reply}
                  onChangeText={setReply}
                  onFocus={() => setTyping(true)}
                  onBlur={() => setTyping(false)}
                  placeholder="Reply…"
                  placeholderTextColor="#ffffff99"
                  maxLength={500}
                  style={styles.input}
                />
                <Pressable onPress={() => void sendReply()} hitSlop={10} accessibilityLabel="Send reply">
                  <Ionicons name="send" size={22} color="#fff" />
                </Pressable>
              </View>
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#000' },
  textStory: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, backgroundColor: '#1F5C50' },
  textStoryBody: { color: '#fff', fontSize: 26, textAlign: 'center' },
  top: { position: 'absolute', top: 0, left: 0, right: 0, paddingHorizontal: 10, gap: 10 },
  bars: { flexDirection: 'row', gap: 4 },
  bar: { flex: 1, height: 3, borderRadius: 2, backgroundColor: '#ffffff55', overflow: 'hidden' },
  fill: { height: 3, backgroundColor: '#fff' },
  header: { flexDirection: 'row', alignItems: 'center' },
  name: { color: '#fff', fontWeight: '700', fontSize: 15 },
  time: { color: '#ffffffaa', fontSize: 12 },
  actions: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 16, gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  emoji: { fontSize: 28 },
  input: { flex: 1, color: '#fff', borderWidth: 1, borderColor: '#ffffff66', borderRadius: 22, paddingHorizontal: 16, paddingVertical: 8 },
  notice: { color: '#fff', textAlign: 'center', fontWeight: '700' },
  viewer: { color: '#fff', fontSize: 15 },
  caption: { position: 'absolute', left: 0, right: 0, paddingHorizontal: 20, paddingTop: 12, color: '#fff', fontSize: 16, textAlign: 'center', backgroundColor: '#00000080' },
});
