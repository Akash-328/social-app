import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { supabase } from './supabase';

let activeConversationId: string | null = null;

export function setActiveConversationId(conversationId: string | null) {
  activeConversationId = conversationId;
}

export function getActiveConversationId(): string | null {
  return activeConversationId;
}

/** Clears delivered tray notifications when entering a conversation. */
export async function clearPresentedConversationNotifications(
  conversationId: string
): Promise<void> {
  if (Platform.OS === 'web') return;

  try {
    const presented = await Notifications.getPresentedNotificationsAsync();
    const matching = presented.filter((item) => {
      const data = item.request.content.data as Record<string, unknown>;
      return data.conversationId === conversationId;
    });

    if (matching.length > 0) {
      await Promise.all(
        matching.map((item) =>
          Notifications.dismissNotificationAsync(item.request.identifier)
        )
      );
      console.log('Dismissed matched chat notifications:', matching.length);
    } else {
      // FCM notifications posted directly by Android while the app was closed do not
      // expose conversationId through Expo's request extras, so clear native tray items.
      await Notifications.dismissAllNotificationsAsync();
      console.log('Cleared native system tray notifications on chat open');
    }

    await Notifications.setBadgeCountAsync(0);
  } catch (error) {
    console.warn('Could not clear chat notifications:', error);
  }
}

export async function registerPushToken(
  userId: string,
): Promise<string | null> {
  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('messages', {
        name: 'Messages',
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: [0, 250, 250, 250],
        lightColor: '#208AEF',
        sound: 'default',
      });
    }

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

    const projectId =
      Constants.easConfig?.projectId ??
      Constants.expoConfig?.extra?.eas?.projectId;

    if (!projectId) {
      throw new Error('Expo project ID not found.');
    }

    const token = (
      await Notifications.getExpoPushTokenAsync({ projectId })
    ).data;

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

/** Stops this phone receiving the account's notifications, then signs out. */
export async function signOutOfDevice() {
  const removeToken = async () => {
    if (Platform.OS === 'web') return;
    const projectId = Constants.easConfig?.projectId ?? Constants.expoConfig?.extra?.eas?.projectId;
    if (!projectId) return;
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
    const { error } = await supabase.from('push_tokens').delete().eq('expo_push_token', token);
    if (error) throw error;
  };

  try {
    // A poor connection must not leave someone unable to sign out.
    await Promise.race([removeToken(), new Promise((resolve) => setTimeout(resolve, 5000))]);
  } catch (error) {
    console.warn('Could not remove the push token:', error);
  }
  await supabase.auth.signOut();
}
