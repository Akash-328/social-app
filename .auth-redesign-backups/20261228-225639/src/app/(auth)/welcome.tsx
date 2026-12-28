import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { AppMark, Body, Button, Screen, Title } from '../../components/basics';
import { APP_NAME } from '../../theme';

export default function Welcome() {
  const router = useRouter();

  return (
    <Screen>
      <View style={styles.hero}>
        <AppMark />
        <Title>{APP_NAME}</Title>
        <Body>
          Keep your personal life, your public presence and your interests apart. Link them only
          when you choose to.
        </Body>
      </View>
      <View style={styles.actions}>
        <Button title="Create account" onPress={() => router.push('/sign-up')} />
        <Button title="Log in" variant="secondary" onPress={() => router.push('/log-in')} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { flex: 1, justifyContent: 'center', gap: 16 },
  actions: { gap: 12 },
});
