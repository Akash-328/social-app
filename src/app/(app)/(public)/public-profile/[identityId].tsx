import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  Image,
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
import { colors } from '../../../../theme';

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
    async (tab: ActivityTab, silent = false) => {
      if (!identityId || (tab === 'saved' && !isOwnProfile)) return;

      const requestId = ++activityRequest.current;
      if (!silent) setActivityLoading(true);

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
    return (
      <View key={post.id} style={styles.activityCard}>
        {post.author && post.identity_id !== identityId ? (
          <Pressable
            style={styles.miniAuthorRow}
            onPress={() => openPerson(post.identity_id)}
          >
            <Text style={styles.miniAuthor}>
              {post.author.display_name || post.author.username}
            </Text>
            <Text style={styles.username}>@{post.author.username}</Text>
          </Pressable>
        ) : null}

        {post.body ? <Text style={styles.postBody}>{post.body}</Text> : null}

        {post.media.length > 0 ? (
          <View style={styles.mediaGrid}>
            {post.media.map((item) =>
              item.signedUrl && item.media_type === 'image' ? (
                <Image
                  key={item.id}
                  source={{ uri: item.signedUrl }}
                  style={styles.mediaImage}
                  resizeMode="cover"
                />
              ) : (
                <View key={item.id} style={styles.videoTile}>
                  <Ionicons name="play-circle" size={28} color={colors.ink} />
                  <Text style={styles.username}>Video</Text>
                </View>
              )
            )}
          </View>
        ) : null}

        <View style={styles.metaRow}>
          <Text style={styles.metaText}>
            {new Date(post.created_at).toLocaleDateString()}
          </Text>
          <View style={styles.metaStats}>
            <Text style={styles.metaText}>
              Approve {post.approveCount}
            </Text>
            <Text style={styles.metaText}>
              Disapprove {post.disapproveCount}
            </Text>
            <Text style={styles.metaText}>{post.commentsCount} replies</Text>
          </View>
        </View>
      </View>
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

        {isOwnProfile && (
          <TextButton
            title="Edit profile"
            onPress={() => router.push('/edit-profile-public' as never)}
          />
        )}
      </View>

      <View
        style={[
          styles.profileHeader,
          {
            backgroundColor: realm.backgroundColor,
            borderColor: realm.borderColor,
            shadowColor: realm.glowColor,
          },
        ]}
      >
        <Animated.View
          pointerEvents="none"
          style={[
            styles.headerGlow,
            {
              backgroundColor: realm.glowColor,
              opacity: ambientPulse,
            },
          ]}
        />

        <View style={styles.avatarStage}>
          <Animated.View
            style={[
              styles.auraOuter,
              {
                borderColor: realm.color,
                transform: [{ rotate: outerSpin }],
              },
            ]}
          />

          <Animated.View
            style={[
              styles.auraMiddle,
              {
                borderColor: realm.color,
                transform: [{ rotate: middleSpin }],
              },
            ]}
          />

          <View
            style={[styles.auraInner, { borderColor: realm.borderColor }]}
          />

          <View style={styles.avatarCore}>
            <RealmAvatar uri={avatar ?? undefined} xp={xp} size={104} />
          </View>
        </View>

        <RealmUsername
          username={profile.display_name || profile.username}
          xp={xp}
          style={styles.profileName}
        />

        <RealmInsignia xp={xp} showName size="medium" />

        <Text style={styles.username}>@{profile.username}</Text>

        {profile.bio ? (
          <Text style={styles.bio}>{profile.bio}</Text>
        ) : (
          <Body muted>No bio yet.</Body>
        )}

        <View style={styles.countsRow}>
          <View style={styles.countBox}>
            <Text style={styles.countNumber}>{counts.posts}</Text>
            <Text style={styles.countLabel}>Posts</Text>
          </View>

          <Pressable
            style={[
              styles.countBox,
              socialListMode === 'followers' && styles.countBoxActive,
            ]}
            onPress={() =>
              socialListMode === 'followers'
                ? setSocialListMode(null)
                : void loadSocialList('followers')
            }
          >
            <Text style={styles.countNumber}>{counts.followers}</Text>
            <Text style={styles.countLabel}>Followers</Text>
          </Pressable>

          <Pressable
            style={[
              styles.countBox,
              socialListMode === 'following' && styles.countBoxActive,
            ]}
            onPress={() =>
              socialListMode === 'following'
                ? setSocialListMode(null)
                : void loadSocialList('following')
            }
          >
            <Text style={styles.countNumber}>{counts.following}</Text>
            <Text style={styles.countLabel}>Following</Text>
          </Pressable>
        </View>

        {!isOwnProfile && myIdentity && (
          <View style={styles.followButton}>
            <Button
              title={followButtonTitle}
              onPress={handleFollow}
              loading={savingFollow}
              variant={isFollowing ? 'secondary' : 'primary'}
            />
          </View>
        )}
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
                  <View style={styles.rowButtonWrap}>
                    <TextButton
                      title={removingId === entry.identity_id ? '...' : 'Remove'}
                      onPress={() => void handleRemoveFollower(entry)}
                    />
                  </View>
                ) : null}
              </View>
            ))
          )}
        </View>
      ) : null}

      <View
        style={[
          styles.realmCard,
          {
            borderColor: realm.borderColor,
            shadowColor: realm.glowColor,
          },
        ]}
      >
        <View style={styles.realmCardTop}>
          <View
            style={[
              styles.realmMarker,
              {
                backgroundColor: realm.color,
                shadowColor: realm.glowColor,
              },
            ]}
          />
          <Text style={styles.sectionLabel}>CULTIVATION REALM</Text>
          <View style={styles.realmMarkerLine} />
        </View>

        <Text style={[styles.realmName, { color: realm.color }]}>
          {realm.name}
        </Text>

        <View style={styles.xpRow}>
          <Text style={styles.xp}>{xp.toLocaleString()} XP</Text>
          <Text style={styles.progressPercent}>
            {Math.round(realmProgress.progress * 100)}%
          </Text>
        </View>

        <View
          style={[styles.progressTrack, { borderColor: realm.borderColor }]}
        >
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
              <View key={reply.id} style={styles.activityCard}>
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
        ) : activeTab === 'posts' ? (
          posts.length === 0 ? (
            <Body muted>No posts yet.</Body>
          ) : (
            posts.map(renderPostCard)
          )
        ) : activeTab === 'media' ? (
          mediaPosts.length === 0 ? (
            <Body muted>No media posts yet.</Body>
          ) : (
            mediaPosts.map(renderPostCard)
          )
        ) : savedPosts.length === 0 ? (
          <Body muted>No saved posts yet. Save posts from the feed to see them here.</Body>
        ) : (
          savedPosts.map(renderPostCard)
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  profileHeader: {
    position: 'relative',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 28,
    paddingHorizontal: 16,
    marginTop: 12,
    borderWidth: 1,
    borderRadius: 24,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.3,
    shadowRadius: 18,
    elevation: 5,
    overflow: 'hidden',
  },
  headerGlow: {
    position: 'absolute',
    top: -85,
    width: 230,
    height: 190,
    borderRadius: 120,
  },
  avatarStage: {
    width: 158,
    height: 158,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  auraOuter: {
    position: 'absolute',
    width: 154,
    height: 154,
    borderRadius: 80,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    opacity: 0.65,
  },
  auraMiddle: {
    position: 'absolute',
    width: 140,
    height: 140,
    borderRadius: 72,
    borderWidth: 1.5,
    opacity: 0.55,
  },
  auraInner: {
    position: 'absolute',
    width: 124,
    height: 124,
    borderRadius: 64,
    borderWidth: 1,
    opacity: 0.65,
  },
  avatarCore: {
    width: 112,
    height: 112,
    borderRadius: 60,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    elevation: 8,
  },
  profileName: {
    fontSize: 25,
    fontWeight: '800',
    textAlign: 'center',
  },
  username: {
    fontSize: 13,
    color: colors.muted,
  },
  bio: {
    color: colors.ink,
    fontSize: 15,
    textAlign: 'center',
    lineHeight: 22,
    maxWidth: 300,
  },
  countsRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    width: '100%',
    marginTop: 8,
    paddingVertical: 8,
  },
  countBox: {
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingVertical: 6,
    borderRadius: 12,
  },
  countBoxActive: {
    backgroundColor: colors.muted + '1F',
  },
  countNumber: {
    color: colors.ink,
    fontSize: 18,
    fontWeight: '800',
  },
  countLabel: {
    color: colors.muted,
    fontSize: 12,
    marginTop: 2,
  },
  followButton: {
    width: 180,
    marginTop: 8,
  },
  socialSection: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 14,
    marginTop: 14,
    gap: 6,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  sectionTitle: {
    color: colors.ink,
    fontSize: 17,
    fontWeight: '700',
  },
  personRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: colors.muted + '22',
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
  rowButtonWrap: {
    paddingLeft: 10,
  },
  realmCard: {
    padding: 20,
    borderRadius: 18,
    backgroundColor: colors.surface,
    borderWidth: 1,
    gap: 12,
    marginTop: 18,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.18,
    shadowRadius: 12,
    elevation: 3,
  },
  realmCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  realmMarker: {
    width: 8,
    height: 8,
    borderRadius: 5,
    shadowOpacity: 0.6,
    shadowRadius: 5,
    elevation: 2,
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.8,
    color: colors.muted,
  },
  realmMarkerLine: {
    flex: 1,
    height: 1,
    backgroundColor: colors.muted,
    opacity: 0.25,
  },
  realmName: {
    fontSize: 25,
    fontWeight: '800',
  },
  xpRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  xp: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.muted,
  },
  progressPercent: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.ink,
  },
  progressTrack: {
    height: 12,
    borderRadius: 10,
    backgroundColor: colors.muted,
    opacity: 0.9,
    overflow: 'hidden',
    marginTop: 2,
    borderWidth: 1,
  },
  progressFill: {
    height: '100%',
    borderRadius: 10,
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
    marginTop: 5,
    padding: 12,
    borderRadius: 12,
    backgroundColor: colors.background,
    gap: 5,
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
    marginTop: 5,
    padding: 13,
    borderRadius: 12,
    backgroundColor: colors.background,
    alignItems: 'center',
  },
  maxRealmText: {
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  activitySection: {
    marginTop: 20,
    gap: 10,
  },
  tabsRow: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: colors.muted + '28',
    marginBottom: 6,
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
  activityCard: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 14,
    gap: 9,
  },
  miniAuthorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  miniAuthor: {
    color: colors.ink,
    fontSize: 14,
    fontWeight: '700',
  },
  postBody: {
    color: colors.ink,
    fontSize: 15,
    lineHeight: 22,
  },
  mediaGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  mediaImage: {
    width: 105,
    height: 105,
    borderRadius: 10,
    backgroundColor: colors.background,
  },
  videoTile: {
    width: 105,
    height: 105,
    borderRadius: 10,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  metaStats: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  metaText: {
    color: colors.muted,
    fontSize: 12,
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
});