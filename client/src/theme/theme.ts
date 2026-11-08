/**
 * FocusTube - light / dark / system theme.
 *
 * The preference is stored in localStorage; the resolved theme is applied as
 * <html data-theme>, color-scheme and <meta name="theme-color">. The inline script in
 * index.html does the same before React loads (no flash), so the key, the values and
 * the canvas colors there must match this file and index.css.
 */

export type ThemePreference = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'FocusTube_theme';
const PREFERENCES: ThemePreference[] = ['light', 'dark', 'system'];
const SYSTEM_DARK_QUERY = '(prefers-color-scheme: dark)';

export function readThemePreference(): ThemePreference {
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    if (PREFERENCES.includes(stored as ThemePreference)) return stored as ThemePreference;
  } catch {
    // Blocked storage (private window, settings): fall back to the system theme.
  }
  return 'system';
}

function writeThemePreference(preference: ThemePreference): void {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, preference);
  } catch {
    // Not stored; the choice still applies until the page is reloaded.
  }
}

function systemPrefersDark(): boolean {
  try {
    return window.matchMedia(SYSTEM_DARK_QUERY).matches;
  } catch {
    return false;
  }
}

export const resolveTheme = (preference: ThemePreference): ResolvedTheme =>
  preference === 'system' ? (systemPrefersDark() ? 'dark' : 'light') : preference;

export function applyTheme(theme: ResolvedTheme): void {
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.style.colorScheme = theme;
  // The browser UI color follows the page canvas of the theme now applied.
  const canvas = getComputedStyle(root).getPropertyValue('--ft-canvas').trim();
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta && canvas) meta.setAttribute('content', canvas);
}

// A tiny store, so every useTheme() user (sidebar, login card, ...) stays in sync.
export interface ThemeState {
  preference: ThemePreference;
  resolved: ResolvedTheme;
}

let state: ThemeState = (() => {
  const preference = readThemePreference();
  return { preference, resolved: resolveTheme(preference) };
})();
const listeners = new Set<() => void>();

function update(preference: ThemePreference): void {
  const resolved = resolveTheme(preference);
  if (preference === state.preference && resolved === state.resolved) return;
  state = { preference, resolved };
  applyTheme(resolved);
  listeners.forEach((listener) => listener());
}

export function setThemePreference(preference: ThemePreference): void {
  writeThemePreference(preference);
  update(preference);
}

export const getThemeState = (): ThemeState => state;

let stopWatching: (() => void) | null = null;

// While someone listens: follow OS changes (for "system") and choices made in other tabs.
function startWatching(): () => void {
  const onSystemChange = () => {
    if (state.preference === 'system') update('system');
  };
  const onStorage = (e: StorageEvent) => {
    if (e.key === THEME_STORAGE_KEY) update(readThemePreference());
  };
  let media: MediaQueryList | null = null;
  try {
    media = window.matchMedia(SYSTEM_DARK_QUERY);
    media.addEventListener('change', onSystemChange);
  } catch {
    media = null;
  }
  window.addEventListener('storage', onStorage);
  return () => {
    media?.removeEventListener('change', onSystemChange);
    window.removeEventListener('storage', onStorage);
  };
}

export function subscribeToTheme(listener: () => void): () => void {
  listeners.add(listener);
  if (!stopWatching) stopWatching = startWatching();
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && stopWatching) {
      stopWatching();
      stopWatching = null;
    }
  };
}
