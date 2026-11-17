/**
 * FocusTube - Register View (Hebrew RTL)
 *
 * Includes optional inline email verification before submitting.
 * The user can start verifying their email while still filling in the other fields.
 */

import React, { useEffect, useRef, useState } from 'react';
import { api, setStoredToken, setStoredUser } from '../services/api';
import { Brain, Loader2, AlertCircle, ArrowLeft, CheckCircle2, Mail } from 'lucide-react';
import { User } from '../types';

interface RegisterViewProps {
  onRegisterSuccess: (user: User) => void;
  onNavigateToLogin: () => void;
}

type VerifyPhase = 'idle' | 'sending' | 'code_entry' | 'confirming' | 'done';

const COOLDOWN_SECONDS = 60;

// Simple email format check — the backend validates properly
const looksLikeEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.trim());

export const RegisterView: React.FC<RegisterViewProps> = ({
  onRegisterSuccess,
  onNavigateToLogin,
}) => {
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // — Email verification state —
  const [verifyPhase, setVerifyPhase] = useState<VerifyPhase>('idle');
  const [verifyCode, setVerifyCode] = useState('');
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const [verifiedEmail, setVerifiedEmail] = useState<string | null>(null); // email confirmed

  const codeInputRef = useRef<HTMLInputElement>(null);
  const cooldownRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => () => { if (cooldownRef.current) clearInterval(cooldownRef.current); }, []);

  // Reset verification state if the user changes the email after starting
  useEffect(() => {
    const normalized = email.trim().toLowerCase();
    if (verifiedEmail && normalized !== verifiedEmail) {
      setVerifiedEmail(null);
      setVerifyPhase('idle');
      setVerifyCode('');
      setVerifyError(null);
      if (cooldownRef.current) clearInterval(cooldownRef.current);
      setCooldown(0);
    }
  }, [email, verifiedEmail]);

  useEffect(() => {
    if (verifyPhase === 'code_entry') {
      setTimeout(() => codeInputRef.current?.focus(), 50);
    }
  }, [verifyPhase]);

  const startCooldown = () => {
    setCooldown(COOLDOWN_SECONDS);
    cooldownRef.current = setInterval(() => {
      setCooldown((prev) => {
        if (prev <= 1) { clearInterval(cooldownRef.current!); return 0; }
        return prev - 1;
      });
    }, 1000);
  };

  const handleSendCode = async () => {
    setVerifyPhase('sending');
    setVerifyError(null);
    try {
      await api.preRegisterSendCode(email.trim());
      setVerifyPhase('code_entry');
      setVerifyCode('');
      startCooldown();
    } catch (err: any) {
      const msg: string = err?.message ?? '';
      if (msg.includes('שירות האימות') || msg.includes('503')) {
        setVerifyError('שירות האימות אינו זמין כרגע, נסי שוב מאוחר יותר');
        setVerifyPhase('idle');
      } else if (msg.includes('המתין')) {
        setVerifyError(msg);
        setVerifyPhase('code_entry');
        startCooldown();
      } else {
        setVerifyError(msg || 'שגיאה בשליחת הקוד');
        setVerifyPhase('idle');
      }
    }
  };

  const handleConfirmCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (verifyCode.length !== 6) return;
    setVerifyPhase('confirming');
    setVerifyError(null);
    try {
      await api.preRegisterConfirmCode(email.trim(), verifyCode);
      setVerifiedEmail(email.trim().toLowerCase());
      setVerifyPhase('done');
    } catch (err: any) {
      setVerifyError(err?.message ?? 'קוד שגוי');
      setVerifyPhase('code_entry');
      codeInputRef.current?.focus();
    }
  };

  const handleResend = async () => {
    if (cooldown > 0) return;
    setVerifyCode('');
    setVerifyError(null);
    await handleSendCode();
  };

  // — Registration submit —
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !displayName.trim() || !password) {
      setErrorMessage('אנא מלא את כל השדות הנדרשים');
      return;
    }
    if (password.length < 8) { setErrorMessage('על הסיסמה להכיל לפחות 8 תווים'); return; }
    if (!/[A-Za-zא-ת]/.test(password)) { setErrorMessage('על הסיסמה להכיל לפחות אות אחת'); return; }
    if (!/[^A-Za-zא-ת]/.test(password)) { setErrorMessage('על הסיסמה להכיל לפחות תו אחד שאינו אות (ספרה או סימן)'); return; }

    setIsLoading(true);
    setErrorMessage(null);
    try {
      const user = await api.register({ email: email.trim(), display_name: displayName.trim(), password });
      const authRes = await api.login({ email: email.trim(), password });
      setStoredToken(authRes.access_token);
      setStoredUser(user);
      onRegisterSuccess(user);
    } catch (err: any) {
      setErrorMessage(err?.message || 'אירעה שגיאה בהרשמה למערכת');
    } finally {
      setIsLoading(false);
    }
  };

  const emailReady = looksLikeEmail(email);
  const isVerified = verifyPhase === 'done';
  const verifyBusy = verifyPhase === 'sending' || verifyPhase === 'confirming';

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-slate-950 relative overflow-hidden">
      <div className="absolute top-1/4 -right-20 w-96 h-96 bg-indigo-600/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-1/4 -left-20 w-96 h-96 bg-violet-600/10 rounded-full blur-3xl pointer-events-none" />

      <div className="w-full max-w-md bg-slate-900/90 border border-slate-800 rounded-3xl p-8 shadow-2xl backdrop-blur-md relative z-10">
        <div className="text-center mb-8">
          <div className="w-16 h-16 rounded-2xl bg-gradient-to-tr from-indigo-600 to-violet-500 mx-auto flex items-center justify-center shadow-xl shadow-indigo-600/25 mb-4 text-white">
            <Brain className="w-8 h-8" />
          </div>
          <h1 className="text-2xl font-black text-white tracking-tight">
            יצירת חשבון ב-FocusTube
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            הצטרף לסביבת למידה חכמה ומדויקת
          </p>
        </div>

        {errorMessage && (
          <div className="flex items-start gap-2.5 p-3.5 mb-6 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-sm">
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
            <span>{errorMessage}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Display name */}
          <div>
            <label className="block text-sm font-medium text-slate-300 mb-1.5">
              שם מלא או כינוי
            </label>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="ישראל ישראלי"
              required
              disabled={isLoading}
              className="w-full px-4 py-3 bg-slate-950 border border-slate-800 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition-colors"
            />
          </div>

          {/* Email + verification */}
          <div>
            <label className="block text-sm font-medium text-slate-300 mb-1.5">
              כתובת אימייל
            </label>

            {/* Email field row */}
            <div className="flex gap-2 items-stretch">
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@example.com"
                required
                disabled={isLoading || isVerified}
                dir="ltr"
                className={`flex-1 px-4 py-3 bg-slate-950 border rounded-xl text-white placeholder-slate-500 focus:outline-none focus:ring-1 transition-colors text-left ${
                  isVerified
                    ? 'border-emerald-500/60 ring-1 ring-emerald-500/30 opacity-80'
                    : 'border-slate-800 focus:border-indigo-500 focus:ring-indigo-500'
                }`}
              />

              {/* Verify button — hidden once done */}
              {!isVerified && (
                <button
                  type="button"
                  onClick={handleSendCode}
                  disabled={!emailReady || verifyBusy || verifyPhase === 'code_entry' || isLoading}
                  title={!emailReady ? 'הזיני כתובת אימייל תחילה' : 'שלח קוד אימות'}
                  className="shrink-0 flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold
                    bg-slate-800 border border-slate-700 text-slate-300
                    hover:bg-slate-700 hover:text-white
                    disabled:opacity-40 disabled:cursor-not-allowed
                    transition-all"
                >
                  {verifyPhase === 'sending' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Mail className="w-3.5 h-3.5" />
                  )}
                  <span>אמת אימייל</span>
                </button>
              )}

              {/* Verified badge */}
              {isVerified && (
                <div className="shrink-0 flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold
                  bg-emerald-500/10 border border-emerald-500/40 text-emerald-400">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>מאומת</span>
                </div>
              )}
            </div>

            {/* Inline verification panel */}
            {(verifyPhase === 'code_entry' || verifyPhase === 'confirming') && (
              <div className="mt-3 p-4 rounded-xl bg-slate-950 border border-slate-700 space-y-3">
                <p className="text-xs text-slate-400">
                  שלחנו קוד בן 6 ספרות לכתובת{' '}
                  <span className="font-mono text-slate-200">{email.trim()}</span>
                </p>

                <form onSubmit={handleConfirmCode} className="flex gap-2 items-center">
                  <input
                    ref={codeInputRef}
                    type="tel"
                    inputMode="numeric"
                    pattern="[0-9]{6}"
                    maxLength={6}
                    value={verifyCode}
                    onChange={(e) => {
                      setVerifyCode(e.target.value.replace(/\D/g, '').slice(0, 6));
                      setVerifyError(null);
                    }}
                    placeholder="000000"
                    dir="ltr"
                    className="flex-1 px-3 py-2.5 bg-slate-900 border border-slate-700 rounded-xl text-white text-center text-lg font-mono tracking-widest focus:outline-none focus:border-indigo-500 transition-colors"
                  />
                  <button
                    type="submit"
                    disabled={verifyCode.length !== 6 || verifyPhase === 'confirming'}
                    className="shrink-0 px-4 py-2.5 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-xl text-sm font-semibold transition-colors"
                  >
                    {verifyPhase === 'confirming' ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : 'אמת'}
                  </button>
                </form>

                {verifyError && (
                  <p className="text-xs text-rose-400">{verifyError}</p>
                )}

                <div className="flex items-center justify-between">
                  {cooldown > 0 ? (
                    <span className="text-xs text-slate-500">שלח קוד חדש (בעוד {cooldown} שניות)</span>
                  ) : (
                    <button
                      type="button"
                      onClick={handleResend}
                      className="text-xs text-indigo-400 hover:text-indigo-300 underline underline-offset-2 transition-colors"
                    >
                      שלח קוד חדש
                    </button>
                  )}
                  <span className="text-xs text-slate-600">לא קיבלת? בדקי גם בספאם</span>
                </div>
              </div>
            )}

            {/* Idle verify-error (e.g. service unavailable) */}
            {verifyPhase === 'idle' && verifyError && (
              <p className="mt-1.5 text-xs text-rose-400">{verifyError}</p>
            )}
          </div>

          {/* Password */}
          <div>
            <label className="block text-sm font-medium text-slate-300 mb-1.5">
              סיסמה (לפחות 8 תווים)
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              required
              minLength={8}
              disabled={isLoading}
              dir="ltr"
              className="w-full px-4 py-3 bg-slate-950 border border-slate-800 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition-colors text-left"
            />
          </div>

          <button
            type="submit"
            disabled={isLoading}
            className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-medium text-base transition-all shadow-lg shadow-indigo-600/30 disabled:opacity-60 mt-2 cursor-pointer"
          >
            {isLoading ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin" />
                <span>יוצר חשבון...</span>
              </>
            ) : (
              <span>הרשם למערכת</span>
            )}
          </button>
        </form>

        <div className="mt-6 pt-6 border-t border-slate-800/80 text-center">
          <p className="text-sm text-slate-400">
            כבר יש לך חשבון?{' '}
            <button
              onClick={onNavigateToLogin}
              className="text-indigo-400 hover:text-indigo-300 font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              <span>התחבר כאן</span>
              <ArrowLeft className="w-3.5 h-3.5" />
            </button>
          </p>
        </div>
      </div>
    </div>
  );
};
