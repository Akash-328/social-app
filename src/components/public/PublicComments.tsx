import { useState } from 'react';
import { ActivityIndicator, Image, KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { RealmAvatar } from '../cultivation/RealmAvatar';
import { RealmUsername } from '../cultivation/RealmUsername';
import type { PublicComment, PublicPost } from '../../lib/public/types';
import { timeAgo } from '../../lib/public/utils';
import { useTheme } from '../../theme';

type PublicCommentsProps = {
  post: PublicPost;
  highlightId?: string | null;
  postId: string;
  comments: PublicComment[];
  commentsLoading: boolean;
  replyingTo: PublicComment | null;
  commentBody: string;
  commenting: boolean;
  accent: string;
  onOpenProfile: (identityId: string) => void;
  onReply: (comment: PublicComment) => void;
  onCancelReply: () => void;
  onClose: () => void;
  onChangeCommentBody: (value: string) => void;
  onSubmitComment: () => void;
};

const nameOf = (item: { author?: PublicComment['author'] }) =>
  item.author?.display_name || item.author?.username || 'Public user';

export function PublicComments(props: PublicCommentsProps) {
  const { post, comments, replyingTo, commentBody, commenting, accent } = props;
  const { colors } = useTheme();
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const mine = comments.filter((c) => c.post_id === props.postId);
  const canSend = !!commentBody.trim() && !commenting;

  function openProfile(id: string) {
    props.onClose();
    props.onOpenProfile(id);
  }

  const byline = (item: PublicComment | PublicPost, size: number) => (
    <Pressable style={styles.byline} onPress={() => openProfile(item.identity_id)}>
      <RealmAvatar uri={item.author?.avatar_url} xp={item.author?.cultivationXp ?? 0} size={size} />
      <RealmUsername username={nameOf(item)} xp={item.author?.cultivationXp ?? 0} showRealm={false} style={styles.name} />
      <Text style={{ color: colors.muted, fontSize: 12 }}>· {timeAgo(item.created_at)}</Text>
    </Pressable>
  );

  // Replies nest to any depth; tap a comment to fold its thread.
  const thread = (parentId: string | null, depth: number): React.ReactNode =>
    mine.filter((c) => c.parent_comment_id === parentId).map((c, index, siblings) => {
      const folded = collapsed.includes(c.id);
      const replies = mine.filter((r) => r.parent_comment_id === c.id).length;
      return (
        <View key={c.id} style={depth > 0 && depth < 6 && styles.nested}>
          {/* Curve into this reply, then carry the line down to the next one. */}
          {depth > 0 && depth < 6 && <View style={[styles.elbow, { borderColor: colors.muted }]} />}
          {depth > 0 && depth < 6 && index < siblings.length - 1 && <View style={[styles.trunk, { backgroundColor: colors.muted }]} />}
          <Pressable style={[styles.comment, c.id === props.highlightId && { backgroundColor: accent + '22', borderRadius: 10 }]}
            onPress={() => setCollapsed((s) => (folded ? s.filter((id) => id !== c.id) : [...s, c.id]))}>
            {byline(c, 24)}
            {!folded && <Text style={[styles.body, { color: colors.ink }]}>{c.body}</Text>}
            {folded ? (
              <Text style={{ color: colors.muted }}>Folded{replies ? ` · ${replies} replies` : ''}</Text>
            ) : (
              <Pressable style={styles.reply} hitSlop={8} onPress={() => props.onReply(c)}>
                <Text style={{ color: accent, fontWeight: '700' }}>Reply</Text>
              </Pressable>
            )}
          </Pressable>
          {!folded && thread(c.id, depth + 1)}
        </View>
      );
    });

  return (
    <Modal visible animationType="slide" onRequestClose={props.onClose}>
      <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]}>
        <KeyboardAvoidingView behavior="padding" style={styles.fill}>
          <Pressable onPress={props.onClose} style={styles.back} accessibilityRole="button">
            <Text style={{ color: colors.ink, fontSize: 16 }}>← Back</Text>
          </Pressable>
          <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
            {byline(post, 36)}
            {post.body ? <Text style={[styles.postBody, { color: colors.ink }]}>{post.body}</Text> : null}
            {post.media.map((m) => (m.media_type === 'image' && m.signedUrl
              ? <Image key={m.id} source={{ uri: m.signedUrl }} style={styles.image} resizeMode="contain" />
              : null))}
            <View style={[styles.divider, { borderTopColor: colors.border }]}>
              <Text style={[styles.name, { color: colors.ink }]}>{mine.length} comments</Text>
            </View>
            {props.commentsLoading ? <ActivityIndicator color={accent} />
              : mine.length ? thread(null, 0)
              : <Text style={{ color: colors.muted }}>No comments yet. Start the discussion.</Text>}
          </ScrollView>
          {replyingTo && (
            <Pressable style={styles.replying} onPress={props.onCancelReply}>
              <Text style={{ color: colors.muted }}>Replying to {nameOf(replyingTo)}  ×</Text>
            </Pressable>
          )}
          <View style={[styles.composer, { borderTopColor: colors.border }]}>
            <TextInput value={commentBody} onChangeText={props.onChangeCommentBody} multiline maxLength={2000}
              placeholder={replyingTo ? 'Write a reply…' : 'Add a comment…'} placeholderTextColor={colors.muted}
              style={[styles.input, { color: colors.ink, borderColor: colors.border }]} />
            <Pressable disabled={!canSend} onPress={props.onSubmitComment} accessibilityRole="button">
              <Text style={{ color: canSend ? accent : colors.muted, fontWeight: '700' }}>{commenting ? '…' : 'Send'}</Text>
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  back: { padding: 14 },
  page: { paddingHorizontal: 14, paddingBottom: 24, gap: 10 },
  byline: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  name: { fontWeight: '700' },
  postBody: { fontSize: 17, lineHeight: 25 },
  image: { width: '100%', height: 320, borderRadius: 14 },
  divider: { borderTopWidth: 1, paddingTop: 10 },
  nested: { marginLeft: 11, paddingLeft: 18 },
  elbow: { position: 'absolute', left: 0, top: 0, width: 15, height: 19, borderLeftWidth: 2, borderBottomWidth: 2, borderBottomLeftRadius: 10, opacity: 0.4 },
  trunk: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 2, opacity: 0.4 },
  comment: { paddingVertical: 7, gap: 4 },
  body: { fontSize: 15, lineHeight: 21 },
  reply: { alignSelf: 'flex-end' },
  replying: { paddingHorizontal: 14, paddingVertical: 6 },
  composer: { flexDirection: 'row', alignItems: 'center', gap: 10, borderTopWidth: 1, padding: 10 },
  input: { flex: 1, maxHeight: 110, borderWidth: 1, borderRadius: 18, paddingHorizontal: 14, paddingVertical: 8 },
});
