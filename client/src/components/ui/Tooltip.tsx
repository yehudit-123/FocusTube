/**
 * FocusTube UI - tooltip shown on hover AND keyboard focus (replaces title=, which the
 * keyboard never shows). Esc hides it. `side` is logical: in RTL "end" is the left.
 */

import React, { cloneElement, isValidElement, useId, useState } from 'react';
import { cn } from './utils';

type Side = 'start' | 'end' | 'top' | 'bottom';

const SIDE_CLASSES: Record<Side, string> = {
  start: 'end-full me-2 top-1/2 -translate-y-1/2',
  end: 'start-full ms-2 top-1/2 -translate-y-1/2',
  top: 'bottom-full mb-2 left-1/2 -translate-x-1/2',
  bottom: 'top-full mt-2 left-1/2 -translate-x-1/2',
};

interface TooltipProps {
  label: string;
  side?: Side;
  // false when the trigger already has the same text as its accessible name (IconButton).
  describe?: boolean;
  children: React.ReactElement<{ 'aria-describedby'?: string }>;
}

export const Tooltip: React.FC<TooltipProps> = ({ label, side = 'top', describe = true, children }) => {
  const id = useId();
  const [open, setOpen] = useState(false);
  const trigger = describe && isValidElement(children)
    ? cloneElement(children, { 'aria-describedby': id })
    : children;

  return (
    <span
      className="relative inline-flex"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
      onKeyDown={(e) => { if (e.key === 'Escape') setOpen(false); }}
    >
      {trigger}
      <span
        id={id}
        role="tooltip"
        aria-hidden={!describe || undefined}
        className={cn(
          'pointer-events-none absolute z-50 whitespace-nowrap rounded-field bg-ink px-2.5 py-1 text-caption text-surface shadow-raised',
          SIDE_CLASSES[side],
          open ? 'opacity-100' : 'opacity-0'
        )}
      >
        {label}
      </span>
    </span>
  );
};
