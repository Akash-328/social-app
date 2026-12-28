import { requireOptionalNativeModule } from 'expo';

// Builds made before haptics were added do not have the native part; stay silent there.
const Haptics = requireOptionalNativeModule('ExpoHaptics')
  ? (require('expo-haptics') as typeof import('expo-haptics'))
  : null;

export function tapFeedback(strength: 'light' | 'medium' = 'light') {
  if (!Haptics) return;
  const style = strength === 'light' ? Haptics.ImpactFeedbackStyle.Light : Haptics.ImpactFeedbackStyle.Medium;
  void Haptics.impactAsync(style).catch(() => {});
}
