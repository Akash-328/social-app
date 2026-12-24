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
  blockInPublic,
  fetchBlockedInPublic,
  fetchFollowers,
  fetchFollowing,
  followIdentity,
  unblockInPublic,
  unfollowIdentity,
  type FollowEntry,
} from '../../../lib/follows';
import { colors } from '../../../theme';

type Data = { following: FollowEntry[]; followers: FollowEntry[]; blocked: FollowEntry[] };

function PersonRow({
  entry,
  actions,
}: {
  entry: FollowEntry;
  actions: { label: string; onPress: () => void }[];
}) {
  return (
    <View style={styles.row}>
      <View style={styles.rowInfo}>
        <Text style={styles.rowName}>{entry.display_name || entry.username}</Text>
        <Text style={styles.rowUsername}>@{entry.username}</Text>
      </View>
      <View style={styles.rowActions}>
        {actions.map((action) => (
          <TextButton key={action.label} title={action.label} onPress={action.onPress} />
        ))}
      </View>
    </View>
  );
}

export default function Connections() {
  const router = useRouter();
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(true);
  const [username, setUsername] = useState('');
  const [blockUsername, setBlockUsername] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [blocking, setBlocking] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [following, followers, blocked] = await Promise.all([
        fetchFollowing(),
        fetchFollowers(),
        fetchBlockedInPublic(),
      ]);
      setData({ following, followers, blocked });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function handleFollow() {
    setFormError(null);
    if (!username.trim()) return;

    setSending(true);
    try {
      const { error } = await followIdentity(username);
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

  async function handleUnfollow(username: string) {
    setActionError(null);
    const { error } = await unfollowIdentity(username);
    if (error) {
      setActionError(error);
      return;
    }
    await load();
  }

  async function handleBlock(username: string) {
    setActionError(null);
    const { error } = await blockInPublic(username);
    if (error) {
      setActionError(error);
      return;
    }
    await load();
  }

  async function handleBlockByUsername() {
    setActionError(null);
    if (!blockUsername.trim()) return;

    setBlocking(true);
    try {
      const { error } = await blockInPublic(blockUsername);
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
    const { error } = await unblockInPublic(identityId);
    if (error) {
      setActionError(error);
      return;
    }
    await load();
  }

  return (
    <Screen>
      <Title>Connections</Title>
      <TextButton title="Refresh" onPress={load} />

      <View style={styles.form}>
        <Field
          label="Follow by username"
          value={username}
          onChangeText={setUsername}
          returnKeyType="done"
          onSubmitEditing={handleFollow}
          editable={!sending}
        />
        <ErrorMessage message={formError} />
        <Button title="Follow" onPress={handleFollow} loading={sending} disabled={!username.trim()} />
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
            <Text style={styles.sectionTitle}>Following</Text>
            {data && data.following.length === 0 && <Body muted>You aren’t following anyone yet.</Body>}
            {data?.following.map((entry) => (
              <PersonRow
                key={entry.follow_id}
                entry={entry}
                actions={[
                  { label: 'Unfollow', onPress: () => handleUnfollow(entry.username) },
                  { label: 'Block', onPress: () => handleBlock(entry.username) },
                ]}
              />
            ))}
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Followers</Text>
            {data && data.followers.length === 0 && <Body muted>No followers yet.</Body>}
            {data?.followers.map((entry) => (
              <PersonRow
                key={entry.follow_id}
                entry={entry}
                actions={[{ label: 'Block', onPress: () => handleBlock(entry.username) }]}
              />
            ))}
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Blocked</Text>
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
  sectionTitle: { fontSize: 18, fontWeight: '700', color: colors.ink },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#eeeeee',
  },
  rowInfo: { flex: 1, gap: 2 },
  rowName: { fontSize: 16, fontWeight: '600', color: colors.ink },
  rowUsername: { fontSize: 14, color: colors.muted },
  rowActions: { flexDirection: 'row', gap: 12 },
});
