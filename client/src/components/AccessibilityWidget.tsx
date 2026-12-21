import React, { useEffect, useState } from 'react';
import {
  Accessibility,
  Contrast,
  Minus,
  Pause,
  Plus,
  RotateCcw,
  Volume2,
  VolumeX,
  X,
  Link as LinkIcon,
  TextCursorInput,
} from 'lucide-react';

interface AccessibilitySettings {
  fontScale: number;
  highContrast: boolean;
  highlightLinks: boolean;
  textSpacing: boolean;
  stopAnimations: boolean;
}

const STORAGE_KEY = 'focustube-accessibility';
const DEFAULT_SETTINGS: AccessibilitySettings = {
  fontScale: 1,
  highContrast: false,
  highlightLinks: false,
  textSpacing: false,
  stopAnimations: false,
};

const readSavedSettings = (): AccessibilitySettings => {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return saved ? { ...DEFAULT_SETTINGS, ...JSON.parse(saved) } : DEFAULT_SETTINGS;
  } catch {
    return DEFAULT_SETTINGS;
  }
};

export const AccessibilityWidget: React.FC = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [settings, setSettings] = useState<AccessibilitySettings>(readSavedSettings);
  const [isReading, setIsReading] = useState(false);
  const [status, setStatus] = useState('');

  useEffect(() => {
    const root = document.documentElement;
    root.style.fontSize = `${16 * settings.fontScale}px`;
    root.classList.toggle('a11y-high-contrast', settings.highContrast);
    root.classList.toggle('a11y-highlight-links', settings.highlightLinks);
    root.classList.toggle('a11y-text-spacing', settings.textSpacing);
    root.classList.toggle('a11y-stop-animations', settings.stopAnimations);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  }, [settings]);

  useEffect(() => {
    if (!isOpen) return;
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsOpen(false);
    };
    window.addEventListener('keydown', handleEscape);
    return () => window.removeEventListener('keydown', handleEscape);
  }, [isOpen]);

  useEffect(() => () => {
    window.speechSynthesis?.cancel();
  }, []);

  const updateSetting = <K extends keyof AccessibilitySettings>(
    key: K,
    value: AccessibilitySettings[K],
  ) => setSettings((current) => ({ ...current, [key]: value }));

  const toggleRead = () => {
    if (!window.speechSynthesis) {
      setStatus('הקראת טקסט אינה נתמכת בדפדפן זה');
      return;
    }

    if (isReading) {
      window.speechSynthesis.cancel();
      setIsReading(false);
      setStatus('ההקראה הופסקה');
      return;
    }

    const selectedText = window.getSelection()?.toString().trim();
    const mainText = document.querySelector('main')?.innerText?.trim();
    const text = selectedText || mainText;
    if (!text) {
      setStatus('אין טקסט להקראה בדף');
      return;
    }

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'he-IL';
    utterance.rate = 0.95;
    utterance.onend = () => {
      setIsReading(false);
      setStatus('ההקראה הסתיימה');
    };
    utterance.onerror = () => {
      setIsReading(false);
      setStatus('לא ניתן להקריא את הטקסט');
    };
    setIsReading(true);
    setStatus(selectedText ? 'מקריא את הטקסט המסומן' : 'מקריא את תוכן העמוד');
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
  };

  const resetSettings = () => {
    window.speechSynthesis?.cancel();
    setIsReading(false);
    setSettings(DEFAULT_SETTINGS);
    setStatus('הגדרות הנגישות אופסו');
  };

  const controlClass = (active = false) =>
    `flex min-h-12 items-center justify-center gap-2 rounded-xl border px-3 py-2 text-sm font-medium transition-colors ${
      active
        ? 'border-indigo-400 bg-indigo-600 text-white'
        : 'border-slate-600 bg-slate-800 text-slate-100 hover:bg-slate-700'
    }`;

  return (
    <>
      <a className="skip-to-content" href="#main-content">
        דילוג לתוכן הראשי
      </a>
      <button
        type="button"
        onClick={() => setIsOpen((open) => !open)}
        className="fixed bottom-5 left-5 z-[70] flex h-14 w-14 items-center justify-center rounded-full border-2 border-white/80 bg-indigo-600 text-white shadow-xl shadow-black/30 transition-transform hover:scale-105 focus-visible:outline focus-visible:outline-4 focus-visible:outline-offset-2 focus-visible:outline-yellow-300"
        aria-label={isOpen ? 'סגירת תפריט נגישות' : 'פתיחת תפריט נגישות'}
        aria-expanded={isOpen}
        aria-controls="accessibility-panel"
      >
        {isOpen ? <X className="h-7 w-7" /> : <Accessibility className="h-7 w-7" />}
      </button>

      {isOpen && (
        <aside
          id="accessibility-panel"
          dir="rtl"
          role="dialog"
          aria-modal="false"
          aria-label="כלי נגישות"
          className="fixed bottom-24 left-5 z-[70] w-[min(22rem,calc(100vw-2.5rem))] rounded-2xl border border-slate-600 bg-slate-900 p-4 text-slate-100 shadow-2xl"
        >
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-lg font-bold">כלי נגישות</h2>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="rounded-lg p-2 text-slate-300 hover:bg-slate-800 hover:text-white"
              aria-label="סגירה"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => updateSetting('fontScale', Math.min(1.5, settings.fontScale + 0.1))}
              className={controlClass()}
              aria-label="הגדלת גופן"
            >
              <Plus className="h-5 w-5" />
              הגדלת טקסט
            </button>
            <button
              type="button"
              onClick={() => updateSetting('fontScale', Math.max(0.8, settings.fontScale - 0.1))}
              className={controlClass()}
              aria-label="הקטנת גופן"
            >
              <Minus className="h-5 w-5" />
              הקטנת טקסט
            </button>
            <button
              type="button"
              onClick={() => updateSetting('highContrast', !settings.highContrast)}
              className={controlClass(settings.highContrast)}
              aria-pressed={settings.highContrast}
            >
              <Contrast className="h-5 w-5" />
              ניגודיות גבוהה
            </button>
            <button
              type="button"
              onClick={() => updateSetting('highlightLinks', !settings.highlightLinks)}
              className={controlClass(settings.highlightLinks)}
              aria-pressed={settings.highlightLinks}
            >
              <LinkIcon className="h-5 w-5" />
              הדגשת קישורים
            </button>
            <button
              type="button"
              onClick={() => updateSetting('textSpacing', !settings.textSpacing)}
              className={controlClass(settings.textSpacing)}
              aria-pressed={settings.textSpacing}
            >
              <TextCursorInput className="h-5 w-5" />
              מרווחי טקסט
            </button>
            <button
              type="button"
              onClick={() => updateSetting('stopAnimations', !settings.stopAnimations)}
              className={controlClass(settings.stopAnimations)}
              aria-pressed={settings.stopAnimations}
            >
              <Pause className="h-5 w-5" />
              עצירת אנימציות
            </button>
            <button
              type="button"
              onClick={toggleRead}
              className={`${controlClass(isReading)} col-span-2`}
              aria-pressed={isReading}
            >
              {isReading ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
              {isReading ? 'עצירת הקראה' : 'הקראת תוכן העמוד'}
            </button>
            <button
              type="button"
              onClick={resetSettings}
              className="col-span-2 flex min-h-12 items-center justify-center gap-2 rounded-xl border border-slate-600 px-3 py-2 text-sm text-slate-300 hover:bg-slate-800 hover:text-white"
            >
              <RotateCcw className="h-5 w-5" />
              איפוס הגדרות
            </button>
          </div>

          <p className="mt-3 min-h-5 text-center text-xs text-slate-400" aria-live="polite">
            {status}
          </p>
        </aside>
      )}
    </>
  );
};
