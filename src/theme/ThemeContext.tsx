import * as SystemUI from 'expo-system-ui';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useColorScheme } from 'react-native';

import { loadThemePreference, saveThemePreference } from '../storage/storage';
import {
  THEMES,
  resolveTheme,
  type ThemeColors,
  type ThemeMode,
  type ThemePreference,
} from './tokens';

export interface ThemeContextValue {
  theme: ThemeColors;
  mode: ThemeMode;
  preference: ThemePreference;
  setPreference: (next: ThemePreference) => Promise<boolean>;
  loaded: boolean;
}

export const ThemeContext = createContext<ThemeContextValue | null>(null);

/** Provides resolved semantic theme tokens and live system/user appearance switching. */
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = useColorScheme();
  const [preference, setPreferenceState] = useState<ThemePreference>('system');
  const preferenceRef = useRef<ThemePreference>('system');
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    void loadThemePreference().then((saved) => {
      if (!active) return;
      preferenceRef.current = saved;
      setPreferenceState(saved);
      setLoaded(true);
    });
    return () => {
      active = false;
    };
  }, []);

  const mode = resolveTheme(preference, systemScheme);
  const theme = THEMES[mode];

  // Keep the native root background color in sync to avoid flashes on transitions.
  useEffect(() => {
    if (!loaded) return;
    void SystemUI.setBackgroundColorAsync(theme.bg).catch(() => {});
  }, [loaded, theme.bg]);

  const setPreference = useCallback(async (next: ThemePreference): Promise<boolean> => {
    const prev = preferenceRef.current;
    preferenceRef.current = next;
    setPreferenceState(next);
    const ok = await saveThemePreference(next);
    if (!ok) {
      preferenceRef.current = prev;
      setPreferenceState(prev);
    }
    return ok;
  }, []);

  const value = useMemo<ThemeContextValue>(
    () => ({
      theme,
      mode,
      preference,
      setPreference,
      loaded,
    }),
    [theme, mode, preference, setPreference, loaded]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

/** Read the resolved theme tokens, resolved mode, and appearance preference. */
export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme must be used inside a ThemeProvider');
  }
  return ctx;
}
