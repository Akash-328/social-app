import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import {
  Body,
  Button,
  ErrorMessage,
  Screen,
  Title,
} from '../../../components/basics';
import {
  blockInPersonal,
  fetchBlockedInPersonal,
  fetchFriends,
  fetchIncomingRequests,
  fetchOutgoingRequests,
  removeFriendship,
  respondToRequest,
  unblock,
  type FriendEntry,
} from '../../../lib/friends';
import { useFriendshipChanges } from '../../../lib/friend-requests';
import { startOrGetConversation } from '../../../lib/messaging';
import { createAvatarSignedUrls } from '../../../lib/profile';
import { useTheme } from '../../../theme';

type Data = {
  friends: FriendEntry[];
  incoming: FriendEntry[];
  outgoing: FriendEntry[];
  blocked: FriendEntry[];
};

type TabKey = 'friends' | 'requests' | 'blocked';

type RequestItem = {
  kind: 'incoming' | 'outgoing';
  entry: FriendEntry;
};

function AvatarCircle({
  entry,
  avatarUri,
  size = 46,
}: {
  entry: FriendEntry;
  avatarUri?: string | null;
  size?: number;
}) {
  const { colors } = useTheme();
  const initial = (entry.display_name || entry.username || '?').trim().charAt(0).toUpperCase();

  if (avatarUri) {
    return (
      <Image
        source={{ uri: avatarUri }}
        style={{ width: size, height: size, borderRadius: size / 2 }}
      />
    );
  }

  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: colors.personal,
        alignItems: 'center',
        justifyContent: 'center',
      }}>
      <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: size * 0.42 }}>
        {initial}
      </Text>
    </View>
  );
}

export default function Friends() {
  const { colors } = useTheme();
  const router = useRouter();

  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<TabKey>('friends');
  const [search, setSearch] = useState('');

  const [blockUsername, setBlockUsername] = useState('');

  const [blocking, setBlocking] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [openingUsername, setOpeningUsername] = useState<string | null>(null);

  const [actionError, setActionError] = useState<string | null>(null);
  const [avatarUrls, setAvatarUrls] = useState<Record<string, string>>({});
  const avatarCacheRef = useRef<Map<string, string>>(new Map());

  const hydrateAvatars = useCallback(async (groups: FriendEntry[][]) => {
    const paths = [...new Set(
      groups
        .flat()
        .map((entry) => entry.avatar_url)
        .filter((path): path is string => Boolean(path))
    )].filter((path) => !avatarCacheRef.current.has(path));

    if (paths.length === 0) return;

    try {
      const signed = await createAvatarSignedUrls(paths);
      for (const [path, uri] of signed) {
        avatarCacheRef.current.set(path, uri);
      }
      setAvatarUrls(Object.fromEntries(avatarCacheRef.current));
    } catch {
      // Avatars gracefully fall back to initials.
    }
  }, []);

  const load = useCallback(async (showLoading = true) => {
    if (showLoading) setLoading(true);
    try {
      const [friends, incoming, outgoing, blocked] = await Promise.all([
        fetchFriends(),
        fetchIncomingRequests(),
        fetchOutgoingRequests(),
        fetchBlockedInPersonal(),
      ]);
      const next = { friends, incoming, outgoing, blocked };
      setData(next);
      void hydrateAvatars([friends, incoming, outgoing, blocked]);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not load friends.');
    } finally {
      if (showLoading) setLoading(false);
    }
  }, [hydrateAvatars]);

  // Reload every time this screen is shown, e.g. after adding someone.
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  // Update the lists live when a request arrives or is answered.
  useFriendshipChanges(() => void load(false));

  async function openChatWith(usernameToOpen: string) {
    const key = usernameToOpen.trim().toLowerCase();
    if (!key || openingUsername) return;

    setActionError(null);
    setOpeningUsername(key);

    try {
      const { conversationId, error } = await startOrGetConversation(key);
      if (error || !conversationId) {
        setActionError(error ?? 'Could not open that chat.');
        return;
      }

      router.push({ pathname: '/conversation', params: { id: conversationId } });
    } finally {
      setOpeningUsername(null);
    }
  }

  async function handleRespond(entry: FriendEntry, accept: boolean) {
    setActionError(null);
    setBusyId(entry.friendship_id);
    try {
      const { error } = await respondToRequest(entry.friendship_id, accept);
      if (error) {
        setActionError(error);
        return;
      }

      await load(false);

      if (accept) {
        setActiveTab('friends');
        Alert.alert(
          'Friend added',
          `You and ${entry.display_name || entry.username} are now friends.`,
          [
            { text: 'Later', style: 'cancel' },
            {
              text: 'Message',
              onPress: () => void openChatWith(entry.username),
            },
          ]
        );
      }
    } finally {
      setBusyId(null);
    }
  }

  async function handleRemoveConnection(entry: FriendEntry, outgoing = false) {
    setActionError(null);
    setBusyId(entry.friendship_id);
    try {
      const { error } = await removeFriendship(entry.friendship_id);
      if (error) {
        setActionError(error);
        return;
      }
      void load(false);
      if (outgoing) setActionError('Friend request cancelled.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleBlock(entry: FriendEntry) {
    setActionError(null);
    setBusyId(entry.friendship_id);
    try {
      const { error } = await blockInPersonal(entry.username);
      if (error) {
        setActionError(error);
        return;
      }
      setData((current) =>
        current
          ? {
              ...current,
              friends: current.friends.filter((item) => item.identity_id !== entry.identity_id),
              incoming: current.incoming.filter((item) => item.identity_id !== entry.identity_id),
              outgoing: current.outgoing.filter((item) => item.identity_id !== entry.identity_id),
            }
          : current
      );
      void load(false);
    } finally {
      setBusyId(null);
    }
  }

  function confirmFriendActions(entry: FriendEntry) {
    Alert.alert(entry.display_name || entry.username, `@${entry.username}`, [
      {
        text: 'Message',
        onPress: () => void openChatWith(entry.username),
      },
      {
        text: 'Unfriend',
        style: 'destructive',
        onPress: () => {
          Alert.alert('Remove friend?', `Remove ${entry.display_name || entry.username}?`, [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Remove',
              style: 'destructive',
              onPress: () => void handleRemoveConnection(entry),
            },
          ]);
        },
      },
      {
        text: 'Block',
        style: 'destructive',
        onPress: () => {
          Alert.alert('Block user?', `They will no longer be able to message you.`, [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Block',
              style: 'destructive',
              onPress: () => void handleBlock(entry),
            },
          ]);
        },
      },
      { text: 'Cancel', style: 'cancel' },
    ]);
  }

  async function handleBlockByUsername() {
    setActionError(null);
    if (!blockUsername.trim()) return;

    setBlocking(true);
    try {
      const { error } = await blockInPersonal(blockUsername);
      if (error) {
        setActionError(error);
        return;
      }
      setBlockUsername('');
      void load(false);
    } finally {
      setBlocking(false);
    }
  }

  async function handleUnblock(identityId: string) {
    setActionError(null);
    setBusyId(identityId);
    try {
      const { error } = await unblock(identityId);
      if (error) {
        setActionError(error);
        return;
      }
      void load(false);
    } finally {
      setBusyId(null);
    }
  }

  function avatarFor(entry: FriendEntry) {
    return entry.avatar_url ? avatarUrls[entry.avatar_url] : null;
  }

  const incoming = data?.incoming ?? [];
  const outgoing = data?.outgoing ?? [];
  const friends = data?.friends ?? [];
  const blocked = data?.blocked ?? [];

  const filteredFriends = friends.filter((entry) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      entry.username.toLowerCase().includes(q) ||
      (entry.display_name || '').toLowerCase().includes(q)
    );
  });

  const requestItems: RequestItem[] = [
    ...incoming.map((entry) => ({ kind: 'incoming' as const, entry })),
    ...outgoing.map((entry) => ({ kind: 'outgoing' as const, entry })),
  ];

  return (
    <Screen scroll={false}>
      <View style={styles.page}>
        <View style={styles.topBar}>
          <Pressable onPress={() => router.back()} hitSlop={10} style={styles.iconButton}>
            <Ionicons name="arrow-back" size={23} color={colors.ink} />
          </Pressable>
          <View style={styles.topTitleWrap}>
            <Title>Friends</Title>
          </View>
          <Pressable
            onPress={() => void load(false)}
            hitSlop={10}
            style={styles.iconButton}
            accessibilityLabel="Refresh friends">
            <Ionicons name="refresh" size={21} color={colors.personal} />
          </Pressable>
        </View>

        <View style={styles.topActionsRow}>
          <Pressable
            onPress={() => router.push('/add-friend')}
            style={[styles.actionChip, { backgroundColor: colors.personal }]}>
            <Ionicons name="person-add" size={16} color="#FFFFFF" />
            <Text style={styles.actionChipText}>Add friend</Text>
          </Pressable>
        </View>

        <View style={[styles.tabsRow, { borderBottomColor: colors.border }]}>
          {(
            [
              { key: 'friends', label: 'Friends' },
              { key: 'requests', label: `Requests${incoming.length > 0 ? ` (${incoming.length})` : ''}` },
              { key: 'blocked', label: 'Blocked' },
            ] as { key: TabKey; label: string }[]
          ).map((tab) => {
            const selected = activeTab === tab.key;
            return (
              <Pressable
                key={tab.key}
                onPress={() => setActiveTab(tab.key)}
                style={[
                  styles.tabItem,
                  selected && { borderBottomColor: colors.personal, borderBottomWidth: 2.5 },
                ]}>
                <Text
                  style={[
                    styles.tabLabel,
                    { color: selected ? colors.personal : colors.muted },
                  ]}>
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <ErrorMessage message={actionError} />

        {loading && !data ? (
          <ActivityIndicator color={colors.ink} style={styles.centerLoader} />
        ) : activeTab === 'friends' ? (
          <FlatList
            data={filteredFriends}
            keyExtractor={(item) => item.friendship_id}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.listContent}
            initialNumToRender={18}
            windowSize={7}
            removeClippedSubviews={false}
            ListHeaderComponent={
              friends.length > 0 ? (
                <View style={[styles.searchBox, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                  <Ionicons name="search" size={17} color={colors.muted} />
                  <TextInput
                    value={search}
                    onChangeText={setSearch}
                    placeholder="Search friends"
                    placeholderTextColor={colors.muted}
                    autoCapitalize="none"
                    style={[styles.searchInput, { color: colors.ink }]}
                  />
                </View>
              ) : undefined
            }
            ListEmptyComponent={
              <Body muted>
                {friends.length === 0
                  ? 'No friends yet. Tap Add friend above or accept a request.'
                  : 'No friends match that search.'}
              </Body>
            }
            renderItem={({ item }) => {
              const isOpening = openingUsername === item.username.toLowerCase();
              return (
                <View style={[styles.personRow, { borderBottomColor: colors.border }]}>
                  <Pressable
                    style={styles.personMain}
                    onPress={() => void openChatWith(item.username)}
                    disabled={Boolean(openingUsername)}>
                    <AvatarCircle entry={item} avatarUri={avatarFor(item)} />
                    <View style={styles.personInfo}>
                      <Text style={[styles.personName, { color: colors.ink }]} numberOfLines={1}>
                        {item.display_name || item.username}
                      </Text>
                      <Text style={[styles.personSub, { color: colors.muted }]} numberOfLines={1}>
                        @{item.username} · tap to chat
                      </Text>
                    </View>
                  </Pressable>

                  <Pressable
                    onPress={() => void openChatWith(item.username)}
                    disabled={Boolean(openingUsername)}
                    style={[styles.chatButton, { backgroundColor: colors.personal + '18' }]}
                    accessibilityLabel={`Message ${item.username}`}>
                    {isOpening ? (
                      <ActivityIndicator size="small" color={colors.personal} />
                    ) : (
                      <Ionicons name="chatbubble" size={17} color={colors.personal} />
                    )}
                  </Pressable>

                  <Pressable
                    onPress={() => confirmFriendActions(item)}
                    hitSlop={8}
                    style={styles.moreButton}
                    accessibilityLabel="More actions">
                    <Ionicons name="ellipsis-vertical" size={19} color={colors.muted} />
                  </Pressable>
                </View>
              );
            }}
          />
        ) : activeTab === 'requests' ? (
          <FlatList
            data={requestItems}
            keyExtractor={(item) => `${item.kind}-${item.entry.friendship_id}`}
            contentContainerStyle={styles.listContent}
            ListEmptyComponent={<Body muted>No pending friend requests.</Body>}
            renderItem={({ item }) => {
              const entry = item.entry;
              const busy = busyId === entry.friendship_id;
              const isIncoming = item.kind === 'incoming';

              return (
                <View style={[styles.requestCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                  <View style={styles.requestHeader}>
                    <AvatarCircle entry={entry} avatarUri={avatarFor(entry)} size={44} />
                    <View style={styles.personInfo}>
                      <Text style={[styles.personName, { color: colors.ink }]} numberOfLines={1}>
                        {entry.display_name || entry.username}
                      </Text>
                      <Text style={[styles.personSub, { color: colors.muted }]} numberOfLines={1}>
                        @{entry.username} · {isIncoming ? 'wants to be friends' : 'request pending'}
                      </Text>
                    </View>
                  </View>

                  {isIncoming ? (
                    <View style={styles.requestButtons}>
                      <Pressable
                        onPress={() => void handleRespond(entry, true)}
                        disabled={busy}
                        style={[styles.primarySmallButton, { backgroundColor: colors.personal, opacity: busy ? 0.5 : 1 }]}>
                        <Text style={styles.primarySmallText}>Accept</Text>
                      </Pressable>
                      <Pressable
                        onPress={() => void handleRespond(entry, false)}
                        disabled={busy}
                        style={[styles.secondarySmallButton, { borderColor: colors.border, opacity: busy ? 0.5 : 1 }]}>
                        <Text style={[styles.secondarySmallText, { color: colors.ink }]}>Decline</Text>
                      </Pressable>
                      <Pressable
                        onPress={() => void handleBlock(entry)}
                        disabled={busy}
                        hitSlop={8}
                        style={styles.iconOnlyAction}>
                        <Ionicons name="ban-outline" size={20} color={colors.error} />
                      </Pressable>
                    </View>
                  ) : (
                    <View style={styles.requestButtons}>
                      <Text style={[styles.pendingText, { color: colors.muted }]}>Waiting for response</Text>
                      <Pressable
                        onPress={() => void handleRemoveConnection(entry, true)}
                        disabled={busy}
                        style={[styles.secondarySmallButton, { borderColor: colors.border, opacity: busy ? 0.5 : 1 }]}>
                        <Text style={[styles.secondarySmallText, { color: colors.ink }]}>Cancel request</Text>
                      </Pressable>
                    </View>
                  )}
                </View>
              );
            }}
          />
        ) : (
          <FlatList
            data={blocked}
            keyExtractor={(item) => item.identity_id}
            contentContainerStyle={styles.listContent}
            ListHeaderComponent={
              <View style={[styles.formCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                <Text style={[styles.blockLabel, { color: colors.ink }]}>Block by username</Text>
                <View style={styles.blockInputRow}>
                  <TextInput
                    value={blockUsername}
                    onChangeText={setBlockUsername}
                    placeholder="Username"
                    placeholderTextColor={colors.muted}
                    autoCapitalize="none"
                    style={[
                      styles.textInput,
                      styles.blockInputFlex,
                      { color: colors.ink, borderColor: colors.border },
                    ]}
                    editable={!blocking}
                  />
                </View>
                <Button
                  title="Block"
                  variant="secondary"
                  onPress={() => void handleBlockByUsername()}
                  loading={blocking}
                  disabled={!blockUsername.trim()}
                />
              </View>
            }
            ListEmptyComponent={<Body muted>Nobody blocked.</Body>}
            renderItem={({ item }) => (
              <View style={[styles.personRow, { borderBottomColor: colors.border }]}>
                <View style={styles.personMain}>
                  <AvatarCircle entry={item} size={40} />
                  <View style={styles.personInfo}>
                    <Text style={[styles.personName, { color: colors.ink }]}>{item.display_name || item.username}</Text>
                    <Text style={[styles.personSub, { color: colors.muted }]}>@{item.username}</Text>
                  </View>
                </View>
                <Pressable
                  onPress={() => void handleUnblock(item.identity_id)}
                  disabled={busyId === item.identity_id}
                  style={[styles.secondarySmallButton, { borderColor: colors.border }]}>
                  <Text style={[styles.secondarySmallText, { color: colors.ink }]}>Unblock</Text>
                </Pressable>
              </View>
            )}
          />
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
    gap: 10,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconButton: {
    padding: 6,
  },
  topTitleWrap: {
    flex: 1,
  },
  topActionsRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
  },
  actionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 18,
    paddingHorizontal: 13,
    paddingVertical: 8,
  },
  actionChipText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 13,
  },
  formCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    gap: 9,
  },
  textInput: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
  },
  tabsRow: {
    flexDirection: 'row',
    borderBottomWidth: 1,
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 10,
  },
  tabLabel: {
    fontSize: 14,
    fontWeight: '700',
  },
  centerLoader: {
    marginVertical: 40,
  },
  listContent: {
    paddingTop: 6,
    paddingBottom: 24,
    flexGrow: 1,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    marginBottom: 6,
  },
  searchInput: {
    flex: 1,
    paddingVertical: 10,
    fontSize: 15,
  },
  personRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    gap: 8,
  },
  personMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  personInfo: {
    flex: 1,
    gap: 3,
  },
  personName: {
    fontSize: 16,
    fontWeight: '600',
  },
  personSub: {
    fontSize: 13,
  },
  chatButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  moreButton: {
    paddingHorizontal: 4,
    paddingVertical: 8,
  },
  requestCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    marginTop: 8,
    gap: 12,
  },
  requestHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  requestButtons: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 8,
  },
  primarySmallButton: {
    borderRadius: 18,
    paddingHorizontal: 18,
    paddingVertical: 9,
  },
  primarySmallText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 13,
  },
  secondarySmallButton: {
    borderRadius: 18,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  secondarySmallText: {
    fontWeight: '600',
    fontSize: 13,
  },
  iconOnlyAction: {
    padding: 6,
  },
  pendingText: {
    flex: 1,
    fontSize: 12,
  },
  blockLabel: {
    fontSize: 14,
    fontWeight: '600',
  },
  blockInputRow: {
    flexDirection: 'row',
  },
  blockInputFlex: {
    flex: 1,
  },
});
