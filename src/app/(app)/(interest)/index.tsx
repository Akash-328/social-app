import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { AppMark, Body, Button, Screen, SpaceTag, TextButton, Title } from '../../../components/basics';
import { identityFor, useIdentities } from '../../../lib/identities';

export default function InterestHub() {
  const router = useRouter();
  const { identities } = useIdentities();
  const identity = identityFor(identities, 'interest');

  return (
    <Screen>
      <AppMark />
      <SpaceTag space="interest" />
      <Title>Interest</Title>

      {identity ? (
        <View style={styles.identityRow}>
          <Body muted>@{identity.username}</Body>
          <TextButton title="Edit profile" onPress={() => router.push('/edit-profile-interest')} />
        </View>
      ) : (
        <View style={styles.setup}>
          <Body>Set up your Interest identity to join communities.</Body>
          <Button title="Set up Interest" onPress={() => router.push('/interest')} />
        </View>
      )}

      {identity && (
        <View style={styles.actions}>
          <Button title="Communities" variant="secondary" onPress={() => router.push('/communities')} />
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  setup: { gap: 12 },
  actions: { gap: 12 },
  identityRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
});
