import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';

import { Body, Button, ErrorMessage, Field, Screen, TextButton, Title } from '../../components/basics';
import { formatWait, useAttemptLimit } from '../../lib/attempt-limit';
import { friendlyAuthError } from '../../lib/auth';
import { normalizeUsername, USERNAME_PATTERN } from '../../lib/identities';
import { supabase } from '../../lib/supabase';
import { useTheme } from '../../theme';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Availability = 'idle' | 'checking' | 'available' | 'taken' | 'unavailable' | 'invalid';

async function checkPersonalUsername(username: string): Promise<boolean> {
  const { data, error } = await supabase.rpc('is_personal_username_available', {
    p_username: username,
  });
  if (error) throw error;
  return data === true;
}

export default function SignUp() {
  const router = useRouter();
  const { colors } = useTheme();
  const [step, setStep] = useState<1 | 2>(1);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [availability, setAvailability] = useState<Availability>('idle');
  const requestId = useRef(0);
  const { secondsLeft, recordAttempt } = useAttemptLimit('limit.signup');

  const cleanUsername = normalizeUsername(username);

  useEffect(() => {
    const request = ++requestId.current;
    if (!cleanUsername) {
      setAvailability('idle');
      return;
    }
    if (!USERNAME_PATTERN.test(cleanUsername)) {
      setAvailability('invalid');
      return;
    }
    setAvailability('checking');
    const timer = setTimeout(() => {
      checkPersonalUsername(cleanUsername)
        .then((available) => {
          if (requestId.current === request) setAvailability(available ? 'available' : 'taken');
        })
        .catch(() => {
          if (requestId.current === request) setAvailability('unavailable');
        });
    }, 450);
    return () => clearTimeout(timer);
  }, [cleanUsername]);

  function continueToUsername() {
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
    setStep(2);
  }

  async function handleSignUp() {
    if (loading || secondsLeft > 0) return;
    const cleanEmail = email.trim().toLowerCase();
    const clean = normalizeUsername(username);

    if (!EMAIL_PATTERN.test(cleanEmail)) {
      setStep(1);
      setError('Enter a valid email address.');
      return;
    }
    if (password.length < 8) {
      setStep(1);
      setError('Your password needs at least 8 characters.');
      return;
    }
    if (!USERNAME_PATTERN.test(clean)) {
      setError('Use 3–20 characters: lowercase letters, numbers or underscores.');
      return;
    }

    setError(null);
    setLoading(true);
    try {
      // Final server check closes the gap between the live check and signup.
      let available = false;
      try {
        available = await checkPersonalUsername(clean);
      } catch {
        setError('Username checking is temporarily unavailable. Please try again shortly.');
        return;
      }
      if (!available) {
        setAvailability('taken');
        setError('That username is already taken. Choose another.');
        return;
      }

      const { data, error: signUpError } = await supabase.auth.signUp({
        email: cleanEmail,
        password,
        options: {
          data: { personal_username: clean },
        },
      });

      // Supabase can deliberately return an empty identities array for an existing email.
      if (!signUpError && data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        setError('This email already has an account. Try signing in instead.');
        return;
      }

      if (signUpError?.name !== 'AuthRetryableFetchError') await recordAttempt();
      if (signUpError) {
        setError(friendlyAuthError(signUpError, 'sign-up'));
        return;
      }

      if (!data.session) {
        router.replace({ pathname: '/check-email', params: { email: cleanEmail } });
      }
      // With email confirmation disabled, AuthGate handles the authenticated transition.
    } finally {
      setLoading(false);
    }
  }

  if (loading) {
    return (
      <Screen scroll={false}>
        <View style={styles.creating}>
          <ActivityIndicator size="large" color={colors.public} />
          <Title>Creating your account</Title>
          <Body muted>This may take a few moments. Please keep the app open.</Body>
        </View>
      </Screen>
    );
  }

  const availabilityLabel =
    availability === 'checking' ? 'Checking availability…'
      : availability === 'available' ? 'Username is available'
        : availability === 'taken' ? 'This username is already taken'
          : availability === 'unavailable' ? 'Live checking is temporarily unavailable'
            : availability === 'invalid' ? '3–20 characters: lowercase letters, numbers and underscores'
              : 'Choose 3–20 characters: a–z, 0–9 and _';

  const availabilityColor = availability === 'available' ? colors.personal
    : availability === 'taken' || availability === 'invalid' ? colors.error : colors.muted;

  return (
    <Screen>
      <View style={styles.header}>
        <Text style={[styles.step, { color: colors.public }]}>STEP {step} OF 2</Text>
        <Title>{step === 1 ? 'Create your account' : 'Choose your Personal username'}</Title>
        <Body muted>
          {step === 1
            ? 'Start with your email and a strong password.'
            : 'Friends will use this username to find you in your Personal space.'}
        </Body>
      </View>

      {step === 1 ? (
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
            hint="At least 8 characters"
            value={password}
            onChangeText={(value) => { setPassword(value); setError(null); }}
            secure
            autoComplete="new-password"
            textContentType="newPassword"
            returnKeyType="done"
            onSubmitEditing={continueToUsername}
            editable={!loading}
          />
          <View style={styles.rules}>
            <Rule met={password.length >= 8} label="At least 8 characters" />
          </View>
          <ErrorMessage message={error} />
          <Button title="Continue" onPress={continueToUsername} />
          <TextButton title="Already have an account? Sign in" onPress={() => router.replace('/log-in')} />
        </View>
      ) : (
        <View style={styles.form}>
          <Field
            label="Personal username"
            value={username}
            onChangeText={(value) => { setUsername(value.replace(/\s/g, '').toLowerCase()); setError(null); }}
            autoComplete="username"
            textContentType="username"
            returnKeyType="done"
            onSubmitEditing={handleSignUp}
          />
          <Text style={[styles.hint, { color: availabilityColor }]}>{availabilityLabel}</Text>
          <Body muted>Your username is saved with your signup and used to prefill Personal setup. It is not reserved until your profile is created.</Body>
          <ErrorMessage message={error} />
          <Button
            title={secondsLeft > 0 ? `Try again in ${formatWait(secondsLeft)}` : 'Create account'}
            onPress={handleSignUp}
            disabled={secondsLeft > 0 || availability !== 'available'}
            loading={loading}
          />
          <TextButton title="Back" onPress={() => { setError(null); setStep(1); }} />
        </View>
      )}
    </Screen>
  );
}

function Rule({ met, label }: { met: boolean; label: string }) {
  const { colors } = useTheme();
  return <Text style={{ color: met ? colors.personal : colors.muted, fontSize: 14 }}>{met ? '✓' : '○'} {label}</Text>;
}

const styles = StyleSheet.create({
  header: { gap: 8, paddingTop: 8 },
  step: { fontSize: 12, fontWeight: '800', letterSpacing: 1.4 },
  form: { gap: 16 },
  rules: { gap: 6, marginTop: -6 },
  hint: { fontSize: 14, marginTop: -8 },
  creating: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 18, padding: 28 },
});
