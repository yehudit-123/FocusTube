/**
 * FocusTube - Post-Registration Email Verification Prompt (Hebrew RTL)
 *
 * Shown immediately after a successful registration, before navigating into the app.
 * Phase "prompt"  → show email + "שלח קוד" / "לא עכשיו"
 * Phase "sending" → spinner
 * Phase "code"    → 6-digit code input
 * Phase "done"    → success message, then auto-proceed
 */

import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Loader2, Mail } from 'lucide-react';
import { User } from '../types';
import { api, setStoredUser } from '../services/api';

interface PostRegisterVerifyPromptProps {
  user: User;
  /** Called when the user is done (verified or skipped). Receives the latest user object. */
  onDone: (user: User) => void;
}

type Phase = 'prompt' | 'sending' | 'code' | 'confirming' | 'done';

const COOLDOWN = 60;

export const PostRegisterVerifyPrompt: React.FC<PostRegisterVerifyPromptProps> = ({ user, onDone }) => {
  const [phase, setPhase] = useState<Phase>('prompt');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const [currentUser, setCurrentUser] = useState<User>(user);

  const codeRef = useRef<HTMLInputElement>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => () => { if (timerRef.current) clearInterval(timerRef.current); }, []);

  useEffect(() => {
    if (phase === 'code') setTimeout(() => codeRef.current?.focus(), 60);
  }, [phase]);

  const startCooldown = () => {
    setCooldown(COOLDOWN);
    timerRef.current = setInterval(() => {
      setCooldown(prev => {
        if (prev <= 1) { clearInterval(timerRef.current!); return 0; }
        return prev - 1;
      });
    }, 1000);
  };

  const handleSend = async () => {
    setPhase('sending');
    setError(null);
    try {
      await api.sendVerificationCode();
      setPhase('code');
      setCode('');
      startCooldown();
    } catch (err: any) {
      const msg: string = err?.message ?? '';
      if (msg.includes('שירות האימות') || msg.includes('503')) {
        setError('שירות האימות אינו זמין כרגע, ניתן לאמת מאוחר יותר דרך הפרופיל.');
        setPhase('prompt');
      } else if (msg.includes('המתין')) {
        setError(msg);
        setPhase('code');
        startCooldown();
      } else {
        setError(msg || 'שגיאה בשליחת הקוד');
        setPhase('prompt');
      }
    }
  };

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (code.length !== 6) return;
    setPhase('confirming');
    setError(null);
    try {
      const updated = await api.confirmVerificationCode(code);
      setStoredUser(updated);
      setCurrentUser(updated);
      setPhase('done');
      // Auto-proceed after a short pause so the user sees the success state
      setTimeout(() => onDone(updated), 1800);
    } catch (err: any) {
      setError(err?.message ?? 'קוד שגוי');
      setPhase('code');
      codeRef.current?.focus();
    }
  };

  const handleResend = async () => {
    if (cooldown > 0) return;
    setCode('');
    setError(null);
    await handleSend();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center-safe justify-center overflow-y-auto p-4 bg-black/75 backdrop-blur-sm"
      dir="rtl"
    >
      <div className="w-full max-w-sm bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden">

        {/* Header strip */}
        <div className="flex items-center gap-3 px-6 pt-6 pb-4">
          <div className="w-10 h-10 rounded-xl bg-indigo-600/20 border border-indigo-500/30 flex items-center justify-center shrink-0">
            {phase === 'done'
              ? <CheckCircle2 className="w-5 h-5 text-emerald-400" />
              : <Mail className="w-5 h-5 text-indigo-400" />
            }
          </div>
          <div>
            <h2 className="text-base font-bold text-white leading-tight">
              {phase === 'done' ? 'האימייל אומת בהצלחה!' : 'אימות כתובת האימייל שלך'}
            </h2>
            {phase !== 'done' && (
              <p className="text-xs text-slate-400 mt-0.5">
                אימות מגן על החשבון שלך
              </p>
            )}
          </div>
        </div>

        <div className="px-6 pb-6 space-y-4">

          {/* ── PROMPT ── */}
          {phase === 'prompt' && (
            <>
              <p className="text-sm text-slate-300 leading-relaxed">
                רוצה לאמת את הכתובת{' '}
                <span className="font-mono text-white break-all">{currentUser.email}</span>?
                {' '}אפשר לקבל קוד בן 6 ספרות ולאמת כבר עכשיו — זה לוקח שניות.
              </p>

              {error && <p className="text-xs text-rose-400">{error}</p>}

              <button
                onClick={handleSend}
                className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-sm font-semibold transition-colors"
              >
                שליחת קוד לאימות
              </button>
              <button
                onClick={() => onDone(currentUser)}
                className="w-full py-2.5 bg-transparent hover:bg-slate-800 text-slate-400 hover:text-slate-200 rounded-xl text-sm transition-colors"
              >
                לא עכשיו
              </button>
            </>
          )}

          {/* ── SENDING ── */}
          {phase === 'sending' && (
            <div className="flex items-center justify-center gap-2 py-6 text-slate-300 text-sm">
              <Loader2 className="w-5 h-5 animate-spin text-indigo-400" />
              שולח קוד...
            </div>
          )}

          {/* ── CODE ENTRY ── */}
          {(phase === 'code' || phase === 'confirming') && (
            <>
              <p className="text-sm text-slate-300">
                שלחנו קוד לכתובת{' '}
                <span className="font-mono text-white break-all">{currentUser.email}</span>.
                יש להזין אותו כאן:
              </p>

              <form onSubmit={handleConfirm} className="space-y-3">
                <input
                  ref={codeRef}
                  type="tel"
                  inputMode="numeric"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  value={code}
                  onChange={e => {
                    setCode(e.target.value.replace(/\D/g, '').slice(0, 6));
                    setError(null);
                  }}
                  placeholder="000000"
                  dir="ltr"
                  className="w-full px-4 py-3 bg-slate-950 border border-slate-700 rounded-xl text-white text-center text-2xl font-mono tracking-[0.4em] focus:outline-none focus:border-indigo-500 transition-colors"
                />

                {error && <p className="text-xs text-rose-400 text-center">{error}</p>}

                <button
                  type="submit"
                  disabled={code.length !== 6 || phase === 'confirming'}
                  className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-xl text-sm font-semibold transition-colors"
                >
                  {phase === 'confirming'
                    ? <span className="flex items-center justify-center gap-2"><Loader2 className="w-4 h-4 animate-spin" />מאמת...</span>
                    : 'אימות'
                  }
                </button>
              </form>

              <div className="flex items-center justify-between">
                {cooldown > 0
                  ? <span className="text-xs text-slate-500">שליחה חוזרת (בעוד {cooldown} שניות)</span>
                  : <button type="button" onClick={handleResend} className="text-xs text-indigo-400 hover:text-indigo-300 underline underline-offset-2 transition-colors">שליחת קוד חדש</button>
                }
                <span className="text-xs text-slate-600">לא קיבלת? כדאי לבדוק בספאם</span>
              </div>

              <button
                type="button"
                onClick={() => onDone(currentUser)}
                className="w-full py-2 text-xs text-slate-500 hover:text-slate-300 transition-colors"
              >
                דילוג לאפליקציה
              </button>
            </>
          )}

          {/* ── DONE ── */}
          {phase === 'done' && (
            <div className="flex flex-col items-center gap-3 py-4 text-center">
              <CheckCircle2 className="w-14 h-14 text-emerald-400" />
              <p className="text-white font-semibold">הכתובת אומתה. ברוכים הבאים!</p>
              <p className="text-xs text-slate-400">עובר לאפליקציה...</p>
            </div>
          )}

        </div>
      </div>
    </div>
  );
};
