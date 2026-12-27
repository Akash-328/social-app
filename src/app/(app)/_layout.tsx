
import { Ionicons } from '@expo/vector-icons';
import { Tabs, useSegments } from 'expo-router';
import { useState } from 'react';

import { OpenMenuContext } from '../../components/menu';
import { useDeliveryReceipts } from '../../lib/receipts';
import { usePresenceHeartbeat } from '../../lib/presence';
import { useAuth } from '../../lib/auth';
import { useOutboxSender } from '../../lib/outbox';
import { SidePanel } from '../../components/side-panel';
import { useTheme } from '../../theme';

export const unstable_settings = {
  initialRouteName: '(personal)',
};

export default function AppTabs() {
  const { colors } = useTheme();
  const [panelOpen, setPanelOpen] = useState(false);
  useDeliveryReceipts();
  const { session: outboxSession } = useAuth();
  useOutboxSender(outboxSession?.user.id);
  usePresenceHeartbeat();

  const segments = useSegments() as string[];
  const inChat = segments.includes('conversation');

  return (
    <OpenMenuContext.Provider value={() => setPanelOpen(true)}>
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarHideOnKeyboard: true,
          tabBarStyle: {
            backgroundColor: colors.background,
            borderTopColor: colors.border,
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
            tabBarActiveTintColor: colors.personal,
            tabBarIcon: ({ focused, size }) => (
              <Ionicons
                name="people"
                size={size}
                color={focused ? colors.personal : colors.muted}
              />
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
