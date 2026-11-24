/**
 * FocusTube - page navigation: "הקודם", page numbers, "הבא".
 * Wide screens show the current page with its neighbours; phones show the current page only.
 */

import React from 'react';
import { pageSlots, PageSlot } from '../utils/pagination';

interface PaginationProps {
  page: number;
  totalPages: number;
  onPageChange: (page: number) => void;
}

const NAV_BUTTON =
  'h-9 px-3 rounded-xl text-sm font-medium text-slate-300 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:hover:text-slate-300';

export const Pagination: React.FC<PaginationProps> = ({ page, totalPages, onPageChange }) => {
  if (totalPages <= 1) return null;

  const renderSlots = (slots: PageSlot[], className: string) => (
    <ol className={className}>
      {slots.map((slot, idx) =>
        slot === 'gap' ? (
          <li key={`gap-${idx}`} aria-hidden="true" className="px-1 text-slate-500 select-none">
            …
          </li>
        ) : (
          <li key={slot}>
            <button
              type="button"
              onClick={() => onPageChange(slot)}
              aria-label={`עמוד ${slot}`}
              aria-current={slot === page ? 'page' : undefined}
              className={`min-w-9 h-9 px-2.5 rounded-xl text-sm font-medium transition-all cursor-pointer ${
                slot === page
                  ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/30'
                  : 'bg-slate-900 text-slate-400 hover:text-white hover:bg-slate-800 border border-slate-800'
              }`}
            >
              {slot}
            </button>
          </li>
        )
      )}
    </ol>
  );

  return (
    <nav aria-label="ניווט בין עמודים" className="flex items-center justify-center gap-1.5 sm:gap-2">
      <button type="button" onClick={() => onPageChange(page - 1)} disabled={page <= 1} className={NAV_BUTTON}>
        הקודם
      </button>
      {renderSlots(pageSlots(page, totalPages, 1), 'hidden sm:flex items-center gap-1.5')}
      {renderSlots(pageSlots(page, totalPages, 0), 'flex sm:hidden items-center gap-1.5')}
      <button type="button" onClick={() => onPageChange(page + 1)} disabled={page >= totalPages} className={NAV_BUTTON}>
        הבא
      </button>
    </nav>
  );
};
