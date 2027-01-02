import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ComponentRef } from 'react';
import { AppState, Keyboard, useWindowDimensions,
  ScrollView,
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets, SafeAreaView } from 'react-native-safe-area-context';

import { ErrorMessage } from '../../../components/basics';
import { GroupInfo } from '../../../components/chat/group-info';
import { nameColor, useGroupMembers } from '../../../lib/groups';
import {
  blockInPersonal,
  respondToRequest,
  sendFriendRequest,
  unblock,
} from '../../../lib/friends';
import { identityFor, useIdentities } from '../../../lib/identities';
import {
  fetchConversations,
  deleteMessageForEveryone,
  fetchMessages,
  withGroupPhotos,
  fetchPinnedMessages,
  hideMessageForMe,
  pinMessage,
  subscribeToMessages,
  unpinMessage,
  type ConversationSummary,
  type Message,
  type PinnedMessage,
} from '../../../lib/messaging';
import { usePeerPresence } from '../../../lib/presence';
import { Appear, DateSeparator, MessageSkeleton, ReactionPill, SendButton } from '../../../components/ui/chat-motion';
import { playSound } from '../../../lib/feedback';
import { tapFeedback } from '../../../lib/haptics';
import { BigEmoji, isLoneEmoji } from '../../../components/ui/big-emoji';
import { ChatPhoto } from '../../../components/chat/chat-photo';
import { removePhoto } from '../../../lib/media';
import { ForwardSheet, MessageInfoSheet } from '../../../components/chat/sheets';
import { SwipeToReply } from '../../../components/chat/swipe-to-reply';
import { MORE_REACTIONS, QUICK_REACTIONS, useReactions } from '../../../lib/reactions';
import { discardMessage, onMessageSent, queueMessage, retryMessage, useOutbox } from '../../../lib/outbox';
import { readCache, writeCache } from '../../../lib/cache';
import { useTyping } from '../../../lib/typing';
import { statusFor, useMarkRead, useReceipts, type MessageStatus } from '../../../lib/receipts';
import {
  createSignedUrls,
  fetchAttachmentsForMessages,
  pickAndSendPhoto,
  savePhotoToGallery,
} from '../../../lib/photos';
import { createAvatarSignedUrls } from '../../../lib/profile';
import {
  clearPresentedConversationNotifications,
  getActiveConversationId,
  setActiveConversationId,
} from '../../../lib/push-notifications';
import { supabase } from '../../../lib/supabase';
import { spacing, useTheme, type Palette } from '../../../theme';

type ChatStyles = ReturnType<typeof createStyles>;

type Peer = {
  identityId: string;
  username: string;
  displayName: string;
  relation: 'friends' | 'request_sent' | 'request_received' | 'none';
  friendshipId: string | null;
  blockedByMe: boolean;
};

function formatBubbleTime(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

function ChatAvatar({
  label,
  size,
  photoUrl,
  color,
}: {
  label: string;
  size: number;
  photoUrl?: string | null;
  color: string;
}) {
  const initial = (label || '?').trim().charAt(0).toUpperCase();

  if (photoUrl) {
    return <Image source={{ uri: photoUrl }} style={{ width: size, height: size, borderRadius: size / 2 }} />;
  }

  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: color,
        alignItems: 'center',
        justifyContent: 'center',
      }}>
      <Text style={{ color: '#ffffff', fontWeight: '700', fontSize: size * 0.42 }}>{initial}</Text>
    </View>
  );
}

type BubbleProps = {
  message: Message;
  mine: boolean;
  photoUrl: string | null | undefined;
  repliedBody: string | undefined;
  senderName?: string;
  senderColor?: string;
  highlighted: boolean;
  styles: ChatStyles;
  onOpenMenu: (message: Message, pressY: number) => void;
  onOpenPhoto: (url: string) => void;
  status?: MessageStatus;
  reactions?: string;
  /** Position within a run of messages from the same person. */
  first: boolean;
  last: boolean;
  reactionsAreNew: boolean;
};

const MessageBubble = memo(function MessageBubble({
  message,
  mine,
  photoUrl,
  repliedBody,
  senderName,
  senderColor,
  highlighted,
  styles,
  onOpenMenu,
  onOpenPhoto,
  status,
  reactions,
  first,
  last,
  reactionsAreNew,
}: BubbleProps) {
  const deleted = Boolean(message.deleted_at);
  const big = !deleted && repliedBody === undefined && !message.forwarded && isLoneEmoji(message.body);

  // A story reply is stored as text; show the story part as its own card.
  const story = deleted ? null : /^Replied to (your story|“[\s\S]*?”):\n([\s\S]*)$/.exec(message.body);
  const shownBody = story ? story[2] : message.body;

  return (
    <View>
    <Pressable
      onLongPress={(event) => onOpenMenu(message, event.nativeEvent.pageY)}
      delayLongPress={250}
      style={({ pressed }) => [
        styles.bubble,
        mine ? styles.bubbleMine : styles.bubbleTheirs,
        !first && (mine ? styles.joinTopMine : styles.joinTopTheirs),
        !last && (mine ? styles.joinBottomMine : styles.joinBottomTheirs),
        pressed && styles.bubblePressed,
        big && styles.bubbleBare,
        !deleted && (photoUrl || message.body === '📷 Photo') ? styles.bubblePhoto : null,
        highlighted ? styles.bubbleHighlight : null,
      ]}>
      {senderName ? (
        <Text style={{ color: senderColor, fontSize: 13, fontWeight: '700' }}>{senderName}</Text>
      ) : null}
      {repliedBody !== undefined && (
        <View style={[styles.replyPreview, mine ? styles.replyPreviewMine : styles.replyPreviewTheirs]}>
          <Text
            style={[styles.replyPreviewText, mine ? styles.replyTextMine : styles.replyTextTheirs]}
            numberOfLines={1}>
            {repliedBody}
          </Text>
        </View>
      )}
      {message.forwarded && !deleted ? (
        <Text style={[styles.bubbleTime, mine ? styles.bubbleTimeMine : styles.bubbleTimeTheirs, { alignSelf: 'flex-start', fontStyle: 'italic' }]}>
          ↪ Forwarded
        </Text>
      ) : null}
      {story ? (
        <View style={styles.storyCard}>
          <Text style={styles.storyLabel}>◎ Story reply</Text>
          <Text style={[styles.replyPreviewText, mine ? styles.replyTextMine : styles.replyTextTheirs]} numberOfLines={2}>
            {story[1]}
          </Text>
        </View>
      ) : null}
      {!deleted && (photoUrl || message.body === '📷 Photo') ? (
        <ChatPhoto
          messageId={message.id}
          onOpen={onOpenPhoto}
          onLongPress={(pressY) => onOpenMenu(message, pressY)}
        />
      ) : big ? (
        <BigEmoji emoji={message.body.trim()} onLongPress={(pressY) => onOpenMenu(message, pressY)} />
      ) : (
        <Text
          style={[
            styles.bubbleText,
            mine ? styles.bubbleTextMine : styles.bubbleTextTheirs,
            deleted && styles.bubbleTextDeleted,
          ]}>
          {shownBody.split(/(@[a-z0-9_]{3,20})/g).map((part, i) =>
            i % 2 ? <Text key={i} style={mine ? styles.mentionMine : styles.mentionTheirs}>{part}</Text> : part
          )}
        </Text>
      )}
      <Text style={[styles.bubbleTime, mine ? styles.bubbleTimeMine : styles.bubbleTimeTheirs, big && styles.bareTime]}>
        {formatBubbleTime(message.created_at)}
        {status ? ' ' : ''}
        {status ? (
          <Ionicons
            name={
              status === 'pending'
                ? 'time-outline'
                : status === 'failed'
                  ? 'alert-circle'
                  : status === 'sent'
                    ? 'checkmark'
                    : 'checkmark-done'
            }
            size={14}
            color={status === 'failed' ? '#FF8A80' : big ? (status === 'read' ? '#3B82F6' : '#8A93A8') : status === 'read' ? '#6FE3FF' : '#ffffffb3'}
            accessibilityLabel={status === 'read' ? 'Seen' : status}
          />
        ) : null}
      </Text>
    </Pressable>
      {reactions ? (
        <ReactionPill
          animateIn={reactionsAreNew}
          text={reactions}
          style={[styles.reactionPill, mine ? styles.reactionPillMine : styles.reactionPillTheirs]}
          textStyle={styles.reactionPillText}
        />
      ) : null}
    </View>
  );
});

async function copyText(text: string) {
  try {
    // Loaded only when used, so an older app build shows a notice instead of crashing.
    const Clipboard = require('expo-clipboard') as typeof import('expo-clipboard');
    await Clipboard.setStringAsync(text);
  } catch {
    Alert.alert('Copy', 'Copying needs the latest app build.');
  }
}

// Chats opened since the app started, so reopening needs no waiting at all.
const seenChats = new Map<string, ConversationSummary>();

const INITIAL_MESSAGE_PAGE = 40;
const OLDER_MESSAGE_PAGE = 30;

async function fetchRecentMessages(conversationId: string): Promise<Message[]> {
  const { data, error } = await supabase
    .from('messages_for_me')
    .select('*')
    .eq('conversation_id', conversationId)
    .order('created_at', { ascending: false })
    .limit(INITIAL_MESSAGE_PAGE);

  if (error) throw error;
  return ((data ?? []) as Message[]).reverse();
}

async function fetchOlderMessagesPage(
  conversationId: string,
  beforeIso: string
): Promise<Message[]> {
  const { data, error } = await supabase
    .from('messages_for_me')
    .select('*')
    .eq('conversation_id', conversationId)
    .lt('created_at', beforeIso)
    .order('created_at', { ascending: false })
    .limit(OLDER_MESSAGE_PAGE);

  if (error) throw error;
  return ((data ?? []) as Message[]).reverse();
}

export default function Conversation() {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { identities } = useIdentities();
  const myIdentityId = identityFor(identities, 'personal')?.id;

  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(true);
  const [conversation, setConversation] = useState<ConversationSummary | null>(null);
  const [headerPhotoUrl, setHeaderPhotoUrl] = useState<string | null>(null);
  const [headerReady, setHeaderReady] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [peer, setPeer] = useState<Peer | null>(null);
  const [peerBusy, setPeerBusy] = useState(false);
  const [draft, setDraft] = useState('');
  const [sendingPhoto, setSendingPhoto] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [photoUrls, setPhotoUrls] = useState<Map<string, string>>(new Map());
  const [viewerUrl, setViewerUrl] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [replyingTo, setReplyingTo] = useState<Message | null>(null);
  const [pinned, setPinned] = useState<PinnedMessage[]>([]);
  const [pinnedBodies, setPinnedBodies] = useState<Record<string, string>>({});
  const [hasMoreMessages, setHasMoreMessages] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const loadingOlderRef = useRef(false);
  const [pendingJumpId, setPendingJumpId] = useState<string | null>(null);
  const [menuMessage, setMenuMessage] = useState<Message | null>(null);
  const [menuY, setMenuY] = useState(0);
  const [forwardId, setForwardId] = useState<string | null>(null);
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const [infoMessage, setInfoMessage] = useState<Message | null>(null);
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const [highlightedId, setHighlightedId] = useState<string | null>(null);

  const listRef = useRef<FlatList<Message>>(null);
  const photoUrlsRef = useRef<Map<string, string>>(new Map());
  photoUrlsRef.current = photoUrls;

  const title = conversation?.display_title ?? 'Chat';
  const isGroup = Boolean(conversation?.group_name);
  const group = useGroupMembers(id, isGroup);
  const memberNames = useMemo(
    () => new Map(group.members.map((m) => [m.id, m.name])),
    [group.members]
  );
  const peerName = peer ? peer.displayName || peer.username : '';

  async function loadPhotosFor(messageIds: string[]) {
    try {
      const attachments = await fetchAttachmentsForMessages(messageIds);
      if (attachments.size === 0) return;
      const signed = await createSignedUrls([...attachments.values()].map((a) => a.storagePath));
      setPhotoUrls((current) => {
        const next = new Map(current);
        for (const [messageId, attachment] of attachments) {
          const url = signed.get(attachment.storagePath);
          if (url) next.set(messageId, url);
        }
        return next;
      });
    } catch (loadError) {
      console.warn('Could not load photos:', loadError);
    }
  }

  async function loadPinned() {
    if (!id) return;
    try {
      const rows = await fetchPinnedMessages(id);
      setPinned(rows);
      const ids = rows.map((pin) => pin.message_id);
      if (ids.length === 0) {
        setPinnedBodies({});
        return;
      }

      const { data, error: bodyError } = await supabase
        .from('messages_for_me')
        .select('id, body')
        .in('id', ids);

      if (bodyError) throw bodyError;
      setPinnedBodies(
        Object.fromEntries((data ?? []).map((row) => [row.id, row.body]))
      );
    } catch (pinError) {
      console.warn('Could not load pinned messages:', pinError);
    }
  }

  async function loadPeer() {
    if (!id) return;
    try {
      const { data, error: peerError } = await supabase.rpc('get_chat_peer', {
        p_conversation_id: id,
      });
      if (peerError) {
        console.warn('Could not load chat peer:', peerError.message);
        return;
      }
      const row = Array.isArray(data) ? data[0] : null;
      if (!row) {
        setPeer(null);
        return;
      }
      setPeer({
        identityId: row.peer_identity_id,
        username: row.peer_username,
        displayName: row.peer_display_name,
        relation: row.relation,
        friendshipId: row.friendship_id ?? null,
        blockedByMe: Boolean(row.blocked_by_me),
      });
    } catch (peerLoadError) {
      console.warn('Could not load chat peer:', peerLoadError);
    }
  }

  async function runPeerAction(action: () => Promise<{ error: string | null }>) {
    setPeerBusy(true);
    setError(null);
    try {
      const { error: actionError } = await action();
      if (actionError) setError(actionError);
      await loadPeer();
    } finally {
      setPeerBusy(false);
    }
  }

  function handleBlockPeer() {
    if (!peer) return;
    Alert.alert(
      `Block ${peerName}?`,
      "They won't be able to message you, and you won't be able to message them.",
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Block',
          style: 'destructive',
          onPress: () => void runPeerAction(() => blockInPersonal(peer.username)),
        },
      ]
    );
  }

  // Catch up whenever this chat is on screen again, and every 20 seconds while it is,
  // in case a live update was missed (app in background, weak network).
  useFocusEffect(
    useCallback(() => {
      if (!id) return;
      let active = true;
      const refresh = async () => {
        if (AppState.currentState !== 'active') return;
        try {
          const fetched = await fetchRecentMessages(id);
          if (!active) return;
          setMessages((current) => {
            const mine = current.filter((m) => m.conversation_id === id);
            const byId = new Map(mine.map((m) => [m.id, m]));
            // So much was missed that nothing overlaps: start from the newest page.
            if (!fetched.some((m) => byId.has(m.id))) return fetched.length ? fetched : current;
            let changed = false;
            for (const fresh of fetched) {
              const old = byId.get(fresh.id);
              const merged = { ...old, ...fresh };
              if (!old || old.body !== merged.body) {
                byId.set(fresh.id, merged);
                changed = true;
              }
            }
            if (!changed) return current;
            return [...byId.values()].sort(
              (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
            );
          });
          void loadPhotosFor(fetched.map((m) => m.id).filter((m) => !photoUrlsRef.current.has(m)));
        } catch (fetchError) {
          console.warn('Could not refresh messages:', fetchError);
        }
      };
      void refresh();
      const timer = setInterval(refresh, 20_000);
      const appState = AppState.addEventListener('change', refresh);
      return () => {
        active = false;
        clearInterval(timer);
        appState.remove();
      };
    }, [id])
  );

  async function loadOlderMessages() {
    if (!id || loadingOlderRef.current || !hasMoreMessages || messages.length === 0) return;

    const oldest = messages[0];
    loadingOlderRef.current = true;
    setLoadingOlder(true);

    try {
      const older = await fetchOlderMessagesPage(id, oldest.created_at);
      setHasMoreMessages(older.length === OLDER_MESSAGE_PAGE);

      if (older.length > 0) {
        setMessages((current) => {
          const known = new Set(current.map((m) => m.id));
          const fresh = older.filter((m) => !known.has(m.id));
          return fresh.length > 0 ? [...fresh, ...current] : current;
        });
        void loadPhotosFor(older.map((m) => m.id));
      }
    } catch (olderError) {
      console.warn('Could not load older messages:', olderError);
    } finally {
      loadingOlderRef.current = false;
      setLoadingOlder(false);
    }
  }

  useEffect(() => {
    if (!id) return;

    let active = true;
    setActiveConversationId(id);
    void clearPresentedConversationNotifications(id);

    setLoading(true);
    setMessages([]);
    setPhotoUrls(new Map());
    photoUrlsRef.current = new Map();
    setPinned([]);
    setPinnedBodies({});
    setHasMoreMessages(true);
    loadingOlderRef.current = false;
    setLoadingOlder(false);
    setHeaderReady(false);
    setConversation(seenChats.get(id) ?? null);
    // Know at once whether this is a group, without waiting for the server.
    void readCache<ConversationSummary>(`chat:${id}`).then((saved) => {
      if (active && saved) setConversation((current) => current ?? saved);
    });
    setHeaderPhotoUrl(null);
    setPeer(null);

    void (async () => {
      try {
        const { data, error: summaryError } = await supabase
          .from('my_conversations_v2')
          .select('*')
          .eq('conversation_id', id)
          .maybeSingle();

        if (summaryError) throw summaryError;
        if (!active) return;

        const found = data ? (await withGroupPhotos([data as ConversationSummary]))[0] : null;
        if (!active) return;
        setConversation(found);
        if (found) {
          seenChats.set(id, found);
          writeCache(`chat:${id}`, found);
        }

        if (found?.other_avatar_url) {
          const signed = await createAvatarSignedUrls([found.other_avatar_url]);
          if (!active) return;

          setHeaderPhotoUrl(signed.get(found.other_avatar_url) ?? null);
        }

        if (active) setHeaderReady(true);
      } catch (headerError) {
        console.warn('Could not load chat header:', headerError);
        if (active) setHeaderReady(true);
      }
    })();

    (async () => {
      try {
        // Show the last saved messages at once, then replace them with fresh ones.
        const saved = await readCache<Message[]>(`messages:${id}`);
        if (!active) return;
        if (saved?.length) {
          setMessages(saved);
          setLoading(false);
        }

        const loadedMessages = await fetchRecentMessages(id);
        if (!active) return;

        setMessages(loadedMessages);
        setHasMoreMessages(loadedMessages.length === INITIAL_MESSAGE_PAGE);
        setLoading(false);

        void loadPhotosFor(loadedMessages.map((m) => m.id));
        void loadPinned();
        void loadPeer();
      } catch (loadError) {
        console.warn('Could not load messages:', loadError);
        if (active) setLoading(false);
      }
    })();

    const unsubscribe = subscribeToMessages(id, (message) => {
      setMessages((current) => {
        const existingIndex = current.findIndex((m) => m.id === message.id);
        if (existingIndex === -1) return [...current, message];
        const updated = [...current];
        updated[existingIndex] = message;
        return updated;
      });
      if (!message.deleted_at && !photoUrlsRef.current.has(message.id)) {
        void loadPhotosFor([message.id]);
      }
    });

    return () => {
      active = false;
      unsubscribe();
      if (getActiveConversationId() === id) {
        setActiveConversationId(null);
      }
    };
  }, [id]);

  const outbox = useOutbox();
  const listData = useMemo(() => {
    const known = new Set(messages.map((m) => m.id));
    const waiting = outbox.filter((m) => m.conversation_id === id && !known.has(m.id));
    // Never draw the previous chat's messages, even for one frame.
    return [...messages.filter((m) => m.conversation_id === id), ...waiting].reverse() as Message[];
  }, [messages, outbox, id]);

  // Put a message into the chat the moment the server accepts it.
  useEffect(
    () =>
      onMessageSent((sent) => {
        if (sent.conversation_id !== id) return;
        setMessages((current) =>
          current.some((m) => m.id === sent.id) ? current : [...current, sent]
        );
      }),
    [id]
  );
  const messagesById = useMemo(() => new Map(messages.map((m) => [m.id, m])), [messages]);

  async function jumpToMessage(messageId: string) {
    if (!listData.some((m) => m.id === messageId) && id) {
      try {
        const all = await fetchMessages(id);
        setMessages((current) => {
          const known = new Set(current.map((m) => m.id));
          const missing = all.filter((m) => !known.has(m.id));
          return missing.length > 0 ? [...current, ...missing].sort(
            (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
          ) : current;
        });
        setHasMoreMessages(false);
      } catch (jumpError) {
        setError(jumpError instanceof Error ? jumpError.message : 'Could not load that message.');
        return;
      }
    }

    setPendingJumpId(messageId);
  }

  useEffect(() => {
    if (!pendingJumpId) return;
    const index = listData.findIndex((m) => m.id === pendingJumpId);
    if (index === -1) {
      setPendingJumpId(null);
      setError('That message is not available.');
      return;
    }

    listRef.current?.scrollToIndex({ index, viewPosition: 0.5, animated: true });
    setHighlightedId(pendingJumpId);
    setPendingJumpId(null);
    setTimeout(
      () => setHighlightedId((current) => (current === pendingJumpId ? null : current)),
      1800
    );
  }, [pendingJumpId, listData]);

  const openMenu = useCallback((message: Message, pressY: number) => {
    if (message.deleted_at) return;
    if (message.pending) {
      // Not on the server yet, so only retry or delete make sense.
      Alert.alert(
        message.pending === 'failed' ? 'Message not sent' : 'Waiting for connection',
        undefined,
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Delete', style: 'destructive', onPress: () => discardMessage(message.id) },
          { text: 'Try again', onPress: () => retryMessage(message.id) },
        ]
      );
      return;
    }
    tapFeedback('medium');
    setMenuY(pressY);
    setMenuMessage(message);
  }, []);

  const openPhoto = useCallback((url: string) => {
    setViewerUrl(url);
  }, []);

  function confirmDelete(message: Message) {
    setMenuMessage(null);
    Alert.alert('Delete message?', undefined, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete for me', onPress: () => void handleDeleteForMe(message) },
      ...(message.sender_identity_id === myIdentityId
        ? [{ text: 'Delete for everyone', onPress: () => void handleDeleteForEveryone(message) }]
        : []),
    ]);
  }

  async function handleTogglePin(message: Message) {
    setMenuMessage(null);
    const isPinned = pinned.some((p) => p.message_id === message.id);
    const { error: pinError } = isPinned ? await unpinMessage(message.id) : await pinMessage(message.id);
    if (pinError) {
      setError(pinError);
      return;
    }
    await loadPinned();
  }

  async function handleDeleteForMe(message: Message) {
    removePhoto(message.id);
    setMenuMessage(null);
    const { error: hideError } = await hideMessageForMe(message.id);
    if (hideError) {
      setError(hideError);
      return;
    }
    setMessages((current) => current.filter((m) => m.id !== message.id));
  }

  async function handleDeleteForEveryone(message: Message) {
    setMenuMessage(null);
    const { error: deleteError } = await deleteMessageForEveryone(message.id);
    if (deleteError) {
      setError(deleteError);
      return;
    }
    setMessages((current) =>
      current.map((m) =>
        m.id === message.id
          ? { ...m, body: 'This message was deleted.', deleted_at: new Date().toISOString() }
          : m
      )
    );
  }

  function handleSend() {
    const text = draft.trim();
    if (!id || !text || !myIdentityId) return;

    setError(null);
    // It shows in the chat at once and leaves the phone when there is a connection.
    tapFeedback();
    playSound('sent');
    queueMessage(id, myIdentityId, text, replyingTo?.id ?? null);
    setDraft('');
    setReplyingTo(null);
    listRef.current?.scrollToOffset({ offset: 0, animated: true });
  }

  async function handleAttachPhoto() {
    if (!id) return;
    setError(null);
    setSendingPhoto(true);
    try {
      const result = await pickAndSendPhoto(id);
      if (result && result.error) {
        setError(result.error);
      }
    } finally {
      setSendingPhoto(false);
    }
  }

  async function handleSavePhoto() {
    if (!viewerUrl) return;
    setSaving(true);
    try {
      const { error: saveError } = await savePhotoToGallery(viewerUrl);
      Alert.alert(saveError ? 'Could not save photo' : 'Saved', saveError ?? 'Photo saved to your gallery.');
    } finally {
      setSaving(false);
    }
  }

  const renderSeparator = useCallback(
    () => <View style={styles.separator} />,
    [styles]
  );

  const receipts = useReceipts(id, myIdentityId);
  const presence = usePeerPresence(id);
  const latestIncomingId = listData.find((m) => m.sender_identity_id !== myIdentityId)?.id;
  useMarkRead(id, myIdentityId ? latestIncomingId : undefined);

  const { summaries, mine: myReactions, react } = useReactions(id, myIdentityId);
  const [showAllEmoji, setShowAllEmoji] = useState(false);
  useEffect(() => {
    if (!menuMessage) setShowAllEmoji(false);
  }, [menuMessage]);

  async function chooseReaction(emoji: string) {
    if (!menuMessage) return;
    const messageId = menuMessage.id;
    setMenuMessage(null);
    const failure = await react(messageId, emoji);
    if (failure) setError(failure);
  }

  // Starting a reply opens the keyboard.
  useEffect(() => {
    if (!replyingTo) return;
    // Android keeps the box focused after the keyboard is closed, so reset it first.
    if (!Keyboard.isVisible()) inputRef.current?.blur();
    const timer = setTimeout(() => inputRef.current?.focus(), 100);
    return () => clearTimeout(timer);
  }, [replyingTo]);

  // Keep the saved copy current, including new and deleted messages.
  useEffect(() => {
    const own = messages.filter((m) => m.conversation_id === id);
    if (!id || loading || own.length === 0) return;
    const timer = setTimeout(() => writeCache(`messages:${id}`, own.slice(-INITIAL_MESSAGE_PAGE)), 500);
    return () => clearTimeout(timer);
  }, [id, loading, messages]);

  // Deleted for everyone: drop the copy saved on this phone too.
  useEffect(() => {
    for (const m of messages) if (m.deleted_at) removePhoto(m.id);
  }, [messages]);

  const openedAt = useMemo(() => Date.now(), [id]);
  const appeared = useRef(new Set<string>());
  // Which messages already had reactions, so scrolling to them does not replay the bounce.
  const hadReactions = useRef(new Set<string>());
  useEffect(() => {
    hadReactions.current = new Set(summaries.keys());
  }, [summaries]);

  const renderItem = useCallback(
    ({ item, index }: { item: Message; index: number }) => {
      // The list is newest first, so the next index is the older message.
      const older = listData[index + 1];
      const newer = listData[index - 1];
      const joined = (a?: Message, b?: Message) =>
        Boolean(a && b && !a.is_system && !b.is_system && a.sender_identity_id === b.sender_identity_id) &&
        Math.abs(Date.parse(a!.created_at) - Date.parse(b!.created_at)) < 5 * 60_000 &&
        new Date(a!.created_at).toDateString() === new Date(b!.created_at).toDateString();
      const first = !joined(older, item);
      const last = !joined(item, newer);
      const newDay = older
        ? new Date(older.created_at).toDateString() !== new Date(item.created_at).toDateString()
        : !hasMoreMessages;
      const fresh = Date.parse(item.created_at) > openedAt && !appeared.current.has(item.id);
      if (fresh) appeared.current.add(item.id);
      const deleted = Boolean(item.deleted_at);
      if (item.is_system) {
        return (
          <View>
          {newDay ? <DateSeparator iso={item.created_at} /> : null}
          <Text style={{ alignSelf: 'center', marginVertical: 6, fontSize: 12, color: colors.muted, textAlign: 'center' }}>
            {item.body}
          </Text>
          </View>
        );
      }
      const replied = item.reply_to_message_id ? messagesById.get(item.reply_to_message_id) : undefined;
      return (
        <Appear animate={fresh}>
        {newDay ? <DateSeparator iso={item.created_at} /> : null}
        <View style={first && !newDay ? styles.groupStart : null}>
        <SwipeToReply onReply={deleted || item.pending ? undefined : () => setReplyingTo(item)}>
        <MessageBubble
          message={item}
          mine={item.sender_identity_id === myIdentityId}
          photoUrl={deleted ? null : photoUrls.get(item.id)}
          repliedBody={replied ? replied.body : undefined}
          senderName={
            first && isGroup && group.loaded && item.sender_identity_id !== myIdentityId
              ? (memberNames.get(item.sender_identity_id) ?? 'Former member')
              : undefined
          }
          senderColor={nameColor(item.sender_identity_id)}
          highlighted={highlightedId === item.id}
          styles={styles}
          onOpenMenu={openMenu}
          onOpenPhoto={openPhoto}
          reactions={deleted ? undefined : summaries.get(item.id)}
          status={
            item.sender_identity_id === myIdentityId && !deleted
              ? item.pending
                ? item.pending === 'failed'
                  ? 'failed'
                  : 'pending'
                : statusFor(item.created_at, receipts)
              : undefined
          }
          reactionsAreNew={Date.now() - openedAt > 2000 && summaries.has(item.id) && !hadReactions.current.has(item.id)}
          first={first}
          last={last}
        />
        </SwipeToReply>
        </View>
        </Appear>
      );
    },
    [messagesById, myIdentityId, photoUrls, highlightedId, styles, openMenu, openPhoto, receipts, summaries, isGroup, group.loaded, memberNames, colors, listData, openedAt, hasMoreMessages]
  );

  const menuIsPinned = menuMessage ? pinned.some((p) => p.message_id === menuMessage.id) : false;
  const menuIsMine = menuMessage ? menuMessage.sender_identity_id === myIdentityId : false;
  const canSend = Boolean(draft.trim());
  // Typing "@" at the end of the message suggests group members.
  const mention = isGroup ? /(?:^|\s)@([a-z0-9_]*)$/i.exec(draft) : null;
  const suggestions = mention
    ? group.members
        .filter((m) => m.id !== myIdentityId && `${m.username} ${m.name}`.toLowerCase().includes(mention[1].toLowerCase()))
        .slice(0, 4)
    : [];
  const showPeerBanner = peer !== null && !isGroup && (peer.relation !== 'friends' || peer.blockedByMe);
  const me = identityFor(identities, 'personal');
  const typingLabel = useTyping({
    conversationId: id,
    myIdentityId,
    myName: me?.display_name || me?.username || 'Someone',
    draft,
    isGroup,
    enabled: !showPeerBanner,
  });

  // A blip when someone starts typing, and a chime for each new message here.
  const someoneTyping = typingLabel !== null;
  useEffect(() => {
    if (someoneTyping) playSound('typing');
  }, [someoneTyping]);
  const incoming = listData.find((m) => m.sender_identity_id !== myIdentityId && !m.is_system);
  const chimed = useRef<string | null>(null);
  useEffect(() => {
    if (!incoming || !myIdentityId || chimed.current === incoming.id) return;
    chimed.current = incoming.id;
    if (Date.parse(incoming.created_at) > openedAt) playSound('received');
  }, [incoming?.id, myIdentityId, openedAt]);

  return (
    <SafeAreaView style={styles.screen}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior="padding"
        keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}>
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} hitSlop={12} style={styles.backButton}>
            <Ionicons name="arrow-back" size={24} color={colors.ink} />
          </Pressable>

          <Pressable
            onPress={() => setProfileOpen(true)}
            disabled={!headerReady}
            style={styles.headerProfile}>
            {headerReady ? (
              <>
                <ChatAvatar
                  label={title}
                  size={40}
                  photoUrl={headerPhotoUrl}
                  color={colors.personal}
                />
                <View style={styles.headerText}>
                  <Text style={styles.headerTitle} numberOfLines={1}>
                    {title}
                  </Text>
                  {typingLabel || (!isGroup && presence) ? (
                    <Text style={styles.headerSubtitle} numberOfLines={1}>
                      {typingLabel ?? presence}
                    </Text>
                  ) : null}
                  {isGroup && !typingLabel && (
                    <Text style={styles.headerSubtitle} numberOfLines={1}>
                      {conversation?.participant_count} members
                    </Text>
                  )}
                </View>
              </>
            ) : (
              <View style={{ height: 40 }} />
            )}
          </Pressable>
        </View>

        {showPeerBanner && peer && (
          <View style={styles.peerBanner}>
            {peer.blockedByMe ? (
              <>
                <Text style={styles.peerBannerText}>You blocked {peerName}.</Text>
                <View style={styles.peerActions}>
                  <Pressable
                    disabled={peerBusy}
                    onPress={() => void runPeerAction(() => unblock(peer.identityId))}
                    style={styles.peerButton}>
                    <Text style={styles.peerButtonText}>Unblock</Text>
                  </Pressable>
                </View>
              </>
            ) : (
              <>
                <Text style={styles.peerBannerText}>
                  {peer.relation === 'request_sent'
                    ? `Friend request sent to ${peerName}.`
                    : peer.relation === 'request_received'
                      ? `${peerName} sent you a friend request.`
                      : `${peerName} is not in your friends.`}
                </Text>
                <View style={styles.peerActions}>
                  {peer.relation === 'none' && (
                    <Pressable
                      disabled={peerBusy}
                      onPress={() => void runPeerAction(() => sendFriendRequest(peer.username))}
                      style={styles.peerButton}>
                      <Text style={styles.peerButtonText}>Add friend</Text>
                    </Pressable>
                  )}
                  {peer.relation === 'request_received' && peer.friendshipId && (
                    <Pressable
                      disabled={peerBusy}
                      onPress={() => void runPeerAction(() => respondToRequest(peer.friendshipId as string, true))}
                      style={styles.peerButton}>
                      <Text style={styles.peerButtonText}>Accept</Text>
                    </Pressable>
                  )}
                  <Pressable disabled={peerBusy} onPress={handleBlockPeer} style={styles.peerButton}>
                    <Text style={[styles.peerButtonText, styles.peerButtonDestructive]}>Block</Text>
                  </Pressable>
                </View>
              </>
            )}
          </View>
        )}

        {pinned.length > 0 && (
          <View style={styles.pinnedBar}>
            {pinned.map((pin) => {
              const pinnedMessage = messagesById.get(pin.message_id);
              return (
                <Pressable key={pin.message_id} onPress={() => void jumpToMessage(pin.message_id)} style={styles.pinnedRow}>
                  <Ionicons name="pin" size={14} color={colors.personal} />
                  <Text style={styles.pinnedText} numberOfLines={1}>
                    {pinnedMessage?.body ?? pinnedBodies[pin.message_id] ?? 'Pinned message'}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        )}

        {loading ? (
          <MessageSkeleton />
        ) : messages.length === 0 && !sendingPhoto ? (
          <View style={styles.flex}>
            <Text style={styles.empty}>Say hello 👋</Text>
          </View>
        ) : (
          <FlatList
            ref={listRef}
            style={styles.wallpaper}
            inverted
            data={listData}
            keyExtractor={(item) => item.id}
            renderItem={renderItem}
            extraData={highlightedId}
            contentContainerStyle={styles.messages}
            ItemSeparatorComponent={renderSeparator}
            onEndReached={() => void loadOlderMessages()}
            onEndReachedThreshold={0.25}
            ListFooterComponent={
              loadingOlder ? (
                <ActivityIndicator size="small" color={colors.muted} style={styles.olderLoader} />
              ) : undefined
            }
            ListHeaderComponent={
              sendingPhoto ? (
                <View style={[styles.bubble, styles.bubbleMine, styles.bubblePhoto, styles.photoPlaceholder]}>
                  <ActivityIndicator color="#ffffff" />
                  <Text style={styles.photoPlaceholderText}>Sending photo…</Text>
                </View>
              ) : undefined
            }
            keyboardShouldPersistTaps="handled"
            initialNumToRender={20}
            maxToRenderPerBatch={12}
            windowSize={9}
            removeClippedSubviews={false}
            onScrollToIndexFailed={({ index, averageItemLength }) => {
              listRef.current?.scrollToOffset({ offset: index * averageItemLength, animated: true });
              setTimeout(() => {
                listRef.current?.scrollToIndex({ index, viewPosition: 0.5, animated: true });
              }, 350);
            }}
          />
        )}

        <ErrorMessage message={error} />

        {replyingTo && (
          <View style={styles.replyingBar}>
            <View style={styles.replyingAccent} />
            <Text style={styles.replyingText} numberOfLines={1}>
              Replying to: {replyingTo.body}
            </Text>
            <Pressable onPress={() => setReplyingTo(null)} hitSlop={10}>
              <Ionicons name="close" size={20} color={colors.muted} />
            </Pressable>
          </View>
        )}

          {suggestions.map((m) => (
            <Pressable key={m.id} accessibilityRole="button"
              onPress={() => setDraft(draft.replace(/@[a-z0-9_]*$/i, `@${m.username} `))}
              style={{ paddingHorizontal: 16, paddingVertical: 10 }}>
              <Text style={{ color: colors.ink }}>{m.name} <Text style={{ color: colors.muted }}>@{m.username}</Text></Text>
            </Pressable>
          ))}
        <View style={styles.inputRow}>
          <View style={styles.inputPill}>
            <Pressable onPress={handleAttachPhoto} disabled={sendingPhoto} hitSlop={8} style={styles.attachButton}>
              {sendingPhoto ? (
                <ActivityIndicator color={colors.muted} size="small" />
              ) : (
                <Ionicons name="attach" size={26} color={colors.muted} />
              )}
            </Pressable>
            <TextInput
            ref={inputRef}
              style={styles.input}
              value={draft}
              onChangeText={setDraft}
              placeholder="Message"
              placeholderTextColor={colors.muted}
              multiline
            />
          </View>
          <SendButton ready={canSend} onPress={handleSend} />
        </View>
      </KeyboardAvoidingView>

      <Modal
        visible={menuMessage !== null}
        transparent
        statusBarTranslucent
        navigationBarTranslucent
        animationType="fade"
        onRequestClose={() => setMenuMessage(null)}>
        <View style={styles.menuBackdrop}>
          <Pressable style={styles.menuBackdropTap} onPress={() => setMenuMessage(null)} />
          {menuMessage ? (
            <>
              <View style={[styles.actionBar, { paddingTop: insets.top + 6 }]}>
                <Pressable onPress={() => setMenuMessage(null)} hitSlop={10} accessibilityLabel="Close">
                  <Ionicons name="arrow-back" size={24} color={colors.ink} />
                </Pressable>
                <View style={styles.actionSpacer} />
                <Pressable
                  accessibilityLabel="Reply"
                  hitSlop={10}
                  onPress={() => {
                    setReplyingTo(menuMessage);
                    setMenuMessage(null);
                  }}>
                  <Ionicons name="arrow-undo" size={23} color={colors.ink} />
                </Pressable>
                {menuMessage.body !== '📷 Photo' && !menuMessage.deleted_at ? (
                  <Pressable
                    accessibilityLabel="Copy"
                    hitSlop={10}
                    onPress={() => {
                      void copyText(menuMessage.body);
                      setMenuMessage(null);
                    }}>
                    <Ionicons name="copy-outline" size={23} color={colors.ink} />
                  </Pressable>
                ) : null}
                {menuMessage.body !== '📷 Photo' ? (
                  <Pressable
                    accessibilityLabel="Forward"
                    hitSlop={10}
                    onPress={() => {
                      setForwardId(menuMessage.id);
                      setMenuMessage(null);
                    }}>
                    <Ionicons name="arrow-redo" size={23} color={colors.ink} />
                  </Pressable>
                ) : null}
                {menuMessage.sender_identity_id === myIdentityId ? (
                  <Pressable
                    accessibilityLabel="Message info"
                    hitSlop={10}
                    onPress={() => {
                      setInfoMessage(menuMessage);
                      setMenuMessage(null);
                    }}>
                    <Ionicons name="information-circle-outline" size={25} color={colors.ink} />
                  </Pressable>
                ) : null}
                <Pressable
                  accessibilityLabel={menuIsPinned ? 'Unpin' : 'Pin'}
                  hitSlop={10}
                  onPress={() => handleTogglePin(menuMessage)}>
                  <Ionicons name={menuIsPinned ? 'pin-outline' : 'pin'} size={23} color={colors.ink} />
                </Pressable>
                <Pressable accessibilityLabel="Delete" hitSlop={10} onPress={() => confirmDelete(menuMessage)}>
                  <Ionicons name="trash" size={23} color={colors.ink} />
                </Pressable>
              </View>

              <View
                style={[
                  styles.emojiBar,
                  {
                    top: Math.max(
                      insets.top + 64,
                      Math.min(menuY - 80, windowHeight - (showAllEmoji ? 300 : 80) - insets.bottom)
                    ),
                  },
                ]}>
                <View style={styles.reactionRow}>
                  {[...QUICK_REACTIONS, '+'].map((emoji) => (
                    <Pressable
                      key={emoji}
                      accessibilityLabel={emoji === '+' ? 'More reactions' : `React ${emoji}`}
                      onPress={() =>
                        emoji === '+' ? setShowAllEmoji((open) => !open) : void chooseReaction(emoji)
                      }
                      style={[
                        styles.reactionChoice,
                        myReactions.get(menuMessage.id) === emoji && styles.reactionChosen,
                      ]}>
                      <Text style={styles.reactionEmoji}>{emoji}</Text>
                    </Pressable>
                  ))}
                </View>
                {showAllEmoji ? (
                  <ScrollView style={{ maxHeight: 220 }} contentContainerStyle={styles.reactionGrid}>
                    {MORE_REACTIONS.map((emoji) => (
                      <Pressable
                        key={emoji}
                        onPress={() => void chooseReaction(emoji)}
                        style={[
                          styles.reactionChoice,
                          myReactions.get(menuMessage.id) === emoji && styles.reactionChosen,
                        ]}>
                        <Text style={styles.reactionEmoji}>{emoji}</Text>
                      </Pressable>
                    ))}
                  </ScrollView>
                ) : null}
              </View>
            </>
          ) : null}
        </View>
      </Modal>

      {forwardId ? <ForwardSheet messageId={forwardId} onClose={() => setForwardId(null)} /> : null}
      {infoMessage ? (
        <MessageInfoSheet
          messageId={infoMessage.id}
          body={infoMessage.body}
          onClose={() => setInfoMessage(null)}
        />
      ) : null}

      <Modal visible={profileOpen && !isGroup} animationType="slide" onRequestClose={() => setProfileOpen(false)}>
        <SafeAreaView style={styles.profileScreen}>
          <View style={styles.profileHeader}>
            <Pressable onPress={() => setProfileOpen(false)} hitSlop={12} style={styles.backButton}>
              <Ionicons name="arrow-back" size={24} color={colors.ink} />
            </Pressable>
            <Text style={styles.profileHeaderTitle}>{isGroup ? 'Group info' : 'Profile'}</Text>
          </View>
          <View style={styles.profileBody}>
            <ChatAvatar label={title} size={128} photoUrl={headerPhotoUrl} color={colors.personal} />
            <Text style={styles.profileName}>{title}</Text>
            {isGroup ? (
              <Text style={styles.profileSubtitle}>{conversation?.participant_count} members</Text>
            ) : peer ? (
              <Text style={styles.profileSubtitle}>@{peer.username}</Text>
            ) : (
              <Text style={styles.profileSubtitle}>Personal chat</Text>
            )}
          </View>
        </SafeAreaView>
      </Modal>

      {isGroup && id ? (
        <GroupInfo
          visible={profileOpen}
          conversationId={id}
          title={conversation?.group_name ?? title}
          description={group.description}
          photoUrl={headerPhotoUrl}
          members={group.members}
          myId={myIdentityId}
          onClose={() => setProfileOpen(false)}
          onChanged={() => {
            void group.reload();
            void fetchConversations().then((all) => {
              const found = all.find((c) => c.conversation_id === id);
              if (!found) return;
              setConversation(found);
              const path = found.other_avatar_url;
              if (path) {
                void createAvatarSignedUrls([path]).then((urls) => setHeaderPhotoUrl(urls.get(path) ?? null));
              }
            });
          }}
          onLeft={() => {
            setProfileOpen(false);
            router.back();
          }}
        />
      ) : null}

      <Modal visible={viewerUrl !== null} transparent animationType="fade" onRequestClose={() => setViewerUrl(null)}>
        <View style={styles.viewerBackdrop}>
          {viewerUrl && (
            <Image source={{ uri: viewerUrl }} style={styles.viewerImage} resizeMode="contain" />
          )}
          <SafeAreaView style={styles.viewerControls}>
            <Pressable onPress={() => setViewerUrl(null)} style={styles.viewerButton}>
              <Text style={styles.viewerButtonText}>Close</Text>
            </Pressable>
            <Pressable onPress={handleSavePhoto} disabled={saving} style={styles.viewerButton}>
              {saving ? (
                <ActivityIndicator color="#ffffff" />
              ) : (
                <Text style={styles.viewerButtonText}>Save to gallery</Text>
              )}
            </Pressable>
          </SafeAreaView>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

function createStyles(colors: Palette) {
  return StyleSheet.create({
    flex: { flex: 1 },
    wallpaper: { flex: 1, backgroundColor: colors.wallpaper },
    groupStart: { marginTop: 8 },
    joinTopMine: { borderTopRightRadius: 6 },
    joinTopTheirs: { borderTopLeftRadius: 6 },
    joinBottomMine: { borderBottomRightRadius: 6 },
    joinBottomTheirs: { borderBottomLeftRadius: 6 },
    bubblePressed: { opacity: 0.85 },
    bubbleBare: { backgroundColor: 'transparent', paddingHorizontal: 2 },
    bareTime: { color: colors.muted },
    screen: { flex: 1, backgroundColor: colors.background },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: spacing.small,
      paddingVertical: 8,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
      backgroundColor: colors.background,
    },
    backButton: { padding: 8 },
    headerProfile: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 2 },
    headerText: { flex: 1 },
    headerTitle: { fontSize: 17, fontWeight: '700', color: colors.ink },
    headerSubtitle: { fontSize: 12, color: colors.muted },
    peerBanner: {
      backgroundColor: colors.surface,
      paddingHorizontal: spacing.medium,
      paddingVertical: 10,
      gap: 8,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    peerBannerText: { fontSize: 14, color: colors.ink },
    peerActions: { flexDirection: 'row', gap: 10 },
    peerButton: {
      paddingHorizontal: 16,
      paddingVertical: 8,
      borderRadius: 18,
      borderWidth: 1.5,
      borderColor: colors.border,
    },
    peerButtonText: { fontSize: 14, fontWeight: '600', color: colors.personal },
    peerButtonDestructive: { color: '#d32f2f' },
    pinnedBar: {
      backgroundColor: colors.surface,
      paddingHorizontal: spacing.medium,
      paddingVertical: 6,
      gap: 6,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    pinnedRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    pinnedText: { flex: 1, fontSize: 13, color: colors.ink },
    messages: { paddingHorizontal: 10, paddingVertical: spacing.medium },
    separator: { height: 2 },
    olderLoader: { paddingVertical: 10 },
    empty: { textAlign: 'center', color: colors.muted, marginTop: spacing.large },
    bubble: {
      maxWidth: '80%',
      borderRadius: 20,
      paddingTop: 8,
      paddingBottom: 5,
      paddingHorizontal: 12,
    },
    bubbleMine: {
      backgroundColor: colors.sent,
      alignSelf: 'flex-end',
      borderBottomRightRadius: 4,
    },
    bubbleTheirs: {
      backgroundColor: colors.surface,
      alignSelf: 'flex-start',
      borderBottomLeftRadius: 4,
    },
    bubbleHighlight: { borderWidth: 2, borderColor: colors.muted },
    bubbleText: { fontSize: 16 },
    bubbleTextMine: { color: '#FFF1B8' },
    mentionMine: { fontWeight: '800', color: '#7FF5D0' },
    mentionTheirs: { fontWeight: '800', color: colors.sent },
    storyCard: { borderWidth: 1, borderColor: colors.accent, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 6, marginVertical: 3, gap: 2 },
    storyLabel: { color: colors.accent, fontSize: 11, fontWeight: '800' },
    bubbleTextTheirs: { color: colors.ink },
    bubbleTextDeleted: { fontStyle: 'italic', opacity: 0.7 },
    bubblePhoto: { padding: 3 },
    photoPlaceholder: {
      width: 230,
      height: 230,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
    },
    photoPlaceholderText: { color: '#ffffff', fontSize: 14 },
    bubbleTime: { fontSize: 11, marginTop: 2, alignSelf: 'flex-end' },
    bubbleTimeMine: { color: '#ffffffb3' },
    bubbleTimeTheirs: { color: colors.muted },
    replyPreview: {
      borderLeftWidth: 3,
      borderRadius: 8,
      paddingHorizontal: 8,
      paddingVertical: 4,
      marginBottom: 4,
    },
    replyPreviewMine: { borderLeftColor: colors.accent, backgroundColor: '#ffffff22' },
    replyPreviewTheirs: { borderLeftColor: colors.personal, backgroundColor: colors.background },
    replyPreviewText: { fontSize: 13 },
    replyTextMine: { color: '#ffffffe6' },
    replyTextTheirs: { color: colors.muted },
    replyingBar: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      backgroundColor: colors.surface,
      paddingHorizontal: spacing.medium,
      paddingVertical: 8,
    },
    replyingAccent: { width: 3, alignSelf: 'stretch', backgroundColor: colors.personal, borderRadius: 2 },
    replyingText: { flex: 1, fontSize: 13, color: colors.ink },
    inputRow: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      gap: 8,
      paddingHorizontal: 8,
      paddingVertical: 8,
    },
    inputPill: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'flex-end',
      backgroundColor: colors.surface,
      borderRadius: 24,
      paddingLeft: 6,
      paddingRight: 8,
    },
    attachButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
    input: {
      flex: 1,
      maxHeight: 120,
      paddingHorizontal: 4,
      paddingVertical: 11,
      fontSize: 16,
      color: colors.ink,
    },
    menuBackdrop: { flex: 1, backgroundColor: '#00000066' },
    actionBar: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 18,
      paddingHorizontal: 14,
      paddingBottom: 12,
      backgroundColor: colors.background,
    },
    actionSpacer: { flex: 1 },
    emojiBar: {
      position: 'absolute',
      alignSelf: 'center',
      width: 328,
      maxWidth: '96%',
      paddingHorizontal: 4,
      borderRadius: 28,
      backgroundColor: colors.surface,
      elevation: 8,
    },
    menuBackdropTap: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
    reactionRow: { flexDirection: 'row', justifyContent: 'space-around', paddingVertical: 6 },
    reactionGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center' },
    reactionChoice: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
    reactionChosen: { backgroundColor: colors.border },
    reactionEmoji: { fontSize: 26, color: colors.ink },
    reactionPill: {
      borderWidth: 1.5,
      borderColor: colors.accent,
      paddingHorizontal: 9,
      paddingVertical: 2,
      marginTop: -7,
      marginBottom: 2,
      borderRadius: 12,
      backgroundColor: colors.surface,
      elevation: 2,
    },
    reactionPillMine: { alignSelf: 'flex-end', marginRight: 10 },
    reactionPillTheirs: { alignSelf: 'flex-start', marginLeft: 10 },
    reactionPillText: { fontSize: 17, color: colors.ink },
    profileScreen: { flex: 1, backgroundColor: colors.background },
    profileHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingHorizontal: spacing.small,
      paddingVertical: 8,
    },
    profileHeaderTitle: { fontSize: 18, fontWeight: '700', color: colors.ink },
    profileBody: { alignItems: 'center', paddingTop: 32, gap: 12 },
    profileName: { fontSize: 24, fontWeight: '700', color: colors.ink },
    profileSubtitle: { fontSize: 14, color: colors.muted },
    viewerBackdrop: { flex: 1, backgroundColor: '#000000ee', justifyContent: 'center' },
    viewerImage: { flex: 1, width: '100%' },
    viewerControls: {
      position: 'absolute',
      bottom: 0,
      left: 0,
      right: 0,
      flexDirection: 'row',
      justifyContent: 'space-around',
      paddingVertical: spacing.medium,
    },
    viewerButton: {
      paddingHorizontal: 20,
      paddingVertical: 12,
      borderRadius: 12,
      backgroundColor: '#ffffff33',
    },
    viewerButtonText: { color: '#ffffff', fontSize: 15, fontWeight: '600' },
  });
}