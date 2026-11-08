/**
 * FocusTube UI - concentration score display: the number with its level word and icon
 * (never color alone), and the live meter with a visible threshold tick.
 */

import React from 'react';
import type { LucideIcon } from 'lucide-react';
import { Minus, TrendingDown, TrendingUp } from 'lucide-react';
import { CONCENTRATION_THRESHOLD, SCORE_LEVEL_LABEL, ScoreLevel, scoreLevel } from '../../theme/score';
import { cn } from './utils';

const LEVEL_TEXT: Record<ScoreLevel, string> = {
  high: 'text-score-high',
  mid: 'text-score-mid',
  low: 'text-score-low',
  none: 'text-ink-muted',
};

const LEVEL_FILL: Record<ScoreLevel, string> = {
  high: 'bg-score-high',
  mid: 'bg-score-mid',
  low: 'bg-score-low',
  none: 'bg-transparent',
};

const LEVEL_ICON: Record<ScoreLevel, LucideIcon | null> = {
  high: TrendingUp,
  mid: Minus,
  low: TrendingDown,
  none: null,
};

const formatScore = (score: number | null | undefined) =>
  score == null || Number.isNaN(score) ? '—' : score.toFixed(2);

const SIZES = {
  sm: { number: 'text-small font-bold', level: 'text-caption', icon: 'size-3.5' },
  md: { number: 'text-heading', level: 'text-caption', icon: 'size-4' },
  xl: { number: 'text-5xl font-bold leading-none', level: 'text-small font-medium', icon: 'size-5' },
};

interface ScoreValueProps {
  score: number | null | undefined;
  size?: keyof typeof SIZES;
  showLevel?: boolean;
  className?: string;
}

export const ScoreValue: React.FC<ScoreValueProps> = ({ score, size = 'md', showLevel = true, className }) => {
  const level = scoreLevel(score);
  const Icon = LEVEL_ICON[level];
  const s = SIZES[size];
  return (
    <span className={cn('inline-flex items-baseline gap-2', size === 'xl' && 'flex-col items-center gap-1.5', className)}>
      <span className={cn('tabular-nums', s.number, LEVEL_TEXT[level])}>{formatScore(score)}</span>
      {showLevel && (
        <span className={cn('inline-flex items-center gap-1', s.level, LEVEL_TEXT[level])}>
          {Icon && <Icon aria-hidden="true" className={s.icon} />}
          {SCORE_LEVEL_LABEL[level]}
        </span>
      )}
    </span>
  );
};

interface ScoreBarProps {
  score: number | null | undefined;
  threshold?: number;
  label?: string; // accessible name
  className?: string;
}

// The fill grows from the start side (right in RTL), as the Watch meter does today.
export const ScoreBar: React.FC<ScoreBarProps> = ({
  score,
  threshold = CONCENTRATION_THRESHOLD,
  label = 'רמת ריכוז',
  className,
}) => {
  const level = scoreLevel(score);
  const value = score == null || Number.isNaN(score) ? 0 : Math.min(1, Math.max(0, score));
  return (
    <div className={cn('space-y-1.5', className)}>
      <div
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={1}
        aria-valuenow={score == null ? undefined : value}
        aria-valuetext={score == null ? SCORE_LEVEL_LABEL.none : `${formatScore(score)}, ${SCORE_LEVEL_LABEL[level]}`}
        className="relative h-3 rounded-full border border-border bg-surface-muted"
      >
        <div
          className={cn('h-full rounded-full transition-[width] duration-300 motion-reduce:transition-none', LEVEL_FILL[level])}
          style={{ width: `${value * 100}%` }}
        />
        {/* Threshold tick: a dark line through the bar, labelled below. */}
        <div aria-hidden="true" className="absolute -top-1 -bottom-1 w-0.5 bg-ink" style={{ insetInlineStart: `${threshold * 100}%` }} />
      </div>
      <div aria-hidden="true" className="relative h-4 text-caption text-ink-muted tabular-nums">
        <span className="absolute start-0">0.0</span>
        <span className="absolute -translate-x-1/2 rtl:translate-x-1/2 font-bold text-ink" style={{ insetInlineStart: `${threshold * 100}%` }}>
          סף {threshold.toFixed(1)}
        </span>
        <span className="absolute end-0">1.0</span>
      </div>
    </div>
  );
};

interface StatTileProps {
  icon: LucideIcon;
  label: string;
  value: React.ReactNode;
  hint?: string;
}

export const StatTile: React.FC<StatTileProps> = ({ icon: Icon, label, value, hint }) => (
  <div className="rounded-item bg-surface-muted p-3.5">
    <div className="mb-1 flex items-center gap-1.5 text-caption text-ink-muted">
      <Icon aria-hidden="true" className="size-4 text-primary" />
      {label}
    </div>
    <div className="text-heading text-ink tabular-nums">{value}</div>
    {hint && <p className="mt-0.5 text-caption text-ink-muted">{hint}</p>}
  </div>
);
