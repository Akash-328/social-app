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
import { formatWait, useAttemptLimit } from '../../lib/attempt-limit';
import { friendlyAuthError } from '../../lib/auth';
import { supabase } from '../../lib/supabase';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function SignUp() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const { secondsLeft, recordAttempt } = useAttemptLimit('limit.signup');

  async function handleSignUp() {
    if (loading || secondsLeft > 0) return;

    const cleanEmail = email.trim().toLowerCase();

    if (!EMAIL_PATTERN.test(cleanEmail)) {
      setError('Enter a valid email address.');
      return;
    }
    if (password.length < 8) {
      setError('Your password needs at least 8 characters.');
      return;
    }

    setError(null);
    setLoading(true);
    try {
      const { data, error: signUpError } = await supabase.auth.signUp({
        email: cleanEmail,
        password,
      });

      // A lost connection does not count as an attempt.
      if (signUpError?.name !== 'AuthRetryableFetchError') await recordAttempt();

      if (signUpError) {
        setError(friendlyAuthError(signUpError, 'sign-up'));
        return;
      }

      // For an address that already has an account, Supabase reports success but
      // returns a user with no sign-in methods, and sends nothing.
      if (data.user && data.user.identities?.length === 0) {
        setError('That email already has an account. Log in, or use “Forgot password?” on the log-in screen.');
        return;
      }

      // If the project does not require email confirmation, the person is already signed in
      // and the app moves on by itself.
      if (!data.session) {
        router.replace({ pathname: '/check-email', params: { email: cleanEmail } });
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <Screen>
      <View style={styles.header}>
        <Title>Create your account</Title>
        <Body muted>You’ll set up your identities after you sign in.</Body>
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
          hint="At least 8 characters"
          value={password}
          onChangeText={setPassword}
          secure
          autoComplete="password-new"
          textContentType="newPassword"
          returnKeyType="done"
          onSubmitEditing={handleSignUp}
          editable={!loading}
        />
        <ErrorMessage message={error} />
        {loading && <Body muted>Creating your account. This may take a few seconds…</Body>}
      </View>

      <View style={styles.actions}>
        <Button
          title={secondsLeft > 0 ? `Try again in ${formatWait(secondsLeft)}` : 'Create account'}
          onPress={handleSignUp}
          loading={loading}
          disabled={secondsLeft > 0}
        />
        <TextButton title="I already have an account" onPress={() => router.replace('/log-in')} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { gap: 8, paddingTop: 8 },
  form: { gap: 16 },
  actions: { gap: 4 },
});
