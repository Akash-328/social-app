import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  Body,
  Button,
  ErrorMessage,
  Field,
  Screen,
  TextButton,
  Title,
} from '../../components/basics';
import { friendlyAuthError } from '../../lib/auth';
import { supabase } from '../../lib/supabase';

export default function LogIn() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleLogIn() {
    const cleanEmail = email.trim().toLowerCase();

    if (!cleanEmail || !password) {
      setError('Enter your email and password.');
      return;
    }

    setError(null);
    setLoading(true);
    try {
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password,
      });

      if (signInError?.code === 'email_not_confirmed') {
        // Take them to where they can ask for the email again.
        router.replace({ pathname: '/check-email', params: { email: cleanEmail } });
      } else if (signInError) {
        setError(friendlyAuthError(signInError, 'log-in'));
      }
      // On success the app notices the new session and moves on by itself.
    } finally {
      setLoading(false);
    }
  }

  return (
    <Screen>
      <View style={styles.header}>
        <Title>Log in</Title>
        <Body muted>Welcome back.</Body>
      </View>

      <View style={styles.form}>
        <Field
          label="Email"
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          autoComplete="email"
          textContentType="emailAddress"
          returnKeyType="next"
          editable={!loading}
        />
        <Field
          label="Password"
          value={password}
          onChangeText={setPassword}
          secure
          autoComplete="password"
          textContentType="password"
          returnKeyType="done"
          onSubmitEditing={handleLogIn}
          editable={!loading}
        />
        <ErrorMessage message={error} />
      </View>

      <View style={styles.actions}>
        <Button title="Log in" onPress={handleLogIn} loading={loading} />
        <TextButton
          title="Forgot password?"
          onPress={() => router.replace({ pathname: '/forgot-password', params: { email: email.trim() } })}
        />
        <TextButton title="Create an account" onPress={() => router.replace('/sign-up')} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { gap: 8, paddingTop: 8 },
  form: { gap: 16 },
  actions: { gap: 4 },
});
