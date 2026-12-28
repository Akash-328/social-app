import { Ionicons } from '@expo/vector-icons';
import { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';

import { useTheme } from '../../theme';

/** Grey placeholder rows shown while chats load. */
export function ChatListSkeleton() {
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  const opacity = useSharedValue(1);
  useEffect(() => {
    if (!reduced) opacity.value = withRepeat(withTiming(0.45, { duration: 300 * 2 }), -1, true);
  }, [reduced, opacity]);
  const pulse = useAnimatedStyle(() => ({ opacity: opacity.value }));
  const block = { backgroundColor: colors.surface };

  return (
    <Animated.View style={pulse} accessibilityLabel="Loading chats">
      {[0, 1, 2, 3, 4, 5].map((row) => (
        <View key={row} style={styles.row}>
          <View style={[styles.circle, block]} />
          <View style={{ flex: 1, gap: 8 }}>
            <View style={[styles.line, block, { width: '45%' }]} />
            <View style={[styles.line, block, { width: '75%' }]} />
          </View>
        </View>
      ))}
    </Animated.View>
  );
}

export function EmptyState({
  title,
  message,
  action,
  onAction,
}: {
  title: string;
  message: string;
  action?: string;
  onAction?: () => void;
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.empty}>
      <View style={[styles.badge, { backgroundColor: colors.surface }]}>
        <Ionicons name="chatbubbles-outline" size={40} color={colors.personal} />
      </View>
      <Text style={[styles.title, { color: colors.ink }]}>{title}</Text>
      <Text style={[styles.message, { color: colors.muted }]}>{message}</Text>
      {action && onAction ? (
        <Pressable
          onPress={onAction}
          accessibilityRole="button"
          style={({ pressed }) => [styles.button, { backgroundColor: colors.accent, opacity: pressed ? 0.8 : 1 }]}>
          <Text style={[styles.buttonText, { color: colors.onAccent }]}>{action}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { height: 72, flexDirection: 'row', alignItems: 'center', gap: 16 },
  circle: { width: 56, height: 56, borderRadius: 28 },
  line: { height: 12, borderRadius: 6 },
  empty: { alignItems: 'center', gap: 8, paddingVertical: 48, paddingHorizontal: 24 },
  badge: { width: 88, height: 88, borderRadius: 44, alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  title: { fontSize: 18, fontWeight: '700' },
  message: { fontSize: 14, textAlign: 'center' },
  button: { minHeight: 48, borderRadius: 24, paddingHorizontal: 24, justifyContent: 'center', marginTop: 16 },
  buttonText: { fontSize: 15, fontWeight: '700' },
});
