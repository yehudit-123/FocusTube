/**
 * FocusTube - the user's remaining quota for processing NEW videos (Hebrew, Israel time).
 * Fetches on mount and again whenever QUOTA_CHANGED_EVENT fires (an add, or a refund).
 */

import React, { useEffect, useState } from 'react';
import { Clock } from 'lucide-react';
import { api, QUOTA_CHANGED_EVENT } from '../services/api';
import { VideoQuota } from '../types';

const hoursHe = (n: number) => (n === 1 ? 'שעה אחת' : `${n} שעות`);
const minutesHe = (n: number) => (n === 1 ? 'דקה אחת' : `${n} דקות`);

// 9000 -> "2 שעות ו-30 דקות", 3660 -> "שעה אחת ודקה אחת", 2700 -> "45 דקות".
export const formatDurationHe = (seconds: number): string => {
  const totalMinutes = Math.floor(seconds / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours && minutes) return `${hoursHe(hours)} ${minutes === 1 ? 'ו' : 'ו-'}${minutesHe(minutes)}`;
  if (hours) return hoursHe(hours);
  if (minutes) return minutesHe(minutes);
  return seconds > 0 ? 'פחות מדקה' : '0 דקות';
};

const israelParts = (date: Date) => {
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
  return { day: `${get('year')}-${get('month')}-${get('day')}`, time: `${get('hour')}:${get('minute')}` };
};

// "בשעה 15:30", or "מחר בשעה 15:30" when the reset is not today (Israel time).
export const formatResetHe = (resetsAtIso: string, now: Date = new Date()): string => {
  const reset = israelParts(new Date(resetsAtIso));
  const prefix = reset.day === israelParts(now).day ? '' : 'מחר ';
  return `${prefix}בשעה ${reset.time}`;
};

export const quotaText = (q: VideoQuota, now: Date = new Date()): string => {
  if (q.exempt) return 'עיבוד סרטונים חדשים: ללא הגבלה';
  const remaining = q.remaining_seconds ?? 0;
  if (!q.window_resets_at) {
    return `נותרו לך ${formatDurationHe(remaining)} לעיבוד סרטונים חדשים. המכסה מתחילה להיספר מהסרטון החדש הראשון.`;
  }
  const reset = formatResetHe(q.window_resets_at, now);
  if (remaining <= 0) return `המכסה נגמרה, היא תתאפס ${reset}.`;
  return `נותרו לך ${formatDurationHe(remaining)} לעיבוד סרטונים חדשים, המכסה תתאפס ${reset}.`;
};

export const QuotaInfo: React.FC<{ className?: string }> = ({ className = '' }) => {
  const [quota, setQuota] = useState<VideoQuota | null>(null);

  useEffect(() => {
    let active = true;
    const load = () => {
      api.getVideoQuota()
        .then((q) => {
          if (active) setQuota(q);
        })
        .catch(() => {
          // The quota line is informational: hide it if it cannot be loaded.
          if (active) setQuota(null);
        });
    };
    load();
    window.addEventListener(QUOTA_CHANGED_EVENT, load);
    return () => {
      active = false;
      window.removeEventListener(QUOTA_CHANGED_EVENT, load);
    };
  }, []);

  if (!quota) return null;
  return (
    <p className={`flex items-start gap-1.5 text-xs text-slate-400 ${className}`} role="status">
      <Clock className="w-3.5 h-3.5 shrink-0 mt-0.5 text-slate-500" />
      <span>{quotaText(quota)}</span>
    </p>
  );
};
