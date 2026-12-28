import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';

import { useTheme } from '../../theme';

/** A brand new message slides up and fades in. History is drawn without motion. */
export function Appear({ animate, children }: { animate: boolean; children: ReactNode }) {
  const reduced = useReducedMotion();
  const shown = useSharedValue(animate && !reduced ? 0 : 1);
  useEffect(() => {
    shown.value = withTiming(1, { duration: 220 });
  }, [shown]);
  const style = useAnimatedStyle(() => ({
    opacity: shown.value,
    transform: [{ translateY: (1 - shown.value) * 12 }],
  }));
  return <Animated.View style={style}>{children}</Animated.View>;
}

/** Bounces when the reactions change, not when the chat is first drawn. */
export function ReactionPill({ text, style, textStyle, animateIn }: { animateIn: boolean; text: string; style: StyleProp<ViewStyle>; textStyle: StyleProp<TextStyle> }) {
  const reduced = useReducedMotion();
  const scale = useSharedValue(1);
  const previous = useRef<string | null>(null);
  useEffect(() => {
    if (previous.current === text) return;
    const firstDraw = previous.current === null;
    previous.current = text;
    // Old reactions stay still as the chat is drawn; new and changed ones bounce.
    if ((firstDraw && !animateIn) || reduced) return;
    scale.value = withSequence(withTiming(1.5, { duration: 140 }), withSpring(1, { damping: 7 }));
  }, [text, animateIn, reduced, scale]);
  const bounce = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <Animated.View style={[style, bounce]}>
      <Text style={textStyle}>{text}</Text>
    </Animated.View>
  );
}

/** Quiet while the box is empty; turns yellow and pops when there is something to send. */
export function SendButton({ ready, onPress }: { ready: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  const scale = useSharedValue(1);
  useEffect(() => {
    if (ready && !reduced) scale.value = withSequence(withTiming(1.15, { duration: 110 }), withSpring(1, { damping: 10 }));
  }, [ready, reduced, scale]);
  const pop = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <Animated.View style={pop}>
      <Pressable
        onPress={onPress}
        disabled={!ready}
        accessibilityRole="button"
        accessibilityLabel="Send"
        style={({ pressed }) => [
          styles.send,
          { backgroundColor: ready ? colors.accent : colors.surface, opacity: pressed ? 0.8 : 1 },
        ]}>
        <Ionicons name="send" size={20} color={ready ? colors.onAccent : colors.muted} />
      </Pressable>
    </Animated.View>
  );
}

export function dayLabel(iso: string) {
  const date = new Date(iso);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return 'Today';
  if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return date.toLocaleDateString([], {
    day: 'numeric',
    month: 'long',
    year: date.getFullYear() === today.getFullYear() ? undefined : 'numeric',
  });
}

export function DateSeparator({ iso }: { iso: string }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.day, { backgroundColor: colors.surface }]}>
      <Text style={[styles.dayText, { color: colors.muted }]}>{dayLabel(iso)}</Text>
    </View>
  );
}

/** Placeholder bubbles while a chat loads for the first time. */
export function MessageSkeleton() {
  const { colors } = useTheme();
  return (
    <View style={styles.skeleton} accessibilityLabel="Loading messages">
      {[55, 40, 70, 35, 60].map((width, i) => (
        <View
          key={i}
          style={{
            width: `${width}%`,
            height: 40,
            borderRadius: 18,
            alignSelf: i % 2 ? 'flex-end' : 'flex-start',
            backgroundColor: colors.surface,
          }}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  send: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  day: { alignSelf: 'center', paddingHorizontal: 12, paddingVertical: 4, borderRadius: 12, marginVertical: 8 },
  dayText: { fontSize: 12, fontWeight: '600' },
  skeleton: { flex: 1, justifyContent: 'flex-end', padding: 16, gap: 8 },
});
