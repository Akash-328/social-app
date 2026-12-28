
import { Ionicons } from '@expo/vector-icons';
import { Tabs, useSegments } from 'expo-router';
import { useState } from 'react';

import { OpenMenuContext } from '../../components/menu';
import { useDeliveryReceipts } from '../../lib/receipts';
import { usePresenceHeartbeat } from '../../lib/presence';
import { useAuth } from '../../lib/auth';
import { useOutboxSender } from '../../lib/outbox';
import { SidePanel } from '../../components/side-panel';
import { personalColors, useTheme } from '../../theme';
import { View } from 'react-native';

export const unstable_settings = {
  initialRouteName: '(personal)',
};

export default function AppTabs() {
  const { colors, scheme } = useTheme();
  const [panelOpen, setPanelOpen] = useState(false);
  useDeliveryReceipts();
  const { session: outboxSession } = useAuth();
  useOutboxSender(outboxSession?.user.id);
  usePresenceHeartbeat();

  const segments = useSegments() as string[];
  const inChat = segments.includes('conversation');
  const inPersonal = !segments.includes('(public)') && !segments.includes('(interest)');
  const own = personalColors(scheme);

  return (
    <OpenMenuContext.Provider value={() => setPanelOpen(true)}>
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarHideOnKeyboard: true,
          // Personal brings its own surface to the bar while you are in it.
          tabBarStyle: {
            backgroundColor: inPersonal ? own.background : colors.background,
            borderTopColor: inPersonal ? own.border : colors.border,
            display: inChat ? 'none' : 'flex',
          },
          tabBarActiveTintColor: colors.ink,
          tabBarInactiveTintColor: colors.muted,
        }}
      >
        <Tabs.Screen
          name="(personal)"
          options={{
            title: 'Personal',
            tabBarActiveTintColor: own.personal,
            tabBarIcon: ({ focused, size }) => (
              <View
                style={{
                  width: 56,
                  height: 28,
                  borderRadius: 14,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: focused ? own.surface : 'transparent',
                }}>
                <Ionicons name="people" size={Math.min(size, 24)} color={focused ? own.personal : colors.muted} />
              </View>
            ),
          }}
        />

        <Tabs.Screen
          name="(public)"
          options={{
            title: 'Public',
            tabBarActiveTintColor: colors.public,
            tabBarIcon: ({ focused, size }) => (
              <Ionicons
                name="planet"
                size={size}
                color={focused ? colors.public : colors.muted}
              />
            ),
          }}
        />

        <Tabs.Screen
          name="(interest)"
          options={{
            title: 'Interest',
            tabBarActiveTintColor: colors.interest,
            tabBarIcon: ({ focused, size }) => (
              <Ionicons
                name="chatbubbles"
                size={size}
                color={focused ? colors.interest : colors.muted}
              />
            ),
          }}
        />
      </Tabs>

      <SidePanel
        visible={panelOpen}
        onClose={() => setPanelOpen(false)}
      />
    </OpenMenuContext.Provider>
  );
}
