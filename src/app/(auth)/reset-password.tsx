import { useEffect, useRef, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';

import { Body, Button, ErrorMessage, Field, Screen, Title } from '../../components/basics';
import { supabase } from '../../lib/supabase';

function readParams(url: string): URLSearchParams {
  const hash = url.includes('#') ? url.slice(url.indexOf('#') + 1) : '';
  const query = url.includes('?')
    ? url.slice(url.indexOf('?') + 1, url.includes('#') ? url.indexOf('#') : undefined)
    : '';
  const params = new URLSearchParams(query);
  new URLSearchParams(hash).forEach((value, key) => params.set(key, value));
  return params;
}

export default function ResetPassword() {
  const router = useRouter();
  const handled = useRef(false);
  const [ready, setReady] = useState(false);
  const [loadingLink, setLoadingLink] = useState(true);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function acceptUrl(url: string | null | undefined) {
      if (!url || handled.current) {
        if (active) setLoadingLink(false);
        return;
      }
      const params = readParams(url);
      const accessToken = params.get('access_token');
      const refreshToken = params.get('refresh_token');
      const tokenHash = params.get('token_hash');
      const type = params.get('type');

      if (type !== 'recovery') {
        if (active) setLoadingLink(false);
        return;
      }
      handled.current = true;

      try {
        if (accessToken && refreshToken) {
          const { error: sessionError } = await supabase.auth.setSession({
            access_token: accessToken,
            refresh_token: refreshToken,
          });
          if (sessionError) throw sessionError;
        } else if (tokenHash) {
          const { error: verifyError } = await supabase.auth.verifyOtp({
            token_hash: tokenHash,
            type: 'recovery',
          });
          if (verifyError) throw verifyError;
        } else {
          throw new Error('The reset link is incomplete.');
        }
        if (active) setReady(true);
      } catch {
        if (active) setError('This password reset link is invalid or has expired. Request a new one.');
      } finally {
        if (active) setLoadingLink(false);
      }
    }

    Linking.getInitialURL().then(acceptUrl).catch(() => {
      if (active) setLoadingLink(false);
    });
    const subscription = Linking.addEventListener('url', ({ url }) => { void acceptUrl(url); });

    // The route may also be opened after Expo Router has consumed the URL.
    supabase.auth.getSession().then(({ data }) => {
      if (active && data.session) {
        setReady(true);
        setLoadingLink(false);
      }
    }).catch(() => {
      if (active) setLoadingLink(false);
    });

    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  async function updatePassword() {
    if (loading) return;
    if (password.length < 8) {
      setError('Your password needs at least 8 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('The passwords do not match.');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) {
        setError('We couldn’t update your password. Request a fresh reset link and try again.');
        return;
      }
      setNotice('Your password has been updated. Taking you to sign in…');
      await supabase.auth.signOut();
      router.replace('/log-in');
    } catch {
      setError('We couldn’t reach the server. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <Screen>
      <View style={styles.header}>
        <Title>Choose a new password</Title>
        <Body muted>
          {loadingLink
            ? 'Checking your secure reset link…'
            : ready
              ? 'Choose a new password for your Social account.'
              : 'Open the reset link from your email, or request a new one.'}
        </Body>
      </View>
      {ready ? (
        <View style={styles.form}>
          <Field
            label="New password"
            value={password}
            onChangeText={setPassword}
            secure
            autoComplete="new-password"
            textContentType="newPassword"
            editable={!loading}
          />
          <Field
            label="Confirm new password"
            value={confirmPassword}
            onChangeText={setConfirmPassword}
            secure
            autoComplete="new-password"
            textContentType="newPassword"
            editable={!loading}
          />
          <ErrorMessage message={error} />
          {notice ? <Body>{notice}</Body> : null}
          <Button title="Update password" onPress={updatePassword} loading={loading} />
        </View>
      ) : (
        <View style={styles.form}>
          <ErrorMessage message={error} />
          {!loadingLink ? (
            <Button title="Request a new reset link" onPress={() => router.replace('/forgot-password')} />
          ) : null}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { gap: 8, paddingTop: 8 },
  form: { gap: 16 },
});

