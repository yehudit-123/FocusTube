/**
 * FocusTube - Not found page (unknown URL, or an item that does not exist / is not the user's)
 */

import React, { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { SearchX } from 'lucide-react';

const COUNTDOWN_SECONDS = 10;

// The in-app path shown before the current one (updated by useTrackPreviousPath in App).
let previousPath: string | null = null;
let currentPath: string | null = null;

export function useTrackPreviousPath(): void {
  const location = useLocation();
  useEffect(() => {
    previousPath = currentPath;
    currentPath = location.pathname + location.search;
  }, [location.key]);
}

// Keyed by the history entry, so each not-found URL gets a fresh countdown even when
// going back lands on another not-found URL with the same component mounted.
export const NotFoundView: React.FC = () => {
  const location = useLocation();
  return <NotFoundPage key={location.key} />;
};

const NotFoundPage: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [secondsLeft, setSecondsLeft] = useState(COUNTDOWN_SECONDS);
  const doneRef = useRef(false);

  const goBack = () => {
    if (doneRef.current) return;
    doneRef.current = true;
    // React Router keeps the position in the app's history in history.state.idx:
    // 0 means the app was opened on this URL (new tab, direct link), so there is
    // nothing in the app to go back to.
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
    const here = location.pathname + location.search;
    if (idx > 0 && previousPath !== here) {
      navigate(-1);
    } else {
      navigate('/library', { replace: true });
    }
  };

  useEffect(() => {
    const intervalId = window.setInterval(() => {
      setSecondsLeft((s) => Math.max(0, s - 1));
    }, 1000);
    return () => window.clearInterval(intervalId);
  }, []);

  useEffect(() => {
    if (secondsLeft === 0) goBack();
  }, [secondsLeft]);

  return (
    <div className="max-w-xl mx-auto px-4 py-20 text-center space-y-6 animate-fade-in" role="alert">
      <div className="w-16 h-16 rounded-2xl bg-slate-800 text-slate-400 mx-auto flex items-center justify-center">
        <SearchX className="w-8 h-8" />
      </div>
      <div className="space-y-2">
        <h1 className="text-2xl font-black text-white">הדף או הפריט לא נמצא</h1>
        <p className="text-sm text-slate-400">ייתכן שהקישור שגוי או שהפריט אינו זמין.</p>
      </div>
      <p className="text-sm text-slate-400" aria-live="polite">
        חזרה אוטומטית לדף הקודם בעוד {secondsLeft} שניות
      </p>
      <button
        onClick={goBack}
        className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-medium cursor-pointer"
      >
        חזרה עכשיו
      </button>
    </div>
  );
};
