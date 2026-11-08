/**
 * FocusTube - concentration score levels, for presentation code only (colors, chart
 * threshold line, labels). The Watch screen's pause condition keeps its own literal;
 * changing the threshold means changing it there too, in a separate change.
 */

// The low-concentration threshold the Watch screen pauses at.
export const CONCENTRATION_THRESHOLD = 0.6;

// From here on a score counts as high (the Watch screen's band, used everywhere).
export const CONCENTRATION_HIGH = 0.7;

export type ScoreLevel = 'high' | 'mid' | 'low' | 'none';

export const scoreLevel = (score: number | null | undefined): ScoreLevel =>
  score == null || Number.isNaN(score)
    ? 'none'
    : score >= CONCENTRATION_HIGH
    ? 'high'
    : score >= CONCENTRATION_THRESHOLD
    ? 'mid'
    : 'low';

export const SCORE_LEVEL_LABEL: Record<ScoreLevel, string> = {
  high: 'ריכוז גבוה',
  mid: 'ריכוז בינוני',
  low: 'ריכוז נמוך',
  none: 'אין נתונים',
};
