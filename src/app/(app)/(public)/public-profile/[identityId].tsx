import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import {
  Body,
  Button,
  ErrorMessage,
  Screen,
  TextButton,
  Title,
} from '../../../../components/basics';
import { RealmAvatar } from '../../../../components/cultivation/RealmAvatar';
import { RealmInsignia } from '../../../../components/cultivation/RealmInsignia';
import { RealmUsername } from '../../../../components/cultivation/RealmUsername';
import { getRealmProgress } from '../../../../components/cultivation/realm-styles';
import {
  fetchFollowRelationship,
  fetchIdentityFollowers,
  fetchIdentityFollowing,
  fetchProfileFollowCounts,
  followIdentity,
  removeFollower,
  unfollowIdentity,
  type FollowEntry,
} from '../../../../lib/follows';
import {
  identityFor,
  useIdentities,
  type Identity,
} from '../../../../lib/identities';
import {
  fetchProfileMediaPosts,
  fetchProfilePostCount,
  fetchProfilePosts,
  fetchProfileReplies,
  fetchSavedPostsForProfile,
  type ProfileReplyItem,
} from '../../../../lib/public-profile-posts';
import type { PublicPost } from '../../../../lib/public/types';
import { createAvatarSignedUrl } from '../../../../lib/profile';
import { supabase } from '../../../../lib/supabase';
import { useTheme, type Palette } from '../../../../theme';

type ActivityTab = 'posts' | 'replies' | 'media' | 'saved';
type SocialListMode = 'followers' | 'following' | null;

type ProfileCounts = {
  posts: number;
  followers: number;
  following: number;
};

export default function PublicProfile() {
  const router = useRouter();
  const { identityId } = useLocalSearchParams<{ identityId: string }>();
  const { identities } = useIdentities();
  const myIdentity = identityFor(identities, 'public');
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const [profile, setProfile] = useState<Identity | null>(null);
  const [avatar, setAvatar] = useState<string | null>(null);
  const [xp, setXp] = useState(0);
  const [isFollowing, setIsFollowing] = useState(false);
  const [followsMe, setFollowsMe] = useState(false);
  const [loading, setLoading] = useState(true);
  const [savingFollow, setSavingFollow] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [counts, setCounts] = useState<ProfileCounts>({
    posts: 0,
    followers: 0,
    following: 0,
  });

  const [activeTab, setActiveTab] = useState<ActivityTab>('posts');
  const [socialListMode, setSocialListMode] = useState<SocialListMode>(null);
  const [realmExpanded, setRealmExpanded] = useState(false);
  const [previewPost, setPreviewPost] = useState<PublicPost | null>(null);

  const [posts, setPosts] = useState<PublicPost[]>([]);
  const [mediaPosts, setMediaPosts] = useState<PublicPost[]>([]);
  const [savedPosts, setSavedPosts] = useState<PublicPost[]>([]);
  const [replies, setReplies] = useState<ProfileReplyItem[]>([]);
  const [activityLoading, setActivityLoading] = useState(false);

  const [socialList, setSocialList] = useState<FollowEntry[]>([]);
  const [socialLoading, setSocialLoading] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);

  const activityRequest = useRef(0);

  const outerRotation = useRef(new Animated.Value(0)).current;
  const middleRotation = useRef(new Animated.Value(0)).current;
  const ambientPulse = useRef(new Animated.Value(0.12)).current;
  const progressPulse = useRef(new Animated.Value(0.88)).current;

  const isOwnProfile = myIdentity?.id === identityId;

  const refreshCounts = useCallback(async () => {
    if (!identityId) return;
    try {
      const [postsCount, followCounts] = await Promise.all([
        fetchProfilePostCount(identityId),
        fetchProfileFollowCounts(identityId),
      ]);
      setCounts({
        posts: postsCount,
        followers: followCounts.followers,
        following: followCounts.following,
      });
    } catch {
      // Counts are secondary; never block the profile over them.
    }
  }, [identityId]);

  const loadActivity = useCallback(
    async (tab: ActivityTab) => {
      if (!identityId || (tab === 'saved' && !isOwnProfile)) return;

      const requestId = ++activityRequest.current;
      setActivityLoading(true);

      try {
        if (tab === 'posts') {
          const result = await fetchProfilePosts(identityId);
          if (requestId === activityRequest.current) setPosts(result);
        } else if (tab === 'replies') {
          const result = await fetchProfileReplies(identityId);
          if (requestId === activityRequest.current) setReplies(result);
        } else if (tab === 'media') {
          const result = await fetchProfileMediaPosts(identityId);
          if (requestId === activityRequest.current) setMediaPosts(result);
        } else {
          const result = await fetchSavedPostsForProfile(identityId);
          if (requestId === activityRequest.current) setSavedPosts(result);
        }
      } catch (err) {
        if (requestId === activityRequest.current) {
          setError(err instanceof Error ? err.message : 'Could not load activity.');
        }
      } finally {
        if (requestId === activityRequest.current) setActivityLoading(false);
      }
    },
    [identityId, isOwnProfile]
  );

  const loadSocialList = useCallback(
    async (mode: 'followers' | 'following') => {
      if (!identityId) return;
      setSocialLoading(true);
      setSocialListMode(mode);
      setError(null);

      try {
        const result =
          mode === 'followers'
            ? await fetchIdentityFollowers(identityId)
            : await fetchIdentityFollowing(identityId);
        setSocialList(result);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not load list.');
      } finally {
        setSocialLoading(false);
      }
    },
    [identityId]
  );

  const loadProfile = useCallback(async () => {
    if (!identityId) return;

    setLoading(true);
    setError(null);

    try {
      const { data: identity, error: identityError } = await supabase
        .from('identities')
        .select('id, space, username, display_name, bio, avatar_url, created_at')
        .eq('id', identityId)
        .eq('space', 'public')
        .maybeSingle();

      if (identityError) throw identityError;

      if (!identity) {
        setProfile(null);
        setError('This profile could not be found.');
        return;
      }

      setProfile(identity as Identity);

      if (identity.avatar_url) {
        const signedUrl = await createAvatarSignedUrl(identity.avatar_url);
        setAvatar(signedUrl);
      } else {
        setAvatar(null);
      }

      const { data: cultivation } = await supabase
        .from('public_cultivation')
        .select('total_xp')
        .eq('identity_id', identityId)
        .maybeSingle();

      setXp(cultivation?.total_xp ?? 0);

      if (myIdentity && myIdentity.id !== identityId) {
        try {
          const relationship = await fetchFollowRelationship(
            myIdentity.id,
            identityId
          );
          setIsFollowing(relationship.isFollowing);
          setFollowsMe(relationship.followsMe);
        } catch {
          setIsFollowing(false);
          setFollowsMe(false);
        }
      } else {
        setIsFollowing(false);
        setFollowsMe(false);
      }

      void refreshCounts();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not load this profile.'
      );
    } finally {
      setLoading(false);
    }
  }, [identityId, myIdentity?.id, refreshCounts]);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  useEffect(() => {
    setSocialListMode(null);
    setSocialList([]);
    setActiveTab('posts');
    setRealmExpanded(false);
  }, [identityId]);

  useEffect(() => {
    if (profile) void loadActivity(activeTab);
  }, [profile, activeTab, loadActivity]);

  useEffect(() => {
    const outerAnimation = Animated.loop(
      Animated.timing(outerRotation, {
        toValue: 1,
        duration: 24000,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );

    const middleAnimation = Animated.loop(
      Animated.timing(middleRotation, {
        toValue: 1,
        duration: 18000,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );

    const ambientAnimation = Animated.loop(
      Animated.sequence([
        Animated.timing(ambientPulse, {
          toValue: 0.2,
          duration: 2400,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(ambientPulse, {
          toValue: 0.08,
          duration: 2400,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    );

    const progressAnimation = Animated.loop(
      Animated.sequence([
        Animated.timing(progressPulse, {
          toValue: 1,
          duration: 1900,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(progressPulse, {
          toValue: 0.88,
          duration: 1900,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    );

    outerAnimation.start();
    middleAnimation.start();
    ambientAnimation.start();
    progressAnimation.start();

    return () => {
      outerAnimation.stop();
      middleAnimation.stop();
      ambientAnimation.stop();
      progressAnimation.stop();
    };
  }, [outerRotation, middleRotation, ambientPulse, progressPulse]);

  async function handleFollow() {
    if (!profile || savingFollow) return;

    setSavingFollow(true);
    setError(null);

    try {
      const result = isFollowing
        ? await unfollowIdentity(profile.username)
        : await followIdentity(profile.username);

      if (result.error) {
        setError(result.error);
        return;
      }

      const nextFollowing = !isFollowing;
      setIsFollowing(nextFollowing);
      setCounts((current) => ({
        ...current,
        followers: Math.max(
          0,
          current.followers + (nextFollowing ? 1 : -1)
        ),
      }));
    } finally {
      setSavingFollow(false);
    }
  }

  async function handleRemoveFollower(entry: FollowEntry) {
    if (!isOwnProfile || removingId) return;

    setRemovingId(entry.identity_id);
    setError(null);

    try {
      const result = await removeFollower(entry.identity_id);
      if (result.error) {
        setError(result.error);
        return;
      }

      setSocialList((current) =>
        current.filter((item) => item.identity_id !== entry.identity_id)
      );
      setCounts((current) => ({
        ...current,
        followers: Math.max(0, current.followers - 1),
      }));
    } finally {
      setRemovingId(null);
    }
  }

  function openPerson(targetIdentityId: string) {
    if (targetIdentityId === identityId) return;
    router.push(`/public-profile/${targetIdentityId}` as never);
  }

  function renderPostCard(post: PublicPost) {
    const postScore = post.approveCount - post.disapproveCount;

    return (
      <View key={post.id} style={styles.postCard}>
        {post.author && post.identity_id !== identityId ? (
          <Pressable
            style={styles.miniAuthorRow}
            onPress={() => openPerson(post.identity_id)}
          >
            <Text style={styles.personName}>
              {post.author.display_name || post.author.username}
            </Text>
            <Text style={styles.username}>@{post.author.username}</Text>
          </Pressable>
        ) : null}

        {post.body ? <Text style={styles.postBody}>{post.body}</Text> : null}

        {post.media.length > 0 ? (
          <View style={styles.cardMediaRow}>
            {post.media.slice(0, 3).map((item) =>
              item.signedUrl && item.media_type === 'image' ? (
                <Image
                  key={item.id}
                  source={{ uri: item.signedUrl }}
                  style={styles.cardMediaThumb}
                  resizeMode="cover"
                />
              ) : null
            )}
          </View>
        ) : null}

        <View style={styles.postStatsRow}>
          <View style={styles.scorePill}>
            <Ionicons name="arrow-up-circle-outline" size={16} color="#36A77A" />
            <Text style={[styles.scorePillText, { color: '#36A77A' }]}>
              {postScore > 0 ? `+${postScore}` : postScore}
            </Text>
          </View>

          <View style={styles.metaStats}>
            <Text style={styles.metaText}>
              {post.approveCount} approve · {post.disapproveCount} disapprove
            </Text>
            <Text style={styles.metaText}>{post.commentsCount} replies</Text>
          </View>
        </View>

        <Text style={styles.metaText}>
          {new Date(post.created_at).toLocaleDateString()}
        </Text>
      </View>
    );
  }

  function renderMediaGridItem(post: PublicPost) {
    const firstImage = post.media.find(
      (item) => item.media_type === 'image' && item.signedUrl
    );

    return (
      <Pressable
        key={post.id}
        style={styles.gridTile}
        onPress={() => setPreviewPost(post)}
      >
        {firstImage?.signedUrl ? (
          <Image
            source={{ uri: firstImage.signedUrl }}
            style={styles.gridImage}
            resizeMode="cover"
          />
        ) : (
          <View style={styles.videoTile}>
            <Ionicons name="play-circle" size={28} color={colors.ink} />
            <Text style={styles.username}>Video</Text>
          </View>
        )}
      </Pressable>
    );
  }

  if (loading) {
    return (
      <Screen>
        <ActivityIndicator color={colors.ink} />
      </Screen>
    );
  }

  if (!profile) {
    return (
      <Screen>
        <TextButton title="Back" onPress={() => router.back()} />
        <Title>Profile unavailable</Title>
        <ErrorMessage message={error ?? 'This profile could not be found.'} />
      </Screen>
    );
  }

  const realmProgress = getRealmProgress(xp);
  const realm = realmProgress.realm;

  const outerSpin = outerRotation.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  const middleSpin = middleRotation.interpolate({
    inputRange: [0, 1],
    outputRange: ['360deg', '0deg'],
  });

  const followButtonTitle = isFollowing
    ? 'Following'
    : followsMe
      ? 'Follow back'
      : 'Follow';

  const tabs: { key: ActivityTab; label: string }[] = [
    { key: 'posts', label: 'Posts' },
    { key: 'replies', label: 'Replies' },
    { key: 'media', label: 'Media' },
    ...(isOwnProfile ? [{ key: 'saved' as const, label: 'Saved' }] : []),
  ];

  return (
    <Screen>
      <View style={styles.topBar}>
        <TextButton title={'\u2039 Back'} onPress={() => router.back()} />
        <Text style={styles.topUsername} numberOfLines={1}>
          @{profile.username}
        </Text>
        {isOwnProfile ? (
          <TextButton
            title="Edit"
            onPress={() => router.push('/edit-profile-public' as never)}
          />
        ) : (
          <View style={styles.topSpacer} />
        )}
      </View>

      {/* Instagram-style compact identity and stats header */}
      <View
        style={[
          styles.headerCard,
          {
            borderColor: realm.borderColor,
            shadowColor: realm.glowColor,
          },
        ]}
      >
        <Animated.View
          pointerEvents="none"
          style={[
            styles.headerGlow,
            { backgroundColor: realm.glowColor, opacity: ambientPulse },
          ]}
        />

        <View style={styles.identityRow}>
          <View style={styles.compactAvatarStage}>
            <Animated.View
              style={[
                styles.compactAuraOuter,
                {
                  borderColor: realm.color,
                  transform: [{ rotate: outerSpin }],
                },
              ]}
            />
            <Animated.View
              style={[
                styles.compactAuraMiddle,
                {
                  borderColor: realm.color,
                  transform: [{ rotate: middleSpin }],
                },
              ]}
            />
            <View
              style={[
                styles.compactAvatarCore,
                { borderColor: realm.borderColor },
              ]}
            >
              <RealmAvatar uri={avatar ?? undefined} xp={xp} size={68} />
            </View>
          </View>

          <View style={styles.statsColumn}>
            <View style={styles.statsRow}>
              <View style={styles.statItem}>
                <Text style={styles.statNumber}>{counts.posts}</Text>
                <Text style={styles.statLabel}>Posts</Text>
              </View>

              <Pressable
                style={[
                  styles.statItem,
                  socialListMode === 'followers' && styles.statItemActive,
                ]}
                onPress={() =>
                  socialListMode === 'followers'
                    ? setSocialListMode(null)
                    : void loadSocialList('followers')
                }
              >
                <Text style={styles.statNumber}>{counts.followers}</Text>
                <Text style={styles.statLabel}>Followers</Text>
              </Pressable>

              <Pressable
                style={[
                  styles.statItem,
                  socialListMode === 'following' && styles.statItemActive,
                ]}
                onPress={() =>
                  socialListMode === 'following'
                    ? setSocialListMode(null)
                    : void loadSocialList('following')
                }
              >
                <Text style={styles.statNumber}>{counts.following}</Text>
                <Text style={styles.statLabel}>Following</Text>
              </Pressable>
            </View>

            <View style={styles.identityActionWrap}>
              {!isOwnProfile && myIdentity ? (
                <Button
                  title={followButtonTitle}
                  onPress={handleFollow}
                  loading={savingFollow}
                  variant={isFollowing ? 'secondary' : 'primary'}
                />
              ) : (
                <Text style={styles.handleHint}>Your public identity</Text>
              )}
            </View>
          </View>
        </View>

        <View style={styles.nameBlock}>
          <RealmUsername
            username={profile.display_name || profile.username}
            xp={xp}
            style={styles.profileName}
          />
          <RealmInsignia xp={xp} showName size="small" />
          {profile.bio ? (
            <Text style={styles.bio}>{profile.bio}</Text>
          ) : (
            <Body muted>No bio yet.</Body>
          )}
        </View>
      </View>

      <ErrorMessage message={error} />

      {socialListMode ? (
        <View style={styles.socialSection}>
          <View style={styles.sectionHeaderRow}>
            <Text style={styles.sectionTitle}>
              {socialListMode === 'followers' ? 'Followers' : 'Following'}
            </Text>
            <TextButton
              title="Close"
              onPress={() => setSocialListMode(null)}
            />
          </View>

          {socialLoading ? (
            <ActivityIndicator color={colors.ink} />
          ) : socialList.length === 0 ? (
            <Body muted>
              {socialListMode === 'followers'
                ? 'No followers yet.'
                : 'Not following anyone yet.'}
            </Body>
          ) : (
            socialList.map((entry) => (
              <View key={entry.follow_id} style={styles.personRow}>
                <Pressable
                  style={styles.personInfo}
                  onPress={() => openPerson(entry.identity_id)}
                >
                  <Text style={styles.personName}>
                    {entry.display_name || entry.username}
                  </Text>
                  <Text style={styles.username}>@{entry.username}</Text>
                </Pressable>

                {isOwnProfile && socialListMode === 'followers' ? (
                  <TextButton
                    title={removingId === entry.identity_id ? '...' : 'Remove'}
                    onPress={() => void handleRemoveFollower(entry)}
                  />
                ) : null}
              </View>
            ))
          )}
        </View>
      ) : null}

      {/* Compact cultivation strip; expands to full realm card */}
      <View
        style={[
          styles.realmCard,
          {
            borderColor: realm.borderColor,
            shadowColor: realm.glowColor,
          },
        ]}
      >
        <Pressable
          style={styles.realmCompactRow}
          onPress={() => setRealmExpanded((current) => !current)}
        >
          <View style={styles.realmCompactLeft}>
            <View
              style={[styles.realmDot, { backgroundColor: realm.color }]}
            />
            <View>
              <Text style={styles.realmCompactTitle}>
                {realm.name} · {xp.toLocaleString()} XP
              </Text>
              <Text style={styles.metaText}>
                Tap to {realmExpanded ? 'collapse' : 'view'} realm details
              </Text>
            </View>
          </View>

          <Ionicons
            name={realmExpanded ? 'chevron-up' : 'chevron-down'}
            size={18}
            color={colors.muted}
          />
        </Pressable>

        <View style={styles.progressTrack}>
          <Animated.View
            style={[
              styles.progressFill,
              {
                width: `${realmProgress.progress * 100}%`,
                backgroundColor: realm.color,
                opacity: progressPulse,
              },
            ]}
          />
        </View>

        {realmExpanded && (
          <View style={styles.expandedRealmContent}>
            <View style={styles.xpRow}>
              <Text style={styles.xp}>{xp.toLocaleString()} XP</Text>
              <Text style={styles.progressPercent}>
                {Math.round(realmProgress.progress * 100)}%
              </Text>
            </View>

            <View style={styles.progressLabels}>
              <Text style={styles.progressText}>{realm.name}</Text>
              <Text style={styles.progressText}>
                {realmProgress.nextRealm
                  ? realmProgress.nextRealm.name
                  : 'Maximum realm'}
              </Text>
            </View>

            {realmProgress.nextRealm && (
              <View style={styles.nextRealmPanel}>
                <Text style={styles.nextRealmLabel}>NEXT BREAKTHROUGH</Text>
                <Text style={styles.remainingXp}>
                  {realmProgress.xpRemaining.toLocaleString()} XP remaining
                </Text>
              </View>
            )}

            {realmProgress.isMaxRealm && (
              <View style={styles.maxRealmPanel}>
                <Text style={[styles.maxRealmText, { color: realm.color }]}>
                  {'\u2726'} Heavenly Realm attained {'\u2726'}
                </Text>
              </View>
            )}
          </View>
        )}
      </View>

      <View style={styles.activitySection}>
        <View style={styles.tabsRow}>
          {tabs.map((tab) => {
            const selected = activeTab === tab.key;
            return (
              <Pressable
                key={tab.key}
                onPress={() => setActiveTab(tab.key)}
                style={[
                  styles.activityTab,
                  selected && {
                    borderBottomColor: realm.color,
                    borderBottomWidth: 2,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.activityTabText,
                    { color: selected ? colors.ink : colors.muted },
                  ]}
                >
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {activityLoading ? (
          <ActivityIndicator color={colors.ink} style={styles.tabLoader} />
        ) : activeTab === 'replies' ? (
          replies.length === 0 ? (
            <Body muted>No replies yet.</Body>
          ) : (
            replies.map((reply) => (
              <View key={reply.id} style={styles.postCard}>
                <Text style={styles.replyContextLabel}>REPLIED TO POST</Text>
                {reply.postBody ? (
                  <Text style={styles.quotedPost} numberOfLines={3}>
                    {reply.postBody}
                  </Text>
                ) : null}
                <Text style={styles.postBody}>{reply.body}</Text>
                <Text style={styles.metaText}>
                  {new Date(reply.created_at).toLocaleDateString()}
                </Text>
              </View>
            ))
          )
        ) : activeTab === 'media' ? (
          mediaPosts.length === 0 ? (
            <Body muted>No media posts yet.</Body>
          ) : (
            <View style={styles.mediaGrid}>
              {mediaPosts.map(renderMediaGridItem)}
            </View>
          )
        ) : activeTab === 'posts' ? (
          posts.length === 0 ? (
            <Body muted>No posts yet.</Body>
          ) : (
            posts.map(renderPostCard)
          )
        ) : savedPosts.length === 0 ? (
          <Body muted>
            No saved posts yet. Save posts from the feed to see them here.
          </Body>
        ) : (
          savedPosts.map(renderPostCard)
        )}
      </View>

      <Modal
        visible={previewPost !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setPreviewPost(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            {previewPost?.media.map((item) =>
              item.signedUrl && item.media_type === 'image' ? (
                <Image
                  key={item.id}
                  source={{ uri: item.signedUrl }}
                  style={styles.modalImage}
                  resizeMode="cover"
                />
              ) : null
            )}
            {previewPost?.body ? (
              <Text style={styles.postBody}>{previewPost.body}</Text>
            ) : null}
            <TextButton title="Close" onPress={() => setPreviewPost(null)} />
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

function createStyles(colors: Palette) {
  return StyleSheet.create({
    topBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 10,
    },
    topUsername: {
      color: colors.ink,
      fontSize: 15,
      fontWeight: '700',
      flexShrink: 1,
    },
    topSpacer: {
      width: 44,
    },
    headerCard: {
      position: 'relative',
      backgroundColor: colors.surface,
      borderRadius: 20,
      borderWidth: 1,
      padding: 16,
      gap: 14,
      overflow: 'hidden',
      elevation: 3,
    },
    headerGlow: {
      position: 'absolute',
      top: -60,
      left: -40,
      width: 150,
      height: 150,
      borderRadius: 75,
    },
    identityRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 16,
    },
    compactAvatarStage: {
      width: 104,
      height: 104,
      alignItems: 'center',
      justifyContent: 'center',
    },
    compactAuraOuter: {
      position: 'absolute',
      width: 102,
      height: 102,
      borderRadius: 51,
      borderWidth: 1.2,
      borderStyle: 'dashed',
      opacity: 0.6,
    },
    compactAuraMiddle: {
      position: 'absolute',
      width: 90,
      height: 90,
      borderRadius: 45,
      borderWidth: 1,
      opacity: 0.5,
    },
    compactAvatarCore: {
      width: 80,
      height: 80,
      borderRadius: 40,
      borderWidth: 1,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.background,
    },
    statsColumn: {
      flex: 1,
      gap: 10,
    },
    statsRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      backgroundColor: colors.background,
      borderRadius: 14,
      paddingVertical: 10,
      paddingHorizontal: 6,
    },
    statItem: {
      alignItems: 'center',
      flex: 1,
      paddingVertical: 2,
      borderRadius: 8,
    },
    statItemActive: {
      backgroundColor: colors.muted + '24',
    },
    statNumber: {
      color: colors.ink,
      fontSize: 18,
      fontWeight: '800',
    },
    statLabel: {
      color: colors.muted,
      fontSize: 11,
      marginTop: 2,
    },
    identityActionWrap: {
      justifyContent: 'center',
    },
    handleHint: {
      color: colors.muted,
      fontSize: 12,
      textAlign: 'center',
    },
    nameBlock: {
      alignItems: 'flex-start',
      gap: 6,
    },
    profileName: {
      fontSize: 20,
      fontWeight: '800',
    },
    bio: {
      color: colors.ink,
      fontSize: 14,
      lineHeight: 20,
    },
    username: {
      fontSize: 12,
      color: colors.muted,
    },
    socialSection: {
      backgroundColor: colors.surface,
      borderRadius: 16,
      padding: 14,
      marginTop: 12,
      gap: 6,
    },
    sectionHeaderRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    sectionTitle: {
      color: colors.ink,
      fontSize: 16,
      fontWeight: '700',
    },
    personRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: 9,
      borderTopWidth: 1,
      borderTopColor: colors.border,
    },
    personInfo: {
      flex: 1,
      gap: 2,
    },
    personName: {
      color: colors.ink,
      fontSize: 15,
      fontWeight: '600',
    },
    realmCard: {
      padding: 14,
      borderRadius: 16,
      backgroundColor: colors.surface,
      borderWidth: 1,
      gap: 10,
      marginTop: 12,
    },
    realmCompactRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    realmCompactLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      flexShrink: 1,
    },
    realmDot: {
      width: 10,
      height: 10,
      borderRadius: 5,
    },
    realmCompactTitle: {
      color: colors.ink,
      fontSize: 14,
      fontWeight: '700',
    },
    progressTrack: {
      height: 7,
      borderRadius: 6,
      backgroundColor: colors.muted + '45',
      overflow: 'hidden',
    },
    progressFill: {
      height: '100%',
      borderRadius: 6,
    },
    expandedRealmContent: {
      gap: 10,
      paddingTop: 4,
    },
    xpRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    xp: {
      fontSize: 14,
      fontWeight: '700',
      color: colors.ink,
    },
    progressPercent: {
      fontSize: 13,
      fontWeight: '800',
      color: colors.ink,
    },
    progressLabels: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      gap: 8,
    },
    progressText: {
      fontSize: 11,
      fontWeight: '600',
      color: colors.muted,
    },
    nextRealmPanel: {
      padding: 12,
      borderRadius: 12,
      backgroundColor: colors.background,
      gap: 4,
    },
    nextRealmLabel: {
      fontSize: 10,
      fontWeight: '800',
      letterSpacing: 1.4,
      color: colors.muted,
    },
    remainingXp: {
      fontSize: 13,
      fontWeight: '700',
      color: colors.ink,
    },
    maxRealmPanel: {
      padding: 13,
      borderRadius: 12,
      backgroundColor: colors.background,
      alignItems: 'center',
    },
    maxRealmText: {
      fontSize: 13,
      fontWeight: '800',
    },
    activitySection: {
      marginTop: 18,
      gap: 10,
    },
    tabsRow: {
      flexDirection: 'row',
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
      marginBottom: 4,
    },
    activityTab: {
      flex: 1,
      alignItems: 'center',
      paddingVertical: 10,
    },
    activityTabText: {
      fontSize: 14,
      fontWeight: '700',
    },
    tabLoader: {
      marginVertical: 20,
    },
    postCard: {
      backgroundColor: colors.surface,
      borderRadius: 14,
      padding: 14,
      gap: 9,
      borderWidth: 1,
      borderColor: colors.border,
    },
    miniAuthorRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      flexWrap: 'wrap',
    },
    postBody: {
      color: colors.ink,
      fontSize: 15,
      lineHeight: 22,
    },
    cardMediaRow: {
      flexDirection: 'row',
      gap: 6,
    },
    cardMediaThumb: {
      width: 78,
      height: 78,
      borderRadius: 8,
    },
    postStatsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      flexWrap: 'wrap',
      gap: 8,
      paddingTop: 4,
    },
    scorePill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: '#36A77A14',
      paddingHorizontal: 8,
      paddingVertical: 4,
      borderRadius: 8,
    },
    scorePillText: {
      fontSize: 12,
      fontWeight: '800',
    },
    metaStats: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
    },
    metaText: {
      color: colors.muted,
      fontSize: 12,
    },
    mediaGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'space-between',
      rowGap: 6,
    },
    gridTile: {
      width: '32%',
      aspectRatio: 1,
      borderRadius: 8,
      overflow: 'hidden',
      backgroundColor: colors.surface,
    },
    gridImage: {
      width: '100%',
      height: '100%',
    },
    videoTile: {
      width: '100%',
      height: '100%',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 4,
      backgroundColor: colors.background,
    },
    replyContextLabel: {
      color: colors.muted,
      fontSize: 10,
      fontWeight: '800',
      letterSpacing: 1.2,
    },
    quotedPost: {
      color: colors.muted,
      fontSize: 13,
      fontStyle: 'italic',
      backgroundColor: colors.background,
      padding: 9,
      borderRadius: 8,
    },
    modalBackdrop: {
      flex: 1,
      backgroundColor: 'rgba(0,0,0,0.72)',
      justifyContent: 'center',
      padding: 20,
    },
    modalCard: {
      backgroundColor: colors.surface,
      borderRadius: 16,
      padding: 14,
      gap: 10,
      alignItems: 'center',
      maxHeight: '85%',
    },
    modalImage: {
      width: '100%',
      height: 280,
      borderRadius: 10,
      backgroundColor: colors.background,
    },
  });
}