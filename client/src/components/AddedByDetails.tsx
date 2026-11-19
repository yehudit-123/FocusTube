/**
 * FocusTube - "who added this video" line for admins (main library).
 * Shown only when the server sent the admin fields; nothing renders otherwise.
 */

import React from 'react';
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
  // Admin-ness comes from the response itself, not from client configuration.
  if (!('added_at' in contentItem)) return null;

  const when = contentItem.added_at ? formatIsraelDateTime(contentItem.added_at) : null;

  // Always visible, small and muted. A long email wraps inside the card instead of widening it.
  return (
    <p className="pt-2 min-w-0 text-[11px] leading-snug text-slate-500 [overflow-wrap:anywhere]">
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
  );
};
