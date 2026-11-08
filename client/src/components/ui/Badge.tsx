/**
 * FocusTube UI - status badges. Every badge has a word (and usually an icon): color is
 * never the only signal. Orange (accent) is for attention only.
 */

import React from 'react';
import type { LucideIcon } from 'lucide-react';
import { AlertTriangle, CheckCircle, EyeOff, Loader2, Trash2 } from 'lucide-react';
import { Video } from '../../types';
import { VisuallyHidden } from './States';
import { cn } from './utils';

export type BadgeTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral' | 'accent';

const SOFT: Record<BadgeTone, string> = {
  success: 'bg-success-tint text-success',
  warning: 'bg-warning-tint text-warning',
  danger: 'bg-danger-tint text-danger',
  info: 'bg-primary-tint text-primary',
  neutral: 'bg-surface-muted text-ink-secondary',
  accent: 'bg-accent-tint text-accent-ink',
};

const OUTLINE: Record<BadgeTone, string> = {
  success: 'border border-success text-success',
  warning: 'border border-warning text-warning',
  danger: 'border border-danger text-danger',
  info: 'border border-primary text-primary',
  neutral: 'border border-border-strong text-ink-secondary',
  accent: 'border border-accent text-accent-ink',
};

interface BadgeProps {
  tone: BadgeTone;
  icon?: LucideIcon;
  iconClassName?: string;
  variant?: 'soft' | 'outline';
  className?: string;
  children: React.ReactNode;
}

export const Badge: React.FC<BadgeProps> = ({ tone, icon: Icon, iconClassName, variant = 'soft', className, children }) => (
  <span
    className={cn(
      'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-caption whitespace-nowrap',
      variant === 'soft' ? SOFT[tone] : cn('bg-surface', OUTLINE[tone]),
      className
    )}
  >
    {Icon && <Icon aria-hidden="true" className={cn('size-3.5', iconClassName)} />}
    {children}
  </span>
);

// A number that needs attention (e.g. join requests). The label is what screen readers hear.
export const CountBadge: React.FC<{ count: number; label: string; onSidebar?: boolean; className?: string }> = ({
  count,
  label,
  onSidebar = false,
  className,
}) => (
  <span
    className={cn(
      'inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-accent px-1.5 text-caption text-on-accent tabular-nums',
      // Orange on the blue sidebar is only 1.9:1, so the badge gets a ring that separates it.
      onSidebar && 'ring-2 ring-sidebar-ink',
      className
    )}
  >
    <span aria-hidden="true">{count}</span>
    <VisuallyHidden>{label}</VisuallyHidden>
  </span>
);

export type VideoBadgeStatus = Video['status'] | 'removed';

const VIDEO_STATUS: Record<VideoBadgeStatus, { tone: BadgeTone; icon: LucideIcon; label: string; variant?: 'outline' }> = {
  ready: { tone: 'success', icon: CheckCircle, label: 'מוכן עם שאלות' },
  processing: { tone: 'info', icon: Loader2, label: 'מעבד שאלות...' },
  questions_failed: { tone: 'danger', icon: AlertTriangle, label: 'פגום' },
  deleted: { tone: 'neutral', icon: Trash2, label: 'סרטון שנמחק' },
  removed: { tone: 'neutral', icon: EyeOff, label: 'הוסר מהכיתה', variant: 'outline' },
};

export const VideoStatusBadge: React.FC<{ status: VideoBadgeStatus; className?: string }> = ({ status, className }) => {
  const { tone, icon, label, variant } = VIDEO_STATUS[status];
  return (
    <Badge
      tone={tone}
      icon={icon}
      iconClassName={status === 'processing' ? 'motion-safe:animate-spin' : undefined}
      variant={variant}
      className={className}
    >
      {label}
    </Badge>
  );
};
