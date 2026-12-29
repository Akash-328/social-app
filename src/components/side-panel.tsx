import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Animated, Dimensions, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { signOutOfDevice } from '../lib/push-notifications';
import { setFeedback, useFeedback } from '../lib/feedback';
import { useAuth } from '../lib/auth';
import { supabase } from '../lib/supabase';
import { spacing, useTheme } from '../theme';
import { AppMark } from './basics';

const PANEL_WIDTH = Math.min(300, Dimensions.get('window').width * 0.8);

const THEME_OPTIONS: { value: 'system' | 'light' | 'dark'; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

export function SidePanel({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const router = useRouter();
  const { colors, preference, setPreference } = useTheme();
  const { session } = useAuth();
  const [loggingOut, setLoggingOut] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  // null until loaded, so the switch never shows a wrong value.
  const feedback = useFeedback();
  const [showLastSeen, setShowLastSeen] = useState<boolean | null>(null);
  const translateX = useRef(new Animated.Value(-PANEL_WIDTH)).current;
  const [mounted, setMounted] = useState(visible);

  useEffect(() => {
    if (visible) setMounted(true);
    Animated.timing(translateX, {
      toValue: visible ? 0 : -PANEL_WIDTH,
      duration: 220,
      useNativeDriver: true,
    }).start(() => {
      if (!visible) setMounted(false);
    });
  }, [visible, translateX]);

  useEffect(() => {
    if (!visible || !session?.user.id) return;
    let active = true;

    const loadUnread = async () => {
      const { count } = await supabase
        .from('public_notifications')
        .select('id', { count: 'exact', head: true })
        .is('read_at', null);

      if (active) setUnreadCount(count ?? 0);
    };

    void loadUnread();

    return () => {
      active = false;
    };
  }, [visible, session?.user.id]);

  useEffect(() => {
    if (!visible) return;
    let active = true;
    void supabase.rpc('get_presence_hidden').then(({ data, error }) => {
      if (active && !error) setShowLastSeen(!data);
    });
    return () => {
      active = false;
    };
  }, [visible, session?.user.id]);

  async function handleToggleLastSeen(show: boolean) {
    setShowLastSeen(show);
    const { error } = await supabase.rpc('set_presence_hidden', { p_hidden: !show });
    if (error) setShowLastSeen(!show);
  }

  async function handleSignOut() {
    setLoggingOut(true);
    try {
      await signOutOfDevice();
    } finally {
      setLoggingOut(false);
      onClose();
    }
  }

  if (!mounted) return null;

  return (
    <View style={styles.fill} pointerEvents="box-none">
      <Pressable style={styles.backdrop} onPress={onClose} />
      <Animated.View
        style={[
          styles.panel,
          { backgroundColor: colors.background, borderRightColor: colors.border },
          { transform: [{ translateX }] },
        ]}>
        <SafeAreaView style={styles.content}>
          <View style={styles.topRow}>
            <AppMark />
            <Pressable onPress={onClose} hitSlop={12} accessibilityLabel="Close">
              <Ionicons name="close" size={24} color={colors.ink} />
            </Pressable>
          </View>
          <Text style={[styles.heading, { color: colors.ink }]}>Account</Text>
          <Text style={[styles.email, { color: colors.muted }]}>{session?.user.email}</Text>

          <Text style={[styles.sectionLabel, { color: colors.muted }]}>Activity</Text>
          <Pressable
            style={styles.notificationRow}
            onPress={() => {
              onClose();
              router.push('/public-notifications' as never);
            }}
            hitSlop={8}
          >
            <Ionicons name="notifications-outline" size={20} color={colors.public} />
            <Text style={[styles.notificationText, { color: colors.ink }]}>
              Public notifications
            </Text>
            {unreadCount > 0 ? (
              <View style={[styles.badge, { backgroundColor: colors.public }]}>
                <Text style={styles.badgeText}>
                  {unreadCount > 99 ? '99+' : unreadCount}
                </Text>
              </View>
            ) : null}
          </Pressable>

          <Text style={[styles.sectionLabel, { color: colors.muted }]}>Appearance</Text>
          <View style={styles.themeRow}>
            {THEME_OPTIONS.map((option) => {
              const active = preference === option.value;
              return (
                <Pressable
                  key={option.value}
                  onPress={() => setPreference(option.value)}
                  style={[
                    styles.themeOption,
                    {
                      borderColor: active ? colors.ink : colors.border,
                      backgroundColor: active ? colors.ink : 'transparent',
                    },
                  ]}>
                  <Text style={{ color: active ? colors.background : colors.ink, fontWeight: '600' }}>
                    {option.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={[styles.sectionLabel, { color: colors.muted }]}>Privacy</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Text style={{ flex: 1, color: colors.ink, fontSize: 15, fontWeight: '600' }}>
              Show online and last seen
            </Text>
            <Switch
              value={showLastSeen ?? true}
              disabled={showLastSeen === null}
              onValueChange={(value) => void handleToggleLastSeen(value)}
            />
          </View>
          <Text style={{ color: colors.muted, fontSize: 13 }}>
            When off, you can’t see other people’s either.
          </Text>

          <Text style={[styles.sectionLabel, { color: colors.muted }]}>Chat feedback</Text>
          {([['sounds', 'Chat sounds'], ['vibration', 'Vibration']] as const).map(([key, label]) => (
            <View key={key} style={{ flexDirection: 'row', alignItems: 'center', minHeight: 48 }}>
              <Text style={{ flex: 1, color: colors.ink, fontSize: 15, fontWeight: '600' }}>{label}</Text>
              <Switch value={feedback[key]} onValueChange={(value) => setFeedback({ [key]: value })} />
            </View>
          ))}

          <View style={styles.spacer} />

          <Pressable onPress={handleSignOut} style={styles.signOutRow} hitSlop={8}>
            <Ionicons name="log-out-outline" size={20} color={colors.error} />
            <Text style={[styles.signOutText, { color: colors.error }]}>
              {loggingOut ? 'Signing out…' : 'Sign out'}
            </Text>
          </Pressable>
        </SafeAreaView>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  backdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: '#00000055',
  },
  panel: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    width: PANEL_WIDTH,
    borderRightWidth: 1,
  },
  content: { flex: 1, padding: spacing.large, gap: 12 },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  notificationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
  },
  notificationText: { fontSize: 15, fontWeight: '600', flex: 1 },
  badge: {
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { color: '#FFFFFF', fontSize: 11, fontWeight: '800' },
  signOutRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8 },
  signOutText: { fontSize: 16, fontWeight: '600' },
  heading: { fontSize: 20, fontWeight: '700' },
  email: { fontSize: 15 },
  sectionLabel: { fontSize: 13, fontWeight: '600', marginTop: 8, textTransform: 'uppercase' },
  themeRow: { flexDirection: 'row', gap: 8 },
  themeOption: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1.5,
  },
  spacer: { flex: 1 },
});