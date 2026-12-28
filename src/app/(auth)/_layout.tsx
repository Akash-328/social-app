import { Stack } from 'expo-router';

import { KeyboardInsetView } from '../../components/KeyboardInsetView';
import { useTheme } from '../../theme';

export default function AuthLayout() {
  const { colors } = useTheme();
  return (
    <KeyboardInsetView>
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.background },
        }}
      />
    </KeyboardInsetView>
  );
}
