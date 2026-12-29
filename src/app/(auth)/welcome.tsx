import { useRouter } from 'expo-router';
import { useEffect, useRef } from 'react';
import { AccessibilityInfo, Animated, Easing, PanResponder, StyleSheet, Text, View } from 'react-native';

import { Button, Screen } from '../../components/basics';
import { spacing } from '../../theme';

const DEPTH = 14;

/** A thick tile: stacked darker copies under the face give it solid sides. */
function Slab({ face, side, tail, children }: { face: string; side: string; tail?: boolean; children?: React.ReactNode }) {
  return (
    <View style={styles.slab}>
      {Array.from({ length: DEPTH }, (_, i) => DEPTH - i).map((layer) => (
        <View key={layer} style={[StyleSheet.absoluteFill, { transform: [{ translateX: layer * 0.5 }, { translateY: layer }] }]}>
          <View style={[styles.face, { backgroundColor: side }]} />
          {tail ? <View style={[styles.tail, { borderTopColor: side }]} /> : null}
        </View>
      ))}
      <View style={[styles.face, { backgroundColor: face }]}>
        <View style={styles.shine} />
        {children}
      </View>
      {tail ? <View style={[styles.tail, { borderTopColor: face }]} /> : null}
    </View>
  );
}

export default function Welcome() {
  const router = useRouter();
  const enter = useRef(new Animated.Value(0)).current;
  const buttons = useRef(new Animated.Value(0)).current;
  const sway = useRef(new Animated.Value(0)).current;
  const touch = useRef(new Animated.ValueXY()).current;

  useEffect(() => {
    let loop: Animated.CompositeAnimation | undefined;
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((still) => {
      if (!active) return;
      if (still) {
        enter.setValue(1);
        buttons.setValue(1);
        return;
      }
      Animated.stagger(450, [
        Animated.spring(enter, { toValue: 1, friction: 8, tension: 24, useNativeDriver: true }),
        Animated.spring(buttons, { toValue: 1, friction: 9, tension: 50, useNativeDriver: true }),
      ]).start();
      const turn = (toValue: number) =>
        Animated.timing(sway, { toValue, duration: 3400, easing: Easing.inOut(Easing.sin), useNativeDriver: true });
      loop = Animated.loop(Animated.sequence([turn(1), turn(-1)]));
      loop.start();
    });
    return () => {
      active = false;
      loop?.stop();
    };
  }, [enter, buttons, sway]);

  // Drag the artwork to turn it; it springs back when let go.
  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_, g) => touch.setValue({ x: g.dx, y: g.dy }),
      onPanResponderRelease: () => {
        Animated.spring(touch, { toValue: { x: 0, y: 0 }, friction: 4, useNativeDriver: true }).start();
      },
    })
  ).current;

  const clamp = 'clamp' as const;
  const tiltY = Animated.add(
    sway.interpolate({ inputRange: [-1, 1], outputRange: [-14, 14] }),
    touch.x.interpolate({ inputRange: [-150, 150], outputRange: [-30, 30], extrapolate: clamp })
  );
  const tiltX = touch.y.interpolate({ inputRange: [-150, 150], outputRange: [22, -22], extrapolate: clamp });
  const rotateY = tiltY.interpolate({ inputRange: [-90, 90], outputRange: ['-90deg', '90deg'] });
  const rotateX = tiltX.interpolate({ inputRange: [-90, 90], outputRange: ['-90deg', '90deg'] });
  // The two tiles slide by different amounts, so one reads as nearer than the other.
  const layer = (amount: number, fromX: number) => [
    {
      translateX: Animated.add(
        tiltY.interpolate({ inputRange: [-45, 45], outputRange: [-amount, amount] }),
        enter.interpolate({ inputRange: [0, 1], outputRange: [fromX, 0] })
      ),
    },
    { perspective: 800 },
    { rotateX },
    { rotateY },
  ];

  return (
    <Screen scroll={false}>
      <View style={styles.page}>
        <View style={styles.hero} {...pan.panHandlers} accessible accessibilityRole="image" accessibilityLabel="Social">
          <Animated.View
            style={[styles.art, { opacity: enter, transform: [{ scale: enter.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1] }) }] }]}>
            <Animated.View style={[styles.back, { transform: [...layer(-22, -160), { rotate: '-9deg' }] }]}>
              <Slab face="#F5C518" side="#B78F06" />
            </Animated.View>
            <Animated.View style={[styles.front, { transform: [...layer(20, 160), { rotate: '5deg' }] }]}>
              <Slab face="#1F4EBD" side="#122F78" tail>
                <Text style={styles.word} allowFontScaling={false}>social</Text>
              </Slab>
            </Animated.View>
          </Animated.View>
          <Animated.View style={[styles.shadow, { opacity: enter, transform: [{ scaleX: sway.interpolate({ inputRange: [-1, 0, 1], outputRange: [0.9, 1, 0.9] }) }] }]} />
        </View>

        <Animated.View
          style={[styles.actions, { opacity: buttons, transform: [{ translateY: buttons.interpolate({ inputRange: [0, 1], outputRange: [40, 0] }) }] }]}>
          <Button title="Create account" onPress={() => router.push('/sign-up')} />
          <Button title="I already have an account" variant="secondary" onPress={() => router.push('/log-in')} />
        </Animated.View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, padding: spacing.large },
  hero: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  art: { width: 280, height: 280 },
  back: { position: 'absolute', top: 6, left: 14 },
  front: { position: 'absolute', top: 68, left: 66 },
  slab: { width: 196, height: 180 },
  face: { width: 196, height: 180, borderRadius: 22, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  shine: { position: 'absolute', top: -90, left: -60, width: 220, height: 160, borderRadius: 110, backgroundColor: 'rgba(255,255,255,0.12)' },
  tail: { position: 'absolute', right: 34, bottom: -30, width: 0, height: 0, borderTopWidth: 34, borderLeftWidth: 40, borderLeftColor: 'transparent' },
  word: { color: '#FFF4C7', fontSize: 48, fontWeight: '800', letterSpacing: -1 },
  shadow: { width: 190, height: 18, borderRadius: 95, marginTop: 36, backgroundColor: 'rgba(0,0,0,0.28)' },
  actions: { gap: 12, paddingBottom: 12 },
});