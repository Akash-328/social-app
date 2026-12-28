import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { AppMark, Body, Button, Screen, TextButton, Title } from '../../components/basics';
import { formatWait, useAttemptLimit } from '../../lib/attempt-limit';
import { supabase } from '../../lib/supabase';
import { useTheme } from '../../theme';

export default function CheckEmail() {
  const router = useRouter();
  const { colors } = useTheme();
  const { email } = useLocalSearchParams<{ email?: string }>();
  const { secondsLeft, recordAttempt } = useAttemptLimit('limit.resend');
  const [cooldown, setCooldown] = useState(60);
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const wait = Math.max(cooldown, secondsLeft);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((value) => Math.max(0, value - 1)), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  async function handleResend() {
    if (!email || sending || wait > 0) return;
    setSending(true);
    setNotice(null);
    try {
      const { error } = await supabase.auth.resend({ type: 'signup', email });
      if (error) {
        setNotice(error.code === 'over_email_send_rate_limit'
          ? 'Email limit reached. Please wait before requesting another message.'
          : 'We couldn’t send it just now. Please wait a little and try again.');
      } else {
        setNotice('A new confirmation email has been sent. Check your inbox and spam folder.');
        setCooldown(60);
      }
      if (error?.name !== 'AuthRetryableFetchError') await recordAttempt();
    } catch {
      setNotice('We couldn’t reach the server. Check your connection and try again.');
    } finally {
      setSending(false);
    }
  }

  return (
    <Screen>
      <View style={styles.content}>
        <AppMark />
        <Text style={[styles.eyebrow, { color: colors.personal }]}>ACCOUNT CREATED</Text>
        <Title>Check your email</Title>
        <Body>We’ve created your account. Confirm your email address to finish setting up your Social account.</Body>
        {email ? (
          <View style={[styles.emailCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[styles.emailLabel, { color: colors.muted }]}>CONFIRMATION SENT TO</Text>
            <Text style={[styles.email, { color: colors.ink }]}>{email}</Text>
          </View>
        ) : null}
        <View style={[styles.spamCard, { backgroundColor: colors.accent }]}>
          <Text style={styles.spamTitle}>Check your spam or junk folder</Text>
          <Text style={styles.spamText}>If the message isn’t in your inbox, check spam, junk or promotions.</Text>
        </View>
        {notice ? <Body>{notice}</Body> : null}
      </View>

      <View style={styles.actions}>
        {email ? (
          <Button
            title={wait > 0 ? `Resend email in ${formatWait(wait)}` : 'Resend confirmation email'}
            variant="secondary"
            onPress={handleResend}
            loading={sending}
            disabled={wait > 0}
          />
        ) : null}
        <Button title="Go to sign in" onPress={() => router.replace('/log-in')} />
        {wait > 0 ? (
          <Body muted>You can use a different email in {formatWait(wait)}.</Body>
        ) : (
          <TextButton title="Use a different email" onPress={() => router.replace('/sign-up')} />
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { flex: 1, justifyContent: 'center', gap: 16 },
  eyebrow: { fontSize: 12, fontWeight: '800', letterSpacing: 1.5 },
  emailCard: { borderWidth: 1, borderRadius: 16, padding: 16, gap: 6 },
  emailLabel: { fontSize: 11, fontWeight: '800', letterSpacing: 1 },
  email: { fontSize: 17, fontWeight: '700' },
  spamCard: { borderRadius: 16, padding: 16, gap: 6 },
  spamTitle: { color: '#141A2B', fontSize: 16, fontWeight: '800' },
  spamText: { color: '#141A2B', fontSize: 14, lineHeight: 20 },
  actions: { gap: 4 },
});
