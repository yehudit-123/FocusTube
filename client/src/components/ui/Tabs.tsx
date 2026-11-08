/**
 * FocusTube UI - underlined text tabs (WAI-ARIA tabs pattern). Arrow keys move focus in
 * the reading direction, Home/End jump; Enter/Space selects (manual activation, so
 * arrowing through tabs never fires onChange by itself).
 */

import React, { useRef } from 'react';
import type { LucideIcon } from 'lucide-react';
import { CountBadge } from './Badge';
import { cn, rovingIndex } from './utils';

export interface TabItem<T extends string> {
  id: T;
  label: string;
  icon?: LucideIcon;
  badge?: number;
  badgeLabel?: string; // what screen readers hear for the badge, e.g. "3 בקשות הצטרפות"
}

const tabId = (idPrefix: string, id: string) => `${idPrefix}-tab-${id}`;
const panelId = (idPrefix: string, id: string) => `${idPrefix}-panel-${id}`;

interface TabsProps<T extends string> {
  tabs: TabItem<T>[];
  activeId: T;
  onChange: (id: T) => void;
  ariaLabel: string;
  idPrefix: string;
  endSlot?: React.ReactNode; // view controls on the other side, as in the reference
}

export function Tabs<T extends string>({ tabs, activeId, onChange, ariaLabel, idPrefix, endSlot }: TabsProps<T>) {
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const current = tabRefs.current.findIndex((el) => el === document.activeElement);
    if (current < 0) return;
    const next = rovingIndex(e, current, tabs.length);
    if (next === null) return;
    e.preventDefault();
    tabRefs.current[next]?.focus();
  };

  return (
    <div className="flex flex-wrap items-end gap-x-4 gap-y-2 border-b border-border">
      <div role="tablist" aria-label={ariaLabel} onKeyDown={handleKeyDown} className="-mb-px flex flex-1 gap-1 overflow-x-auto">
        {tabs.map(({ id, label, icon: Icon, badge, badgeLabel }, index) => {
          const isActive = id === activeId;
          return (
            <button
              key={id}
              ref={(el) => { tabRefs.current[index] = el; }}
              id={tabId(idPrefix, id)}
              type="button"
              role="tab"
              aria-selected={isActive}
              aria-controls={panelId(idPrefix, id)}
              tabIndex={isActive ? 0 : -1}
              onClick={() => onChange(id)}
              className={cn(
                'relative inline-flex items-center gap-2 whitespace-nowrap rounded-t-item px-3 py-3 text-small transition-colors cursor-pointer',
                // Active: bold dark text and a 3px underline (not color alone).
                isActive
                  ? 'font-bold text-ink after:absolute after:inset-x-2 after:bottom-0 after:h-[3px] after:rounded-full after:bg-primary'
                  : 'font-medium text-ink-secondary hover:text-ink hover:bg-surface-muted'
              )}
            >
              {Icon && <Icon aria-hidden="true" className={cn('size-4', isActive && 'text-primary')} />}
              {label}
              {!!badge && <CountBadge count={badge} label={badgeLabel ?? String(badge)} />}
            </button>
          );
        })}
      </div>
      {endSlot && <div className="flex items-center gap-2 pb-2">{endSlot}</div>}
    </div>
  );
}

export const TabPanel: React.FC<{ idPrefix: string; id: string; className?: string; children: React.ReactNode }> = ({
  idPrefix,
  id,
  className,
  children,
}) => (
  <div role="tabpanel" id={panelId(idPrefix, id)} aria-labelledby={tabId(idPrefix, id)} tabIndex={0} className={className}>
    {children}
  </div>
);

export interface SegmentOption<T extends string> {
  id: T;
  label: string;
  description?: string;
  icon?: LucideIcon;
}

interface SegmentedControlProps<T extends string> {
  options: SegmentOption<T>[];
  value: T | null;
  onChange: (id: T) => void;
  ariaLabel: string;
}

// Toggle buttons (aria-pressed); the caller decides what pressing the active one means.
export function SegmentedControl<T extends string>({ options, value, onChange, ariaLabel }: SegmentedControlProps<T>) {
  return (
    <div role="group" aria-label={ariaLabel} className="grid grid-cols-1 gap-2 sm:grid-cols-2">
      {options.map(({ id, label, description, icon: Icon }) => {
        const isActive = id === value;
        return (
          <button
            key={id}
            type="button"
            aria-pressed={isActive}
            onClick={() => onChange(id)}
            className={cn(
              'rounded-item border p-3 text-start transition-colors cursor-pointer',
              isActive ? 'border-2 border-primary bg-primary-tint' : 'border-border-strong bg-surface hover:bg-surface-muted'
            )}
          >
            <span className={cn('flex items-center gap-2 text-small', isActive ? 'font-bold text-ink' : 'font-medium text-ink')}>
              {Icon && <Icon aria-hidden="true" className="size-4 text-primary" />}
              {label}
            </span>
            {description && <span className="mt-1 block text-caption text-ink-muted">{description}</span>}
          </button>
        );
      })}
    </div>
  );
}

interface FilterChipsProps {
  options: string[];
  value: string;
  onChange: (value: string) => void;
  ariaLabel: string;
}

// Filters for one list (not tabs: they don't switch panels). The active chip is filled
// and bold, not only a different color.
export const FilterChips: React.FC<FilterChipsProps> = ({ options, value, onChange, ariaLabel }) => (
  <div role="group" aria-label={ariaLabel} className="flex flex-wrap gap-2">
    {options.map((option) => {
      const isActive = option === value;
      return (
        <button
          key={option}
          type="button"
          aria-pressed={isActive}
          onClick={() => onChange(option)}
          className={cn(
            'inline-flex h-9 items-center rounded-full px-4 text-small whitespace-nowrap transition-colors cursor-pointer',
            isActive
              ? 'bg-primary font-bold text-on-primary'
              : 'border border-border-strong bg-surface font-medium text-ink-secondary hover:bg-surface-muted hover:text-ink'
          )}
        >
          {option}
        </button>
      );
    })}
  </div>
);
