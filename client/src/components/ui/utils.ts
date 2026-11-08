/**
 * FocusTube UI - small shared helpers for the primitives.
 */

import type React from 'react';

// Joins class names, skipping falsy ones (no clsx dependency).
export const cn = (...classes: Array<string | false | null | undefined>) =>
  classes.filter(Boolean).join(' ');

/**
 * Index to move to for an arrow/Home/End key in a horizontal or vertical group, or null
 * for any other key. Horizontal arrows follow the reading direction: in RTL, ArrowLeft
 * moves to the next item (what the eye sees), ArrowRight to the previous one.
 */
export function rovingIndex(
  e: React.KeyboardEvent<HTMLElement>,
  index: number,
  count: number,
  orientation: 'horizontal' | 'vertical' = 'horizontal'
): number | null {
  const isRtl = getComputedStyle(e.currentTarget).direction === 'rtl';
  const next = orientation === 'vertical' ? 'ArrowDown' : isRtl ? 'ArrowLeft' : 'ArrowRight';
  const prev = orientation === 'vertical' ? 'ArrowUp' : isRtl ? 'ArrowRight' : 'ArrowLeft';
  switch (e.key) {
    case next:
      return (index + 1) % count;
    case prev:
      return (index - 1 + count) % count;
    case 'Home':
      return 0;
    case 'End':
      return count - 1;
    default:
      return null;
  }
}
