import { Ionicons } from '@expo/vector-icons';
import { createContext, useContext } from 'react';
import { Pressable } from 'react-native';

import { useTheme } from '../theme';

export const OpenMenuContext = createContext<() => void>(() => {});

/** The three lines that open the side panel. Sits in a screen's own title row. */
export function MenuButton() {
  const openMenu = useContext(OpenMenuContext);
  const { colors } = useTheme();
  return (
    <Pressable onPress={openMenu} hitSlop={12} accessibilityRole="button" accessibilityLabel="Open menu">
      <Ionicons name="menu" size={26} color={colors.ink} />
    </Pressable>
  );
}
