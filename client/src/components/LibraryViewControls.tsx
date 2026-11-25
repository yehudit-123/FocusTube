/**
 * FocusTube - view switcher (large grid / small grid / rows) and sort select for a video list.
 * Without `sort` and `onSortChange` only the view switcher is shown.
 */

import React from 'react';
import { Grid2x2, Grid3x3, List } from 'lucide-react';
import { LIBRARY_SORTS, LibraryLayout, LibrarySort } from '../utils/librarySort';

const LAYOUT_BUTTONS: { value: LibraryLayout; label: string; Icon: React.ComponentType<{ className?: string }> }[] = [
  { value: 'large', label: 'תצוגה גדולה', Icon: Grid2x2 },
  { value: 'small', label: 'תצוגה קטנה', Icon: Grid3x3 },
  { value: 'rows', label: 'שורות', Icon: List },
];

interface LibraryViewControlsProps {
  layout: LibraryLayout;
  onLayoutChange: (layout: LibraryLayout) => void;
  sort?: LibrarySort;
  onSortChange?: (sort: LibrarySort) => void;
}

export const LibraryViewControls: React.FC<LibraryViewControlsProps> = ({
  layout,
  onLayoutChange,
  sort,
  onSortChange,
}) => (
  <div className="flex items-center gap-2 shrink-0">
    {sort && onSortChange && (<select
      value={sort}
      onChange={(e) => onSortChange(e.target.value as LibrarySort)}
      aria-label="מיון הסרטונים"
      title="מיון הסרטונים"
      className="h-9 px-3 bg-slate-900 border border-slate-800 rounded-xl text-sm text-slate-200 focus:outline-none focus:border-indigo-500 transition-colors cursor-pointer"
    >
      {LIBRARY_SORTS.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>)}

    {/* Joined buttons in one pill; the selected one only gets a different background. */}
    <div role="group" aria-label="תצוגת הסרטונים" className="inline-flex h-9 rounded-full border border-slate-700 bg-slate-900 overflow-hidden">
      {LAYOUT_BUTTONS.map(({ value, label, Icon }, idx) => {
        const selected = layout === value;
        return (
          <button
            key={value}
            type="button"
            onClick={() => onLayoutChange(value)}
            aria-label={label}
            aria-pressed={selected}
            title={label}
            className={`px-3 flex items-center justify-center transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-400 ${
              idx > 0 ? 'border-s border-slate-700' : ''
            } ${selected ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white hover:bg-slate-800'}`}
          >
            <Icon className="w-4 h-4" />
          </button>
        );
      })}
    </div>
  </div>
);
