/**
 * FocusTube - "who added this video" line for admins (main library).
 * Shown only when the server sent the admin fields; nothing renders otherwise.
 */

import React, { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { ContentItem } from '../types';

// Mongo datetimes come back without a time zone: treat them as UTC.
const parseServerDate = (value: string): Date => {
  const hasZone = /([zZ]|[+-]\d{2}:?\d{2})$/.test(value);
  return new Date(hasZone ? value : `${value}Z`);
};

// dd.mm.yyyy hh:mm in Israel time.
const formatIsraelDateTime = (value: string): string | null => {
  const date = parseServerDate(value);
  if (Number.isNaN(date.getTime())) return null;
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jerusalem',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? '';
  return `${get('day')}.${get('month')}.${get('year')} ${get('hour')}:${get('minute')}`;
};

export const AddedByDetails: React.FC<{ contentItem: ContentItem }> = ({ contentItem }) => {
  const [isOpen, setIsOpen] = useState(false);

  // Admin-ness comes from the response itself, not from client configuration.
  if (!('added_at' in contentItem)) return null;

  const when = contentItem.added_at ? formatIsraelDateTime(contentItem.added_at) : null;
  const detailsId = `added-by-${contentItem.video_id}`;

  return (
    <div className="pt-1.5">
      <div className="flex justify-center">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setIsOpen((open) => !open);
          }}
          aria-label="פרטי הוספה"
          aria-expanded={isOpen}
          aria-controls={detailsId}
          title="פרטי הוספה"
          className="p-0.5 rounded-md text-slate-400 opacity-50 hover:opacity-90 focus-visible:opacity-90 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-indigo-500 transition-opacity cursor-pointer"
        >
          <ChevronDown className={`w-4 h-4 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
        </button>
      </div>
      {isOpen && (
        <p id={detailsId} className="text-[11px] text-slate-400 text-center mt-0.5">
          <span>נוסף על ידי: </span>
          {contentItem.added_by_deleted ? (
            <span>חשבון שנמחק</span>
          ) : contentItem.added_by_email ? (
            <bdi dir="ltr">{contentItem.added_by_email}</bdi>
          ) : (
            <span>לא ידוע</span>
          )}
          {when && (
            <>
              <span> · </span>
              <bdi dir="ltr">{when}</bdi>
            </>
          )}
        </p>
      )}
    </div>
  );
};
