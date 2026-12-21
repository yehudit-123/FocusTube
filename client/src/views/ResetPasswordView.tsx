/**
 * FocusTube - Reset Password View (Hebrew RTL, public)
 * Opened from the emailed link /reset-password?token=...; the token is read once and removed
 * from the address bar. On success the user is signed in, like on the login screen.
 */

import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Loader2, AlertCircle, ArrowLeft } from 'lucide-react';
import { api, ApiError, setStoredToken, setStoredUser } from '../services/api';
import { User } from '../types';
import { Logo } from '../components/Logo';
import { PASSWORD_MAX_LENGTH } from '../utils/passwordRules';

const INVALID_LINK_MESSAGE = 'הקישור אינו תקף או שפג תוקפו';
const LINK_NO_LONGER_VALID = 'שגיאה, הקישור כבר לא תקף!';

interface ResetPasswordViewProps {
  onResetSuccess: (user: User) => void;
  onNavigateToForgotPassword: () => void;
}

export const ResetPasswordView: React.FC<ResetPasswordViewProps> = ({
  onResetSuccess,
  onNavigateToForgotPassword,
}) => {
  const location = useLocation();
  const navigate = useNavigate();
  // Read once, on the first render, before the address bar is cleaned.
  const [token] = useState(() => new URLSearchParams(window.location.search).get('token') || '');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  // 'checking' until the server confirms the token; a missing token is invalid right away.
  const [linkState, setLinkState] = useState<'checking' | 'valid' | 'invalid'>(token ? 'checking' : 'invalid');
  const [errorMessage, setErrorMessage] = useState<string | null>(token ? null : LINK_NO_LONGER_VALID);
  const isLinkInvalid = linkState === 'invalid';

  // Check the link before showing the form (expired, already used, or unknown -> invalid).
  useEffect(() => {
    if (!token) return;
    let active = true;
    api.validatePasswordReset(token)
      .then(() => {
        if (active) setLinkState('valid');
      })
      .catch((err: unknown) => {
        if (!active) return;
        setLinkState('invalid');
        setErrorMessage(
          err instanceof ApiError && err.status === 400
            ? LINK_NO_LONGER_VALID
            : (err as Error)?.message || LINK_NO_LONGER_VALID
        );
      });
    return () => {
      active = false;
    };
  }, [token]);

  // Remove the token from the address bar (and from this history entry).
  useEffect(() => {
    if (location.search) {
      navigate(location.pathname, { replace: true });
    }
  }, [location.pathname, location.search, navigate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPassword || !confirmPassword) {
      setErrorMessage('אנא מלא את כל השדות');
      return;
    }
    if (newPassword.length < 8) {
      setErrorMessage('על הסיסמה להכיל לפחות 8 תווים');
      return;
    }
    if (newPassword.length > PASSWORD_MAX_LENGTH) {
      setErrorMessage(`על הסיסמה להכיל לכל היותר ${PASSWORD_MAX_LENGTH} תווים`);
      return;
    }
    if (!/[A-Za-zא-ת]/.test(newPassword)) {
      setErrorMessage('על הסיסמה להכיל לפחות אות אחת');
      return;
    }
    if (!/[^A-Za-zא-ת]/.test(newPassword)) {
      setErrorMessage('על הסיסמה להכיל לפחות תו אחד שאינו אות (ספרה או סימן)');
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMessage('הסיסמאות אינן תואמות');
      return;
    }

    setIsLoading(true);
    setErrorMessage(null);
    try {
      const authRes = await api.confirmPasswordReset(token, newPassword);
      setStoredToken(authRes.access_token);
      const user = await api.getMe();
      setStoredUser(user);
      onResetSuccess(user);
    } catch (err: any) {
      const message = err?.message || 'אירעה שגיאה באיפוס הסיסמה';
      if (message === INVALID_LINK_MESSAGE) {
        setLinkState('invalid');
        setErrorMessage(LINK_NO_LONGER_VALID);
      } else {
        setErrorMessage(message);
      }
    } finally {
      setIsLoading(false);
    }
  };

  const inputClass =
    'w-full px-4 py-3 bg-slate-950 border border-slate-800 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition-colors text-left';

  return (
    <div className="flex-1 flex items-center justify-center p-4 bg-slate-950 relative overflow-hidden">
      <div className="absolute top-1/4 -right-20 w-96 h-96 bg-indigo-600/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-1/4 -left-20 w-96 h-96 bg-violet-600/10 rounded-full blur-3xl pointer-events-none" />

      <div className="w-full max-w-md bg-slate-900/90 border border-slate-800 rounded-3xl p-8 shadow-2xl backdrop-blur-md relative z-10">
        <div className="text-center mb-8">
          <Logo size={64} className="mx-auto mb-4 rounded-2xl text-slate-950 shadow-xl shadow-indigo-600/25" />
          <h1 className="text-2xl font-black text-white tracking-tight">בחירת סיסמה חדשה</h1>
        </div>

        {errorMessage && (
          <div role="alert" className="flex items-start gap-2.5 p-3.5 mb-6 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-sm">
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
            <div className="space-y-1.5">
              <span className="block">{errorMessage}</span>
              {isLinkInvalid && (
                <button
                  onClick={onNavigateToForgotPassword}
                  className="text-indigo-400 hover:text-indigo-300 font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <span>בקשת קישור חדש</span>
                  <ArrowLeft className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        )}

        {linkState === 'checking' && (
          <div role="status" className="flex items-center justify-center gap-2 py-6 text-slate-400 text-sm">
            <Loader2 className="w-5 h-5 animate-spin" />
            <span>בודק את הקישור...</span>
          </div>
        )}

        {linkState === 'valid' && (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-300 mb-1.5">סיסמה חדשה (לפחות 8 תווים)</label>
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="••••••••"
                required
                minLength={8}
                maxLength={PASSWORD_MAX_LENGTH}
                autoComplete="new-password"
                disabled={isLoading}
                dir="ltr"
                className={inputClass}
              />
              <p className="text-xs text-slate-500 mt-1.5">
                הסיסמה צריכה להכיל לפחות 8 תווים, לפחות אות אחת ולפחות תו אחד שאינו אות (ספרה או סימן)
              </p>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-300 mb-1.5">אימות סיסמה חדשה</label>
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="••••••••"
                required
                minLength={8}
                maxLength={PASSWORD_MAX_LENGTH}
                autoComplete="new-password"
                disabled={isLoading}
                dir="ltr"
                className={inputClass}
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
                  <span>שומר סיסמה...</span>
                </>
              ) : (
                <span>שמירת הסיסמה והתחברות</span>
              )}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
