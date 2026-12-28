import { Stack } from 'expo-router';

import { PersonalTheme, useTheme } from '../../../theme';

function PersonalStack() {
  const { colors } = useTheme();

  return (
    <Stack
      screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }}
    />
  );
}

export default function PersonalLayout() {
  return (
    <PersonalTheme>
      <PersonalStack />
    </PersonalTheme>
  );
}
