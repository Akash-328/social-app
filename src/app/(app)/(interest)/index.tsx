import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { MenuButton } from '../../../components/menu';
import { identityFor, useIdentities } from '../../../lib/identities';
import { fetchMyCommunities, type MyCommunity } from '../../../lib/communities';
import { useTheme } from '../../../theme';

function SpaceCard({
  community,
  onPress,
  colors,
}: {
  community: MyCommunity;
  onPress: () => void;
  colors: ReturnType<typeof useTheme>['colors'];
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.spaceCard,
        { backgroundColor: colors.surface, borderColor: colors.border },
        pressed && styles.pressed,
      ]}>
      <View style={[styles.spaceIcon, { backgroundColor: '#EADCC8' }]}>
        <Ionicons name="home-outline" size={25} color="#795B3D" />
      </View>

      <View style={styles.spaceInfo}>
        <Text style={[styles.spaceName, { color: colors.ink }]} numberOfLines={1}>
          {community.name}
        </Text>
        <Text style={[styles.spaceSlug, { color: colors.muted }]}>
          {`@${community.slug}  ·  ${community.role}`}
        </Text>
        <Text style={[styles.spaceDescription, { color: colors.muted }]} numberOfLines={2}>
          {community.description || 'A place to spend time together.'}
        </Text>
      </View>

      <Ionicons name="chevron-forward" size={20} color={colors.muted} />
    </Pressable>
  );
}

export default function InterestHub() {
  const router = useRouter();
  const { colors, scheme } = useTheme();
  const { identities } = useIdentities();
  const identity = identityFor(identities, 'interest');

  const [spaces, setSpaces] = useState<MyCommunity[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadSpaces = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const result = await fetchMyCommunities();
      setSpaces(result);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Could not load your Spaces.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (identity) {
      void loadSpaces();
    } else {
      setLoading(false);
    }
  }, [identity, loadSpaces]);

  const accent = colors.interest;
  const warmPanel = scheme === 'dark' ? '#29231F' : '#F1E7D9';
  const warmBorder = scheme === 'dark' ? '#514236' : '#E4D3BD';

  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      <View style={styles.header}>
        <MenuButton />
        <View style={styles.headerBrand}>
          <View style={[styles.brandMark, { backgroundColor: accent }]}>
            <Ionicons name="sparkles" size={17} color="#FFFFFF" />
          </View>
          <Text style={[styles.brandName, { color: colors.ink }]}>Interest</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Refresh Spaces"
          onPress={loadSpaces}
          style={styles.headerAction}>
          <Ionicons name="refresh-outline" size={21} color={colors.muted} />
        </Pressable>
      </View>

      <View style={styles.intro}>
        <Text style={[styles.eyebrow, { color: accent }]}>LIVING SPACES</Text>
        <Text style={[styles.title, { color: colors.ink }]}>Find your place.</Text>
        <Text style={[styles.subtitle, { color: colors.muted }]}>
          Shared places to talk, focus, make things and spend time together.
        </Text>
      </View>

      <Pressable
        accessibilityRole="button"
        onPress={() => router.push('/floor')}
        style={[styles.secondaryButton, { borderColor: colors.border, backgroundColor: colors.surface, marginBottom: 12 }]}>
        <Text style={[styles.secondaryButtonText, { color: colors.ink }]}>Preview Living Spaces</Text>
      </Pressable>

      {!identity ? (
        <View style={[styles.setupCard, { backgroundColor: warmPanel, borderColor: warmBorder }]}>
          <View style={styles.setupIcon}>
            <Ionicons name="leaf-outline" size={27} color="#795B3D" />
          </View>
          <Text style={[styles.cardTitle, { color: colors.ink }]}>Make yourself at home</Text>
          <Text style={[styles.body, { color: colors.muted }]}>
            Create your Interest identity before joining or creating a Space.
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push('/interest')}
            style={[styles.primaryButton, { backgroundColor: accent }]}>
            <Text style={styles.primaryButtonText}>Set up Interest</Text>
            <Ionicons name="arrow-forward" size={18} color="#FFFFFF" />
          </Pressable>
        </View>
      ) : (
        <>
          <View style={[styles.featureCard, { backgroundColor: warmPanel, borderColor: warmBorder }]}>
            <View style={styles.featureTop}>
              <View style={styles.featureIcon}>
                <Ionicons name="people-outline" size={23} color="#795B3D" />
              </View>
              <View style={styles.featureCopy}>
                <Text style={[styles.featureLabel, { color: '#94724D' }]}>YOUR INTEREST IDENTITY</Text>
                <Text style={[styles.featureName, { color: colors.ink }]}>
                  {identity.display_name || identity.username}
                </Text>
                <Text style={[styles.featureHandle, { color: colors.muted }]}>
                  @{identity.username}
                </Text>
              </View>
            </View>
            <Text style={[styles.featureText, { color: colors.muted }]}>
              Your Spaces are places to gather with people who share your interests.
            </Text>
          </View>

          <View style={styles.sectionHeading}>
            <View>
              <Text style={[styles.sectionTitle, { color: colors.ink }]}>Your Spaces</Text>
              <Text style={[styles.sectionHint, { color: colors.muted }]}>
                Places you belong to
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push('/communities')}
              style={styles.textAction}>
              <Text style={[styles.textActionLabel, { color: accent }]}>Manage</Text>
              <Ionicons name="arrow-forward" size={15} color={accent} />
            </Pressable>
          </View>

          {loading ? (
            <View style={styles.loading}>
              <ActivityIndicator color={accent} />
              <Text style={[styles.loadingText, { color: colors.muted }]}>Finding your Spaces…</Text>
            </View>
          ) : loadError ? (
            <View style={[styles.emptyCard, { borderColor: colors.border, backgroundColor: colors.surface }]}>
              <Ionicons name="cloud-offline-outline" size={25} color={colors.muted} />
              <Text style={[styles.body, { color: colors.muted }]}>{loadError}</Text>
              <Pressable onPress={loadSpaces}>
                <Text style={[styles.textActionLabel, { color: accent }]}>Try again</Text>
              </Pressable>
            </View>
          ) : spaces.length > 0 ? (
            <View style={styles.spaceList}>
              {spaces.slice(0, 4).map((space) => (
                <SpaceCard
                  key={space.community_id}
                  community={space}
                  colors={colors}
                  onPress={() => router.push('/communities')}
                />
              ))}
              {spaces.length > 4 ? (
                <Pressable onPress={() => router.push('/communities')} style={styles.moreLink}>
                  <Text style={[styles.textActionLabel, { color: accent }]}>
                    See all {spaces.length} Spaces
                  </Text>
                </Pressable>
              ) : null}
            </View>
          ) : (
            <View style={[styles.emptyCard, { borderColor: colors.border, backgroundColor: colors.surface }]}>
              <View style={styles.emptyIcon}>
                <Ionicons name="cafe-outline" size={27} color="#795B3D" />
              </View>
              <Text style={[styles.cardTitle, { color: colors.ink }]}>Your first Space is waiting</Text>
              <Text style={[styles.body, { color: colors.muted }]}>
                Create a place for your friends, or discover a community that feels like home.
              </Text>
            </View>
          )}

          <View style={styles.actions}>
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push('/communities')}
              style={[styles.primaryButton, { backgroundColor: accent }]}>
              <Ionicons name="add" size={20} color="#FFFFFF" />
              <Text style={styles.primaryButtonText}>Create a Space</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push('/communities')}
              style={[styles.secondaryButton, { borderColor: colors.border, backgroundColor: colors.surface }]}>
              <Ionicons name="compass-outline" size={19} color={colors.ink} />
              <Text style={[styles.secondaryButtonText, { color: colors.ink }]}>Explore Spaces</Text>
            </Pressable>
          </View>
        </>
      )}

      <View style={styles.comingSoon}>
        <Ionicons name="sunny-outline" size={17} color="#B58B5A" />
        <Text style={[styles.comingSoonText, { color: colors.muted }]}>
          A more welcoming way to spend time together is taking shape.
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: 20, paddingTop: 10, paddingBottom: 24 },
  header: { minHeight: 46, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  headerBrand: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9 },
  brandMark: { width: 29, height: 29, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  brandName: { fontSize: 19, fontWeight: '700', letterSpacing: 0.2 },
  headerAction: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  intro: { gap: 5, marginTop: 23, marginBottom: 20 },
  eyebrow: { fontSize: 11, fontWeight: '800', letterSpacing: 2.1 },
  title: { fontSize: 32, fontWeight: '700', letterSpacing: -0.8 },
  subtitle: { fontSize: 15, lineHeight: 22, maxWidth: 340 },
  featureCard: { borderWidth: 1, borderRadius: 20, padding: 16, gap: 12, marginBottom: 25 },
  featureTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  featureIcon: { width: 46, height: 46, borderRadius: 15, backgroundColor: '#EADCC8', alignItems: 'center', justifyContent: 'center' },
  featureCopy: { flex: 1, gap: 2 },
  featureLabel: { fontSize: 10, fontWeight: '800', letterSpacing: 1.1 },
  featureName: { fontSize: 18, fontWeight: '700' },
  featureHandle: { fontSize: 13 },
  featureText: { fontSize: 14, lineHeight: 20 },
  sectionHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  sectionTitle: { fontSize: 21, fontWeight: '700' },
  sectionHint: { fontSize: 13, marginTop: 2 },
  textAction: { flexDirection: 'row', alignItems: 'center', gap: 4, padding: 7 },
  textActionLabel: { fontSize: 14, fontWeight: '700' },
  spaceList: { gap: 10 },
  spaceCard: { borderWidth: 1, borderRadius: 17, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 12 },
  spaceIcon: { width: 48, height: 48, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  spaceInfo: { flex: 1, gap: 3 },
  spaceName: { fontSize: 16, fontWeight: '700' },
  spaceSlug: { fontSize: 11, textTransform: 'lowercase' },
  spaceDescription: { fontSize: 13, lineHeight: 18 },
  emptyCard: { borderWidth: 1, borderRadius: 18, padding: 19, alignItems: 'center', gap: 9 },
  emptyIcon: { width: 52, height: 52, borderRadius: 18, backgroundColor: '#EADCC8', alignItems: 'center', justifyContent: 'center' },
  cardTitle: { fontSize: 17, fontWeight: '700', textAlign: 'center' },
  body: { fontSize: 14, lineHeight: 21, textAlign: 'center' },
  setupCard: { borderWidth: 1, borderRadius: 22, padding: 20, alignItems: 'center', gap: 12 },
  setupIcon: { width: 58, height: 58, borderRadius: 20, backgroundColor: '#EADCC8', alignItems: 'center', justifyContent: 'center' },
  primaryButton: { minHeight: 50, borderRadius: 15, paddingHorizontal: 17, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9 },
  primaryButtonText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  secondaryButton: { minHeight: 50, borderRadius: 15, borderWidth: 1, paddingHorizontal: 17, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9 },
  secondaryButtonText: { fontSize: 15, fontWeight: '700' },
  actions: { gap: 10, marginTop: 18 },
  loading: { paddingVertical: 26, alignItems: 'center', gap: 9 },
  loadingText: { fontSize: 13 },
  moreLink: { alignItems: 'center', paddingVertical: 8 },
  comingSoon: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, marginTop: 'auto', paddingTop: 24 },
  comingSoonText: { fontSize: 11, textAlign: 'center', flexShrink: 1 },
  pressed: { opacity: 0.82, transform: [{ scale: 0.99 }] },
});
