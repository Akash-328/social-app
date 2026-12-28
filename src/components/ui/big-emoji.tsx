import { useEffect } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withSequence, withSpring, withTiming } from 'react-native-reanimated';

/** True when the message is exactly one emoji (including skin tones, families and flags). */
export function isLoneEmoji(text: string) {
  const points = Array.from(text.trim(), (c) => c.codePointAt(0) ?? 0);
  if (points.length === 0 || points.length > 8) return false;
  let count = 0;
  let joined = false;
  let flagHalf = false;
  for (const p of points) {
    if (p === 0x200d) { joined = true; continue; }
    if (p === 0xfe0f || (p >= 0x1f3fb && p <= 0x1f3ff) || (p >= 0xe0020 && p <= 0xe007f)) continue;
    const regional = p >= 0x1f1e6 && p <= 0x1f1ff;
    if (!(p >= 0x1f000 || (p >= 0x2600 && p <= 0x27bf) || p === 0x2b50 || p === 0x2b55)) return false;
    if (joined) joined = false;
    else if (regional && flagHalf) flagHalf = false;
    else { count += 1; flagHalf = regional; }
  }
  return count === 1;
}

const HEARTS = /❤|💕|💖|💗|💓|💞|💘|🧡|💛|💚|💙|💜|🖤|🤍|😍|🥰|😘/;
const LAUGHS = /😂|🤣|😆|😹|😁|😄/;
const SHAKES = /😡|🤬|😠|😱|😭|🥺/;

/** A large emoji that moves a few times when it arrives, and again when tapped. */
export function BigEmoji({ emoji, onLongPress }: { emoji: string; onLongPress: (pressY: number) => void }) {
  const reduced = useReducedMotion();
  const scale = useSharedValue(1);
  const turn = useSharedValue(0);
  const x = useSharedValue(0);

  function play() {
    if (reduced) return;
    if (HEARTS.test(emoji)) {
      scale.value = withRepeat(withSequence(withTiming(1.28, { duration: 180 }), withTiming(1, { duration: 260 })), 4);
    } else if (LAUGHS.test(emoji)) {
      turn.value = withSequence(withRepeat(withSequence(withTiming(14, { duration: 150 }), withTiming(-14, { duration: 150 })), 4), withTiming(0, { duration: 150 }));
    } else if (SHAKES.test(emoji)) {
      x.value = withSequence(withRepeat(withSequence(withTiming(7, { duration: 70 }), withTiming(-7, { duration: 70 })), 6), withTiming(0, { duration: 70 }));
    } else {
      scale.value = withSequence(withTiming(1.35, { duration: 200 }), withSpring(1, { damping: 6 }));
    }
  }

  useEffect(play, []);

  const style = useAnimatedStyle(() => ({
    transform: [{ translateX: x.value }, { rotate: `${turn.value}deg` }, { scale: scale.value }],
  }));

  return (
    <Pressable
      onPress={play}
      onLongPress={(event) => onLongPress(event.nativeEvent.pageY)}
      delayLongPress={250}
      style={styles.box}>
      <Animated.Text style={[styles.emoji, style]}>{emoji}</Animated.Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  box: { paddingHorizontal: 8, paddingVertical: 6 },
  emoji: { fontSize: 64, lineHeight: 78 },
});
