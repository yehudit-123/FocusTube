/**
 * FocusTube - "who added this video" line for admins (main library).
 * Shown only when the server sent the admin fields; nothing renders otherwise.
 */

import React, { useState } from 'react';
import { AlertTriangle, Trash2, UserRound } from 'lucide-react';
import { ContentItem } from '../types';
import { api } from '../services/api';
import { InfoTip } from './InfoTip';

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

interface AddedByDetailsProps {
  contentItem: ContentItem;
  // Admin deletion succeeded: the parent removes the card and shows the message.
  onAdminDeleted?: (videoId: string, message: string) => void;
  // 'full': its own line (as before). 'icon': an icon with the details in a tooltip (small
  // grid). 'inline': one truncated text with the full text in a tooltip (rows). The last two
  // sit inside the card's single action line.
  variant?: 'full' | 'icon' | 'inline';
}

export const AddedByDetails: React.FC<AddedByDetailsProps> = ({ contentItem, onAdminDeleted, variant = 'full' }) => {
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Admin-ness comes from the response itself, not from client configuration.
  if (!('added_at' in contentItem)) return null;

  const when = contentItem.added_at ? formatIsraelDateTime(contentItem.added_at) : null;
  const dialogTitleId = `admin-delete-title-${contentItem.video_id}`;

  const handleConfirmDelete = async () => {
    setIsDeleting(true);
    setDeleteError(null);
    try {
      const res = await api.adminDeleteVideo(contentItem.video_id);
      setIsConfirmOpen(false);
      onAdminDeleted?.(contentItem.video_id, res.message);
    } catch (err: any) {
      setDeleteError(err?.message || 'לא ניתן היה למחוק את הסרטון');
      setIsConfirmOpen(false);
    } finally {
      setIsDeleting(false);
    }
  };

  // Who added it and when; the email and the date stay left-to-right.
  const details = (
    <>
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
    </>
  );

  const deleteButton = (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        setDeleteError(null);
        setIsConfirmOpen(true);
      }}
      aria-label="מחיקת הסרטון לכל המשתמשים"
      title="מחיקת הסרטון לכל המשתמשים"
      className="shrink-0 p-0.5 rounded-md text-slate-500 opacity-60 hover:opacity-100 hover:text-rose-400 focus-visible:opacity-100 focus-visible:text-rose-400 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-rose-500 transition-colors cursor-pointer"
    >
      <Trash2 className="w-3.5 h-3.5" />
    </button>
  );

  const confirmDialog = isConfirmOpen && (
    <div
      className="fixed inset-0 z-50 flex items-center-safe justify-center overflow-y-auto p-4 bg-black/80 backdrop-blur-sm animate-fade-in"
      onClick={(e) => e.stopPropagation()}
    >
      <div role="alertdialog" aria-modal="true" aria-labelledby={dialogTitleId} className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-2xl space-y-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-rose-500/10 text-rose-400 flex items-center justify-center">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <h2 id={dialogTitleId} className="text-lg font-bold text-white">מחיקת סרטון</h2>
        </div>
        <p className="text-sm text-slate-300 leading-relaxed">
          למחוק את הסרטון לכל המשתמשים? פעולה זו אינה ניתנת לביטול.
        </p>
        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={() => setIsConfirmOpen(false)}
            disabled={isDeleting}
            className="px-4 py-2.5 rounded-xl text-slate-300 hover:text-white"
          >
            ביטול
          </button>
          <button
            type="button"
            onClick={handleConfirmDelete}
            disabled={isDeleting}
            className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-medium text-sm disabled:opacity-50"
          >
            {isDeleting ? 'מוחק...' : 'מחיקה'}
          </button>
        </div>
      </div>
    </div>
  );

  if (variant !== 'full') {
    return (
      // Starts from zero width and takes the rest of the line, so it truncates instead of
      // wrapping the line; it sits at the line's end (left in RTL).
      <div className="flex flex-1 basis-0 items-center justify-end gap-1 min-w-0">
        {variant === 'icon' ? (
          <InfoTip label="נוסף על ידי" content={details} className="shrink-0 p-1 rounded-md text-slate-500 hover:text-slate-300">
            <UserRound className="w-4 h-4" />
          </InfoTip>
        ) : (
          <InfoTip label="נוסף על ידי" content={details} className="min-w-0 truncate text-start text-[11px] text-slate-500 hover:text-slate-300 rounded-md">
            {details}
          </InfoTip>
        )}
        {deleteButton}
        {deleteError && (
          <span role="alert" title={deleteError} className="max-w-32 truncate text-[11px] text-rose-400">
            {deleteError}
          </span>
        )}
        {confirmDialog}
      </div>
    );
  }

  // Always visible, small and muted. A long email wraps inside the card instead of widening it.
  return (
    <div className="pt-2">
      <div className="flex items-start gap-1.5">
        <p className="flex-1 min-w-0 text-[11px] leading-snug text-slate-500 [overflow-wrap:anywhere]">
          {details}
        </p>
        {deleteButton}
      </div>
      {deleteError && <p role="alert" className="text-[11px] text-rose-400 mt-1">{deleteError}</p>}

      {confirmDialog}
    </div>
  );
};
