import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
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
import { sendFriendRequest } from '../../../lib/friends';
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
import { useTheme } from '../../../theme';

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
function StatusRow({
  onOpenComposer,
  onOpenProfile,
}: {
  onOpenComposer: () => void;
  onOpenProfile: () => void;
}) {
  const { colors } = useTheme();
  const { identities } = useIdentities();
  const myIdentity = identityFor(identities, 'personal');
  const [statuses, setStatuses] = useState<Status[]>([]);
  const { urls: photoUrls, ensure: ensureAvatars } = useAvatarUrlCache();
  const [viewing, setViewing] = useState<Status | null>(null);

  const load = useCallback(async () => {
    try {
      const fetched = await fetchVisibleStatuses();
      setStatuses(fetched);

      const paths = fetched.map((s) => s.author_avatar_url).filter((p): p is string => Boolean(p));
      if (myIdentity?.avatar_url) paths.push(myIdentity.avatar_url);
      if (paths.length > 0) await ensureAvatars(paths);
    } catch {
      // Quiet failure: the row stays with initials.
    }
  }, [myIdentity?.avatar_url, ensureAvatars]);

  useEffect(() => {
    load();
  }, [load]);

  function handleOwnPress() {
    Alert.alert('My status', undefined, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Post a status', onPress: onOpenComposer },
      { text: 'Edit profile', onPress: onOpenProfile },
    ]);
  }

  const myPhotoUrl = myIdentity?.avatar_url ? photoUrls.get(myIdentity.avatar_url) : undefined;

  return (
    <>
      <ScrollView
        horizontal
        nestedScrollEnabled
        directionalLockEnabled
        showsHorizontalScrollIndicator={false}
        style={styles.statusRow}
      >
        <Pressable onPress={handleOwnPress} style={styles.statusItem}>
          <View>
            <Avatar label={myIdentity?.display_name || myIdentity?.username || 'Me'} size={56} photoUrl={myPhotoUrl} />
            <View style={[styles.statusPlus, { backgroundColor: colors.personal, borderColor: colors.background }]}>
              <Ionicons name="add" size={12} color="#ffffff" />
            </View>
          </View>
          <Text style={[styles.statusLabel, { color: colors.muted }]}>My status</Text>
        </Pressable>

        {statuses.map((status) => (
          <Pressable key={status.id} onPress={() => setViewing(status)} style={styles.statusItem}>
            <Avatar
              label={status.author_display_name || status.author_username}
              size={56}
              ringColor={colors.personal}
              photoUrl={status.author_avatar_url ? photoUrls.get(status.author_avatar_url) : undefined}
            />
            <Text style={[styles.statusLabel, { color: colors.ink }]} numberOfLines={1}>
              {status.author_display_name || status.author_username}
            </Text>
          </Pressable>
        ))}
      </ScrollView>

      <Modal visible={viewing !== null} transparent animationType="fade" onRequestClose={() => setViewing(null)}>
        <Pressable style={styles.statusViewerBackdrop} onPress={() => setViewing(null)}>
          <View style={[styles.statusViewerCard, { backgroundColor: colors.ink }]}>
            <Text style={[styles.statusViewerName, { color: colors.background }]}>
              {viewing?.author_display_name || viewing?.author_username}
            </Text>
            <Text style={[styles.statusViewerBody, { color: colors.background }]}>{viewing?.body}</Text>
          </View>
        </Pressable>
      </Modal>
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
      try {
        const fetched = await fetchConversations();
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
    [ensureAvatars]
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
      <View style={styles.pageHeader}>
        <Title>Chats</Title>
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

      <StatusRow onOpenComposer={() => setComposerOpen(true)} onOpenProfile={onOpenProfile} />
      <StatusComposer visible={composerOpen} onClose={() => setComposerOpen(false)} />

      <ScrollView
        contentContainerStyle={styles.list}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void load()} tintColor={colors.ink} />}>
        {loading ? (
          <ActivityIndicator color={colors.ink} />
        ) : conversations.length === 0 ? (
          <Body muted>No chats yet. Swipe left to find a friend, or tap + to start one.</Body>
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
                  {conversation.participant_count > 2 ? ` (${conversation.participant_count})` : ''}
                </Text>
                <Text style={[styles.chatPreview, { color: colors.muted }]} numberOfLines={1}>
                  {conversation.last_message_body ?? 'Say hello'}
                </Text>
              </View>
              <Text style={[styles.chatTime, { color: colors.muted }]}>
                {timeAgo(conversation.last_message_at)}
              </Text>
            </Pressable>
          ))
        )}
      </ScrollView>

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

function SearchPage() {
  const { colors } = useTheme();
  const [searchUsername, setSearchUsername] = useState('');
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const [sent, setSent] = useState(false);

  async function handleAddFriend() {
    if (!searchUsername.trim()) return;
    setSearchError(null);
    setSent(false);
    setSearching(true);
    try {
      const { error } = await sendFriendRequest(searchUsername);
      if (error) {
        setSearchError(error);
        return;
      }
      setSent(true);
      setSearchUsername('');
    } finally {
      setSearching(false);
    }
  }

  return (
    <View style={styles.page}>
      <View style={styles.pageHeader}>
        <Ionicons name="search" size={22} color={colors.muted} />
        <Title>Search</Title>
      </View>
      <ScrollView contentContainerStyle={styles.searchContent} showsVerticalScrollIndicator={false}>
        <Body muted>Find a friend by their exact username and send a request.</Body>
        <View style={styles.form}>
          <Field
            label="Username"
            value={searchUsername}
            onChangeText={(text) => {
              setSearchUsername(text);
              setSent(false);
            }}
            editable={!searching}
          />
          <ErrorMessage message={searchError} />
          {sent && <Body muted>Request sent.</Body>}
          <Button title="Send request" onPress={handleAddFriend} loading={searching} disabled={!searchUsername.trim()} />
        </View>
      </ScrollView>
    </View>
  );
}

/** Personal opens directly into this: a WhatsApp/Telegram-style chat list. */
export default function PersonalHome() {
  const { colors } = useTheme();
  const router = useRouter();
  const { width } = useWindowDimensions();

  return (
    <ScrollView
      horizontal
      pagingEnabled
      nestedScrollEnabled
      directionalLockEnabled
      showsHorizontalScrollIndicator={false}
      style={{ backgroundColor: colors.background }}
    >
      <View style={{ width }}>
        <ChatsPage
          onOpenFriends={() => router.push('/friends')}
          onOpenProfile={() => router.push('/edit-profile-personal')}
        />
      </View>
      <View style={{ width }}>
        <SearchPage />
      </View>
    </ScrollView>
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
  statusRow: { paddingHorizontal: 12, paddingVertical: 4, flexGrow: 0, maxHeight: 92 },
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
  statusViewerBackdrop: {
    flex: 1,
    backgroundColor: '#000000cc',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  statusViewerCard: {
    width: '100%',
    borderRadius: 16,
    padding: 24,
    gap: 12,
    minHeight: 200,
    justifyContent: 'center',
  },
  statusViewerName: { fontSize: 16, fontWeight: '700' },
  statusViewerBody: { fontSize: 20 },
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
  searchContent: { paddingHorizontal: 16, gap: 12, paddingBottom: 40 },
});