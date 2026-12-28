import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { type ComponentRef, useMemo, useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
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
import { useUnreadCounts } from '../../../lib/unread';
import { useTheme } from '../../../theme';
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

function StatusRow({
  onOpenComposer,
  onOpenProfile,
  scrollY,
  onExpand,
  renderLayout,
}: {
  scrollY: Animated.Value;
  onExpand: () => void;
  renderLayout: (stack: React.ReactNode, tray: React.ReactNode) => React.ReactNode;
  onOpenComposer: () => void;
  onOpenProfile: () => void;
}) {
  const { colors } = useTheme();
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
          <Animated.View
            style={{
              opacity: scrollY.interpolate({ inputRange: [TRAY_HEIGHT * 0.5, TRAY_HEIGHT], outputRange: [0, 1], extrapolate: 'clamp' }),
              transform: [{ translateY: scrollY.interpolate({ inputRange: [TRAY_HEIGHT * 0.5, TRAY_HEIGHT], outputRange: [14, 0], extrapolate: 'clamp' }) }],
            }}>
          <Pressable onPress={onExpand} accessibilityLabel="Show stories" style={{ flexDirection: 'row' }}>
            {[...(mine ? [mine] : []), ...others].slice(0, 3).map((group, index) => (
              <View key={group[0].author_identity_id} style={{ marginLeft: index ? -12 : 0, zIndex: 3 - index }}>
                <Avatar
                  label={group[0].author_display_name || group[0].author_username}
                  size={30}
                  ringColor={group.every((s) => seen.has(s.id)) ? colors.muted : colors.personal}
                  photoUrl={group[0].author_avatar_url ? photoUrls.get(group[0].author_avatar_url) : undefined}
                />
              </View>
            ))}
          </Pressable>
          </Animated.View>
        ) : null,
        <Animated.View
          style={{
            height: TRAY_HEIGHT,
            marginHorizontal: -16,
            opacity: scrollY.interpolate({ inputRange: [0, TRAY_HEIGHT * 0.8], outputRange: [1, 0], extrapolate: 'clamp' }),
            transform: [{ scale: scrollY.interpolate({ inputRange: [0, TRAY_HEIGHT], outputRange: [1, 0.7], extrapolate: 'clamp' }) }],
          }}>
        <ScrollView
          horizontal
          nestedScrollEnabled
          directionalLockEnabled
          showsHorizontalScrollIndicator={false}
          style={styles.statusRow}
        >
          <Pressable onPress={handleOwnPress} onLongPress={addStatus} style={styles.statusItem}>
            <View>
              <Avatar label={myIdentity?.display_name || myIdentity?.username || 'Me'} size={56} ringColor={mine ? colors.personal : undefined} photoUrl={myPhotoUrl} />
              <Pressable
                onPress={addStatus}
                hitSlop={8}
                accessibilityLabel="Add status"
                style={[styles.statusPlus, { backgroundColor: colors.personal, borderColor: colors.background }]}>
                <Ionicons name="add" size={12} color="#ffffff" />
              </Pressable>
            </View>
            <Text style={[styles.statusLabel, { color: colors.muted }]}>My status</Text>
          </Pressable>

          {others.map((group, index) => {
            const status = group[0];
            return (
              <Pressable key={status.author_identity_id} onPress={() => open(others, index)} style={styles.statusItem}>
                <Avatar
                  label={status.author_display_name || status.author_username}
                  size={56}
                  ringColor={group.every((s) => seen.has(s.id)) ? colors.muted : colors.personal}
                  photoUrl={status.author_avatar_url ? photoUrls.get(status.author_avatar_url) : undefined}
                />
                <Text style={[styles.statusLabel, { color: colors.ink }]} numberOfLines={1}>
                  {status.author_display_name || status.author_username}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
        </Animated.View>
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

  const scrollY = useRef(new Animated.Value(0)).current;
  const startedUp = useRef(false);
  const [listHeight, setListHeight] = useState(0);
  const listRef = useRef<ComponentRef<typeof ScrollView>>(null);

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
    <View style={styles.page}>
      <StatusRow
        scrollY={scrollY}
        onExpand={() => listRef.current?.scrollTo({ y: 0, animated: true })}
        onOpenComposer={() => setComposerOpen(true)}
        onOpenProfile={onOpenProfile}
        renderLayout={(stack, tray) => (
          <>
          <View style={styles.pageHeader}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
              <MenuButton />
              <Title>Chats</Title>
              {stack}
            </View>
            <View style={styles.headerIcons}>
              <Pressable onPress={() => void load()} hitSlop={10} style={styles.headerIconButton}>
                <Ionicons name="refresh" size={22} color={colors.ink} />
              </Pressable>
              <Pressable onPress={onOpenFriends} hitSlop={10} style={styles.headerIconButton}>
                <Ionicons name="people-outline" size={24} color={colors.ink} />
                {requestCount > 0 ? (
                  <View
                    style={{
                      position: 'absolute',
                      top: -4,
                      right: -6,
                      minWidth: 17,
                      height: 17,
                      borderRadius: 9,
                      paddingHorizontal: 4,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: colors.error,
                    }}>
                    <Text style={{ color: '#FFFFFF', fontSize: 11, fontWeight: '700' }}>
                      {requestCount > 9 ? '9+' : requestCount}
                    </Text>
                  </View>
                ) : null}
              </Pressable>
            </View>
          </View>
      <Animated.ScrollView
        ref={listRef}
        scrollEventThrottle={16}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], { useNativeDriver: true })}
        // Let go halfway and the tray settles fully open or fully closed.
        snapToOffsets={[0, TRAY_HEIGHT]}
        snapToEnd={false}
        onContentSizeChange={(w, h) => { if (!startedUp.current && listHeight > 0 && h >= listHeight + TRAY_HEIGHT) { startedUp.current = true; listRef.current?.scrollTo({ y: TRAY_HEIGHT, animated: false }); } }}
        onLayout={(e) => setListHeight(e.nativeEvent.layout.height)}
        // Always a little taller than the screen, so even a few chats can be scrolled.
        contentContainerStyle={[styles.list, listHeight > 0 && { minHeight: listHeight + TRAY_HEIGHT }]}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void load()} tintColor={colors.ink} />}>
        {tray}
        {loading ? (
          <ActivityIndicator color={colors.ink} />
        ) : conversations.length === 0 ? (
          <Body muted>No chats yet. Tap the people icon to add a friend, or the chat button to start one.</Body>
        ) : (
          conversations.map((conversation) => (
            <Pressable
              key={conversation.conversation_id}
              onPress={() => router.push({ pathname: '/conversation', params: { id: conversation.conversation_id } })}
              style={({ pressed }) => [styles.chatRow, pressed && { opacity: 0.6 }]}>
              <Avatar
                label={conversation.display_title}
                photoUrl={conversation.other_avatar_url ? photoUrls.get(conversation.other_avatar_url) : undefined}
              />
              <View style={styles.chatRowInfo}>
                <Text style={[styles.chatName, { color: colors.ink }]} numberOfLines={1}>
                  {conversation.display_title}
                </Text>
                <Text style={[styles.chatPreview, { color: colors.muted }]} numberOfLines={1}>
                  {conversation.last_message_body ?? 'Say hello'}
                </Text>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 4 }}>
                <Text
                  style={[
                    styles.chatTime,
                    { color: unread[conversation.conversation_id] ? colors.personal : colors.muted },
                  ]}>
                  {timeAgo(conversation.last_message_at)}
                </Text>
                {unread[conversation.conversation_id] ? (
                  <View
                    style={{
                      minWidth: 20,
                      height: 20,
                      borderRadius: 10,
                      paddingHorizontal: 6,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: colors.personal,
                    }}>
                    <Text style={{ color: '#FFFFFF', fontSize: 11, fontWeight: '700' }}>
                      {unread[conversation.conversation_id] > 99 ? '99+' : unread[conversation.conversation_id]}
                    </Text>
                  </View>
                ) : null}
              </View>
            </Pressable>
          ))
        )}
      </Animated.ScrollView>
          </>
        )}
      />
      <StatusComposer visible={composerOpen} onClose={() => setComposerOpen(false)} />


      <Pressable
        onPress={() => setNewChatOpen(true)}
        style={[styles.fab, { backgroundColor: colors.personal }]}>
        <Ionicons name="chatbubble-ellipses" size={26} color="#ffffff" />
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
    </View>
  );
}

/** Personal opens directly into this: a WhatsApp/Telegram-style chat list. */
export default function PersonalHome() {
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
  headerIcons: { flexDirection: 'row', gap: 8 },
  headerIconButton: { padding: 4 },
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
  list: { paddingHorizontal: 16, paddingBottom: 100, gap: 4 },
  chatRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  chatRowInfo: { flex: 1, gap: 2 },
  chatName: { fontSize: 16, fontWeight: '700' },
  chatPreview: { fontSize: 14 },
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