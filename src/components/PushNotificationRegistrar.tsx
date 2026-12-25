import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import {
  useGlobalSearchParams,
  useRouter,
  useSegments,
} from 'expo-router';
import * as Notifications from 'expo-notifications';

import { useAuth } from '../lib/auth';
import { supabase } from '../lib/supabase';

let activeConversationId: string | null = null;
const handledResponseIds = new Set<string>();

Notifications.setNotificationHandler({
  handleNotification: async (notification) => {
    const data = notification.request.content.data as Record<string, unknown>;
    const conversationId =
      typeof data.conversationId === 'string' ? data.conversationId : null;

    // User is already reading this exact conversation: don't pile up banners/sound.
    if (
      conversationId &&
      activeConversationId &&
      conversationId === activeConversationId
    ) {
      return {
        shouldPlaySound: false,
        shouldSetBadge: false,
        shouldShowBanner: false,
        shouldShowList: false,
      };
    }

    return {
      shouldPlaySound: true,
      shouldSetBadge: false,
      shouldShowBanner: true,
      shouldShowList: true,
    };
  },
});

async function clearPresentedNotificationsForConversation(
  conversationId: string
) {
  if (Platform.OS === 'web') return;

  try {
    const presented = await Notifications.getPresentedNotificationsAsync();
    await Promise.all(
      presented
        .filter((item) => {
          const data = item.request.content.data as Record<string, unknown>;
          return data.conversationId === conversationId;
        })
        .map((item) =>
          Notifications.dismissNotificationAsync(item.request.identifier)
        )
    );
  } catch (error) {
    console.warn('Could not clear presented chat notifications:', error);
  }
}

export function PushNotificationRegistrar() {
  const { session, loading } = useAuth();
  const router = useRouter();
  const segments = useSegments() as string[];
  const params = useGlobalSearchParams<{ id?: string }>();

  const inConversation = segments.includes('conversation');
  const currentConversationId =
    inConversation && typeof params.id === 'string' ? params.id : null;

  const responseHandlerRef = useRef<(r: Notifications.NotificationResponse) => void>(() => {});
  const pendingResponseRef = useRef<Notifications.NotificationResponse | null>(null);

  // Keep module-level active chat ID in sync for the global notification handler.
  useEffect(() => {
    activeConversationId = currentConversationId;

    if (currentConversationId) {
      void clearPresentedNotificationsForConversation(currentConversationId);
    }

    return () => {
      if (activeConversationId === currentConversationId) {
        activeConversationId = null;
      }
    };
  }, [currentConversationId]);

  // Build response handler that knows current auth state.
  useEffect(() => {
    responseHandlerRef.current = (response: Notifications.NotificationResponse) => {
      if (loading || !session?.user.id) {
        // Defer until auth has restored; signed-out taps won't navigate into protected screens.
        if (!loading) {
          pendingResponseRef.current = response;
        } else {
          pendingResponseRef.current = response;
        }
        return;
      }

      const requestId = response.notification.request.identifier;
      if (requestId && handledResponseIds.has(requestId)) return;
      if (requestId) handledResponseIds.add(requestId);

      const data = response.notification.request.content.data as Record<
        string,
        unknown
      >;

      if (typeof data.conversationId === 'string' && data.conversationId) {
        router.push({
          pathname: '/conversation',
          params: { id: data.conversationId },
        } as never);
        return;
      }

      if (
        data.type === 'new_follower' &&
        typeof data.actorIdentityId === 'string' &&
        data.actorIdentityId
      ) {
        router.push({
          pathname: '/public-profile/[identityId]',
          params: { identityId: data.actorIdentityId },
        } as never);
        return;
      }

      if (typeof data.notificationId === 'string' && data.notificationId) {
        router.push('/public-notifications' as never);
      }
    };
  }, [loading, session?.user.id, router]);

  // Flush deferred tap once auth finishes restoring and user is signed in.
  useEffect(() => {
    if (!loading && session?.user.id && pendingResponseRef.current) {
      const pending = pendingResponseRef.current;
      pendingResponseRef.current = null;
      responseHandlerRef.current(pending);
    }
  }, [loading, session?.user.id]);

  // Subscribe once to cold-start and live notification taps.
  useEffect(() => {
    if (Platform.OS === 'web') return;

    const subscription =
      Notifications.addNotificationResponseReceivedListener((response) => {
        responseHandlerRef.current(response);
      });

    void Notifications.getLastNotificationResponseAsync().then((response) => {
      if (response) responseHandlerRef.current(response);
    });

    return () => {
      subscription.remove();
    };
  }, []);

  // Device registration — identical token upsert, plus the separate public channel.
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

        const { status: existingStatus } =
          await Notifications.getPermissionsAsync();

        let finalStatus = existingStatus;

        if (existingStatus !== 'granted') {
          const { status } = await Notifications.requestPermissionsAsync();
          finalStatus = status;
        }

        if (finalStatus !== 'granted') {
          console.log('Notification permission not granted.');
          return;
        }

        const projectId =
          Constants.expoConfig?.extra?.eas?.projectId ??
          Constants.easConfig?.projectId;

        if (!projectId) {
          throw new Error('Expo project ID not found.');
        }

        const token = (
          await Notifications.getExpoPushTokenAsync({ projectId })
        ).data;

        if (cancelled) return;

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