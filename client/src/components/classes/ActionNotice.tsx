/**
 * FocusTube - Result message of a class action, shown next to the control that caused
 * it. ClassesView holds a single notice and clears it after a few seconds and whenever
 * the class or tab changes; each place renders it only when the anchor matches.
 */

import React from 'react';

export interface ClassNotice {
  kind: 'success' | 'error';
  text: string;
  anchor: string; // where it is shown, e.g. "videos-add", "video:<contentId>", "students-members"
}

export const NOTICE_DURATION_MS = { success: 4000, error: 7000 };

export const ActionNotice: React.FC<{ notice: ClassNotice | null; anchor: string; className?: string }> = ({
  notice,
  anchor,
  className = '',
}) => {
  if (!notice || notice.anchor !== anchor) return null;
  return notice.kind === 'error' ? (
    <p role="alert" className={`text-sm text-rose-300 ${className}`}>{notice.text}</p>
  ) : (
    <p role="status" className={`text-sm text-emerald-300 ${className}`}>{notice.text}</p>
  );
};
