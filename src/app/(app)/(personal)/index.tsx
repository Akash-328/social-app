import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { type ComponentRef, useMemo, useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import {
  Body,
  Button,
  ErrorMessage,
  Field,
  TextButton,
  Title,
} from '../../../components/basics';
import { MenuButton } from '../../../components/menu';
import { useIncomingRequestCount } from '../../../lib/friend-requests';
import { identityFor, useIdentities } from '../../../lib/identities';
import {
  createGroupConversation,
  fetchConversations,
  startOrGetConversation,
  subscribeToConversationList,
  subscribeToMyNewConversations,
  type ConversationSummary,
} from '../../../lib/messaging';
import { createAvatarSignedUrls } from '../../../lib/profile';
import { createStatus, fetchVisibleStatuses, type Status } from '../../../lib/status';
import { readCache, writeCache } from '../../../lib/cache';
import { PhotoStoryComposer } from '../../../components/status/photo-composer';
import { StoryViewer } from '../../../components/status/story-viewer';
import { pickStoryPhoto, readSeen, saveSeen, storyPhotoUrls } from '../../../lib/stories';
import { ChatListSkeleton, EmptyState } from '../../../components/ui/chat-list-states';
import { useUnreadCounts } from '../../../lib/unread';
import { socialYellow, useTheme } from '../../../theme';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedProps,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

// Signed photo links are reused for this long before new ones are requested.
const AVATAR_URL_MAX_AGE_MS = 20 * 60 * 1000;

/**
 * Remembers signed photo links so a refresh never swaps a picture's link
 * for a new one. A new link makes the picture reload and flicker.
 */
function useAvatarUrlCache() {
  const cache = useRef<Map<string, { url: string; at: number }>>(new Map());
  const [urls, setUrls] = useState<Map<string, string>>(new Map());

  const ensure = useCallback(async (paths: string[]) => {
    const now = Date.now();
    const needed = [...new Set(paths)].filter((path) => {
      const entry = cache.current.get(path);
      return !entry || now - entry.at > AVATAR_URL_MAX_AGE_MS;
    });
    if (needed.length === 0) return;

    const signed = await createAvatarSignedUrls(needed);
    let changed = false;
    for (const [path, url] of signed) {
      cache.current.set(path, { url, at: now });
      changed = true;
    }
    if (changed) {
      setUrls(new Map([...cache.current].map(([path, entry]) => [path, entry.url])));
    }
  }, []);

  return { urls, ensure };
}

function timeAgo(dateString: string | null): string {
  if (!dateString) return '';
  const minutes = Math.max(0, Math.round((Date.now() - new Date(dateString).getTime()) / 60_000));
  if (minutes < 1) return 'now';
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h`;
  return `${Math.round(hours / 24)}d`;
}

function Avatar({
  label,
  size = 48,
  ringColor,
  photoUrl,
}: {
  label: string;
  size?: number;
  ringColor?: string;
  photoUrl?: string | null;
}) {
  const { colors } = useTheme();
  const initial = (label || '?').trim().charAt(0).toUpperCase();

  if (photoUrl) {
    return (
      <Image
        source={{ uri: photoUrl }}
        style={[
          { width: size, height: size, borderRadius: size / 2 },
          ringColor && { borderWidth: 2.5, borderColor: ringColor },
        ]}
      />
    );
  }

  return (
    <View
      style={[
        styles.avatar,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: colors.personal,
          borderWidth: ringColor ? 2.5 : 0,
          borderColor: ringColor,
        },
      ]}>
      <Text style={[styles.avatarText, { fontSize: size * 0.42 }]}>{initial}</Text>
    </View>
  );
}

/** A horizontal row of status bubbles, WhatsApp/Telegram-style. */
// Avatar, ring and name need this much room.
const TRAY_HEIGHT = 108;

/** A story circle travelling between the header and its place in the open row. */
function Flyer({ pull, slot, order, originX, originY, children }: {
  pull: SharedValue<number>;
  slot: number;
  order: number;
  originX: SharedValue<number>;
  originY: SharedValue<number>;
  children: React.ReactNode;
}) {
  const style = useAnimatedStyle(() => {
    const p = Math.min(1, pull.value / TRAY_HEIGHT);
    const extra = Math.max(0, pull.value - TRAY_HEIGHT);
    const small = 30 / 56;
    return {
      opacity: p < 0.995 ? 1 : 0,
      transform: [
        { translateX: (1 - p) * (originX.value + 15 + 18 * order - (38 + 76 * slot)) },
        { translateY: (1 - p) * (originY.value - 32) + extra * 0.5 },
        { scale: small + (1 - small) * p },
      ],
    };
  });
  return (
    <Animated.View
      pointerEvents="none"
      style={[{ position: 'absolute', top: 4, left: 10 + 76 * slot, width: 56, height: 56, zIndex: 3 - order }, style]}>
      {children}
    </Animated.View>
  );
}

function StatusRow({
  onOpenComposer,
  onOpenProfile,
  pull,
  onExpand,
  renderLayout,
}: {
  pull: SharedValue<number>;
  onExpand: () => void;
  renderLayout: (stack: React.ReactNode, tray: React.ReactNode) => React.ReactNode;
  onOpenComposer: () => void;
  onOpenProfile: () => void;
}) {
  const { colors } = useTheme();
  const originX = useSharedValue(16);
  const originY = useSharedValue(-30);
  const stackRef = useRef<ComponentRef<typeof View>>(null);
  const trayRef = useRef<ComponentRef<typeof View>>(null);
  // Where the small circles sit in the header, seen from the top of the tray.
  const measure = () => {
    trayRef.current?.measureInWindow((tx, ty) => {
      stackRef.current?.measureInWindow((x, y) => {
        originX.value = x - tx;
        originY.value = y - ty + 15;
      });
    });
  };
  // Pulled past open, the circles move down a little with the finger.
  const rowStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: Math.max(0, pull.value - TRAY_HEIGHT) * 0.5 }],
  }));
  // Names, and circles that have no place in the header, fade in.
  const fadeStyle = useAnimatedStyle(() => ({ opacity: Math.min(1, pull.value / TRAY_HEIGHT) }));
  // Real circles take over once the travelling ones arrive.
  const landedStyle = useAnimatedStyle(() => ({ opacity: pull.value / TRAY_HEIGHT < 0.995 ? 0 : 1 }));
  const { identities } = useIdentities();
  const myIdentity = identityFor(identities, 'personal');
  const [statuses, setStatuses] = useState<Status[]>([]);
  const { urls: photoUrls, ensure: ensureAvatars } = useAvatarUrlCache();
  const [viewing, setViewing] = useState<number | null>(null);
  const [storyUrls, setStoryUrls] = useState(new Map<string, string>());
  const [seen, setSeen] = useState(new Set<string>());
  const [photo, setPhoto] = useState<{ uri?: string; arrayBuffer: ArrayBuffer } | null>(null);

  const load = useCallback(async () => {
    try {
      const fetched = await fetchVisibleStatuses();
      setStatuses(fetched);
      setStoryUrls(await storyPhotoUrls(fetched));

      const paths = fetched.map((s) => s.author_avatar_url).filter((p): p is string => Boolean(p));
      if (myIdentity?.avatar_url) paths.push(myIdentity.avatar_url);
      if (paths.length > 0) await ensureAvatars(paths);
    } catch {
      // Quiet failure: the row stays with initials.
    }
  }, [myIdentity?.avatar_url, ensureAvatars]);

  // Reload when coming back, so new stories appear.
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  useEffect(() => {
    if (myIdentity?.id) void readSeen(myIdentity.id).then(setSeen);
  }, [myIdentity?.id]);

  // One ring per person, stories oldest first. Mine come first, then unseen ones.
  const groups = useMemo(() => {
    const byAuthor = new Map<string, Status[]>();
    for (const status of [...statuses].reverse()) {
      byAuthor.set(status.author_identity_id, [...(byAuthor.get(status.author_identity_id) ?? []), status]);
    }
    return [...byAuthor.values()];
  }, [statuses]);
  const mine = groups.find((g) => g[0].author_identity_id === myIdentity?.id);
  const others = groups
    .filter((g) => g !== mine)
    .sort((a, b) => Number(a.every((s) => seen.has(s.id))) - Number(b.every((s) => seen.has(s.id))));
  const [opened, setOpened] = useState<Status[][]>([]);

  function open(list: Status[][], index: number) {
    // Keep the order fixed while watching, even as stories become seen.
    setOpened(list);
    setViewing(index);
  }

  const markSeen = useCallback(
    (statusId: string) => {
      setSeen((current) => {
        if (current.has(statusId)) return current;
        const next = new Set(current).add(statusId);
        if (myIdentity?.id) saveSeen(myIdentity.id, next);
        return next;
      });
    },
    [myIdentity?.id]
  );

  async function choosePhoto() {
    const picked = await pickStoryPhoto();
    if (picked?.photo) setPhoto(picked.photo);
    else if (picked) Alert.alert('My status', picked.error);
  }

  function handleOwnPress() {
    if (mine) return open([mine], 0);
    addStatus();
  }

  function addStatus() {
    Alert.alert('My status', undefined, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Photo status', onPress: () => void choosePhoto() },
      { text: 'Text status', onPress: onOpenComposer },
    ]);
  }

  const myPhotoUrl = myIdentity?.avatar_url ? photoUrls.get(myIdentity.avatar_url) : undefined;

  return (
    <>
      {renderLayout(
        groups.length > 0 ? (
          <Pressable onPress={onExpand} accessibilityLabel="Show stories">
            <View
              ref={stackRef}
              collapsable={false}
              onLayout={measure}
              style={{ width: 30 + 18 * (Math.min(3, groups.length) - 1), height: 30 }}
            />
          </Pressable>
        ) : null,
        <View
          ref={trayRef}
          collapsable={false}
          onLayout={measure}
          style={{ position: 'absolute', top: 0, left: 0, right: 0, height: TRAY_HEIGHT }}>
        <Animated.View style={rowStyle}>
        <ScrollView
          horizontal
          nestedScrollEnabled
          directionalLockEnabled
          showsHorizontalScrollIndicator={false}
          style={styles.statusRow}
        >
          <Pressable onPress={handleOwnPress} onLongPress={addStatus} style={styles.statusItem}>
            <View>
              <Animated.View style={mine ? landedStyle : fadeStyle}>
                <Avatar label={myIdentity?.display_name || myIdentity?.username || 'Me'} size={56} ringColor={mine ? socialYellow : undefined} photoUrl={myPhotoUrl} />
              </Animated.View>
              <Pressable
                onPress={addStatus}
                hitSlop={8}
                accessibilityLabel="Add status"
                style={[styles.statusPlus, { backgroundColor: colors.personal, borderColor: colors.background }]}>
                <Ionicons name="add" size={12} color="#ffffff" />
              </Pressable>
            </View>
            <Animated.Text style={[styles.statusLabel, { color: colors.muted }, fadeStyle]}>My status</Animated.Text>
          </Pressable>

          {others.map((group, index) => {
            const status = group[0];
            return (
              <Pressable key={status.author_identity_id} onPress={() => open(others, index)} style={styles.statusItem}>
                <Animated.View style={index < (mine ? 2 : 3) ? landedStyle : fadeStyle}>
                <Avatar
                  label={status.author_display_name || status.author_username}
                  size={56}
                  ringColor={group.every((s) => seen.has(s.id)) ? colors.muted : socialYellow}
                  photoUrl={status.author_avatar_url ? photoUrls.get(status.author_avatar_url) : undefined}
                />
                </Animated.View>
                <Animated.Text style={[styles.statusLabel, { color: colors.ink }, fadeStyle]} numberOfLines={1}>
                  {status.author_display_name || status.author_username}
                </Animated.Text>
              </Pressable>
            );
          })}
        </ScrollView>
        </Animated.View>
          {[...(mine ? [mine] : []), ...others].slice(0, 3).map((group, order) => (
            <Flyer
              key={group[0].author_identity_id}
              pull={pull}
              order={order}
              slot={mine ? order : order + 1}
              originX={originX}
              originY={originY}>
              <Avatar
                label={group[0].author_display_name || group[0].author_username}
                size={56}
                ringColor={group === mine || !group.every((s) => seen.has(s.id)) ? socialYellow : colors.muted}
                photoUrl={group[0].author_avatar_url ? photoUrls.get(group[0].author_avatar_url) : undefined}
              />
            </Flyer>
          ))}
        </View>
      )}

      {viewing !== null ? (
        <StoryViewer
          groups={opened}
          start={viewing}
          photoUrls={storyUrls}
          myIdentityId={myIdentity?.id}
          onDeleted={() => void load()}
          onSeen={markSeen}
          onClose={() => setViewing(null)}
        />
      ) : null}
      {photo && myIdentity ? (
        <PhotoStoryComposer
          photo={photo}
          identityId={myIdentity.id}
          onClose={() => setPhoto(null)}
          onPosted={() => {
            setPhoto(null);
            void load();
          }}
        />
      ) : null}
    </>
  );
}

function StatusComposer({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { colors } = useTheme();
  const [draft, setDraft] = useState('');
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handlePost() {
    if (!draft.trim()) return;
    setError(null);
    setPosting(true);
    try {
      const { error: postError } = await createStatus(draft);
      if (postError) {
        setError(postError);
        return;
      }
      setDraft('');
      onClose();
    } finally {
      setPosting(false);
    }
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.sheetBackdrop}>
        <Pressable style={styles.sheetBackdropTap} onPress={onClose} />
        <View style={[styles.sheet, { backgroundColor: colors.background }]}>
          <View style={styles.sheetHeader}>
            <Title>New status</Title>
            <Pressable onPress={onClose} hitSlop={12}>
              <Ionicons name="close" size={24} color={colors.ink} />
            </Pressable>
          </View>
          <Body muted>Visible to your friends for 24 hours.</Body>
          <View style={styles.form}>
            <Field label="What's on your mind?" value={draft} onChangeText={setDraft} editable={!posting} />
            <ErrorMessage message={error} />
            <Button title="Post" onPress={handlePost} loading={posting} disabled={!draft.trim()} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

function ChatsPage({
  onOpenFriends,
  onOpenProfile,
}: {
  onOpenFriends: () => void;
  onOpenProfile: () => void;
}) {
  const { colors } = useTheme();
  const router = useRouter();
  const requestCount = useIncomingRequestCount();
  const { identities } = useIdentities();
  const myIdentity = identityFor(identities, 'personal');
  const unread = useUnreadCounts(myIdentity?.id);
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const { urls: photoUrls, ensure: ensureAvatars } = useAvatarUrlCache();
  const [loading, setLoading] = useState(true);
  const [newChatOpen, setNewChatOpen] = useState(false);
  const [composerOpen, setComposerOpen] = useState(false);

  const [mode, setMode] = useState<'chat' | 'group'>('chat');
  const [username, setUsername] = useState('');
  const [groupName, setGroupName] = useState('');
  const [groupUsernames, setGroupUsernames] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const refreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(
    async (showLoading = true) => {
      if (showLoading) setLoading(true);
      const cacheKey = myIdentity ? `chats:${myIdentity.id}` : null;
      try {
        if (showLoading && cacheKey) {
          // Last saved list first, so the screen is never empty while the network answers.
          const saved = await readCache<ConversationSummary[]>(cacheKey);
          if (saved) {
            setConversations(saved);
            setLoading(false);
            const photos = saved.map((c) => c.other_avatar_url).filter((v): v is string => Boolean(v));
            if (photos.length > 0) void ensureAvatars(photos).catch(() => {});
          }
        }
        const fetched = await fetchConversations();
        if (cacheKey) writeCache(cacheKey, fetched);
        // Only redraw the list if something actually changed.
        setConversations((previous) =>
          JSON.stringify(previous) === JSON.stringify(fetched) ? previous : fetched
        );
        const paths = fetched.map((c) => c.other_avatar_url).filter((p): p is string => Boolean(p));
        if (paths.length > 0) await ensureAvatars(paths);
      } catch (error) {
        console.warn('Could not refresh conversations:', error);
      } finally {
        if (showLoading) setLoading(false);
      }
    },
    [ensureAvatars, myIdentity?.id]
  );

  useEffect(() => {
    void load();
  }, [load]);

  // Live updates: a message can fire several events at once, so wait a moment
  // and refresh only once.
  useEffect(() => {
    const scheduleRefresh = () => {
      if (refreshTimer.current) clearTimeout(refreshTimer.current);
      refreshTimer.current = setTimeout(() => {
        void load(false);
      }, 400);
    };

    const unsubscribeMessages = subscribeToConversationList(scheduleRefresh);

    const unsubscribeNewChats = myIdentity?.id
      ? subscribeToMyNewConversations(myIdentity.id, scheduleRefresh)
      : () => {};

    return () => {
      if (refreshTimer.current) clearTimeout(refreshTimer.current);
      unsubscribeMessages();
      unsubscribeNewChats();
    };
  }, [load, myIdentity?.id]);

  function closeSheet() {
    setNewChatOpen(false);
    setFormError(null);
    setUsername('');
    setGroupName('');
    setGroupUsernames('');
    setMode('chat');
  }

  async function handleStartChat() {
    if (!username.trim()) return;
    setFormError(null);
    setSubmitting(true);
    try {
      const { conversationId, error } = await startOrGetConversation(username);
      if (error || !conversationId) {
        setFormError(error ?? 'Something went wrong.');
        return;
      }
      closeSheet();
      router.push({ pathname: '/conversation', params: { id: conversationId } });
    } finally {
      setSubmitting(false);
    }
  }

  const pull = useSharedValue(0); // height of the story tray; starts tucked away
  const listTop = useSharedValue(0);
  const startHeight = useSharedValue(0);
  const startDrag = useSharedValue(0);
  const dragging = useSharedValue(false);
  const onScroll = useAnimatedScrollHandler((e) => {
    listTop.value = e.contentOffset.y;
  });
  const spring = { damping: 24, stiffness: 220, mass: 0.9 };
  const sheetStyle = useAnimatedStyle(() => ({ transform: [{ translateY: pull.value }] }));
  // While the stories are showing, a swipe up closes them instead of scrolling.
  const listProps = useAnimatedProps(() => ({ scrollEnabled: pull.value < 1 }));

  const nativeScroll = Gesture.Native();
  const pan = Gesture.Pan()
    .activeOffsetY([-8, 8])
    .failOffsetX([-20, 20])
    .simultaneousWithExternalGesture(nativeScroll)
    .onStart(() => {
      dragging.value = false;
    })
    .onUpdate((e) => {
      // Only take over at the top of the list, or while the tray is showing.
      if (!dragging.value) {
        if (listTop.value > 0.5 || (pull.value <= 0 && e.translationY <= 0)) return;
        dragging.value = true;
        startHeight.value = pull.value;
        startDrag.value = e.translationY;
      }
      let next = startHeight.value + e.translationY - startDrag.value;
      // Past fully open it resists, like elastic.
      if (next > TRAY_HEIGHT) {
        const over = next - TRAY_HEIGHT;
        next = TRAY_HEIGHT + (over * 70) / (over + 140); // the further you pull, the harder it gets
      }
      pull.value = Math.max(0, next);
    })
    .onEnd((e) => {
      if (!dragging.value) return;
      const open = e.velocityY > 500 || (e.velocityY > -500 && pull.value > TRAY_HEIGHT / 2);
      pull.value = withSpring(open ? TRAY_HEIGHT : 0, { ...spring, velocity: e.velocityY });
    });
  const [search, setSearch] = useState('');
  const { titleFont } = useTheme();
  const ripple = { color: colors.surface, borderless: true, radius: 24 };
  useEffect(() => {
    if (myIdentity?.avatar_url) void ensureAvatars([myIdentity.avatar_url]).catch(() => {});
  }, [myIdentity?.avatar_url, ensureAvatars]);

  async function handleStartGroup() {
    if (!groupName.trim() || !groupUsernames.trim()) return;
    setFormError(null);
    setSubmitting(true);
    try {
      const { conversationId, error } = await createGroupConversation(groupName, groupUsernames.split(','));
      if (error || !conversationId) {
        setFormError(error ?? 'Something went wrong.');
        return;
      }
      closeSheet();
      router.push({ pathname: '/conversation', params: { id: conversationId } });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <GestureHandlerRootView style={styles.page}>
      <StatusRow
        pull={pull}
        onExpand={() => {
          pull.value = withSpring(TRAY_HEIGHT, spring);
        }}
        onOpenComposer={() => setComposerOpen(true)}
        onOpenProfile={onOpenProfile}
        renderLayout={(stack, tray) => (
          <>
          <View style={styles.pageHeader}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
              <MenuButton />
              <Text style={[styles.pageTitle, { color: colors.ink, fontFamily: titleFont }]}>Chats</Text>
              {stack}
            </View>
            <View style={styles.headerIcons}>
              <Pressable onPress={() => void load()} android_ripple={ripple} accessibilityLabel="Refresh chats" style={styles.headerIconButton}>
                <Ionicons name="refresh" size={22} color={colors.ink} />
              </Pressable>
              <Pressable onPress={onOpenFriends} android_ripple={ripple} accessibilityLabel="Friends" style={styles.headerIconButton}>
                <Ionicons name="people-outline" size={24} color={colors.ink} />
                {requestCount > 0 ? (
                  <View
                    style={{
                      position: 'absolute',
                      top: 4,
                      right: 2,
                      minWidth: 17,
                      height: 17,
                      borderRadius: 9,
                      paddingHorizontal: 4,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: colors.accent,
                    }}>
                    <Text style={{ color: colors.onAccent, fontSize: 11, fontWeight: '700' }}>
                      {requestCount > 9 ? '9+' : requestCount}
                    </Text>
                  </View>
                ) : null}
              </Pressable>
              <Pressable onPress={onOpenProfile} android_ripple={ripple} accessibilityLabel="My profile" style={styles.headerIconButton}>
                <Avatar
                  label={myIdentity?.display_name || myIdentity?.username || 'Me'}
                  size={32}
                  photoUrl={myIdentity?.avatar_url ? photoUrls.get(myIdentity.avatar_url) : undefined}
                />
              </Pressable>
            </View>
          </View>
      <GestureDetector gesture={pan}>
      <View style={{ flex: 1 }} collapsable={false}>
      {tray}
      <Animated.View style={[{ flex: 1, backgroundColor: colors.background }, sheetStyle]}>
      <GestureDetector gesture={nativeScroll}>
      <Animated.ScrollView
        animatedProps={listProps}
        scrollEventThrottle={16}
        onScroll={onScroll}
        bounces={false}
        overScrollMode="never"
        contentContainerStyle={styles.list}
        showsVerticalScrollIndicator={false}>
        <View style={[styles.search, { backgroundColor: colors.surface }]}>
          <Ionicons name="search" size={20} color={colors.muted} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search chats"
            placeholderTextColor={colors.muted}
            style={[styles.searchInput, { color: colors.ink }]}
          />
          {search ? (
            <Pressable onPress={() => setSearch('')} hitSlop={10} accessibilityLabel="Clear search">
              <Ionicons name="close" size={20} color={colors.muted} />
            </Pressable>
          ) : null}
        </View>
        {loading ? (
          <ChatListSkeleton />
        ) : conversations.length === 0 ? (
          <EmptyState
            title="No chats yet"
            message="Add a friend and say hello."
            action="Add friend"
            onAction={() => router.push('/add-friend')}
          />
        ) : search.trim() &&
          !conversations.some((c) => c.display_title.toLowerCase().includes(search.trim().toLowerCase())) ? (
          <EmptyState title="No matches" message="No chat has that name." />
        ) : (
          conversations
            .filter((c) => c.display_title.toLowerCase().includes(search.trim().toLowerCase()))
            .map((conversation) => {
              const count = unread[conversation.conversation_id] ?? 0;
              return (
                <Pressable
                  key={conversation.conversation_id}
                  onPress={() => router.push({ pathname: '/conversation', params: { id: conversation.conversation_id } })}
                  android_ripple={{ color: colors.surface }}
                  style={({ pressed }) => [styles.chatRow, pressed && Platform.OS === 'ios' && { backgroundColor: colors.surface }]}>
                  <Avatar
                    label={conversation.display_title}
                    size={56}
                    photoUrl={conversation.other_avatar_url ? photoUrls.get(conversation.other_avatar_url) : undefined}
                  />
                  <View style={styles.chatRowInfo}>
                    <View style={styles.chatLine}>
                      <Text style={[styles.chatName, { color: colors.ink }]} numberOfLines={1}>
                        {conversation.display_title}
                      </Text>
                      <Text style={[styles.chatTime, { color: count ? colors.personal : colors.muted }]}>
                        {timeAgo(conversation.last_message_at)}
                      </Text>
                    </View>
                    <View style={styles.chatLine}>
                      <Text style={[styles.chatPreview, { color: colors.muted }]} numberOfLines={1}>
                        {conversation.last_message_body ?? 'Say hello'}
                      </Text>
                      {count ? (
                        <View style={[styles.badge, { backgroundColor: colors.accent }]}>
                          <Text style={[styles.badgeText, { color: colors.onAccent }]}>{count > 99 ? '99+' : count}</Text>
                        </View>
                      ) : null}
                    </View>
                  </View>
                </Pressable>
              );
            })
        )}
      </Animated.ScrollView>
      </GestureDetector>
      </Animated.View>
      </View>
      </GestureDetector>
          </>
        )}
      />
      <StatusComposer visible={composerOpen} onClose={() => setComposerOpen(false)} />


      <Pressable
        onPress={() => setNewChatOpen(true)}
        accessibilityLabel="New chat"
        style={({ pressed }) => [styles.fab, { backgroundColor: colors.accent, transform: [{ scale: pressed ? 0.92 : 1 }] }]}>
        <Ionicons name="chatbubble-ellipses" size={26} color={colors.onAccent} />
      </Pressable>

      <Modal visible={newChatOpen} transparent animationType="slide" onRequestClose={closeSheet}>
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <View style={styles.sheetBackdrop}>
            <Pressable style={styles.sheetBackdropTap} onPress={closeSheet} />
            <View style={[styles.sheet, { backgroundColor: colors.background }]}>
              <View style={styles.sheetHeader}>
                <View style={styles.sheetTabs}>
                  <TextButton title="New chat" onPress={() => setMode('chat')} />
                  <TextButton title="New group" onPress={() => setMode('group')} />
                  <TextButton title={'Join with code'} onPress={() => { closeSheet(); router.push('/join'); }} />
                </View>
                <Pressable onPress={closeSheet} hitSlop={12}>
                  <Ionicons name="close" size={24} color={colors.ink} />
                </Pressable>
              </View>

              {mode === 'chat' ? (
                <View style={styles.form}>
                  <Field label="Friend's username" value={username} onChangeText={setUsername} editable={!submitting} />
                  <ErrorMessage message={formError} />
                  <Button title="Start chat" onPress={handleStartChat} loading={submitting} disabled={!username.trim()} />
                </View>
              ) : (
                <View style={styles.form}>
                  <Field label="Group name" value={groupName} onChangeText={setGroupName} editable={!submitting} />
                  <Field
                    label="Friends to add (usernames, comma separated)"
                    value={groupUsernames}
                    onChangeText={setGroupUsernames}
                    editable={!submitting}
                  />
                  <ErrorMessage message={formError} />
                  <Button
                    title="Create group"
                    onPress={handleStartGroup}
                    loading={submitting}
                    disabled={!groupName.trim() || !groupUsernames.trim()}
                  />
                </View>
              )}
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </GestureHandlerRootView>
  );
}

/** Personal opens directly into this: a WhatsApp/Telegram-style chat list. */
export default function PersonalHome() {
  return (
      <PersonalHomeScreen />
  );
}

function PersonalHomeScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();

  return (
    <View style={{ flex: 1, paddingTop: insets.top, backgroundColor: colors.background }}>
      <ChatsPage
        onOpenFriends={() => router.push('/friends')}
        onOpenProfile={() => router.push('/edit-profile-personal')}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, paddingTop: 12 },
  pageHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 16,
    marginBottom: 8,
  },
  headerIcons: { flexDirection: 'row' },
  headerIconButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  statusRow: { paddingVertical: 4, flexGrow: 0, height: TRAY_HEIGHT },
  statusItem: { alignItems: 'center', width: 68, gap: 4, marginHorizontal: 4 },
  statusPlus: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
  },
  statusLabel: { fontSize: 12, textAlign: 'center' },
  list: { paddingHorizontal: 16, paddingBottom: 100 },
  pageTitle: { fontSize: 22, fontWeight: '700' },
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 44, borderRadius: 22, paddingHorizontal: 16, marginBottom: 6 },
  searchInput: { flex: 1, fontSize: 16, paddingVertical: 0 },
  chatLine: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  badge: { minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center' },
  badgeText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  chatRow: { flexDirection: 'row', alignItems: 'center', gap: 16, height: 72, marginHorizontal: -16, paddingHorizontal: 16 },
  chatRowInfo: { flex: 1, gap: 5 },
  chatName: { flex: 1, fontSize: 16.5, fontWeight: '600' },
  chatPreview: { flex: 1, fontSize: 14.5 },
  chatTime: { fontSize: 12 },
  avatar: { alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#ffffff', fontWeight: '700' },
  fab: {
    position: 'absolute',
    right: 20,
    bottom: 28,
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 4,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
  },
  sheetBackdrop: { flex: 1, justifyContent: 'flex-end' },
  sheetBackdropTap: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  sheet: { borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, gap: 16 },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sheetTabs: { flexDirection: 'row', gap: 16 },
  form: { gap: 8 },
});