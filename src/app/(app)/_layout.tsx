
import { Ionicons } from '@expo/vector-icons';
import { Tabs, useSegments } from 'expo-router';
import { useState } from 'react';
import { Pressable } from 'react-native';

import { SidePanel } from '../../components/side-panel';
import { useTheme } from '../../theme';

export const unstable_settings = {
  initialRouteName: '(personal)',
};

export default function AppTabs() {
  const { colors } = useTheme();
  const [panelOpen, setPanelOpen] = useState(false);

  const segments = useSegments() as string[];
  const inChat = segments.includes('conversation');
  const inPublic = segments.includes('(public)');

  return (
    <>
      <Tabs
        screenOptions={{
          headerShown: !inChat && !inPublic,
          headerStyle: { backgroundColor: colors.background },
          headerTitleStyle: { color: colors.ink },
          headerShadowVisible: false,
          headerLeft: () => (
            <Pressable
              onPress={() => setPanelOpen(true)}
              hitSlop={12}
              style={{ paddingHorizontal: 12 }}
            >
              <Ionicons name="menu" size={24} color={colors.ink} />
            </Pressable>
          ),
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
    </>
  );
}
