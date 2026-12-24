import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { AppMark, Body, Button, Screen, SpaceTag, Title } from '../../components/basics';
import { identityFor, useIdentities } from '../../lib/identities';

export default function AddMoreIdentities() {
  const router = useRouter();
  const { identities } = useIdentities();

  const publicIdentity = identityFor(identities, 'public');
  const interestIdentity = identityFor(identities, 'interest');

  return (
    <Screen>
      <AppMark />
      <Title>Add more spaces?</Title>
      <Body muted>
        You can set up Public and Interest now, or skip and add them later from Home.
      </Body>

      <View style={styles.row}>
        <SpaceTag space="public" />
        {publicIdentity ? (
          <Body muted>@{publicIdentity.username} — done</Body>
        ) : (
          <Button title="Set up" variant="secondary" onPress={() => router.push('/public')} />
        )}
      </View>

      <View style={styles.row}>
        <SpaceTag space="interest" />
        {interestIdentity ? (
          <Body muted>@{interestIdentity.username} — done</Body>
        ) : (
          <Button title="Set up" variant="secondary" onPress={() => router.push('/interest')} />
        )}
      </View>

      <Button title="Go to Home" onPress={() => router.replace('/')} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
});
