/**
 * FocusTube UI - loading, empty and message states.
 */

import React from 'react';
import type { LucideIcon } from 'lucide-react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, Loader2 } from 'lucide-react';
import { cn } from './utils';

// Spins only when the user allows motion.
export const Spinner: React.FC<{ className?: string }> = ({ className = 'size-5' }) => (
  <Loader2 aria-hidden="true" className={cn('motion-safe:animate-spin', className)} />
);

export const LoadingState: React.FC<{ label: string; minHeight?: string }> = ({ label, minHeight = 'min-h-60' }) => (
  <div role="status" className={cn('flex flex-col items-center justify-center gap-3 text-small text-ink-muted', minHeight)}>
    <Spinner className="size-8 text-primary" />
    <p>{label}</p>
  </div>
);

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description: string;
  action?: React.ReactNode;
}

export const EmptyState: React.FC<EmptyStateProps> = ({ icon: Icon, title, description, action }) => (
  <div className="flex flex-col items-center gap-4 rounded-card border border-dashed border-border bg-surface px-6 py-12 text-center">
    <div className="flex size-16 items-center justify-center rounded-full bg-primary-tint text-primary">
      <Icon aria-hidden="true" className="size-8" />
    </div>
    <div className="space-y-1">
      <h3 className="text-heading text-ink">{title}</h3>
      <p className="mx-auto max-w-md text-small text-ink-muted">{description}</p>
    </div>
    {action}
  </div>
);

export type AlertTone = 'info' | 'success' | 'warning' | 'danger';

const ALERT_STYLES: Record<AlertTone, { box: string; icon: LucideIcon }> = {
  info: { box: 'bg-primary-tint text-primary', icon: Info },
  success: { box: 'bg-success-tint text-success', icon: CheckCircle2 },
  warning: { box: 'bg-warning-tint text-warning', icon: AlertTriangle },
  danger: { box: 'bg-danger-tint text-danger', icon: AlertCircle },
};

interface AlertProps {
  tone: AlertTone;
  title?: string;
  // assertive: errors that need attention now (role="alert"); polite: results (role="status").
  live?: 'polite' | 'assertive' | 'off';
  className?: string;
  children: React.ReactNode;
}

export const Alert: React.FC<AlertProps> = ({ tone, title, live = tone === 'danger' ? 'assertive' : 'polite', className, children }) => {
  const { box, icon: Icon } = ALERT_STYLES[tone];
  const role = live === 'assertive' ? 'alert' : live === 'polite' ? 'status' : undefined;
  return (
    <div role={role} className={cn('flex items-start gap-3 rounded-item p-3.5 text-small', box, className)}>
      <Icon aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
      <div className="min-w-0 space-y-0.5">
        {title && <p className="font-bold">{title}</p>}
        <div className="text-ink">{children}</div>
      </div>
    </div>
  );
};

export const VisuallyHidden: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <span className="sr-only">{children}</span>
);
