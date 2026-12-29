import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert } from 'react-native';

import { Body, Button, ErrorMessage, Field, Screen, TextButton, Title } from '../../components/basics';
import { formatWait, useAttemptLimit } from '../../lib/attempt-limit';
import { friendlyAuthError } from '../../lib/auth';
import { supabase } from '../../lib/supabase';

export default function ForgotPassword() {
  const router = useRouter();
  const params = useLocalSearchParams<{ email?: string }>();
  const [email, setEmail] = useState(params.email ?? '');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const { secondsLeft, recordAttempt } = useAttemptLimit('limit.reset');
  const cleanEmail = email.trim().toLowerCase();

  async function sendCode() {
    if (!cleanEmail) return setError('Enter your email.');
    setError(null);
    setLoading(true);
    const { error: sendError } = await supabase.auth.resetPasswordForEmail(cleanEmail);
    setLoading(false);
    if (sendError?.name !== 'AuthRetryableFetchError') await recordAttempt();
    if (sendError) return setError(friendlyAuthError(sendError, 'log-in'));
    setSent(true);
  }

  async function changePassword() {
    // Check first: a correct code signs the person in and closes this screen.
    if (password.length < 8) return setError('Your new password needs at least 8 characters.');
    setError(null);
    setLoading(true);
    const { error: codeError } = await supabase.auth.verifyOtp({
      email: cleanEmail,
      token: code.trim(),
      type: 'recovery',
    });
    if (codeError) {
      setLoading(false);
      return setError('That code is wrong or has expired.');
    }
    const { error: updateError } = await supabase.auth.updateUser({ password });
    Alert.alert(
      updateError ? 'Password not changed' : 'Password changed',
      updateError
        ? 'You are signed in, but your old password still applies. Log out and reset it again with a different password.'
        : 'Use your new password next time.'
    );
  }

  return (
    <Screen>
      <Title>Reset your password</Title>
      <Body muted>
        {sent ? `If ${cleanEmail} has an account, we sent it a code.` : 'We’ll email you a code.'}
      </Body>
      <Field label="Email" value={email} onChangeText={setEmail} keyboardType="email-address" autoComplete="email" editable={!sent && !loading} />
      {sent ? (
        <>
          <Field label="Code from the email" value={code} onChangeText={setCode} keyboardType="number-pad" />
          <Field label="New password" hint="At least 8 characters" value={password} onChangeText={setPassword} secure />
        </>
      ) : null}
      <ErrorMessage message={error} />
      <Button
        title={sent ? 'Change password' : secondsLeft > 0 ? `Try again in ${formatWait(secondsLeft)}` : 'Send code'}
        onPress={sent ? changePassword : sendCode}
        loading={loading}
        disabled={!sent && secondsLeft > 0}
      />
      {sent ? <TextButton title="Send a new code" onPress={() => { setSent(false); setError(null); }} /> : null}
      <TextButton title="Back to log in" onPress={() => router.replace('/log-in')} />
    </Screen>
  );
}
