/**
 * FocusTube - Register View (Hebrew RTL)
 *
 * After a successful registration, shows PostRegisterVerifyPrompt so the user
 * can verify their email before entering the app. They can also skip it.
 */

import React, { useState } from 'react';
import { api, setStoredToken, setStoredUser } from '../services/api';
import { Loader2, AlertCircle, ArrowLeft } from 'lucide-react';
import { User } from '../types';
import { PostRegisterVerifyPrompt } from '../components/PostRegisterVerifyPrompt';
import { GoogleSignInButton } from '../components/GoogleSignInButton';
import { Logo } from '../components/Logo';
import { LegalLinks } from '../components/LegalLinks';
import { PASSWORD_MAX_LENGTH } from '../utils/passwordRules';

interface RegisterViewProps {
  onRegisterSuccess: (user: User) => void;
  onNavigateToLogin: () => void;
  onNavigateToLegal: (path: '/privacy' | '/terms') => void;
}

export const RegisterView: React.FC<RegisterViewProps> = ({
  onRegisterSuccess,
  onNavigateToLogin,
  onNavigateToLegal,
}) => {
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // After register succeeds, hold the user here for the verify prompt
  const [pendingUser, setPendingUser] = useState<User | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !displayName.trim() || !password) {
      setErrorMessage('יש למלא את כל השדות הנדרשים');
      return;
    }
    if (password.length < 8) {
      setErrorMessage('על הסיסמה להכיל לפחות 8 תווים');
      return;
    }
    if (password.length > PASSWORD_MAX_LENGTH) {
      setErrorMessage(`על הסיסמה להכיל לכל היותר ${PASSWORD_MAX_LENGTH} תווים`);
      return;
    }
    if (!/[A-Za-zא-ת]/.test(password)) {
      setErrorMessage('על הסיסמה להכיל לפחות אות אחת');
      return;
    }
    if (!/[^A-Za-zא-ת]/.test(password)) {
      setErrorMessage('על הסיסמה להכיל לפחות תו אחד שאינו אות (ספרה או סימן)');
      return;
    }

    setIsLoading(true);
    setErrorMessage(null);

    try {
      // 1. Register
      const user = await api.register({
        email: email.trim(),
        display_name: displayName.trim(),
        password,
      });

      // 2. Auto-login to get a token (needed so the verify prompt can call /verify/send)
      const authRes = await api.login({ email: email.trim(), password });
      setStoredToken(authRes.access_token);
      setStoredUser(user);

      // 3. Show the verification prompt before entering the app
      setPendingUser(user);
    } catch (err: any) {
      setErrorMessage(err?.message || 'אירעה שגיאה בהרשמה למערכת');
    } finally {
      setIsLoading(false);
    }
  };

  const handleGoogleCredential = async (credential: string) => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const authRes = await api.googleLogin(credential);
      setStoredToken(authRes.access_token);
      const user = await api.getMe();
      setStoredUser(user);
      onRegisterSuccess(user);
    } catch {
      setErrorMessage('ההתחברות עם Google נכשלה, יש לנסות שוב');
    } finally {
      setIsLoading(false);
    }
  };

  const handleGoogleError = () => {
    setErrorMessage('ההתחברות עם Google נכשלה, יש לנסות שוב');
  };

  // User finished the prompt (verified or skipped)
  const handlePromptDone = (user: User) => {
    setStoredUser(user);
    onRegisterSuccess(user);
  };

  return (
    <>
      {/* Post-register verification prompt */}
      {pendingUser && (
        <PostRegisterVerifyPrompt
          user={pendingUser}
          onDone={handlePromptDone}
        />
      )}

      <div className="flex-1 flex flex-col lg:flex-row items-center justify-center gap-6 lg:gap-10 p-4 bg-slate-950 relative overflow-hidden">
        {/* Glow */}
        <div className="absolute top-1/4 -right-20 w-96 h-96 bg-indigo-600/10 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute bottom-1/4 -left-20 w-96 h-96 bg-violet-600/10 rounded-full blur-3xl pointer-events-none" />

        <div className="w-full max-w-md bg-slate-900/90 border border-slate-800 rounded-3xl p-8 shadow-2xl backdrop-blur-md relative z-10">
          <div className="text-center mb-8">
            <Logo size={64} className="mx-auto mb-4 rounded-2xl text-slate-950 shadow-xl shadow-indigo-600/25" />
            <h1 className="text-2xl font-black text-white tracking-tight">
              יצירת חשבון ב-FocusTube
            </h1>
            <p className="text-sm text-slate-400 mt-1">
              הצטרפות לסביבת למידה חכמה ומדויקת
            </p>
          </div>

          {errorMessage && (
            <div className="flex items-start gap-2.5 p-3.5 mb-6 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-sm">
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-300 mb-1.5">
                שם מלא או כינוי
              </label>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="שם פרטי ושם משפחה"
                required
                disabled={isLoading}
                className="w-full px-4 py-3 bg-slate-950 border border-slate-800 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition-colors"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-300 mb-1.5">
                כתובת אימייל
              </label>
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
                maxLength={PASSWORD_MAX_LENGTH}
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
                <span>הרשמה למערכת</span>
              )}
            </button>
          </form>

          <GoogleSignInButton
            isLoading={isLoading}
            onCredential={handleGoogleCredential}
            onError={handleGoogleError}
          />

          <div className="mt-6 pt-6 border-t border-slate-800/80 text-center">
            <p className="text-sm text-slate-400">
              כבר יש לך חשבון?{' '}
              <button
                onClick={onNavigateToLogin}
                className="text-indigo-400 hover:text-indigo-300 font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <span>להתחברות</span>
                <ArrowLeft className="w-3.5 h-3.5" />
              </button>
            </p>
          </div>
        </div>
        <aside className="relative z-10 w-full max-w-md lg:w-48 lg:max-w-none">
          <h2 className="mb-3 text-center text-sm font-semibold text-slate-300 lg:text-right">
            כדאי להכיר
          </h2>
          <nav aria-label="מידע משפטי" className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1">
            <LegalLinks onNavigate={onNavigateToLegal} />
          </nav>
        </aside>
      </div>
    </>
  );
};
