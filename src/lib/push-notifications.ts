
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { supabase } from './supabase';

export async function registerPushToken(
  userId: string,
): Promise<string | null> {
  try {
    // Android requires a notification channel.
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('messages', {
        name: 'Messages',
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: [0, 250, 250, 250],
        lightColor: '#208AEF',
        sound: 'default',
      });
    }

    // Check notification permission.
    const permission = await Notifications.getPermissionsAsync();
    let finalStatus = permission.status;

    if (finalStatus !== 'granted') {
      const requested = await Notifications.requestPermissionsAsync();
      finalStatus = requested.status;
    }

    if (finalStatus !== 'granted') {
      console.warn('Notification permission was not granted.');
      return null;
    }

    // Get the Expo project ID.
    const projectId =
      Constants.easConfig?.projectId ??
      Constants.expoConfig?.extra?.eas?.projectId;

    if (!projectId) {
      throw new Error('Expo project ID not found.');
    }

    // Obtain the Expo push token.
    const token = (
      await Notifications.getExpoPushTokenAsync({ projectId })
    ).data;

    // Save the token against the logged-in Supabase account.
    const { error } = await supabase.from('push_tokens').upsert(
      {
        user_id: userId,
        expo_push_token: token,
        platform: Platform.OS,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'expo_push_token' },
    );

    if (error) throw error;

    console.log('Push notification device registered.');

    return token;
  } catch (error) {
    console.warn('Push notification registration failed:', error);
    return null;
  }
}
