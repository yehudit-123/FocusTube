/**
 * FocusTube UI - keeps keyboard focus inside a container while it is active (modals,
 * the mobile navigation drawer), and returns focus to where it was when it closes.
 */

import { useEffect, useRef } from 'react';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

interface FocusTrapOptions {
  onEscape?: () => void; // omitted: Esc does nothing (e.g. the question modal)
  initialFocus?: () => HTMLElement | null | undefined;
}

export function useFocusTrap(
  active: boolean,
  containerRef: React.RefObject<HTMLElement | null>,
  { onEscape, initialFocus }: FocusTrapOptions = {}
): void {
  // Latest callbacks without re-running the effect (it must run once per opening).
  const onEscapeRef = useRef(onEscape);
  const initialFocusRef = useRef(initialFocus);
  onEscapeRef.current = onEscape;
  initialFocusRef.current = initialFocus;

  useEffect(() => {
    if (!active) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const container = containerRef.current;
    const first = initialFocusRef.current?.() ?? container?.querySelector<HTMLElement>(FOCUSABLE) ?? container;
    first?.focus();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && onEscapeRef.current) {
        e.stopPropagation();
        onEscapeRef.current();
        return;
      }
      if (e.key !== 'Tab' || !container) return;
      const focusables = Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE));
      if (focusables.length === 0) {
        e.preventDefault();
        return;
      }
      const firstEl = focusables[0];
      const lastEl = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === firstEl) {
        e.preventDefault();
        lastEl.focus();
      } else if (!e.shiftKey && document.activeElement === lastEl) {
        e.preventDefault();
        firstEl.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      if (previouslyFocused && document.contains(previouslyFocused)) previouslyFocused.focus();
    };
  }, [active, containerRef]);
}

export const FOCUSABLE_SELECTOR = FOCUSABLE;
