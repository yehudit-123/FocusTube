/**
 * FocusTube - a small UI choice remembered in this browser (for example the library view).
 * Storage may be unavailable (private mode, blocked site data): every access is guarded,
 * and an unknown stored value falls back to the default.
 */

import { useState } from 'react';

export function useStoredOption<T extends string>(
  key: string,
  allowed: readonly T[],
  fallback: T,
): [T, (value: T) => void] {
  const [value, setValue] = useState<T>(() => {
    try {
      const stored = localStorage.getItem(key);
      return stored !== null && (allowed as readonly string[]).includes(stored) ? (stored as T) : fallback;
    } catch {
      return fallback;
    }
  });

  const update = (next: T) => {
    setValue(next);
    try {
      localStorage.setItem(key, next);
    } catch {
      // Not saved: the choice still applies for this visit.
    }
  };

  return [value, update];
}
