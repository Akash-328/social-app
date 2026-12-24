
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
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
  followIdentity,
  unfollowIdentity,
} from '../../../../lib/follows';
import {
  identityFor,
  useIdentities,
  type Identity,
} from '../../../../lib/identities';
import { createAvatarSignedUrl } from '../../../../lib/profile';
import { supabase } from '../../../../lib/supabase';
import { colors } from '../../../../theme';

export default function PublicProfile() {
  const router = useRouter();
  const { identityId } = useLocalSearchParams<{ identityId: string }>();
  const { identities } = useIdentities();
  const myIdentity = identityFor(identities, 'public');

  const [profile, setProfile] = useState<Identity | null>(null);
  const [avatar, setAvatar] = useState<string | null>(null);
  const [xp, setXp] = useState(0);
  const [isFollowing, setIsFollowing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [savingFollow, setSavingFollow] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const outerRotation = useRef(new Animated.Value(0)).current;
  const middleRotation = useRef(new Animated.Value(0)).current;
  const ambientPulse = useRef(new Animated.Value(0.12)).current;
  const progressPulse = useRef(new Animated.Value(0.88)).current;

  const isOwnProfile = myIdentity?.id === identityId;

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
        const { data: follow } = await supabase
          .from('follows')
          .select('follower_identity_id')
          .eq('follower_identity_id', myIdentity.id)
          .eq('followed_identity_id', identityId)
          .maybeSingle();

        setIsFollowing(!!follow);
      } else {
        setIsFollowing(false);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not load this profile.'
      );
    } finally {
      setLoading(false);
    }
  }, [identityId, myIdentity?.id]);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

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

      setIsFollowing(!isFollowing);
    } finally {
      setSavingFollow(false);
    }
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
            style={[
              styles.auraInner,
              { borderColor: realm.borderColor },
            ]}
          />

          <View style={styles.avatarCore}>
            <RealmAvatar
              uri={avatar ?? undefined}
              xp={xp}
              size={104}
            />
          </View>
        </View>

        <RealmUsername
          username={profile.display_name || profile.username}
          xp={xp}
          style={styles.profileName}
        />

        <RealmInsignia
          xp={xp}
          showName
          size="medium"
        />

        <Text style={styles.username}>@{profile.username}</Text>

        {profile.bio ? (
          <Text style={styles.bio}>{profile.bio}</Text>
        ) : (
          <Body muted>No bio yet.</Body>
        )}

        {!isOwnProfile && myIdentity && (
          <View style={styles.followButton}>
            <Button
              title={isFollowing ? 'Following' : 'Follow'}
              onPress={handleFollow}
              loading={savingFollow}
              variant={isFollowing ? 'secondary' : 'primary'}
            />
          </View>
        )}
      </View>

      <ErrorMessage message={error} />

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

        <Text
          style={[
            styles.realmName,
            { color: realm.color },
          ]}
        >
          {realm.name}
        </Text>

        <View style={styles.xpRow}>
          <Text style={styles.xp}>{xp.toLocaleString()} XP</Text>
          <Text style={styles.progressPercent}>
            {Math.round(realmProgress.progress * 100)}%
          </Text>
        </View>

        <View
          style={[
            styles.progressTrack,
            { borderColor: realm.borderColor },
          ]}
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
          <Text style={styles.progressText}>
            {realm.name}
          </Text>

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
    fontSize: 15,
    color: colors.muted,
  },
  bio: {
    color: colors.ink,
    fontSize: 15,
    textAlign: 'center',
    lineHeight: 22,
    maxWidth: 300,
  },
  followButton: {
    width: 160,
    marginTop: 8,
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
});
