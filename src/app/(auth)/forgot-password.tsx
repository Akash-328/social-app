import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import * as Linking from 'expo-linking';

import { Body, Button, ErrorMessage, Field, Screen, TextButton, Title } from '../../components/basics';
import { supabase } from '../../lib/supabase';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function ForgotPassword() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function sendReset() {
    const cleanEmail = email.trim().toLowerCase();
    if (!EMAIL_PATTERN.test(cleanEmail)) {
      setError('Enter a valid email address.');
      return;
    }
    setLoading(true);
    setError(null);
    setMessage(null);
    try {
      const redirectTo = Linking.createURL('reset-password');
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
        redirectTo,
      });
      if (resetError) {
        setError(resetError.code === 'over_email_send_rate_limit'
          ? 'Too many reset emails have been requested. Please wait before trying again.'
          : 'We couldn’t send a reset email. Please try again later.');
      } else {
        setMessage('If an account exists for this email, a password reset link is on its way. Check your inbox and spam folder.');
      }
    } catch {
      setError('We couldn’t reach the server. Check your connection and try again.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <Screen>
      <View style={styles.header}>
        <Title>Reset your password</Title>
        <Body muted>Enter the email address connected to your account. We’ll send you a secure reset link.</Body>
      </View>
      <View style={styles.form}>
        <Field
          label="Email address"
          value={email}
          onChangeText={(value) => { setEmail(value); setError(null); }}
          keyboardType="email-address"
          autoComplete="email"
          textContentType="emailAddress"
          editable={!loading}
        />
        <ErrorMessage message={error} />
        {message ? <Body>{message}</Body> : null}
      </View>
      <View style={styles.actions}>
        <Button title="Send reset link" onPress={sendReset} loading={loading} />
        <TextButton title="Back to sign in" onPress={() => router.replace('/log-in')} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { gap: 8, paddingTop: 8 },
  form: { gap: 16 },
  actions: { gap: 4 },
});
