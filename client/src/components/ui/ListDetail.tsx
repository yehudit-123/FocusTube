/**
 * FocusTube UI - list + details (History, Classes): the list on the start side, the
 * details on the end side; stacked on small screens. The selected item gets a primary
 * border and a notch toward the details panel, as in the reference.
 */

import React from 'react';
import { DirIcon } from './DirIcon';
import { cn } from './utils';

interface ListDetailLayoutProps {
  list: React.ReactNode;
  detail: React.ReactNode;
  listLabel: string;
  detailLabel: string;
}

export const ListDetailLayout: React.FC<ListDetailLayoutProps> = ({ list, detail, listLabel, detailLabel }) => (
  <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
    <section aria-label={listLabel} className="min-w-0 lg:col-span-1">
      {list}
    </section>
    <section aria-label={detailLabel} className="min-w-0 lg:col-span-2">
      {detail}
    </section>
  </div>
);

interface SelectableListItemProps {
  title: string;
  meta?: React.ReactNode;
  badges?: React.ReactNode;
  selected: boolean;
  onSelect: () => void;
  trailing?: React.ReactNode;
}

export const SelectableListItem: React.FC<SelectableListItemProps> = ({ title, meta, badges, selected, onSelect, trailing }) => (
  <button
    type="button"
    onClick={onSelect}
    aria-current={selected || undefined}
    className={cn(
      'relative flex w-full items-start gap-3 rounded-item bg-surface p-4 text-start shadow-card transition-colors cursor-pointer',
      selected
        ? // Notch: a small triangle on the end edge, pointing at the details panel.
          'border-2 border-primary bg-primary-tint lg:after:absolute lg:after:top-1/2 lg:after:-end-2.5 lg:after:h-4 lg:after:w-2 lg:after:-translate-y-1/2 lg:after:bg-primary lg:after:[clip-path:polygon(0_0,100%_50%,0_100%)] rtl:lg:after:[clip-path:polygon(100%_0,0_50%,100%_100%)]'
        : 'border border-border hover:border-border-strong'
    )}
  >
    <div className="flex-1 min-w-0 space-y-1.5">
      <p className={cn('text-small text-ink line-clamp-2', selected ? 'font-bold' : 'font-medium')}>{title}</p>
      {meta && <div className="text-caption text-ink-muted">{meta}</div>}
      {badges && <div className="flex flex-wrap gap-1.5">{badges}</div>}
    </div>
    {trailing ?? <DirIcon name="forward" className={cn('mt-0.5 size-4 shrink-0', selected ? 'text-primary' : 'text-ink-muted')} />}
  </button>
);
