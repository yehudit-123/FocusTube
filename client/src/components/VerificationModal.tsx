/**
 * FocusTube - Email Verification Modal (Hebrew RTL)
 *
 * Opens when the user clicks "לאימות" in the profile or "אמת עכשיו" in the banner.
 * Handles: send, cooldown countdown, code entry, errors, success.
 */

import React, { useEffect, useRef, useState } from 'react';
import { X, Loader2, CheckCircle2, Mail } from 'lucide-react';
import { User } from '../types';
import { api, setStoredUser } from '../services/api';

interface VerificationModalProps {
  user: User;
  onClose: () => void;
  onVerified: (updatedUser: User) => void;
}

const COOLDOWN_SECONDS = 60;

export const VerificationModal: React.FC<VerificationModalProps> = ({ user, onClose, onVerified }) => {
  const [phase, setPhase] = useState<'idle' | 'sending' | 'code_entry' | 'confirming' | 'done'>('idle');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const codeInputRef = useRef<HTMLInputElement>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Start cooldown timer
  const startCooldown = () => {
    setCooldown(COOLDOWN_SECONDS);
    intervalRef.current = setInterval(() => {
      setCooldown((prev) => {
        if (prev <= 1) {
          clearInterval(intervalRef.current!);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  };

  useEffect(() => {
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, []);

  // Auto-focus code input when phase switches to code_entry
  useEffect(() => {
    if (phase === 'code_entry') {
      setTimeout(() => codeInputRef.current?.focus(), 50);
    }
  }, [phase]);

  const handleSend = async () => {
    setPhase('sending');
    setError(null);
    try {
      await api.sendVerificationCode();
      setPhase('code_entry');
      setCode('');
      startCooldown();
    } catch (err: any) {
      const msg: string = err?.message ?? 'שגיאה בשליחת הקוד';
      if (msg.toLowerCase().includes('503') || msg.includes('שירות האימות')) {
        setError('שירות האימות אינו זמין כרגע, יש לנסות שוב מאוחר יותר');
      } else if (msg.includes('המתין')) {
        setError(msg);
        setPhase('code_entry');
        startCooldown();
      } else {
        setError(msg);
        setPhase('idle');
      }
    }
  };

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (code.length !== 6) return;
    setPhase('confirming');
    setError(null);
    try {
      const updatedUser = await api.confirmVerificationCode(code);
      setStoredUser(updatedUser);
      onVerified(updatedUser);
      setPhase('done');
    } catch (err: any) {
      setError(err?.message ?? 'קוד שגוי');
      setPhase('code_entry');
      codeInputRef.current?.focus();
    }
  };

  const handleResend = async () => {
    if (cooldown > 0) return;
    setError(null);
    setCode('');
    await handleSend();
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center-safe justify-center overflow-y-auto p-4 bg-black/80 backdrop-blur-sm"
      dir="rtl"
    >
      <div className="w-full max-w-sm bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl relative">
        {/* Close */}
        <button
          onClick={onClose}
          className="absolute top-4 left-4 p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors"
          aria-label="סגירה"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-3 mb-5">
          <div className="w-10 h-10 rounded-xl bg-indigo-600/20 border border-indigo-500/30 flex items-center justify-center shrink-0">
            <Mail className="w-5 h-5 text-indigo-400" />
          </div>
          <div>
            <h2 className="text-base font-bold text-white">אימות כתובת אימייל</h2>
            <p className="text-xs text-slate-400 font-mono truncate max-w-[200px]">{user.email}</p>
          </div>
        </div>

        {/* Success state */}
        {phase === 'done' && (
          <div className="flex flex-col items-center gap-3 py-4 text-center">
            <CheckCircle2 className="w-12 h-12 text-emerald-400" />
            <p className="text-white font-semibold">האימייל אומת בהצלחה!</p>
            <button
              onClick={onClose}
              className="mt-2 px-6 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-medium transition-colors"
            >
              סגירה
            </button>
          </div>
        )}

        {/* Idle — not yet sent */}
        {phase === 'idle' && (
          <div className="space-y-4">
            <p className="text-sm text-slate-300">
              נשלח קוד בן 6 ספרות לכתובת{' '}
              <span className="font-mono text-white">{user.email}</span> לאישור.
            </p>
            {error && <p className="text-xs text-rose-400">{error}</p>}
            <button
              onClick={handleSend}
              className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-sm font-semibold transition-colors"
            >
              שליחת קוד אימות
            </button>
          </div>
        )}

        {/* Sending */}
        {phase === 'sending' && (
          <div className="flex items-center justify-center gap-2 py-4 text-slate-300 text-sm">
            <Loader2 className="w-5 h-5 animate-spin text-indigo-400" />
            שולח קוד...
          </div>
        )}

        {/* Code entry */}
        {(phase === 'code_entry' || phase === 'confirming') && (
          <div className="space-y-4">
            <p className="text-sm text-slate-300">
              שלחנו קוד בן 6 ספרות לכתובת{' '}
              <span className="font-mono text-white">{user.email}</span>.
            </p>

            <form onSubmit={handleConfirm} className="space-y-3">
              <input
                ref={codeInputRef}
                type="tel"
                inputMode="numeric"
                pattern="[0-9]{6}"
                maxLength={6}
                value={code}
                onChange={(e) => {
                  const v = e.target.value.replace(/\D/g, '').slice(0, 6);
                  setCode(v);
                  setError(null);
                }}
                placeholder="000000"
                dir="ltr"
                className="w-full px-4 py-3 bg-slate-950 border border-slate-700 rounded-xl text-white text-center text-2xl font-mono tracking-[0.4em] focus:outline-none focus:border-indigo-500 transition-colors"
              />
              {error && <p className="text-xs text-rose-400 text-center">{error}</p>}

              <button
                type="submit"
                disabled={code.length !== 6 || phase !== 'code_entry'}
                className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-xl text-sm font-semibold transition-colors"
              >
                {phase === 'confirming' ? (
                  <span className="flex items-center justify-center gap-2">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    מאמת...
                  </span>
                ) : 'אימות'}
              </button>
            </form>

            {/* Resend link with countdown */}
            <div className="text-center">
              {cooldown > 0 ? (
                <span className="text-xs text-slate-500">
                  שליחת קוד חדש (ניתן בעוד {cooldown} שניות)
                </span>
              ) : (
                <button
                  type="button"
                  onClick={handleResend}
                  className="text-xs text-indigo-400 hover:text-indigo-300 underline underline-offset-2 transition-colors"
                >
                  שליחת קוד חדש
                </button>
              )}
            </div>

            <p className="text-xs text-slate-500 text-center">
              לא קיבלת? כדאי לבדוק גם בתיקיית הספאם.
            </p>
          </div>
        )}

        {/* Remove the separate confirming spinner since it's now inside the form */}
      </div>
    </div>
  );
};
