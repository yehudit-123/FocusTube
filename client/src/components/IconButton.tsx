/**
 * FocusTube - an icon-only action button for the compact card layouts.
 * The Hebrew label is both the tooltip (title) and the accessible name.
 */

import React from 'react';

const TONES = {
  primary: 'bg-indigo-600 hover:bg-indigo-500 text-white shadow-md shadow-indigo-600/20',
  amber: 'text-amber-300 hover:text-white bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30',
  emerald: 'text-emerald-300 hover:text-white bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/30',
  rose: 'text-rose-300 hover:text-white bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30',
  neutral: 'text-slate-400 hover:text-white bg-slate-800/60 hover:bg-slate-800 border border-slate-700',
} as const;

interface IconButtonProps {
  label: string;
  onClick: (e: React.MouseEvent) => void;
  tone?: keyof typeof TONES;
  disabled?: boolean;
  children: React.ReactNode; // the icon, and optionally a small number (e.g. a countdown)
}

export const IconButton: React.FC<IconButtonProps> = ({ label, onClick, tone = 'neutral', disabled = false, children }) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    aria-label={label}
    title={label}
    className={`inline-flex items-center justify-center gap-1 h-8 min-w-8 px-2 rounded-xl text-xs font-medium tabular-nums transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 ${TONES[tone]}`}
  >
    {children}
  </button>
);
