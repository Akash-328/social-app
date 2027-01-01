import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'expo-router';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { RealmAvatar } from '../../../components/cultivation/RealmAvatar';
import { RealmUsername } from '../../../components/cultivation/RealmUsername';
import {
  Body,
  Button,
  ErrorMessage,
  Screen,
  TextButton,
  Title,
} from '../../../components/basics';
import { createAvatarSignedUrls } from '../../../lib/profile';
import { supabase } from '../../../lib/supabase';
import { useTheme } from '../../../theme';

type NotificationRow = {
  id: string;
  actor_identity_id: string;
  type: 'new_follower' | 'post_comment' | 'comment_reply' | 'post_approve';
  post_id: string | null;
  comment_id: string | null;
  read_at: string | null;
  created_at: string;
};

type ActorInfo = {
  displayName: string;
  username: string;
  avatar: string | null;
  xp: number;
};

export default function PublicNotificationsScreen() {
  const router = useRouter();
  const { colors } = useTheme();

  const [items, setItems] = useState<NotificationRow[]>([]);
  const [actors, setActors] = useState<Map<string, ActorInfo>>(new Map());
  const [loading, setLoading] = useState(true);
  const [markingAll, setMarkingAll] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const { data, error: queryError } = await supabase
        .from('public_notifications')
        .select('id, actor_identity_id, type, post_id, comment_id, read_at, created_at')
        .order('created_at', { ascending: false })
        .limit(100);

      if (queryError) throw queryError;

      const rows = (data ?? []) as NotificationRow[];
      setItems(rows);

      const actorIds = [...new Set(rows.map((row) => row.actor_identity_id))];
      if (actorIds.length === 0) {
        setActors(new Map());
        return;
      }

      const [identitiesResult, cultivationResult] = await Promise.all([
        supabase
          .from('identities')
          .select('id, username, display_name, avatar_url')
          .in('id', actorIds),
        supabase
          .from('public_cultivation')
          .select('identity_id, total_xp')
          .in('identity_id', actorIds),
      ]);

      if (identitiesResult.error) throw identitiesResult.error;
      if (cultivationResult.error) throw cultivationResult.error;

      const identitiesData = identitiesResult.data ?? [];
      const signedAvatars = await createAvatarSignedUrls(
        identitiesData
          .map((item) => item.avatar_url)
          .filter((path): path is string => Boolean(path))
      );

      const xpMap = new Map(
        (cultivationResult.data ?? []).map((item) => [
          item.identity_id,
          item.total_xp,
        ])
      );

      setActors(
        new Map(
          identitiesData.map((item) => [
            item.id,
            {
              displayName: item.display_name || item.username,
              username: item.username,
              avatar: item.avatar_url
                ? signedAvatars.get(item.avatar_url) ?? null
                : null,
              xp: xpMap.get(item.id) ?? 0,
            },
          ])
        )
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load notifications.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function markOneRead(item: NotificationRow) {
    if (item.read_at) return;
    const now = new Date().toISOString();

    setItems((current) =>
      current.map((row) => (row.id === item.id ? { ...row, read_at: now } : row))
    );

    await supabase
      .from('public_notifications')
      .update({ read_at: now })
      .eq('id', item.id);
  }

  async function markAllRead() {
    if (markingAll) return;
    setMarkingAll(true);

    try {
      const now = new Date().toISOString();
      const { error: updateError } = await supabase
        .from('public_notifications')
        .update({ read_at: now })
        .is('read_at', null);

      if (updateError) {
        setError(updateError.message);
        return;
      }

      setItems((current) =>
        current.map((row) => ({ ...row, read_at: row.read_at ?? now }))
      );
    } finally {
      setMarkingAll(false);
    }
  }

  function actionLabel(type: NotificationRow['type']): string {
    if (type === 'new_follower') return 'followed your public profile';
    if (type === 'post_comment') return 'commented on your post';
    if (type === 'comment_reply') return 'replied to your comment';
    return 'approved your post';
  }

  async function handleOpen(item: NotificationRow) {
    await markOneRead(item);

    if (item.type === 'new_follower') {
      router.push({
        pathname: '/public-profile/[identityId]',
        params: { identityId: item.actor_identity_id },
      } as never);
    } else {
      // Post actions open your Public feed where posts and discussions appear.
      router.push({
        pathname: '/(app)/(public)',
        params: { postId: item.post_id ?? '', commentId: item.comment_id ?? '' },
      } as never);
    }
  }

  const unreadCount = items.filter((item) => !item.read_at).length;

  return (
    <Screen>
      <View style={styles.topBar}>
        <TextButton title={'\u2039 Back'} onPress={() => router.back()} />
        <TextButton title="Refresh" onPress={() => void load()} />
      </View>

      <Title>Notifications</Title>

      {unreadCount > 0 ? (
        <Button
          title={markingAll ? 'Marking…' : `Mark all read (${unreadCount})`}
          variant="secondary"
          onPress={() => void markAllRead()}
          loading={markingAll}
        />
      ) : null}

      <ErrorMessage message={error} />

      {loading ? (
        <ActivityIndicator color={colors.ink} style={styles.loader} />
      ) : items.length === 0 ? (
        <View style={[styles.emptyCard, { backgroundColor: colors.surface }]}>
          <Body muted>
            No Public notifications yet. When someone follows you, comments on
            your posts, or approves them, they’ll appear here.
          </Body>
        </View>
      ) : (
        items.map((item) => {
          const actor = actors.get(item.actor_identity_id);
          const isUnread = !item.read_at;

          return (
            <Pressable
              key={item.id}
              onPress={() => void handleOpen(item)}
              style={[
                styles.row,
                {
                  backgroundColor: isUnread
                    ? colors.public + '14'
                    : colors.surface,
                  borderColor: isUnread ? colors.public + '45' : colors.border,
                },
              ]}
            >
              <RealmAvatar uri={actor?.avatar} xp={actor?.xp ?? 0} size={40} />

              <View style={styles.rowBody}>
                <View style={styles.nameLine}>
                  <RealmUsername
                    username={actor?.displayName || actor?.username || 'Someone'}
                    xp={actor?.xp ?? 0}
                    style={styles.actorName}
                  />
                  <Text style={[styles.actionText, { color: colors.ink }]}>
                    {' '}{actionLabel(item.type)}
                  </Text>
                </View>
                <Text style={[styles.timeText, { color: colors.muted }]}>
                  {new Date(item.created_at).toLocaleString()}
                </Text>
              </View>

              {isUnread ? (
                <View style={[styles.dot, { backgroundColor: colors.public }]} />
              ) : null}
            </Pressable>
          );
        })
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  loader: {
    marginVertical: 24,
  },
  emptyCard: {
    borderRadius: 14,
    padding: 16,
    marginTop: 8,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 13,
    borderRadius: 14,
    borderWidth: 1,
    marginTop: 8,
  },
  rowBody: {
    flex: 1,
    gap: 4,
  },
  nameLine: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
  },
  actorName: {
    fontSize: 14,
  },
  actionText: {
    fontSize: 14,
    lineHeight: 20,
  },
  timeText: {
    fontSize: 12,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
});