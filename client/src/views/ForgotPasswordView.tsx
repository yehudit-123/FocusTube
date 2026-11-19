/**
 * FocusTube - Forgot Password View (Hebrew RTL, public)
 * Asks for an email and requests a reset link. The answer never reveals whether an account exists.
 */

import React, { useState } from 'react';
import { Loader2, AlertCircle, CheckCircle2, ArrowLeft } from 'lucide-react';
import { api } from '../services/api';
import { Logo } from '../components/Logo';

export const RESET_REQUESTED_MESSAGE =
  'אם קיים חשבון עם אימייל מאומת, נשלח אליו קישור לאיפוס הסיסמה. הקישור תקף ל-30 דקות, וניתן לבקש קישור אחד בשעה.';

interface ForgotPasswordViewProps {
  onNavigateToLogin: () => void;
}

export const ForgotPasswordView: React.FC<ForgotPasswordViewProps> = ({ onNavigateToLogin }) => {
  const [email, setEmail] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isSent, setIsSent] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) {
      setErrorMessage('יש להזין כתובת אימייל');
      return;
    }

    setIsLoading(true);
    setErrorMessage(null);
    try {
      await api.requestPasswordReset(email.trim());
      setIsSent(true);
    } catch (err: any) {
      setErrorMessage(err?.message || 'שירות איפוס הסיסמה אינו זמין כרגע');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="flex-1 flex items-center justify-center p-4 bg-slate-950 relative overflow-hidden">
      <div className="absolute top-1/4 -right-20 w-96 h-96 bg-indigo-600/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-1/4 -left-20 w-96 h-96 bg-violet-600/10 rounded-full blur-3xl pointer-events-none" />

      <div className="w-full max-w-md bg-slate-900/90 border border-slate-800 rounded-3xl p-8 shadow-2xl backdrop-blur-md relative z-10">
        <div className="text-center mb-8">
          <Logo size={64} className="mx-auto mb-4 rounded-2xl text-slate-950 shadow-xl shadow-indigo-600/25" />
          <h1 className="text-2xl font-black text-white tracking-tight">שכחתי סיסמה</h1>
          <p className="text-sm text-slate-400 mt-1">
            יש להזין את כתובת האימייל של החשבון, ונשלח אליה קישור לאיפוס הסיסמה
          </p>
        </div>

        {errorMessage && (
          <div role="alert" className="flex items-start gap-2.5 p-3.5 mb-6 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-sm">
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
            <span>{errorMessage}</span>
          </div>
        )}

        {isSent ? (
          <div role="status" className="flex items-start gap-2.5 p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-sm">
            <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
            <span>{RESET_REQUESTED_MESSAGE}</span>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-300 mb-1.5">כתובת אימייל</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@example.com"
                required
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
                  <span>שולח...</span>
                </>
              ) : (
                <span>שליחת קישור לאיפוס סיסמה</span>
              )}
            </button>
          </form>
        )}

        <div className="mt-6 pt-6 border-t border-slate-800/80 text-center">
          <button
            onClick={onNavigateToLogin}
            className="text-sm text-indigo-400 hover:text-indigo-300 font-semibold inline-flex items-center gap-1 cursor-pointer"
          >
            <span>חזרה להתחברות</span>
            <ArrowLeft className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
