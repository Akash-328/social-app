import { useEffect } from 'react';
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';

import { useAuth } from '../lib/auth';
import { supabase } from '../lib/supabase';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

export function PushNotificationRegistrar() {
  const { session, loading } = useAuth();

  useEffect(() => {
    const userId = session?.user.id;

    if (loading || !userId || Platform.OS === 'web') {
      return;
    }

    let cancelled = false;

    async function registerDevice() {
      try {
        // Android notification channels — 'messages' stays untouched.
        if (Platform.OS === 'android') {
          await Notifications.setNotificationChannelAsync('messages', {
            name: 'Messages',
            importance: Notifications.AndroidImportance.MAX,
            vibrationPattern: [0, 250, 250, 250],
            lightColor: '#208AEF',
          });

          await Notifications.setNotificationChannelAsync('public', {
            name: 'Public activity',
            importance: Notifications.AndroidImportance.HIGH,
            vibrationPattern: [0, 200, 150, 200],
            lightColor: '#2B5FA6',
            sound: 'default',
          });
        }

        // Ask for notification permission.
        const { status: existingStatus } =
          await Notifications.getPermissionsAsync();

        let finalStatus = existingStatus;

        if (existingStatus !== 'granted') {
          const { status } =
            await Notifications.requestPermissionsAsync();

          finalStatus = status;
        }

        if (finalStatus !== 'granted') {
          console.log('Notification permission not granted.');
          return;
        }

        // Get the EAS project ID.
        const projectId =
          Constants.expoConfig?.extra?.eas?.projectId ??
          Constants.easConfig?.projectId;

        if (!projectId) {
          throw new Error('Expo project ID not found.');
        }

        // Obtain the Expo push token.
        const token = (
          await Notifications.getExpoPushTokenAsync({ projectId })
        ).data;

        if (cancelled) return;

        // Save the token for the signed-in user.
        const { error } = await supabase
          .from('push_tokens')
          .upsert(
            {
              user_id: userId,
              expo_push_token: token,
              platform: Platform.OS,
              updated_at: new Date().toISOString(),
            },
            { onConflict: 'expo_push_token' }
          );

        if (error) throw error;

        console.log('Push notification device registered.');
      } catch (error) {
        console.warn('Push registration failed:', error);
      }
    }

    void registerDevice();

    return () => {
      cancelled = true;
    };
  }, [session?.user.id, loading]);

  return null;
}