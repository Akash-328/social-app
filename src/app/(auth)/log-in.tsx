import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';

import { Body, Button, ErrorMessage, Field, Screen, TextButton, Title } from '../../components/basics';
import { friendlyAuthError } from '../../lib/auth';
import { supabase } from '../../lib/supabase';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function LogIn() {
  const router = useRouter();
  const submitting = useRef(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleLogIn() {
    if (submitting.current) return;
    const cleanEmail = email.trim().toLowerCase();
    if (!EMAIL_PATTERN.test(cleanEmail) || !password) {
      setError('Enter a valid email address and your password.');
      return;
    }

    submitting.current = true;
    setError(null);
    setLoading(true);
    try {
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password,
      });
      if (signInError) setError(friendlyAuthError(signInError, 'log-in'));
      // AuthGate handles successful navigation.
    } catch {
      setError('We couldn’t reach the server. Check your connection and try again.');
    } finally {
      submitting.current = false;
      setLoading(false);
    }
  }

  return (
    <Screen>
      <View style={styles.header}>
        <Title>Welcome back</Title>
        <Body muted>Sign in to continue to your spaces.</Body>
      </View>

      <View style={styles.form}>
        <Field
          label="Email address"
          value={email}
          onChangeText={(value) => { setEmail(value); setError(null); }}
          keyboardType="email-address"
          autoComplete="email"
          textContentType="emailAddress"
          returnKeyType="next"
          editable={!loading}
        />
        <Field
          label="Password"
          value={password}
          onChangeText={(value) => { setPassword(value); setError(null); }}
          secure
          autoComplete="current-password"
          textContentType="password"
          returnKeyType="done"
          onSubmitEditing={handleLogIn}
          editable={!loading}
        />
        <View style={styles.forgot}>
          <TextButton title="Forgot password?" onPress={() => router.push('/forgot-password')} />
        </View>
        <ErrorMessage message={error} />
      </View>

      <View style={styles.actions}>
        <Button title="Sign in" onPress={handleLogIn} loading={loading} />
        <TextButton title="Create a new account" onPress={() => router.replace('/sign-up')} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { gap: 8, paddingTop: 8 },
  form: { gap: 16 },
  forgot: { alignItems: 'flex-end', marginTop: -10 },
  actions: { gap: 4 },
});
