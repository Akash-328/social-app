import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { fetchConversations, type ConversationSummary } from '../../lib/messaging';
import { supabase } from '../../lib/supabase';
import { useTheme } from '../../theme';

const MAX_CHATS = 5;

function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const { colors } = useTheme();
  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={[styles.screen, { backgroundColor: colors.background }]}>
        <View style={styles.header}>
          <Pressable onPress={onClose} hitSlop={10} accessibilityLabel="Back">
            <Ionicons name="arrow-back" size={24} color={colors.ink} />
          </Pressable>
          <Text style={[styles.title, { color: colors.ink }]}>{title}</Text>
        </View>
        {children}
      </SafeAreaView>
    </Modal>
  );
}

export function ForwardSheet({ messageId, onClose }: { messageId: string; onClose: () => void }) {
  const { colors } = useTheme();
  const [chats, setChats] = useState<ConversationSummary[] | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    fetchConversations()
      .then(setChats)
      .catch(() => setNotice('Could not load your chats.'));
  }, []);

  function toggle(id: string) {
    setNotice(null);
    if (picked.includes(id)) return setPicked(picked.filter((p) => p !== id));
    if (picked.length >= MAX_CHATS) return setNotice(`You can choose up to ${MAX_CHATS} chats.`);
    setPicked([...picked, id]);
  }

  async function send() {
    setSending(true);
    const { data, error } = await supabase.rpc('forward_message', {
      p_message_id: messageId,
      p_conversation_ids: picked,
    });
    setSending(false);
    if (error) return setNotice(error.message);
    if (data < picked.length) {
      setPicked([]);
      return setNotice(`Forwarded to ${data} of ${picked.length} chats. The others can’t be messaged.`);
    }
    onClose();
  }

  return (
    <Sheet title="Forward to" onClose={onClose}>
      {notice ? <Text style={[styles.notice, { color: colors.error }]}>{notice}</Text> : null}
      <FlatList
        data={chats ?? []}
        keyExtractor={(c) => c.conversation_id}
        ListEmptyComponent={chats ? undefined : <ActivityIndicator color={colors.ink} />}
        renderItem={({ item }) => {
          const on = picked.includes(item.conversation_id);
          return (
            <Pressable style={styles.row} onPress={() => toggle(item.conversation_id)}>
              <Text style={[styles.name, { color: colors.ink }]} numberOfLines={1}>
                {item.display_title}
              </Text>
              <Ionicons
                name={on ? 'checkmark-circle' : 'ellipse-outline'}
                size={24}
                color={on ? colors.personal : colors.muted}
              />
            </Pressable>
          );
        }}
      />
      {picked.length > 0 ? (
        <Pressable
          onPress={send}
          disabled={sending}
          style={[styles.send, { backgroundColor: colors.personal }]}>
          {sending ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Text style={styles.sendText}>Send ({picked.length})</Text>
          )}
        </Pressable>
      ) : null}
    </Sheet>
  );
}

type Info = {
  identity_id: string;
  name: string;
  delivered: boolean;
  delivered_at: string | null;
  seen: boolean;
  seen_at: string | null;
};

const when = (done: boolean, time: string | null) =>
  !done
    ? 'Not yet'
    : time
      ? new Date(time).toLocaleString([], { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
      : 'Yes (time not recorded)';

export function MessageInfoSheet({
  messageId,
  body,
  onClose,
}: {
  messageId: string;
  body: string;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  const [rows, setRows] = useState<Info[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    void supabase.rpc('get_message_info', { p_message_id: messageId }).then(({ data, error }) => {
      if (error) setFailed(true);
      else setRows(data as Info[]);
    });
  }, [messageId]);

  return (
    <Sheet title="Message info" onClose={onClose}>
      <Text numberOfLines={3} style={[styles.quote, { color: colors.ink, backgroundColor: colors.surface }]}>
        {body}
      </Text>
      <FlatList
        data={rows ?? []}
        keyExtractor={(r) => r.identity_id}
        ListEmptyComponent={
          failed ? (
            <Text style={[styles.notice, { color: colors.error }]}>Could not load message info.</Text>
          ) : rows ? undefined : (
            <ActivityIndicator color={colors.ink} />
          )
        }
        renderItem={({ item }) => (
          <View style={styles.info}>
            <Text style={[styles.name, { color: colors.ink }]}>{item.name}</Text>
            <Text style={{ color: colors.muted }}>Seen: {when(item.seen, item.seen_at)}</Text>
            <Text style={{ color: colors.muted }}>Delivered: {when(item.delivered, item.delivered_at)}</Text>
          </View>
        )}
      />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 16, padding: 16 },
  title: { fontSize: 20, fontWeight: '700' },
  notice: { paddingHorizontal: 16, paddingBottom: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 16 },
  name: { flex: 1, fontSize: 16, fontWeight: '600' },
  send: { margin: 16, minHeight: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  sendText: { color: '#FFFFFF', fontWeight: '700', fontSize: 16 },
  quote: { marginHorizontal: 16, padding: 12, borderRadius: 12, fontSize: 15 },
  info: { paddingHorizontal: 16, paddingVertical: 14, gap: 4 },
});
