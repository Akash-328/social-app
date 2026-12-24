import { useLocalSearchParams, useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { AppMark, Body, Button, Screen, TextButton, Title } from '../../components/basics';

export default function CheckEmail() {
  const router = useRouter();
  const { email } = useLocalSearchParams<{ email?: string }>();

  return (
    <Screen>
      <View style={styles.content}>
        <AppMark />
        <Title>Check your email</Title>
        <Body>
          {email ? `We sent a message to ${email}. ` : 'We sent you a message. '}
          Open the link in it to confirm your account, then come back here and log in.
        </Body>
        <Body muted>Can’t find it? Look in your spam folder.</Body>
      </View>

      <View style={styles.actions}>
        <Button title="Go to log in" onPress={() => router.replace('/log-in')} />
        <TextButton title="Use a different email" onPress={() => router.replace('/sign-up')} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { flex: 1, justifyContent: 'center', gap: 16 },
  actions: { gap: 4 },
});
