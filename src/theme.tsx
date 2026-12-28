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
};

export type ThemePreference = 'system' | 'light' | 'dark';

type ThemeValue = {
  colors: Palette;
  spacing: typeof spacing;
  scheme: 'light' | 'dark';
  preference: ThemePreference;
  setPreference: (next: ThemePreference) => void;
};

const STORAGE_KEY = '@theme_preference';

const ThemeContext = createContext<ThemeValue>({
  colors: light,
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

/** Colours from the app icon, applied only to what is wrapped in this. */
export function PersonalTheme({ children }: { children: ReactNode }) {
  const theme = useTheme();
  const own =
    theme.scheme === 'dark'
      ? { background: '#18212B', surface: '#232E3A', ink: '#FFFFFF', muted: '#8A97A5', border: '#2A3541', personal: '#4A8CF7' }
      : { background: '#FFFFFF', surface: '#F1F3F6', ink: '#111827', muted: '#707684', border: '#E7E9EE', personal: '#1F4EBD' };
  return (
    <ThemeContext.Provider value={{ ...theme, colors: { ...theme.colors, ...own } }}>
      {children}
    </ThemeContext.Provider>
  );
}

// Kept for any screen not yet migrated onto useTheme(); always light-mode,
// so nothing already built breaks.
export const colors = light;