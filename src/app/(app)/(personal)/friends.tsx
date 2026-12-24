import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import {
  Body,
  Button,
  ErrorMessage,
  Field,
  Screen,
  TextButton,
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
  sendFriendRequest,
  unblock,
  type FriendEntry,
} from '../../../lib/friends';
import { useTheme } from '../../../theme';

type Data = {
  friends: FriendEntry[];
  incoming: FriendEntry[];
  outgoing: FriendEntry[];
  blocked: FriendEntry[];
};

function PersonRow({
  entry,
  actions,
}: {
  entry: FriendEntry;
  actions: { label: string; onPress: () => void; busy?: boolean; destructive?: boolean }[];
}) {
  const { colors } = useTheme();
  return (
    <View style={[styles.row, { borderBottomColor: colors.border }]}>
      <View style={styles.rowInfo}>
        <Text style={[styles.rowName, { color: colors.ink }]}>{entry.display_name || entry.username}</Text>
        <Text style={[styles.rowUsername, { color: colors.muted }]}>@{entry.username}</Text>
      </View>
      <View style={styles.rowActions}>
        {actions.map((action) => (
          <TextButton key={action.label} title={action.label} onPress={action.onPress} />
        ))}
      </View>
    </View>
  );
}

export default function Friends() {
  const { colors } = useTheme();
  const router = useRouter();
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(true);
  const [username, setUsername] = useState('');
  const [blockUsername, setBlockUsername] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [blocking, setBlocking] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [friends, incoming, outgoing, blocked] = await Promise.all([
        fetchFriends(),
        fetchIncomingRequests(),
        fetchOutgoingRequests(),
        fetchBlockedInPersonal(),
      ]);
      setData({ friends, incoming, outgoing, blocked });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function handleSend() {
    setFormError(null);
    if (!username.trim()) return;

    setSending(true);
    try {
      const { error } = await sendFriendRequest(username);
      if (error) {
        setFormError(error);
        return;
      }
      setUsername('');
      await load();
    } finally {
      setSending(false);
    }
  }

  async function handleRespond(friendshipId: string, accept: boolean) {
    setActionError(null);
    setBusyId(friendshipId);
    try {
      const { error } = await respondToRequest(friendshipId, accept);
      if (error) {
        setActionError(error);
        return;
      }
      await load();
    } finally {
      setBusyId(null);
    }
  }

  async function handleRemove(friendshipId: string) {
    setActionError(null);
    setBusyId(friendshipId);
    try {
      const { error } = await removeFriendship(friendshipId);
      if (error) {
        setActionError(error);
        return;
      }
      await load();
    } finally {
      setBusyId(null);
    }
  }

  async function handleBlock(username: string, friendshipId: string) {
    setActionError(null);
    setBusyId(friendshipId);
    try {
      const { error } = await blockInPersonal(username);
      if (error) {
        setActionError(error);
        return;
      }
      await load();
    } finally {
      setBusyId(null);
    }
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
      await load();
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
      await load();
    } finally {
      setBusyId(null);
    }
  }

  return (
    <Screen>
      <Title>Friends</Title>
      <TextButton title="Refresh" onPress={load} />

      <View style={styles.form}>
        <Field
          label="Add a friend by username"
          value={username}
          onChangeText={setUsername}
          returnKeyType="done"
          onSubmitEditing={handleSend}
          editable={!sending}
        />
        <ErrorMessage message={formError} />
        <Button title="Send request" onPress={handleSend} loading={sending} disabled={!username.trim()} />
      </View>

      <View style={styles.form}>
        <Field
          label="Block by username"
          value={blockUsername}
          onChangeText={setBlockUsername}
          returnKeyType="done"
          onSubmitEditing={handleBlockByUsername}
          editable={!blocking}
        />
        <Button
          title="Block"
          variant="secondary"
          onPress={handleBlockByUsername}
          loading={blocking}
          disabled={!blockUsername.trim()}
        />
      </View>

      <ErrorMessage message={actionError} />

      {loading && !data ? (
        <ActivityIndicator color={colors.ink} />
      ) : (
        <>
          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: colors.ink }]}>Requests received</Text>
            {data && data.incoming.length === 0 && <Body muted>No pending requests.</Body>}
            {data?.incoming.map((entry) => (
              <PersonRow
                key={entry.friendship_id}
                entry={entry}
                actions={[
                  { label: 'Accept', onPress: () => handleRespond(entry.friendship_id, true) },
                  { label: 'Decline', onPress: () => handleRespond(entry.friendship_id, false) },
                  { label: 'Block', onPress: () => handleBlock(entry.username, entry.friendship_id) },
                ]}
              />
            ))}
          </View>

          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: colors.ink }]}>Requests sent</Text>
            {data && data.outgoing.length === 0 && <Body muted>No requests waiting on anyone.</Body>}
            {data?.outgoing.map((entry) => (
              <PersonRow
                key={entry.friendship_id}
                entry={entry}
                actions={[{ label: 'Cancel', onPress: () => handleRemove(entry.friendship_id) }]}
              />
            ))}
          </View>

          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: colors.ink }]}>Friends</Text>
            {data && data.friends.length === 0 && <Body muted>No friends yet. Add someone above.</Body>}
            {data?.friends.map((entry) => (
              <PersonRow
                key={entry.friendship_id}
                entry={entry}
                actions={[
                  { label: 'Unfriend', onPress: () => handleRemove(entry.friendship_id) },
                  { label: 'Block', onPress: () => handleBlock(entry.username, entry.friendship_id) },
                ]}
              />
            ))}
          </View>
          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: colors.ink }]}>Blocked</Text>
            {data && data.blocked.length === 0 && <Body muted>Nobody blocked.</Body>}
            {data?.blocked.map((entry) => (
              <PersonRow
                key={entry.identity_id}
                entry={entry}
                actions={[{ label: 'Unblock', onPress: () => handleUnblock(entry.identity_id) }]}
              />
            ))}
          </View>
        </>
      )}

      <TextButton title="Back to Home" onPress={() => router.back()} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  form: { gap: 8 },
  section: { gap: 8 },
  sectionTitle: { fontSize: 18, fontWeight: '700' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
  rowInfo: { flex: 1, gap: 2 },
  rowName: { fontSize: 16, fontWeight: '600' },
  rowUsername: { fontSize: 14 },
  rowActions: { flexDirection: 'row', gap: 12 },
});
