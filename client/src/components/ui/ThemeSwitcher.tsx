/**
 * FocusTube UI - theme choice: light / dark / system, as a labeled radio group with
 * text on every option. In the collapsed sidebar (compact) it is one labeled button that
 * opens the same group.
 */

import React, { useEffect, useId, useRef, useState } from 'react';
import type { LucideIcon } from 'lucide-react';
import { Monitor, Moon, Sun } from 'lucide-react';
import { ThemePreference } from '../../theme/theme';
import { useTheme } from '../../theme/useTheme';
import { cn, rovingIndex } from './utils';

const OPTIONS: Array<{ id: ThemePreference; label: string; icon: LucideIcon }> = [
  { id: 'light', label: 'בהיר', icon: Sun },
  { id: 'dark', label: 'כהה', icon: Moon },
  { id: 'system', label: 'לפי המערכת', icon: Monitor },
];

const GROUP_LABEL = 'ערכת צבעים';

interface ThemeSwitcherProps {
  onSidebar?: boolean; // colors for the sidebar surface
  compact?: boolean; // collapsed sidebar: one button that opens the group
}

const RadioGroup: React.FC<{ onSidebar: boolean; labelId: string; autoFocus?: boolean }> = ({ onSidebar, labelId, autoFocus = false }) => {
  const { preference, setPreference } = useTheme();
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const checkedIndex = OPTIONS.findIndex((o) => o.id === preference);

  // Focus the checked option once, when the compact popover opens.
  useEffect(() => {
    if (autoFocus) refs.current[checkedIndex]?.focus();
  }, []);

  // Radio semantics: arrows move AND select.
  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const next = rovingIndex(e, checkedIndex, OPTIONS.length);
    if (next === null) return;
    e.preventDefault();
    setPreference(OPTIONS[next].id);
    refs.current[next]?.focus();
  };

  return (
    <div role="radiogroup" aria-labelledby={labelId} onKeyDown={handleKeyDown} className="flex gap-1">
      {OPTIONS.map(({ id, label, icon: Icon }, index) => {
        const isChecked = id === preference;
        return (
          <button
            key={id}
            ref={(el) => { refs.current[index] = el; }}
            type="button"
            role="radio"
            aria-checked={isChecked}
            tabIndex={isChecked ? 0 : -1}
            onClick={() => setPreference(id)}
            className={cn(
              'flex flex-1 flex-col items-center gap-1 rounded-item px-2 py-1.5 text-caption transition-colors cursor-pointer',
              onSidebar
                ? isChecked
                  ? 'bg-sidebar-active font-bold text-sidebar-active-ink focus-visible:outline-sidebar-focus'
                  : 'text-sidebar-ink hover:bg-sidebar-hover focus-visible:outline-sidebar-focus'
                : isChecked
                ? 'bg-primary-tint font-bold text-primary ring-2 ring-primary'
                : 'text-ink-secondary hover:bg-surface-muted hover:text-ink'
            )}
          >
            <Icon aria-hidden="true" className="size-4" />
            {label}
          </button>
        );
      })}
    </div>
  );
};

export const ThemeSwitcher: React.FC<ThemeSwitcherProps> = ({ onSidebar = false, compact = false }) => {
  const labelId = useId();
  const { preference } = useTheme();
  const [isOpen, setIsOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const current = OPTIONS.find((o) => o.id === preference) ?? OPTIONS[2];

  useEffect(() => {
    if (!isOpen) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) setIsOpen(false);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [isOpen]);

  const labelClass = cn('text-caption font-medium', onSidebar ? 'text-sidebar-ink' : 'text-ink-muted');

  if (!compact) {
    return (
      <div className="space-y-1.5">
        <p id={labelId} className={labelClass}>{GROUP_LABEL}</p>
        <RadioGroup onSidebar={onSidebar} labelId={labelId} />
      </div>
    );
  }

  const CurrentIcon = current.icon;
  return (
    <div
      ref={wrapperRef}
      className="relative"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && isOpen) {
          setIsOpen(false);
          buttonRef.current?.focus();
        }
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={isOpen}
        aria-label={`${GROUP_LABEL}: ${current.label}`}
        onClick={() => setIsOpen((open) => !open)}
        className={cn(
          'flex size-11 items-center justify-center rounded-item transition-colors cursor-pointer',
          onSidebar
            ? 'text-sidebar-ink hover:bg-sidebar-hover focus-visible:outline-sidebar-focus'
            : 'text-ink-secondary hover:bg-surface-muted'
        )}
      >
        <CurrentIcon aria-hidden="true" className="size-5" />
      </button>
      {isOpen && (
        // Opens toward the page (the end side), like the sidebar tooltips.
        <div className="absolute bottom-0 start-full z-50 ms-2 w-64 space-y-1.5 rounded-item border border-border bg-surface p-3 shadow-raised">
          <p id={labelId} className="text-caption font-medium text-ink-muted">{GROUP_LABEL}</p>
          <RadioGroup onSidebar={false} labelId={labelId} autoFocus />
        </div>
      )}
    </div>
  );
};
