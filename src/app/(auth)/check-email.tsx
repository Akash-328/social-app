import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppIcon, Body, Button, Screen, TextButton, Title } from '../../components/basics';
import { formatWait, useAttemptLimit } from '../../lib/attempt-limit';
import { supabase } from '../../lib/supabase';

export default function CheckEmail() {
  const router = useRouter();
  const { email } = useLocalSearchParams<{ email?: string }>();
  const { secondsLeft, recordAttempt } = useAttemptLimit('limit.resend');
  // An email was just sent, so start with a one-minute wait.
  const [cooldown, setCooldown] = useState(60);
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const wait = Math.max(cooldown, secondsLeft);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown(cooldown - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  async function handleResend() {
    if (!email || sending || wait > 0) return;
    setSending(true);
    setNotice(null);
    try {
      const { error } = await supabase.auth.resend({ type: 'signup', email });
      if (error) {
        setNotice('We couldn’t send it. Please wait a minute and try again.');
      } else {
        setNotice('Sent again. Check your spam folder too.');
        setCooldown(60);
      }
      if (error?.name !== 'AuthRetryableFetchError') await recordAttempt();
    } finally {
      setSending(false);
    }
  }

  return (
    <Screen>
      <View style={styles.content}>
        <AppIcon />
        <Title>Check your email</Title>
        <Body>
          {email ? `We sent a message to ${email}. ` : 'We sent you a message. '}
          Open the link in it to confirm your account, then come back here and log in.
        </Body>
        <Body muted>
          Can’t find it? Look in your spam folder. If you already have an account with this email,
          no new message is sent: log in, or use “Forgot password?” there.
        </Body>
        {notice && <Body>{notice}</Body>}
      </View>

      <View style={styles.actions}>
        <Button title="Go to log in" onPress={() => router.replace('/log-in')} />
        {email ? (
          <Button
            title={wait > 0 ? `Resend email in ${formatWait(wait)}` : 'Resend email'}
            variant="secondary"
            onPress={handleResend}
            loading={sending}
            disabled={wait > 0}
          />
        ) : null}
        {wait > 0 ? (
          <Body muted>You can use a different email in {formatWait(wait)}</Body>
        ) : (
          <TextButton title="Use a different email" onPress={() => router.replace('/sign-up')} />
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { flex: 1, justifyContent: 'center', gap: 16 },
  actions: { gap: 12 },
});
