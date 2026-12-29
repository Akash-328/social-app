
import { Stack } from 'expo-router';

import { AccentContext } from '../../components/basics';
import { KeyboardInsetView } from '../../components/KeyboardInsetView';
import { colors } from '../../theme';

export default function AuthLayout() {
  return (
    <AccentContext.Provider value="#1F4EBD">
    <KeyboardInsetView>
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.background },
        }}
      />
    </KeyboardInsetView>
    </AccentContext.Provider>
  );
}
