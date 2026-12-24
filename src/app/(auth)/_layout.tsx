
import { Stack } from 'expo-router';

import { KeyboardInsetView } from '../../components/KeyboardInsetView';
import { colors } from '../../theme';

export default function AuthLayout() {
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
