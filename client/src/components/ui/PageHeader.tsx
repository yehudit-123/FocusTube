/**
 * FocusTube UI - the header every screen starts with: icon badge, title, a required
 * helper line for first-time users, and up to two actions. DrillDownHeader is the
 * smaller version for a detail inside a page.
 */

import React from 'react';
import type { LucideIcon } from 'lucide-react';
import { Button } from './Button';
import { DirIcon } from './DirIcon';

interface BackAction {
  label: string;
  onClick: () => void;
}

const BackButton: React.FC<BackAction> = ({ label, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    className="inline-flex items-center gap-1.5 rounded-full px-2 py-1 -ms-2 text-small font-medium text-ink-secondary hover:bg-surface-muted hover:text-ink cursor-pointer"
  >
    <DirIcon name="back" />
    {label}
  </button>
);

interface PageHeaderProps {
  title: string;
  description: string;
  icon?: LucideIcon;
  actions?: React.ReactNode;
  back?: BackAction;
}

export const PageHeader: React.FC<PageHeaderProps> = ({ title, description, icon: Icon, actions, back }) => (
  <header className="space-y-2">
    {back && <BackButton {...back} />}
    <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
      <div className="flex flex-1 items-start gap-4 min-w-0">
        {Icon && (
          <div className="flex size-12 shrink-0 items-center justify-center rounded-full bg-primary-tint text-primary">
            <Icon aria-hidden="true" className="size-6" />
          </div>
        )}
        <div className="min-w-0">
          <h1 className="text-display text-ink break-words">{title}</h1>
          <p className="mt-1 max-w-[70ch] text-body text-ink-muted">{description}</p>
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  </header>
);

interface DrillDownHeaderProps {
  title: string;
  subtitle?: React.ReactNode;
  onBack: () => void;
  backLabel?: string;
  media?: React.ReactNode;
}

export const DrillDownHeader: React.FC<DrillDownHeaderProps> = ({ title, subtitle, onBack, backLabel = 'חזרה', media }) => (
  <div className="flex items-start gap-3">
    {media}
    <div className="flex-1 min-w-0">
      <h3 className="text-title text-ink break-words">{title}</h3>
      {subtitle && <div className="mt-0.5 text-small text-ink-muted">{subtitle}</div>}
    </div>
    <Button variant="secondary" size="sm" onClick={onBack}>
      <span className="inline-flex items-center gap-1.5">
        <DirIcon name="back" />
        {backLabel}
      </span>
    </Button>
  </div>
);
