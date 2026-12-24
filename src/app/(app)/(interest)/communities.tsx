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
  createCommunity,
  fetchAllCommunities,
  fetchMyCommunities,
  joinCommunity,
  leaveCommunity,
  type Community,
  type MyCommunity,
} from '../../../lib/communities';
import { colors } from '../../../theme';

type Data = { mine: MyCommunity[]; all: Community[] };

function CommunityRow({
  community,
  subtitle,
  actionLabel,
  onAction,
}: {
  community: Community;
  subtitle: string;
  actionLabel: string;
  onAction: () => void;
}) {
  return (
    <View style={styles.row}>
      <View style={styles.rowInfo}>
        <Text style={styles.rowName}>{community.name}</Text>
        <Text style={styles.rowSlug}>#{community.slug}</Text>
        <Text style={styles.rowSubtitle}>{subtitle}</Text>
      </View>
      <TextButton title={actionLabel} onPress={onAction} />
    </View>
  );
}

export default function Communities() {
  const router = useRouter();
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(true);
  const [actionError, setActionError] = useState<string | null>(null);

  const [newSlug, setNewSlug] = useState('');
  const [newName, setNewName] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [mine, all] = await Promise.all([fetchMyCommunities(), fetchAllCommunities()]);
      setData({ mine, all });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function handleCreate() {
    setCreateError(null);
    if (!newSlug.trim() || !newName.trim()) return;

    const cleanSlug = newSlug.trim().toLowerCase();
    if (!/^[a-z0-9_]{3,20}$/.test(cleanSlug)) {
      setCreateError(
        'Short name must be 3 to 20 characters: lowercase letters, numbers and underscore only (no spaces).'
      );
      return;
    }

    setCreating(true);
    try {
      const { error } = await createCommunity(newSlug, newName, newDescription);
      if (error) {
        setCreateError(error);
        return;
      }
      setNewSlug('');
      setNewName('');
      setNewDescription('');
      await load();
    } finally {
      setCreating(false);
    }
  }

  async function handleJoin(slug: string) {
    setActionError(null);
    const { error } = await joinCommunity(slug);
    if (error) {
      setActionError(error);
      return;
    }
    await load();
  }

  async function handleLeave(slug: string) {
    setActionError(null);
    const { error } = await leaveCommunity(slug);
    if (error) {
      setActionError(error);
      return;
    }
    await load();
  }

  const myIds = new Set(data?.mine.map((c) => c.community_id));

  return (
    <Screen>
      <Title>Communities</Title>
      <TextButton title="Refresh" onPress={load} />

      <View style={styles.form}>
        <Text style={styles.sectionTitle}>Start a community</Text>
        <Field
          label="Short name (3-20: lowercase letters, numbers, underscore)"
          value={newSlug}
          onChangeText={setNewSlug}
          editable={!creating}
        />
        <Field
          label="Display name"
          value={newName}
          onChangeText={setNewName}
          editable={!creating}
        />
        <Field
          label="Description (optional)"
          value={newDescription}
          onChangeText={setNewDescription}
          editable={!creating}
        />
        <ErrorMessage message={createError} />
        <Button
          title="Create"
          onPress={handleCreate}
          loading={creating}
          disabled={!newSlug.trim() || !newName.trim()}
        />
      </View>

      <ErrorMessage message={actionError} />

      {loading && !data ? (
        <ActivityIndicator color={colors.ink} />
      ) : (
        <>
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>My communities</Text>
            {data && data.mine.length === 0 && <Body muted>You haven’t joined any yet.</Body>}
            {data?.mine.map((community) => (
              <CommunityRow
                key={community.community_id}
                community={community}
                subtitle={community.role}
                actionLabel="Leave"
                onAction={() => handleLeave(community.slug)}
              />
            ))}
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Browse all</Text>
            {data?.all
              .filter((community) => !myIds.has(community.community_id))
              .map((community) => (
                <CommunityRow
                  key={community.community_id}
                  community={community}
                  subtitle={community.description || 'No description yet'}
                  actionLabel="Join"
                  onAction={() => handleJoin(community.slug)}
                />
              ))}
            {data && data.all.length === data.mine.length && (
              <Body muted>No other communities yet. Start one above.</Body>
            )}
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
  rowSlug: { fontSize: 13, color: colors.muted },
  rowSubtitle: { fontSize: 14, color: colors.muted, marginTop: 2 },
});
