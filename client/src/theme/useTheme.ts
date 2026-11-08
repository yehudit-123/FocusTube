/**
 * FocusTube - the current theme preference and the theme actually shown, kept in sync
 * across every component that uses it (and other tabs, and OS changes for "system").
 */

import { useSyncExternalStore } from 'react';
import { getThemeState, setThemePreference, subscribeToTheme, ThemeState } from './theme';

export function useTheme(): ThemeState & { setPreference: typeof setThemePreference } {
  const state = useSyncExternalStore(subscribeToTheme, getThemeState);
  return { ...state, setPreference: setThemePreference };
}
