import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';

export const APP_NAME = 'Social App'; // placeholder until the real name is chosen

export const spacing = { small: 8, medium: 16, large: 24 };

export const headingFont = {
  regular: 'Fraunces_600SemiBold',
  bold: 'Fraunces_700Bold',
};

export type Palette = {
  background: string;
  surface: string;
  ink: string;
  muted: string;
  border: string;
  error: string;
  personal: string;
  public: string;
  interest: string;
  /** Own chat bubble (white text on it). */
  sent: string;
  /** Yellow for badges and main buttons, with onAccent text or icons. */
  accent: string;
  onAccent: string;
  wallpaper: string;
};

const light: Palette = {
  background: '#F7F5F1',
  surface: '#EFEBE3',
  ink: '#20242B',
  muted: '#6B6F76',
  border: '#DDD8CF',
  error: '#B42318',
  personal: '#2F6F62',
  public: '#2B5FA6',
  interest: '#7A4FB0',
  sent: '#2F6F62',
  accent: '#F5C518',
  onAccent: '#141A2B',
  wallpaper: '#F7F5F1',
};

const dark: Palette = {
  background: '#15171B',
  surface: '#1E2127',
  ink: '#F2F0EB',
  muted: '#9A9FA6',
  border: '#2C2F36',
  error: '#FF6B5E',
  personal: '#59B3A1',
  public: '#6EA3E0',
  interest: '#B294E0',
  sent: '#2F6F62',
  accent: '#F5C518',
  onAccent: '#141A2B',
  wallpaper: '#15171B',
};

export type ThemePreference = 'system' | 'light' | 'dark';

type ThemeValue = {
  colors: Palette;
  /** Font for large titles. */
  titleFont: string;
  spacing: typeof spacing;
  scheme: 'light' | 'dark';
  preference: ThemePreference;
  setPreference: (next: ThemePreference) => void;
};

const STORAGE_KEY = '@theme_preference';

const ThemeContext = createContext<ThemeValue>({
  colors: light,
  titleFont: headingFont.bold,
  spacing,
  scheme: 'light',
  preference: 'system',
  setPreference: () => {},
});

/** Wraps the whole app. Remembers the person's light/dark choice on the phone. */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const systemScheme = useColorScheme();
  const [preference, setPreferenceState] = useState<ThemePreference>('system');

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((stored) => {
        if (stored === 'light' || stored === 'dark' || stored === 'system') {
          setPreferenceState(stored);
        }
      })
      .catch(() => {});
  }, []);

  function setPreference(next: ThemePreference) {
    setPreferenceState(next);
    AsyncStorage.setItem(STORAGE_KEY, next).catch(() => {});
  }

  const scheme: 'light' | 'dark' =
    preference === 'system' ? (systemScheme === 'dark' ? 'dark' : 'light') : preference;

  return (
    <ThemeContext.Provider
      value={{
        colors: scheme === 'dark' ? dark : light,
        titleFont: headingFont.bold,
        spacing,
        scheme,
        preference,
        setPreference,
      }}>
      {children}
    </ThemeContext.Provider>
  );
}

/** The current palette, following the person's choice (or their phone's system setting). */
export function useTheme(): ThemeValue {
  return useContext(ThemeContext);
}

/** The icon's yellow: unseen story rings in Personal. */
export const socialYellow = '#F5C518';

const personalLight = {
  background: '#FFFFFF',
  surface: '#F2F4F9',
  ink: '#141A2B',
  muted: '#565E72',
  border: '#E3E7F0',
  personal: '#1F4FBF',
  sent: '#1F4FBF',
  wallpaper: '#FFF9E6',
};

const personalDark: typeof personalLight = {
  background: '#10141F',
  surface: '#1F2638',
  ink: '#F3F4F8',
  muted: '#AFB7C9',
  border: '#313A54',
  personal: '#8DB0FF',
  sent: '#3561D6',
  wallpaper: '#10141F',
};

/** Personal colours for things drawn outside it, such as the tab bar. */
export function personalColors(scheme: 'light' | 'dark') {
  return scheme === 'dark' ? personalDark : personalLight;
}

/** The Personal space's colours and title font, applied to everything inside it. */
export function PersonalTheme({ children }: { children: ReactNode }) {
  const theme = useTheme();
  const own = theme.scheme === 'dark' ? personalDark : personalLight;
  return (
    <ThemeContext.Provider
      value={{ ...theme, titleFont: 'Poppins_700Bold', colors: { ...theme.colors, ...own } }}>
      {children}
    </ThemeContext.Provider>
  );
}

// Kept for any screen not yet migrated onto useTheme(); always light-mode,
// so nothing already built breaks.
export const colors = light;