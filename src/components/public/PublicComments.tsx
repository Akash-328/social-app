
import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  Text,
  TextInput,
  View,
} from 'react-native';

import { RealmAvatar } from '../cultivation/RealmAvatar';
import { RealmUsername } from '../cultivation/RealmUsername';
import { RealmInsignia } from '../cultivation/RealmInsignia';
import { styles } from './public-feed-styles';
import type { PublicComment } from '../../lib/public/types';
import { timeAgo } from '../../lib/public/utils';
import { useTheme } from '../../theme';

type PublicCommentsProps = {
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

export function PublicComments({
  postId,
  comments,
  commentsLoading,
  replyingTo,
  commentBody,
  commenting,
  accent,
  onOpenProfile,
  onReply,
  onCancelReply,
  onClose,
  onChangeCommentBody,
  onSubmitComment,
}: PublicCommentsProps) {
  const { colors } = useTheme();

  const topLevelComments = comments.filter(
    (comment) =>
      comment.post_id === postId && comment.parent_comment_id === null
  );

  const renderComment = (comment: PublicComment, isReply = false) => {
    const name =
      comment.author?.display_name ||
      comment.author?.username ||
      'Public user';

    const xp = comment.author?.cultivationXp ?? 0;

    return (
      <View
        key={comment.id}
        style={[styles.commentRow, isReply && styles.replyRow]}
      >
        <Pressable
          onPress={() => onOpenProfile(comment.identity_id)}
          hitSlop={5}
        >
          <RealmAvatar
            uri={comment.author?.avatar_url}
            xp={xp}
            size={isReply ? 27 : 32}
          />
        </Pressable>

        <View style={styles.commentContent}>
          <View
            style={[
              styles.commentBubble,
              { backgroundColor: colors.muted + '12' },
            ]}
          >
            <View style={styles.commentAuthorLine}>
              <Pressable
                onPress={() => onOpenProfile(comment.identity_id)}
              >
                <RealmUsername
                  username={name}
                  xp={xp}
                  showRealm={false}
                  style={styles.commentAuthor}
                />
              </Pressable>

              <RealmInsignia
                xp={xp}
                size="small"
                showName
              />
            </View>

            <Text style={[styles.commentBody, { color: colors.ink }]}>
              {comment.body}
            </Text>
          </View>

          <View style={styles.commentActions}>
            <Text style={[styles.commentTime, { color: colors.muted }]}>
              {timeAgo(comment.created_at)}
            </Text>

            <Pressable onPress={() => onReply(comment)} hitSlop={8}>
              <Text style={[styles.replyText, { color: accent }]}>
                Reply
              </Text>
            </Pressable>
          </View>
        </View>
      </View>
    );
  };

  return (
    <View
      style={[
        styles.commentsPanel,
        { borderTopColor: colors.muted + '25' },
      ]}
    >
      <View style={styles.commentsHeading}>
        <View>
          <Text style={[styles.commentsTitle, { color: colors.ink }]}>
            Discussion
          </Text>
          <Text style={[styles.commentsSubtitle, { color: colors.muted }]}>
            Join the conversation.
          </Text>
        </View>

        <Pressable onPress={onClose} hitSlop={10}>
          <Text style={{ color: colors.muted, fontSize: 20 }}>×</Text>
        </Pressable>
      </View>

      {commentsLoading ? (
        <View style={styles.commentsLoading}>
          <ActivityIndicator color={accent} />
        </View>
      ) : topLevelComments.length === 0 ? (
        <Text style={[styles.noComments, { color: colors.muted }]}>
          No comments yet. Start the discussion.
        </Text>
      ) : (
        <View style={styles.commentList}>
          {topLevelComments.map((comment) => (
            <View key={comment.id}>
              {renderComment(comment)}

              {comments
                .filter((reply) => reply.parent_comment_id === comment.id)
                .map((reply) => renderComment(reply, true))}
            </View>
          ))}
        </View>
      )}

      {replyingTo ? (
        <View
          style={[
            styles.replyingRow,
            { backgroundColor: accent + '12' },
          ]}
        >
          <Text
            style={[styles.replyingLabel, { color: colors.ink }]}
            numberOfLines={1}
          >
            Replying to{' '}
            {replyingTo.author?.display_name ||
              replyingTo.author?.username ||
              'user'}
          </Text>

          <Pressable onPress={onCancelReply} hitSlop={8}>
            <Text style={{ color: colors.muted, fontSize: 18 }}>×</Text>
          </Pressable>
        </View>
      ) : null}

      <View
        style={[
          styles.commentComposer,
          { backgroundColor: colors.muted + '12' },
        ]}
      >
        <TextInput
          value={commentBody}
          onChangeText={onChangeCommentBody}
          placeholder={
            replyingTo ? 'Write a reply...' : 'Add to the discussion...'
          }
          placeholderTextColor={colors.muted}
          multiline
          maxLength={2000}
          editable={!commenting}
          textAlignVertical="center"
          style={[styles.commentInput, { color: colors.ink }]}
        />

        <Pressable
          onPress={onSubmitComment}
          disabled={!commentBody.trim() || commenting}
          style={[
            styles.sendCommentButton,
            { backgroundColor: accent },
            (!commentBody.trim() || commenting) && { opacity: 0.45 },
          ]}
        >
          {commenting ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <Text style={{ color: '#FFFFFF', fontSize: 18 }}>↑</Text>
          )}
        </Pressable>
      </View>
    </View>
  );
}
