import { Ionicons } from '@expo/vector-icons';
import { useRef, type ReactNode } from 'react';
import { Animated, PanResponder, View } from 'react-native';

import { useTheme } from '../../theme';

const TRIGGER = 56;

/** Drag a message to the right to reply to it. */
export function SwipeToReply({ children, onReply }: { children: ReactNode; onReply?: () => void }) {
  const { colors } = useTheme();
  const x = useRef(new Animated.Value(0)).current;
  const reply = useRef(onReply);
  reply.current = onReply;

  const pan = useRef(
    PanResponder.create({
      // Only a clearly sideways drag, so scrolling up and down is untouched.
      onMoveShouldSetPanResponderCapture: (_, g) =>
        Boolean(reply.current) && g.dx > 14 && g.dx > Math.abs(g.dy) * 2,
      onPanResponderMove: (_, g) => x.setValue(Math.max(0, Math.min(g.dx, TRIGGER + 24))),
      onPanResponderTerminationRequest: () => false,
      onPanResponderRelease: (_, g) => {
        if (g.dx >= TRIGGER) reply.current?.();
        Animated.spring(x, { toValue: 0, useNativeDriver: true }).start();
      },
      onPanResponderTerminate: () => {
        Animated.spring(x, { toValue: 0, useNativeDriver: true }).start();
      },
    })
  ).current;

  return (
    <View {...pan.panHandlers}>
      <Animated.View
        style={{
          position: 'absolute',
          left: 4,
          top: 0,
          bottom: 0,
          justifyContent: 'center',
          opacity: x.interpolate({ inputRange: [0, TRIGGER], outputRange: [0, 1], extrapolate: 'clamp' }),
        }}>
        <Ionicons name="arrow-undo" size={20} color={colors.muted} />
      </Animated.View>
      <Animated.View style={{ transform: [{ translateX: x }] }}>{children}</Animated.View>
    </View>
  );
}
