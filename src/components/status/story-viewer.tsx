import { Ionicons } from '@expo/vector-icons';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Image, Modal, PanResponder, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Status } from '../../lib/status';

const DURATION = 5_000;

/** Full-screen stories. `groups` holds one list per person, oldest story first. */
export function StoryViewer({
  groups,
  start,
  photoUrls,
  onSeen,
  onClose,
}: {
  groups: Status[][];
  start: number;
  photoUrls: Map<string, string>;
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
    // Fetch the next photo early so tapping forward feels instant.
    const next = stories[position.index + 1] ?? groups[position.group + 1]?.[0];
    const nextUrl = next?.media_path ? photoUrls.get(next.media_path) : undefined;
    if (nextUrl) void Image.prefetch(nextUrl);
  }, [story?.id]);

  // The timer runs only once the story is visible and not held.
  useEffect(() => {
    if (!ready || paused) return;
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
  }, [ready, paused, story?.id]);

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
          <Text pointerEvents="none" style={[styles.caption, { paddingBottom: insets.bottom + 20 }]}>
            {story.body}
          </Text>
        ) : null}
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
  caption: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 20, paddingTop: 12, color: '#fff', fontSize: 16, textAlign: 'center', backgroundColor: '#00000080' },
});
