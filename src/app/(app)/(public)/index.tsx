import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { RealmAvatar } from '../../../components/cultivation/RealmAvatar';
import { RealmInsignia } from '../../../components/cultivation/RealmInsignia';
import { RealmUsername } from '../../../components/cultivation/RealmUsername';
import { PublicComments } from '../../../components/public/PublicComments';
import { PublicFeedToolbar } from '../../../components/public/PublicFeedToolbar';
import { styles } from '../../../components/public/public-feed-styles';
import { SidePanel } from '../../../components/side-panel';
import { identityFor, useIdentities } from '../../../lib/identities';
import {
  createAvatarSignedUrl,
  createAvatarSignedUrls,
} from '../../../lib/profile';
import {
  createPublicPostMediaUrls,
  fetchPublicPostMedia,
} from '../../../lib/public-posts';
import {
  fetchSavedPublicPosts,
  savePublicPost,
  unsavePublicPost,
} from '../../../lib/saved-posts';
import type {
  FeedSort,
  FeedTab,
  PublicAuthor,
  PublicComment,
  PublicPost,
  ReactionType,
} from '../../../lib/public/types';
import {
  getErrorMessage,
  timeAgo,
} from '../../../lib/public/utils';
import { supabase } from '../../../lib/supabase';
import { useTheme } from '../../../theme';

export default function PublicHub() {
  const router = useRouter();
  const { colors } = useTheme();
  const { identities } = useIdentities();

  const identity = identityFor(identities, 'public');
  const accent = colors.public;

  const [ownAvatarUrl, setOwnAvatarUrl] = useState<string | null>(null);
  const [ownCultivationXp, setOwnCultivationXp] = useState(0);

  useEffect(() => {
    let active = true;

    if (!identity?.avatar_url) {
      setOwnAvatarUrl(null);
    } else {
      createAvatarSignedUrl(identity.avatar_url).then((url) => {
        if (active) {
          setOwnAvatarUrl(url);
        }
      });
    }

    return () => {
      active = false;
    };
  }, [identity?.avatar_url]);

  useEffect(() => {
    let active = true;

    const loadOwnCultivation = async () => {
      if (!identity?.id) {
        setOwnCultivationXp(0);
        return;
      }

      const { data, error } = await supabase
        .from('public_cultivation')
        .select('total_xp')
        .eq('identity_id', identity.id)
        .maybeSingle();

      if (!active) return;

      if (error) {
        console.warn('Could not load your cultivation XP:', error.message);
        return;
      }

      setOwnCultivationXp(data?.total_xp ?? 0);
    };

    void loadOwnCultivation();

    return () => {
      active = false;
    };
  }, [identity?.id]);

  const [panelOpen, setPanelOpen] = useState(false);

  const [posts, setPosts] = useState<PublicPost[]>([]);
  const [feedTab, setFeedTab] = useState<FeedTab>('discover');
  const [feedSort, setFeedSort] = useState<FeedSort>('newest');

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reactingPostId, setReactingPostId] = useState<string | null>(null);
  const [savedPostIds, setSavedPostIds] = useState<Set<string>>(new Set());
  const [savingPostId, setSavingPostId] = useState<string | null>(null);

  const [expandedPostId, setExpandedPostId] = useState<string | null>(null);
  const [comments, setComments] = useState<PublicComment[]>([]);
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [commentBody, setCommentBody] = useState('');
  const [commenting, setCommenting] = useState(false);
  const [replyingTo, setReplyingTo] = useState<PublicComment | null>(null);

  const openProfile = (identityId: string) => {
    router.push({
      pathname: '/public-profile/[identityId]',
      params: { identityId },
    } as never);
  };

  const openComposer = () => {
    router.push('/create-public-post' as never);
  };

  const loadPosts = useCallback(async () => {
    setError(null);

    try {
      let followingIds: string[] | null = null;

      if (feedTab === 'following') {
        if (!identity?.id) {
          setPosts([]);
          return;
        }

        const { data: follows, error: followsError } = await supabase
          .from('follows')
          .select('followed_identity_id')
          .eq('follower_identity_id', identity.id);

        if (followsError) throw followsError;

        followingIds = [
          ...new Set([
            identity.id,
            ...(follows ?? []).map((item) => item.followed_identity_id),
          ]),
        ];
      }

      const { data, error: postsError } = await supabase
        .from('public_posts')
        .select('id, identity_id, body, created_at')
        .eq('is_published', true)
        .order('created_at', { ascending: false });

      if (postsError) throw postsError;

      const rows = (data ?? []).filter(
        (post) => !followingIds || followingIds.includes(post.identity_id)
      );

      const postIds = rows.map((post) => post.id);
      const identityIds = [...new Set(rows.map((post) => post.identity_id))];

      let authorMap = new Map<string, PublicAuthor>();

      if (identityIds.length > 0) {
        const { data: authors, error: authorsError } = await supabase
          .from('identities')
          .select('id, username, display_name, avatar_url')
          .in('id', identityIds);

        if (authorsError) throw authorsError;

        const avatarUrls = await createAvatarSignedUrls(
          (authors ?? [])
            .map((author) => author.avatar_url)
            .filter((path): path is string => Boolean(path))
        );

        const { data: cultivation, error: cultivationError } =
          await supabase
            .from('public_cultivation')
            .select('identity_id, total_xp')
            .in('identity_id', identityIds);

        if (cultivationError) throw cultivationError;

        const cultivationMap = new Map(
          (cultivation ?? []).map((item) => [
            item.identity_id,
            item.total_xp,
          ])
        );

        authorMap = new Map(
          (authors ?? []).map((author) => [
            author.id,
            {
              id: author.id,
              username: author.username,
              display_name: author.display_name,
              avatar_url: author.avatar_url
                ? avatarUrls.get(author.avatar_url) ?? null
                : null,
              cultivationXp: cultivationMap.get(author.id) ?? 0,
            },
          ])
        );
      }

      const [mediaMap, reactionsResult, commentsResult] = await Promise.all([
        fetchPublicPostMedia(postIds),
        postIds.length
          ? supabase
              .from('public_post_reactions')
              .select('post_id, identity_id, reaction_type')
              .in('post_id', postIds)
          : Promise.resolve({ data: [], error: null }),
        postIds.length
          ? supabase
              .from('public_post_comments')
              .select('post_id')
              .in('post_id', postIds)
          : Promise.resolve({ data: [], error: null }),
      ]);

      if (reactionsResult.error) throw reactionsResult.error;
      if (commentsResult.error) throw commentsResult.error;

      const allMedia = [...mediaMap.values()].flat();
      const signedUrls = await createPublicPostMediaUrls(
        allMedia.map((item) => item.storage_path)
      );

      const approveCounts = new Map<string, number>();
      const disapproveCounts = new Map<string, number>();
      const myReactions = new Map<string, ReactionType>();
      const commentCounts = new Map<string, number>();

      for (const reaction of reactionsResult.data ?? []) {
        if (reaction.reaction_type === 'approve') {
          approveCounts.set(
            reaction.post_id,
            (approveCounts.get(reaction.post_id) ?? 0) + 1
          );
        } else if (reaction.reaction_type === 'disapprove') {
          disapproveCounts.set(
            reaction.post_id,
            (disapproveCounts.get(reaction.post_id) ?? 0) + 1
          );
        }

        if (identity && reaction.identity_id === identity.id) {
          myReactions.set(reaction.post_id, reaction.reaction_type);
        }
      }

      for (const comment of commentsResult.data ?? []) {
        commentCounts.set(
          comment.post_id,
          (commentCounts.get(comment.post_id) ?? 0) + 1
        );
      }

      setPosts(
        rows.map((post) => ({
          ...post,
          author: authorMap.get(post.identity_id),
          media: (mediaMap.get(post.id) ?? []).map((item) => ({
            ...item,
            signedUrl: signedUrls.get(item.storage_path) ?? null,
          })),
          approveCount: approveCounts.get(post.id) ?? 0,
          disapproveCount: disapproveCounts.get(post.id) ?? 0,
          commentsCount: commentCounts.get(post.id) ?? 0,
          myReaction: myReactions.get(post.id) ?? null,
        }))
      );
    } catch (err) {
      setError(getErrorMessage(err, 'Could not load your feed.'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [identity?.id, feedTab]);

  const loadSavedIds = useCallback(async () => {
    if (!identity?.id) {
      setSavedPostIds(new Set());
      return;
    }

    try {
      const rows = await fetchSavedPublicPosts(identity.id);
      setSavedPostIds(new Set(rows.map((row) => row.post_id)));
    } catch (err) {
      // Keep feed loading independent from saved-bookmark loading.
      console.warn('Could not load saved posts:', err);
    }
  }, [identity?.id]);

  useFocusEffect(
    useCallback(() => {
      void loadPosts();
      void loadSavedIds();
    }, [loadPosts, loadSavedIds])
  );

  const visiblePosts = useMemo(() => {
    const result = [...posts];

    const newestFirst = (a: PublicPost, b: PublicPost) =>
      new Date(b.created_at).getTime() - new Date(a.created_at).getTime();

    if (feedTab === 'popular') {
      return result.sort((a, b) => {
        const scoreA =
          a.approveCount - a.disapproveCount + a.commentsCount * 2;
        const scoreB =
          b.approveCount - b.disapproveCount + b.commentsCount * 2;

        return scoreB - scoreA || newestFirst(a, b);
      });
    }

    if (feedSort === 'discussed') {
      return result.sort(
        (a, b) =>
          b.commentsCount - a.commentsCount ||
          b.approveCount - a.approveCount ||
          newestFirst(a, b)
      );
    }

    return result.sort(newestFirst);
  }, [posts, feedTab, feedSort]);

  const handleRefresh = () => {
    setRefreshing(true);
    void loadPosts();
  };

  const handleReaction = async (
    post: PublicPost,
    reactionType: ReactionType
  ) => {
    if (!identity || reactingPostId) return;

    setReactingPostId(post.id);
    setError(null);

    try {
      if (post.myReaction === reactionType) {
        const { error: deleteError } = await supabase
          .from('public_post_reactions')
          .delete()
          .eq('post_id', post.id)
          .eq('identity_id', identity.id);

        if (deleteError) throw deleteError;

        setPosts((current) =>
          current.map((item) => {
            if (item.id !== post.id) return item;

            return {
              ...item,
              myReaction: null,
              approveCount:
                reactionType === 'approve'
                  ? Math.max(0, item.approveCount - 1)
                  : item.approveCount,
              disapproveCount:
                reactionType === 'disapprove'
                  ? Math.max(0, item.disapproveCount - 1)
                  : item.disapproveCount,
            };
          })
        );
      } else {
        const { error: upsertError } = await supabase
          .from('public_post_reactions')
          .upsert(
            {
              post_id: post.id,
              identity_id: identity.id,
              reaction_type: reactionType,
              updated_at: new Date().toISOString(),
            },
            { onConflict: 'post_id,identity_id' }
          );

        if (upsertError) throw upsertError;

        setPosts((current) =>
          current.map((item) => {
            if (item.id !== post.id) return item;

            let approveCount = item.approveCount;
            let disapproveCount = item.disapproveCount;

            if (item.myReaction === 'approve') {
              approveCount = Math.max(0, approveCount - 1);
            } else if (item.myReaction === 'disapprove') {
              disapproveCount = Math.max(0, disapproveCount - 1);
            }

            if (reactionType === 'approve') {
              approveCount += 1;
            } else {
              disapproveCount += 1;
            }

            return {
              ...item,
              myReaction: reactionType,
              approveCount,
              disapproveCount,
            };
          })
        );
      }
    } catch (err) {
      setError(getErrorMessage(err, 'Could not update your reaction.'));
    } finally {
      setReactingPostId(null);
    }
  };

  const loadComments = async (postId: string) => {
    setCommentsLoading(true);

    try {
      const { data, error: commentsError } = await supabase
        .from('public_post_comments')
        .select('id, post_id, identity_id, parent_comment_id, body, created_at')
        .eq('post_id', postId)
        .order('created_at', { ascending: true });

      if (commentsError) throw commentsError;

      const rows = data ?? [];
      const authorIds = [...new Set(rows.map((item) => item.identity_id))];

      let authorMap = new Map<string, PublicAuthor>();

      if (authorIds.length > 0) {
        const { data: authors, error: authorsError } = await supabase
          .from('identities')
          .select('id, username, display_name, avatar_url')
          .in('id', authorIds);

        if (authorsError) throw authorsError;

        const avatarUrls = await createAvatarSignedUrls(
          (authors ?? [])
            .map((author) => author.avatar_url)
            .filter((path): path is string => Boolean(path))
        );

        const { data: cultivation, error: cultivationError } =
          await supabase
            .from('public_cultivation')
            .select('identity_id, total_xp')
            .in('identity_id', authorIds);

        if (cultivationError) throw cultivationError;

        const xpMap = new Map(
          (cultivation ?? []).map((item) => [
            item.identity_id,
            item.total_xp,
          ])
        );

        authorMap = new Map(
          (authors ?? []).map((author) => [
            author.id,
            {
              id: author.id,
              username: author.username,
              display_name: author.display_name,
              avatar_url: author.avatar_url
                ? avatarUrls.get(author.avatar_url) ?? null
                : null,
              cultivationXp: xpMap.get(author.id) ?? 0,
            },
          ])
        );
      }

      setComments(
        rows.map((item) => ({
          ...item,
          author: authorMap.get(item.identity_id),
        }))
      );
    } catch (err) {
      setError(getErrorMessage(err, 'Could not load comments.'));
    } finally {
      setCommentsLoading(false);
    }
  };

  const handleToggleComments = async (postId: string) => {
    if (expandedPostId === postId) {
      setExpandedPostId(null);
      setReplyingTo(null);
      setCommentBody('');
      return;
    }

    setExpandedPostId(postId);
    setReplyingTo(null);
    setCommentBody('');
    setComments([]);

    await loadComments(postId);
  };

  // A tapped notification opens that post's discussion.
  const target = useLocalSearchParams<{ postId?: string; commentId?: string }>();
  const [highlightId, setHighlightId] = useState<string | null>(null);
  useEffect(() => {
    const postId = target.postId;
    if (!postId || !posts.some((post) => post.id === postId)) return;
    setExpandedPostId(postId);
    setHighlightId(target.commentId || null);
    setReplyingTo(null);
    setCommentBody('');
    setComments([]);
    void loadComments(postId);
    router.setParams({ postId: '', commentId: '' });
  }, [target.postId, target.commentId, posts]);

  const handleSubmitComment = async () => {
    const trimmed = commentBody.trim();

    if (
      !identity ||
      !expandedPostId ||
      !trimmed ||
      commenting ||
      trimmed.length > 2000
    ) {
      return;
    }

    setCommenting(true);
    setError(null);

    try {
      const postId = expandedPostId;

      const { error: insertError } = await supabase
        .from('public_post_comments')
        .insert({
          post_id: postId,
          identity_id: identity.id,
          parent_comment_id: replyingTo?.id ?? null,
          body: trimmed,
        });

      if (insertError) throw insertError;

      setCommentBody('');
      setReplyingTo(null);

      setPosts((current) =>
        current.map((post) =>
          post.id === postId
            ? { ...post, commentsCount: post.commentsCount + 1 }
            : post
        )
      );

      await loadComments(postId);
    } catch (err) {
      setError(getErrorMessage(err, 'Could not send your comment.'));
    } finally {
      setCommenting(false);
    }
  };

  const handleShare = async (post: PublicPost) => {
    const author =
      post.author?.display_name || post.author?.username || 'Public user';

    try {
      await Share.share({
        message: [`Post by ${author}`, post.body?.trim()]
          .filter(Boolean)
          .join('\n\n'),
      });
    } catch (err) {
      setError(getErrorMessage(err, 'Could not share this post.'));
    }
  };

  const handleToggleSave = async (post: PublicPost) => {
    if (!identity || savingPostId) return;

    const wasSaved = savedPostIds.has(post.id);
    setSavingPostId(post.id);

    setSavedPostIds((current) => {
      const next = new Set(current);
      if (wasSaved) next.delete(post.id);
      else next.add(post.id);
      return next;
    });

    try {
      const result = wasSaved
        ? await unsavePublicPost(identity.id, post.id)
        : await savePublicPost(identity.id, post.id);

      if (result.error) throw new Error(result.error);
    } catch (err) {
      setSavedPostIds((current) => {
        const next = new Set(current);
        if (wasSaved) next.add(post.id);
        else next.delete(post.id);
        return next;
      });
      setError(getErrorMessage(err, 'Could not update saved posts.'));
    } finally {
      setSavingPostId(null);
    }
  };

  const tabs: {
    key: FeedTab;
    label: string;
    icon: keyof typeof Ionicons.glyphMap;
  }[] = [
    { key: 'following', label: 'Following', icon: 'people-outline' },
    { key: 'discover', label: 'Discover', icon: 'compass-outline' },
    { key: 'popular', label: 'Popular', icon: 'flame-outline' },
  ];

  const emptyTitle =
    feedTab === 'following'
      ? 'Your circle is quiet'
      : feedTab === 'popular'
        ? 'Nothing trending yet'
        : 'The world is waiting';

  const emptyDescription =
    feedTab === 'following'
      ? 'Posts from identities you follow will appear here.'
      : feedTab === 'popular'
        ? 'Posts with active discussions will rise to the top.'
        : 'Discover interesting people, share your thoughts and join conversations.';

  return (
    <SafeAreaView
      edges={['top']}
      style={[styles.screen, { backgroundColor: colors.background }]}
    >
      {!identity ? (
        <View style={styles.setupWrap}>
          <View
            style={[
              styles.setupCard,
              {
                backgroundColor: colors.muted + '0C',
                borderColor: colors.muted + '25',
              },
            ]}
          >
            <Ionicons name="globe-outline" size={31} color={accent} />
            <Text style={[styles.setupTitle, { color: colors.ink }]}>
              Your public world starts here.
            </Text>
            <Text style={[styles.setupDescription, { color: colors.muted }]}>
              Create a Public identity to share thoughts, media and
              conversations with the world.
            </Text>
            <Pressable
              onPress={() => router.push('/public')}
              style={[styles.primaryButton, { backgroundColor: accent }]}
            >
              <Text style={styles.primaryButtonText}>
                Create Public identity
              </Text>
              <Ionicons name="arrow-forward" size={17} color="#FFFFFF" />
            </Pressable>
          </View>
        </View>
      ) : (
        <>
          <View
            style={[
              styles.topNavigation,
              { borderBottomColor: colors.muted + '28' },
            ]}
          >
            <Pressable
              onPress={() => setPanelOpen(true)}
              style={styles.menuButton}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Open side menu"
            >
              <Ionicons name="menu" size={25} color={colors.ink} />
            </Pressable>

            <View style={styles.tabBar}>
              {tabs.map((tab) => {
                const selected = feedTab === tab.key;

                return (
                  <Pressable
                    key={tab.key}
                    onPress={() => {
                      if (feedTab !== tab.key) {
                        setLoading(true);
                        setFeedTab(tab.key);
                        setExpandedPostId(null);
                        setComments([]);
                        setReplyingTo(null);
                      }
                    }}
                    style={[
                      styles.tab,
                      selected && { borderBottomColor: accent },
                    ]}
                  >
                    <Ionicons
                      name={tab.icon}
                      size={16}
                      color={selected ? accent : colors.muted}
                    />
                    <Text
                      style={[
                        styles.tabText,
                        { color: selected ? colors.ink : colors.muted },
                        selected && styles.tabTextActive,
                      ]}
                    >
                      {tab.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Pressable
              onPress={() => openProfile(identity.id)}
              style={styles.myIdentity}
              accessibilityRole="button"
              accessibilityLabel="Open your public profile"
            >
              <RealmAvatar
                uri={ownAvatarUrl}
                xp={ownCultivationXp}
                size={27}
              />
            </Pressable>
          </View>

          <PublicFeedToolbar
            feedTab={feedTab}
            feedSort={feedSort}
            postCount={visiblePosts.length}
            accent={accent}
            onChangeSort={setFeedSort}
          />

          {error ? (
            <View style={styles.errorRow}>
              <Ionicons
                name="alert-circle-outline"
                size={17}
                color="#D65B5B"
              />
              <Text style={styles.errorText}>{error}</Text>
              <Pressable onPress={() => setError(null)} hitSlop={8}>
                <Ionicons name="close" size={17} color="#D65B5B" />
              </Pressable>
            </View>
          ) : null}

          <ScrollView
            style={styles.feedScroll}
            contentContainerStyle={[
              styles.feedContent,
              polishStyles.feedContent,
            ]}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={handleRefresh}
                tintColor={accent}
              />
            }
          >
            {loading ? (
              <View style={styles.loadingBox}>
                <ActivityIndicator size="large" color={accent} />
                <Text style={[styles.loadingText, { color: colors.muted }]}>
                  Gathering discussions...
                </Text>
              </View>
            ) : visiblePosts.length === 0 ? (
              <View style={styles.emptyState}>
                <View
                  style={[
                    styles.emptyIcon,
                    { backgroundColor: accent + '15' },
                  ]}
                >
                  <Ionicons
                    name={
                      feedTab === 'following'
                        ? 'people-outline'
                        : feedTab === 'popular'
                          ? 'flame-outline'
                          : 'chatbubbles-outline'
                    }
                    size={27}
                    color={accent}
                  />
                </View>
                <Text style={[styles.emptyTitle, { color: colors.ink }]}>
                  {emptyTitle}
                </Text>
                <Text
                  style={[styles.emptyDescription, { color: colors.muted }]}
                >
                  {emptyDescription}
                </Text>
                {feedTab === 'following' ? (
                  <Pressable
                    onPress={() => router.push('/connections')}
                    style={[
                      styles.primaryButton,
                      { backgroundColor: accent },
                    ]}
                  >
                    <Text style={styles.primaryButtonText}>Find people</Text>
                    <Ionicons
                      name="arrow-forward"
                      size={16}
                      color="#FFFFFF"
                    />
                  </Pressable>
                ) : null}
              </View>
            ) : (
              <View style={polishStyles.postList}>
                {visiblePosts.map((post) => {
                  const authorName =
                    post.author?.display_name ||
                    post.author?.username ||
                    'Public user';

                  const authorXp = post.author?.cultivationXp ?? 0;
                  const isExpanded = expandedPostId === post.id;
                  const score = post.approveCount - post.disapproveCount;
                  const scoreColor =
                    score > 0
                      ? '#36A77A'
                      : score < 0
                        ? '#D66A6A'
                        : colors.ink;

                  return (
                    <View
                      key={post.id}
                      style={[
                        polishStyles.postCard,
                        {
                          backgroundColor: colors.surface,
                          borderColor: colors.border,
                        },
                      ]}
                    >
                      <View style={polishStyles.postHeader}>
                        <Pressable
                          onPress={() => openProfile(post.identity_id)}
                          hitSlop={4}
                        >
                          <RealmAvatar
                            uri={post.author?.avatar_url}
                            xp={authorXp}
                            size={32}
                          />
                        </Pressable>

                        <View style={styles.authorInfo}>
                          <View style={styles.authorNameRow}>
                            <Pressable
                              onPress={() => openProfile(post.identity_id)}
                            >
                              <RealmUsername
                                username={authorName}
                                xp={authorXp}
                                style={styles.authorName}
                              />
                            </Pressable>

                            <RealmInsignia
                              xp={authorXp}
                              showName
                              size="small"
                            />
                          </View>

                          <Text
                            style={[
                              styles.authorMeta,
                              { color: colors.muted },
                            ]}
                          >
                            @{post.author?.username ?? 'user'} ·{' '}
                            {timeAgo(post.created_at)}
                          </Text>
                        </View>

                        <Pressable
                          onPress={() => openProfile(post.identity_id)}
                          hitSlop={8}
                        >
                          <Ionicons
                            name="chevron-forward"
                            size={17}
                            color={colors.muted}
                          />
                        </Pressable>
                      </View>

                      {post.body ? (
                        <Text style={[polishStyles.postBody, { color: colors.ink }]}>
                          {post.body}
                        </Text>
                      ) : null}

                      {post.media.map((item) => {
                        if (!item.signedUrl) {
                          return (
                            <View
                              key={item.id}
                              style={[
                                styles.mediaUnavailable,
                                polishStyles.mediaItem,
                                { backgroundColor: colors.muted + '15' },
                              ]}
                            >
                              <Ionicons
                                name="image-outline"
                                size={24}
                                color={colors.muted}
                              />
                              <Text
                                style={[
                                  styles.mediaUnavailableText,
                                  { color: colors.muted },
                                ]}
                              >
                                Media unavailable
                              </Text>
                            </View>
                          );
                        }

                        if (item.media_type === 'image') {
                          return (
                            <Image
                              key={item.id}
                              source={{ uri: item.signedUrl }}
                              style={[styles.postImage, polishStyles.mediaItem]}
                              resizeMode="cover"
                            />
                          );
                        }

                        return (
                          <Pressable
                            key={item.id}
                            onPress={() => {
                              void Linking.openURL(item.signedUrl!).catch(
                                () => setError('Could not open this video.')
                              );
                            }}
                            style={[
                              styles.videoCard,
                              polishStyles.mediaItem,
                              { backgroundColor: colors.muted + '15' },
                            ]}
                          >
                            <View
                              style={[
                                styles.playButton,
                                { backgroundColor: accent },
                              ]}
                            >
                              <Ionicons
                                name="play"
                                size={22}
                                color="#FFFFFF"
                              />
                            </View>
                            <Text
                              style={[
                                styles.videoTitle,
                                { color: colors.ink },
                              ]}
                            >
                              Watch video
                            </Text>
                          </Pressable>
                        );
                      })}

                      <View
                        style={[
                          polishStyles.postFooter,
                          { borderTopColor: colors.border },
                        ]}
                      >
                        <View
                          style={[
                            polishStyles.votePill,
                            { backgroundColor: colors.background },
                          ]}
                        >
                          <Pressable
                            onPress={() =>
                              void handleReaction(post, 'approve')
                            }
                            disabled={reactingPostId === post.id}
                            hitSlop={6}
                            style={polishStyles.voteButton}
                            accessibilityLabel="Approve post"
                          >
                            <Ionicons
                              name={
                                post.myReaction === 'approve'
                                  ? 'arrow-up'
                                  : 'arrow-up-outline'
                              }
                              size={21}
                              color={
                                post.myReaction === 'approve'
                                  ? '#36A77A'
                                  : colors.muted
                              }
                            />
                          </Pressable>

                          {reactingPostId === post.id ? (
                            <ActivityIndicator
                              size="small"
                              color={accent}
                              style={polishStyles.voteSpinner}
                            />
                          ) : (
                            <Text
                              style={[
                                polishStyles.voteScore,
                                { color: scoreColor },
                              ]}
                            >
                              {score}
                            </Text>
                          )}

                          <Pressable
                            onPress={() =>
                              void handleReaction(post, 'disapprove')
                            }
                            disabled={reactingPostId === post.id}
                            hitSlop={6}
                            style={polishStyles.voteButton}
                            accessibilityLabel="Disapprove post"
                          >
                            <Ionicons
                              name={
                                post.myReaction === 'disapprove'
                                  ? 'arrow-down'
                                  : 'arrow-down-outline'
                              }
                              size={21}
                              color={
                                post.myReaction === 'disapprove'
                                  ? '#D66A6A'
                                  : colors.muted
                              }
                            />
                          </Pressable>
                        </View>

                        <View style={polishStyles.utilityActions}>
                          <Pressable
                            onPress={() =>
                              void handleToggleComments(post.id)
                            }
                            style={polishStyles.utilityButton}
                            hitSlop={6}
                            accessibilityLabel="View replies"
                          >
                            <Ionicons
                              name={
                                isExpanded
                                  ? 'chatbubble'
                                  : 'chatbubble-outline'
                              }
                              size={18}
                              color={isExpanded ? accent : colors.muted}
                            />
                            <Text
                              style={[
                                polishStyles.utilityCount,
                                {
                                  color: isExpanded ? accent : colors.muted,
                                },
                              ]}
                            >
                              {post.commentsCount}
                            </Text>
                          </Pressable>

                          <Pressable
                            onPress={() => void handleToggleSave(post)}
                            disabled={savingPostId === post.id}
                            style={polishStyles.utilityButton}
                            hitSlop={6}
                            accessibilityLabel={
                              savedPostIds.has(post.id)
                                ? 'Unsave post'
                                : 'Save post'
                            }
                          >
                            <Ionicons
                              name={
                                savedPostIds.has(post.id)
                                  ? 'bookmark'
                                  : 'bookmark-outline'
                              }
                              size={18}
                              color={
                                savedPostIds.has(post.id)
                                  ? accent
                                  : colors.muted
                              }
                            />
                          </Pressable>

                          <Pressable
                            onPress={() => void handleShare(post)}
                            style={polishStyles.utilityButton}
                            hitSlop={6}
                            accessibilityLabel="Share post"
                          >
                            <Ionicons
                              name="share-social-outline"
                              size={18}
                              color={colors.muted}
                            />
                          </Pressable>
                        </View>
                      </View>

                      {isExpanded ? (
                        <View
                          style={[
                            polishStyles.commentsWrap,
                            { borderTopColor: colors.border },
                          ]}
                        >
                          <PublicComments
                            post={post}
                            highlightId={highlightId}
                            postId={post.id}
                            comments={comments}
                            commentsLoading={commentsLoading}
                            replyingTo={replyingTo}
                            commentBody={commentBody}
                            commenting={commenting}
                            accent={accent}
                            onOpenProfile={openProfile}
                            onReply={setReplyingTo}
                            onCancelReply={() => setReplyingTo(null)}
                            onClose={() => {
                              setExpandedPostId(null);
                              setReplyingTo(null);
                              setCommentBody('');
                            }}
                            onChangeCommentBody={setCommentBody}
                            onSubmitComment={() => {
                              void handleSubmitComment();
                            }}
                          />
                        </View>
                      ) : null}
                    </View>
                  );
                })}
              </View>
            )}
          </ScrollView>

          <Pressable
            onPress={openComposer}
            accessibilityRole="button"
            accessibilityLabel="Create post"
            hitSlop={8}
            style={[
              styles.composeButton,
              {
                backgroundColor: accent,
                shadowColor: accent,
              },
            ]}
          >
            <Ionicons name="add" size={29} color="#FFFFFF" />
          </Pressable>
        </>
      )}

      <SidePanel
        visible={panelOpen}
        onClose={() => setPanelOpen(false)}
      />
    </SafeAreaView>
  );
}

const polishStyles = StyleSheet.create({
  feedContent: {
    paddingHorizontal: 12,
  },
  postList: {
    gap: 12,
    paddingBottom: 96,
  },
  postCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    gap: 10,
    elevation: 1,
  },
  postHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  postBody: {
    color: '#F2F0EB',
    fontSize: 15,
    lineHeight: 22,
    // Overridden inline below for theme contrast on every card.
  },
  mediaItem: {
    borderRadius: 12,
  },
  postFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 10,
    borderTopWidth: 1,
    marginTop: 2,
  },
  votePill: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 20,
    paddingHorizontal: 4,
    minHeight: 34,
  },
  voteButton: {
    width: 32,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  voteScore: {
    minWidth: 22,
    textAlign: 'center',
    fontSize: 13,
    fontWeight: '800',
  },
  voteSpinner: {
    width: 22,
  },
  utilityActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  utilityButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 10,
  },
  utilityCount: {
    fontSize: 13,
    fontWeight: '700',
  },
  commentsWrap: {
    borderTopWidth: 1,
    paddingTop: 8,
  },
});