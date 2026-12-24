import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { Body, Button, ErrorMessage, Field, Screen, TextButton, Title } from '../../../components/basics';
import { createStatus, fetchVisibleStatuses, type Status } from '../../../lib/status';
import { colors } from '../../../theme';

function timeLeft(expiresAt: string): string {
  const hours = Math.max(0, Math.round((new Date(expiresAt).getTime() - Date.now()) / 3_600_000));
  if (hours < 1) return 'Expiring soon';
  if (hours === 1) return '1 hour left';
  return `${hours} hours left`;
}

export default function StatusScreen() {
  const router = useRouter();
  const [statuses, setStatuses] = useState<Status[]>([]);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState('');
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setStatuses(await fetchVisibleStatuses());
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function handlePost() {
    setError(null);
    if (!draft.trim()) return;
    setPosting(true);
    try {
      const { error: postError } = await createStatus(draft);
      if (postError) {
        setError(postError);
        return;
      }
      setDraft('');
      await load();
    } finally {
      setPosting(false);
    }
  }

  return (
    <Screen>
      <Title>Status</Title>
      <Body muted>Visible to your friends for 24 hours, then it disappears.</Body>
      <TextButton title="Refresh" onPress={load} />

      <View style={styles.form}>
        <Field label="Share an update" value={draft} onChangeText={setDraft} editable={!posting} />
        <ErrorMessage message={error} />
        <Button title="Post" onPress={handlePost} loading={posting} disabled={!draft.trim()} />
      </View>

      {loading ? (
        <ActivityIndicator color={colors.ink} />
      ) : statuses.length === 0 ? (
        <Body muted>No updates right now.</Body>
      ) : (
        statuses.map((status) => (
          <View key={status.id} style={styles.row}>
            <Text style={styles.author}>{status.author_display_name || status.author_username}</Text>
            <Text style={styles.body}>{status.body}</Text>
            <Text style={styles.expiry}>{timeLeft(status.expires_at)}</Text>
          </View>
        ))
      )}

      <TextButton title="Back to Home" onPress={() => router.back()} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  form: { gap: 8 },
  row: {
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#eeeeee',
    gap: 2,
  },
  author: { fontSize: 15, fontWeight: '700', color: colors.ink },
  body: { fontSize: 16, color: colors.ink },
  expiry: { fontSize: 13, color: colors.muted },
});
