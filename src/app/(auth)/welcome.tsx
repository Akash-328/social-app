import { useRouter } from 'expo-router';
import { useEffect, useRef } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, View } from 'react-native';

import { AppIcon, Body, Button, Screen, Title } from '../../components/basics';
import { APP_NAME } from '../../theme';

export default function Welcome() {
  const router = useRouter();
  const enter = useRef([0, 1, 2].map(() => new Animated.Value(0))).current;
  const float = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    let loop: Animated.CompositeAnimation | undefined;
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((still) => {
      if (!active) return;
      if (still) return enter.forEach((value) => value.setValue(1));
      // Icon, then words, then buttons.
      Animated.stagger(
        140,
        enter.map((value) => Animated.spring(value, { toValue: 1, friction: 7, tension: 45, useNativeDriver: true }))
      ).start();
      const drift = (toValue: number) =>
        Animated.timing(float, { toValue, duration: 2600, easing: Easing.inOut(Easing.sin), useNativeDriver: true });
      loop = Animated.loop(Animated.sequence([drift(1), drift(0)]));
      loop.start();
    });
    return () => {
      active = false;
      loop?.stop();
    };
  }, [enter, float]);

  const rise = (value: Animated.Value) => ({
    opacity: value,
    transform: [{ translateY: value.interpolate({ inputRange: [0, 1], outputRange: [32, 0] }) }],
  });
  const move = (from: number, to: number) => float.interpolate({ inputRange: [0, 1], outputRange: [from, to] });

  return (
    <Screen>
      <View style={styles.hero}>
        <Animated.View style={[styles.art, rise(enter[0])]}>
          <Animated.View style={[styles.square, styles.yellow, { transform: [{ translateY: move(8, -8) }, { rotate: '-12deg' }] }]} />
          <Animated.View style={[styles.square, styles.blue, { transform: [{ translateY: move(-8, 8) }, { rotate: '10deg' }] }]} />
          <Animated.View style={{ transform: [{ translateY: move(-5, 5) }, { scale: 1.5 }] }}>
            <AppIcon />
          </Animated.View>
        </Animated.View>
        <Animated.View style={[styles.words, rise(enter[1])]}>
          <Title>{APP_NAME}</Title>
          <Body muted>Your personal, public and interest lives, kept apart.</Body>
        </Animated.View>
      </View>

      <Animated.View style={[styles.actions, rise(enter[2])]}>
        <Button title="Create account" onPress={() => router.push('/sign-up')} />
        <Button title="I already have an account" variant="secondary" onPress={() => router.push('/log-in')} />
      </Animated.View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 28 },
  art: { width: 260, height: 240, alignItems: 'center', justifyContent: 'center' },
  square: { position: 'absolute', width: 120, height: 120, borderRadius: 24, opacity: 0.85 },
  yellow: { backgroundColor: '#F5C518', top: 14, left: 24 },
  blue: { backgroundColor: '#1F4EBD', bottom: 14, right: 24 },
  words: { alignItems: 'center', gap: 8 },
  actions: { gap: 12, paddingBottom: 24 },
});
