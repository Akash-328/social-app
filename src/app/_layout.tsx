import { Poppins_700Bold } from '@expo-google-fonts/poppins';
import {
  Fraunces_600SemiBold,
  Fraunces_700Bold,
  useFonts,
} from '@expo-google-fonts/fraunces';
import { Stack, useRouter, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { PushNotificationRegistrar } from '../components/PushNotificationRegistrar';
import { AuthProvider, useAuth } from '../lib/auth';
import { IdentitiesProvider, useIdentities } from '../lib/identities';
import { ThemeProvider, useTheme } from '../theme';

// Keep the logo on screen until there is something real to show.
void SplashScreen.preventAutoHideAsync().catch(() => {});

function AuthGate() {
  const { colors } = useTheme();
  const { session, loading: authLoading } = useAuth();
  const { hasPersonal, loading: identitiesLoading } = useIdentities();
  const segments = useSegments() as string[];
  const router = useRouter();

  const group = segments[0] as string | undefined;
  const screen = segments[1] as string | undefined;
  const inAuthArea = group === '(auth)';
  const inSetupArea = group === '(setup)';
  const onMandatoryPersonalScreen = inSetupArea && screen === 'personal';
  const onPasswordRecoveryScreen = inAuthArea && screen === 'reset-password';
  const loading = authLoading || (session ? identitiesLoading : false);

  useEffect(() => {
    if (!loading) void SplashScreen.hideAsync().catch(() => {});
  }, [loading]);

  useEffect(() => {
    if (loading) return;

    if (!session) {
      if (!inAuthArea) router.replace('/welcome');
      return;
    }

    if (inAuthArea && !onPasswordRecoveryScreen) {
      router.replace('/');
      return;
    }

    if (onPasswordRecoveryScreen) return;

    if (!hasPersonal && !inSetupArea) {
      router.replace('/personal');
      return;
    }

    if (hasPersonal && onMandatoryPersonalScreen) {
      router.replace('/');
    }
  }, [
    session,
    loading,
    hasPersonal,
    inAuthArea,
    inSetupArea,
    onMandatoryPersonalScreen,
    onPasswordRecoveryScreen,
    router,
  ]);

  return (
    <>
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.background },
        }}
      />

      {loading && (
        <View style={[styles.loading, { backgroundColor: colors.background }]}>
          <ActivityIndicator size="large" color={colors.ink} />
        </View>
      )}
    </>
  );
}

function AppContent() {
  const { colors } = useTheme();
  const [fontsLoaded] = useFonts({
    Poppins_700Bold,
    Fraunces_600SemiBold,
    Fraunces_700Bold,
  });

  if (!fontsLoaded) {
    return (
      <View
        style={[
          styles.loading,
          {
            backgroundColor: colors.background,
            position: 'relative',
          },
        ]}
      >
        <ActivityIndicator size="large" color={colors.ink} />
      </View>
    );
  }

  return (
    <AuthProvider>
      <PushNotificationRegistrar />
      <IdentitiesProvider>
        <AuthGate />
      </IdentitiesProvider>
    </AuthProvider>
  );
}

export default function RootLayout() {
  return (
    <ThemeProvider>
      <AppContent />
    </ThemeProvider>
  );
}

const styles = StyleSheet.create({
  loading: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
});