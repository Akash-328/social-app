import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';

import { Body, Screen } from '../../components/basics';
import { useTheme } from '../../theme';

export default function Welcome() {
  const router = useRouter();
  const { colors, titleFont } = useTheme();
  const pulse = useRef(new Animated.Value(1)).current;
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled().then((value) => {
      if (mounted) setReduceMotion(value);
    }).catch(() => {});
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => {
      mounted = false;
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    if (reduceMotion) {
      pulse.setValue(1);
      return;
    }
    const animation = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1.08, duration: 1100, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 1, duration: 1100, useNativeDriver: true }),
      ])
    );
    animation.start();
    return () => animation.stop();
  }, [pulse, reduceMotion]);

  return (
    <Screen>
      <View style={styles.container}>
        <View style={styles.hero}>
          <Animated.View style={[styles.logo, { transform: [{ scale: pulse }] }]}>
            <View style={[styles.dot, { backgroundColor: colors.personal }]} />
            <View style={[styles.dot, { backgroundColor: colors.public }]} />
            <View style={[styles.dot, { backgroundColor: colors.interest }]} />
          </Animated.View>
          <Text style={[styles.name, { color: colors.ink, fontFamily: titleFont }]}>Social</Text>
          <Body>One account. Three spaces. Your life, your way.</Body>
          <Text style={[styles.description, { color: colors.muted }]}>
            Keep close friends, your public presence and your interests in their own spaces.
            Connect them only when you choose.
          </Text>
        </View>

        <View style={styles.actions}>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push('/sign-up')}
            style={({ pressed }) => [styles.primary, { backgroundColor: colors.public }, pressed && styles.pressed]}>
            <Text style={styles.primaryText}>Create account</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push('/log-in')}
            style={({ pressed }) => [styles.secondary, { borderColor: colors.border }, pressed && styles.pressed]}>
            <Text style={[styles.secondaryText, { color: colors.ink }]}>Sign in</Text>
          </Pressable>
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: 'space-between', paddingVertical: 28 },
  hero: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 18, paddingHorizontal: 8 },
  logo: { flexDirection: 'row', alignItems: 'center', gap: 9, padding: 12 },
  dot: { width: 22, height: 22, borderRadius: 11 },
  name: { fontSize: 46, letterSpacing: -1.2 },
  description: { fontSize: 15, lineHeight: 23, textAlign: 'center', maxWidth: 310 },
  actions: { gap: 12 },
  primary: { minHeight: 56, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  primaryText: { color: '#FFFFFF', fontSize: 17, fontWeight: '700' },
  secondary: { minHeight: 56, borderRadius: 18, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  secondaryText: { fontSize: 17, fontWeight: '700' },
  pressed: { opacity: 0.82 },
});
