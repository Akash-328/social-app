
import { createContext, useContext, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { headingFont, spacing, useTheme } from '../theme';

/** Set only around the sign-in screens, so the rest of the app is unchanged. */
export const AccentContext = createContext<string | null>(null);

/** The app icon, shown on the sign-in screens. */
export function AppIcon() {
  return <Image source={require('../../assets/images/icon.png')} style={styles.icon} accessibilityIgnoresInvertColors />;
}

/** A full screen that stays clear of the notch and the keyboard. */
export function Screen({
  children,
  scroll = true,
}: {
  children: ReactNode;
  scroll?: boolean;
}) {
  const { colors } = useTheme();

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.background }]}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        {scroll ? (
          <ScrollView
            contentContainerStyle={styles.screenContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}>
            {children}
          </ScrollView>
        ) : (
          children
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

/** Three dots, one per space: Personal, Public and Interest. */
export function AppMark() {
  const { colors } = useTheme();
  return (
    <View style={styles.mark} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={[styles.dot, { backgroundColor: colors.personal }]} />
      <View style={[styles.dot, { backgroundColor: colors.public }]} />
      <View style={[styles.dot, { backgroundColor: colors.interest }]} />
    </View>
  );
}

export function Title({ children }: { children: ReactNode }) {
  const { colors, titleFont } = useTheme();
  return (
    <Text accessibilityRole="header" style={[styles.title, { color: colors.ink, fontFamily: titleFont }]}>
      {children}
    </Text>
  );
}

export function Body({ children, muted = false }: { children: ReactNode; muted?: boolean }) {
  const { colors } = useTheme();
  return <Text style={[styles.body, { color: muted ? colors.muted : colors.ink }]}>{children}</Text>;
}

const SPACE_LABELS = { personal: 'Personal', public: 'Public', interest: 'Interest' } as const;

/** A small colored label showing which space (Personal, Public or Interest) something belongs to. */
export function SpaceTag({ space }: { space: 'personal' | 'public' | 'interest' }) {
  const { colors } = useTheme();
  const color = colors[space];
  return (
    <View style={[styles.tag, { borderColor: color }]}>
      <View style={[styles.tagDot, { backgroundColor: color }]} />
      <Text style={[styles.tagText, { color: colors.ink }]}>{SPACE_LABELS[space]}</Text>
    </View>
  );
}

/**
 * A list row with a colored bar on the left edge, showing which space it
 * belongs to at a glance. Use this instead of a plain bordered row wherever
 * an item (a chat, a post, a request) has a clear home space.
 */
export function AccentRow({
  space,
  children,
}: {
  space: 'personal' | 'public' | 'interest';
  children: ReactNode;
}) {
  const { colors } = useTheme();
  return (
    <View
      style={[
        styles.accentRow,
        { borderLeftColor: colors[space], backgroundColor: colors.surface },
      ]}>
      {children}
    </View>
  );
}

type FieldProps = Partial<
  Pick<
    TextInputProps,
    | 'value'
    | 'onChangeText'
    | 'keyboardType'
    | 'autoComplete'
    | 'textContentType'
    | 'returnKeyType'
    | 'onSubmitEditing'
    | 'editable'
  >
> & {
  label: string;
  hint?: string;
  secure?: boolean;
};

/** A labeled text box. Password boxes get a Show / Hide button. */
export function Field({ label, hint, secure = false, ...inputProps }: FieldProps) {
  const { colors } = useTheme();
  const accent = useContext(AccentContext);
  const [focused, setFocused] = useState(false);
  const [hidden, setHidden] = useState(true);

  return (
    <View style={styles.field}>
      <Text style={[styles.label, { color: colors.ink }]}>{label}</Text>
      <View
        style={[
          styles.inputRow,
          { borderColor: focused ? (accent ?? colors.ink) : colors.border, backgroundColor: colors.background },
        ]}>
        <TextInput
          {...inputProps}
          style={[styles.input, { color: colors.ink }]}
          secureTextEntry={secure && hidden}
          autoCapitalize="none"
          autoCorrect={false}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          accessibilityLabel={label}
          placeholderTextColor={colors.muted}
        />
        {secure && (
          <Pressable
            onPress={() => setHidden((current) => !current)}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={hidden ? 'Show password' : 'Hide password'}
            style={styles.toggle}>
            <Text style={[styles.toggleText, { color: colors.ink }]}>{hidden ? 'Show' : 'Hide'}</Text>
          </Pressable>
        )}
      </View>
      {hint ? <Text style={[styles.hint, { color: colors.muted }]}>{hint}</Text> : null}
    </View>
  );
}

type ButtonProps = {
  title: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  variant?: 'primary' | 'secondary';
};

/** A large, easy-to-tap button. It switches off while something is loading. */
export function Button({
  title,
  onPress,
  loading = false,
  disabled = false,
  variant = 'primary',
}: ButtonProps) {
  const { colors } = useTheme();
  const accent = useContext(AccentContext);
  const inactive = disabled || loading;
  const primary = variant === 'primary';
  const fill = accent ?? colors.ink;
  const onFill = accent ? '#FFFFFF' : colors.background;

  return (
    <Pressable
      onPress={onPress}
      disabled={inactive}
      accessibilityRole="button"
      accessibilityState={{ disabled: inactive, busy: loading }}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: primary ? fill : colors.background,
          borderWidth: primary ? 0 : 1.5,
          borderColor: accent ? colors.border : colors.ink,
        },
        pressed && styles.buttonPressed,
        inactive && styles.buttonInactive,
      ]}>
      {loading ? (
        <ActivityIndicator color={primary ? onFill : colors.ink} />
      ) : (
        <Text style={[styles.buttonText, { color: primary ? onFill : colors.ink }]}>
          {title}
        </Text>
      )}
    </Pressable>
  );
}

/** A plain underlined action, for secondary choices such as "I already have an account". */
export function TextButton({ title, onPress }: { title: string; onPress: () => void }) {
  const { colors, scheme } = useTheme();
  const accent = useContext(AccentContext);
  // A lighter blue on dark backgrounds, so the link stays readable.
  const link = accent ? (scheme === 'dark' ? '#7EA6FF' : accent) : colors.ink;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={styles.textButton}>
      <Text style={[styles.textButtonText, { color: link }, accent ? { textDecorationLine: 'none' } : null]}>{title}</Text>
    </Pressable>
  );
}

/** Shows an error in plain words. Renders nothing when there is no message. */
export function ErrorMessage({ message }: { message: string | null }) {
  const { colors } = useTheme();
  if (!message) return null;
  return (
    <Text
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={[styles.error, { color: colors.error }]}>
      {message}
    </Text>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  screen: { flex: 1 },
  screenContent: { flexGrow: 1, padding: spacing.large, gap: spacing.large },
  icon: { width: 96, height: 96, borderRadius: 24 },
  mark: { flexDirection: 'row', gap: 6 },
  dot: { width: 14, height: 14, borderRadius: 7 },
  title: {
    fontFamily: headingFont.bold,
    fontSize: 30,
    letterSpacing: -0.2,
  },
  body: { fontSize: 17, lineHeight: 25 },
  field: { gap: 6 },
  label: { fontSize: 15, fontWeight: '600' },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 52,
    borderWidth: 1.5,
    borderRadius: 12,
    paddingHorizontal: 14,
  },
  input: { flex: 1, fontSize: 17, paddingVertical: 12 },
  toggle: { paddingLeft: 12, paddingVertical: 8 },
  toggleText: { fontSize: 15, fontWeight: '600' },
  hint: { fontSize: 14 },
  button: {
    minHeight: 52,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  buttonPressed: { opacity: 0.85 },
  buttonInactive: { opacity: 0.5 },
  buttonText: { fontSize: 17, fontWeight: '600' },
  textButton: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  textButtonText: { fontSize: 16, fontWeight: '600', textDecorationLine: 'underline' },
  error: { fontSize: 15, lineHeight: 22 },
  tag: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    borderWidth: 1.5,
    borderRadius: 999,
    paddingVertical: 4,
    paddingHorizontal: 10,
  },
  tagDot: { width: 8, height: 8, borderRadius: 4 },
  tagText: { fontSize: 13, fontWeight: '600' },
  accentRow: {
    borderLeftWidth: 3,
    borderRadius: 10,
    padding: spacing.small,
    marginBottom: 8,
  },
});
