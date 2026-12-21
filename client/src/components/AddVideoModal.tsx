/**
 * FocusTube - Add YouTube Video Modal
 */

import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { api, getVideoFailureText, notifyQuotaChanged } from '../services/api';
import { X, Youtube, Loader2, CheckCircle2, AlertCircle } from 'lucide-react';
import { ContentItem } from '../types';
import { QuotaInfo } from './QuotaInfo';

interface AddVideoModalProps {
  isOpen: boolean;
  onClose: () => void;
  onVideoAdded: (item: ContentItem) => void;
}

export const AddVideoModal: React.FC<AddVideoModalProps> = ({ isOpen, onClose, onVideoAdded }) => {
  const [url, setUrl] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successInfo, setSuccessInfo] = useState<string | null>(null);
  const [existsInfo, setExistsInfo] = useState<string | null>(null);
  // The auto-close after a successful add; cancelled when the modal closes or reopens.
  const closeTimerRef = useRef<number | null>(null);

  // Every open starts clean: no old link, message or error from the previous time.
  useEffect(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    setUrl('');
    setError(null);
    setSuccessInfo(null);
    setExistsInfo(null);
    setIsLoading(false);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim()) {
      setError('יש להזין קישור או מזהה סרטון יוטיוב');
      return;
    }

    setIsLoading(true);
    setError(null);
    setSuccessInfo(null);
    setExistsInfo(null);

    try {
      const res = await api.addContent(url.trim());

      if (res.already_exists) {
        setExistsInfo('הסרטון כבר קיים במערכת.');
      } else if (res.video.status === 'questions_failed') {
        const reasonMsg = getVideoFailureText(res.video);
        setSuccessInfo(`הסרטון נוסף בהצלחה עם תווית "פגום": ${reasonMsg}`);
      } else if (res.video.status === 'queued') {
        setSuccessInfo('הסרטון נוסף לתור, ויעובד כשאחד מהסרטונים שלך שבעיבוד יסתיים (עד 2 בו-זמנית).');
      } else {
        setSuccessInfo('הסרטון נוסף ונשלח לעיבוד שאלות הבנה באמצעות בינה מלאכותית.');
      }

      notifyQuotaChanged();
      onVideoAdded(res);
      closeTimerRef.current = window.setTimeout(() => {
        closeTimerRef.current = null;
        onClose();
      }, 1500);
    } catch (err: any) {
      setError(err?.message || 'אירעה שגיאה בהוספת הסרטון');
      setIsLoading(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex h-[100dvh] items-center-safe justify-center overflow-y-auto p-4 bg-black/75 backdrop-blur-sm animate-fade-in"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !isLoading) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-video-title"
    >
      <div className="w-full max-w-lg max-h-[calc(100dvh-2rem)] overflow-y-auto bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl p-6 relative">
        <button
          onClick={onClose}
          disabled={isLoading}
          className="absolute top-4 left-4 p-2 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-3 mb-5">
          <div className="w-12 h-12 rounded-xl bg-red-500/10 text-red-400 flex items-center justify-center border border-red-500/20">
            <Youtube className="w-6 h-6" />
          </div>
          <div>
            <h2 id="add-video-title" className="text-xl font-bold text-white">הוספת סרטון YouTube</h2>
            <p className="text-sm text-slate-400">הזנת קישור לסרטון יוטיוב לניתוח תמלול ויצירת שאלות הבנה</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-200 mb-1.5">
              קישור לסרטון יוטיוב (YouTube URL)
            </label>
            <input
              type="text"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="לדוגמה: https://www.youtube.com/watch?v=... או youtu.be/..."
              disabled={isLoading}
              dir="ltr"
              className="w-full px-4 py-3 bg-slate-950 border border-slate-700 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition-colors text-left"
            />
            <QuotaInfo className="mt-2" />
          </div>

          {error && (
            <div className="flex items-start gap-2.5 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-sm">
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {successInfo && (
            <div className="flex items-start gap-2.5 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-sm">
              <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
              <span>{successInfo}</span>
            </div>
          )}

          {existsInfo && (
            <div className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-300 text-sm">
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
              <span>{existsInfo}</span>
            </div>
          )}

          <div className="bg-slate-950/60 border border-slate-800/80 rounded-xl p-3.5 text-xs text-slate-400 space-y-1">
            <p className="font-semibold text-slate-300">כיצד עובד העיבוד?</p>
            <p>1. המערכת מחלצת את תמלול הסרטון ומחלקת אותו למקטעים של 60–90 שניות.</p>
            <p>2. עבור כל מקטע מופקות 2 שאלות הבנה רב-ברירתיות.</p>
            <p>3. אם אין תמלול או שמפתח ה-AI אינו מוגדר, הסרטון נוסף עם תווית ״פגום״ ועדיין ניתן לצפות בו ולמדוד ריכוז.</p>
          </div>

          <div className="flex items-center justify-end gap-3 pt-3">
            <button
              type="button"
              onClick={onClose}
              disabled={isLoading}
              className="px-4 py-2.5 rounded-xl text-slate-300 hover:text-white hover:bg-slate-800 transition-colors text-sm font-medium"
            >
              ביטול
            </button>

            <button
              type="submit"
              disabled={isLoading}
              className="flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-medium text-sm transition-all shadow-lg shadow-indigo-600/30 disabled:opacity-60"
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>מעבד את הסרטון...</span>
                </>
              ) : (
                <span>הוספת סרטון</span>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
};
