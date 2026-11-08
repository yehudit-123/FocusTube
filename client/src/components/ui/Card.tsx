/**
 * FocusTube UI - card surfaces, titled sections with counts, and label/value rows
 * (the reference's details panel).
 */

import React from 'react';
import { cn } from './utils';

const PADDING = { none: '', compact: 'p-4', default: 'p-6' };

interface CardProps extends React.HTMLAttributes<HTMLElement> {
  as?: 'div' | 'section' | 'article' | 'li' | 'aside';
  padding?: keyof typeof PADDING;
}

export const Card: React.FC<CardProps> = ({ as: Tag = 'div', padding = 'default', className, children, ...rest }) => (
  <Tag className={cn('bg-surface border border-border rounded-card shadow-card', PADDING[padding], className)} {...rest}>
    {children}
  </Tag>
);

interface SectionProps {
  title: string;
  count?: number;
  actions?: React.ReactNode;
  headingLevel?: 2 | 3 | 4;
  className?: string;
  children: React.ReactNode;
}

// A titled part of a card, e.g. "אירועי עצירה (3)". Sections after the first get a divider.
export const Section: React.FC<SectionProps> = ({ title, count, actions, headingLevel = 3, className, children }) => {
  const Heading = `h${headingLevel}` as 'h2' | 'h3' | 'h4';
  return (
    <section className={cn('space-y-3 border-t border-border pt-5 first:border-t-0 first:pt-0', className)}>
      <div className="flex items-center gap-3">
        <Heading className="flex-1 text-heading text-ink">
          {title}
          {count !== undefined && <span className="ms-1.5 text-small font-medium text-ink-muted tabular-nums">({count})</span>}
        </Heading>
        {actions}
      </div>
      {children}
    </section>
  );
};

export const MetaList: React.FC<{ items: Array<{ label: string; value: React.ReactNode }>; className?: string }> = ({ items, className }) => (
  <dl className={cn('grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-small', className)}>
    {items.map(({ label, value }) => (
      <React.Fragment key={label}>
        <dt className="text-ink-muted">{label}</dt>
        <dd className="text-ink min-w-0">{value}</dd>
      </React.Fragment>
    ))}
  </dl>
);
