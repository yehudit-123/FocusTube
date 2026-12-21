/**
 * FocusTube - User Profile Modal
 * Profile settings, name change, password update, avatar upload, and account deletion.
 */

import React, { useState, useRef } from 'react';
import { User } from '../types';
import { api, setStoredToken, setStoredUser } from '../services/api';
import { X, Key, Trash2, Camera, Loader2 } from 'lucide-react';
import { UserAvatar } from '../components/UserAvatar';
import { QuotaInfo } from '../components/QuotaInfo';
import { PASSWORD_MAX_LENGTH } from '../utils/passwordRules';

interface ProfileModalProps {
  isOpen: boolean;
  user: User | null;
  onClose: () => void;
  onUserUpdated: (user: User) => void;
  onAccountDeleted: () => void;
  onOpenVerification?: () => void;
}

export const ProfileModal: React.FC<ProfileModalProps> = ({
  isOpen,
  user,
  onClose,
  onUserUpdated,
  onAccountDeleted,
  onOpenVerification,
}) => {
  const [displayName, setDisplayName] = useState(user?.display_name || '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');

  const [isLoadingName, setIsLoadingName] = useState(false);
  const [isLoadingPwd, setIsLoadingPwd] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [showConfirmDelete, setShowConfirmDelete] = useState(false);

  const [nameSuccess, setNameSuccess] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const [pwdSuccess, setPwdSuccess] = useState<string | null>(null);
  const [pwdError, setPwdError] = useState<string | null>(null);
  const [isSendingReset, setIsSendingReset] = useState(false);
  const [resetSuccess, setResetSuccess] = useState<string | null>(null);
  const [resetError, setResetError] = useState<string | null>(null);

  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen || !user) return null;

  const handleUpdateName = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!displayName.trim()) return;

    setIsLoadingName(true);
    setNameSuccess(null);
    setNameError(null);

    try {
      const updated = await api.updateMe({ display_name: displayName.trim() });
      setStoredUser(updated);
      onUserUpdated(updated);
      setNameSuccess('השם עודכן בהצלחה');
    } catch (err: any) {
      setNameError(err?.message || 'שגיאה בעדכון השם');
    } finally {
      setIsLoadingName(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if ((user.has_password !== false && !currentPassword) || !newPassword) return;

    if (newPassword.length < 8) {
      setPwdError('סיסמה חדשה חייבת להכיל לפחות 8 תווים');
      return;
    }

    if (newPassword.length > PASSWORD_MAX_LENGTH) {
      setPwdError(`סיסמה חדשה יכולה להכיל לכל היותר ${PASSWORD_MAX_LENGTH} תווים`);
      return;
    }

    if (!/[A-Za-zא-ת]/.test(newPassword)) {
      setPwdError('הסיסמה החדשה חייבת להכיל לפחות אות אחת');
      return;
    }

    if (!/[^A-Za-zא-ת]/.test(newPassword)) {
      setPwdError('הסיסמה החדשה חייבת להכיל לפחות תו אחד שאינו אות (ספרה או סימן)');
      return;
    }

    setIsLoadingPwd(true);
    setPwdSuccess(null);
    setPwdError(null);

    try {
      const authRes = await api.changePassword({
        current_password: currentPassword,
        new_password: newPassword,
      });
      // The old token was revoked; the new one keeps this device logged in.
      setStoredToken(authRes.access_token);
      const updatedUser = { ...user, has_password: true };
      setStoredUser(updatedUser);
      onUserUpdated(updatedUser);
      setPwdSuccess('הסיסמה שונתה בהצלחה');
      setCurrentPassword('');
      setNewPassword('');
    } catch (err: any) {
      setPwdError(err?.message || 'שגיאה בשינוי הסיסמה');
    } finally {
      setIsLoadingPwd(false);
    }
  };

  // Verified accounts change (or set) the password through an emailed link.
  const handleSendResetLink = async () => {
    setIsSendingReset(true);
    setResetSuccess(null);
    setResetError(null);
    try {
      // Same server messages as the Forgot-password page (sent / rate-limited / other).
      const res = await api.requestPasswordReset(user.email);
      setResetSuccess(res.message);
    } catch (err: any) {
      setResetError(err?.message || 'שירות איפוס הסיסמה אינו זמין כרגע');
    } finally {
      setIsSendingReset(false);
    }
  };

  const handleDeleteAccount = async () => {
    setIsDeleting(true);
    try {
      await api.deleteAccount();
      onAccountDeleted();
    } catch (err: any) {
      alert(err?.message || 'שגיאה במחיקת החשבון');
      setIsDeleting(false);
    }
  };

  const handleAvatarFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    // Reset input so the same file can be re-selected after removal
    e.target.value = '';

    setAvatarError(null);
    setIsUploadingAvatar(true);
    try {
      const updated = await api.uploadAvatar(file);
      setStoredUser(updated);
      onUserUpdated(updated);
    } catch (err: any) {
      setAvatarError(err?.message || 'שגיאה בהעלאת התמונה');
    } finally {
      setIsUploadingAvatar(false);
    }
  };

  const handleRemoveAvatar = async () => {
    setAvatarError(null);
    setIsUploadingAvatar(true);
    try {
      const updated = await api.deleteAvatar();
      setStoredUser(updated);
      onUserUpdated(updated);
    } catch (err: any) {
      setAvatarError(err?.message || 'שגיאה במחיקת התמונה');
    } finally {
      setIsUploadingAvatar(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center-safe justify-center overflow-y-auto p-4 bg-black/80 backdrop-blur-sm animate-fade-in">
      <div className="w-full max-w-lg bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-2xl relative space-y-6 max-h-[90vh] overflow-y-auto">
        <button
          onClick={onClose}
          className="absolute top-4 left-4 p-2 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Header with avatar */}
        <div className="flex items-center gap-4">
          {/* Clickable avatar */}
          <div className="relative group shrink-0">
            <UserAvatar
              displayName={user.display_name || 'משתמש'}
              avatarUrl={user.avatar_url}
              size="w-16 h-16"
            />
            {/* Upload overlay */}
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isUploadingAvatar}
              className="absolute inset-0 rounded-full bg-black/50 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
              title="העלאת תמונת פרופיל"
            >
              {isUploadingAvatar
                ? <Loader2 className="w-5 h-5 text-white animate-spin" />
                : <Camera className="w-5 h-5 text-white" />
              }
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              className="hidden"
              onChange={handleAvatarFileChange}
            />
          </div>

          <div className="flex-1 min-w-0">
            <h2 className="text-xl font-bold text-white">הגדרות פרופיל אישי</h2>
            <p className="text-xs text-slate-400 font-mono truncate">{user.email}</p>
            <div className="flex items-center gap-2 mt-1.5 flex-wrap">
              {/* Email verification status */}
              {user.email_verified ? (
                <span className="inline-flex items-center gap-1 text-xs text-emerald-400 font-medium">
                  <svg className="w-3 h-3" viewBox="0 0 12 12" fill="none"><circle cx="6" cy="6" r="6" fill="#10b981" fillOpacity="0.2"/><path d="M3.5 6l1.75 1.75L8.5 4.5" stroke="#34d399" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg>
                  מאומת
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => { onClose(); onOpenVerification?.(); }}
                  className="inline-flex items-center gap-1 text-xs text-amber-400 hover:text-amber-300 font-medium transition-colors border border-amber-500/30 rounded px-1.5 py-0.5"
                >
                  לאימות
                </button>
              )}
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isUploadingAvatar}
                className="text-xs text-indigo-400 hover:text-indigo-300 transition-colors"
              >
                {user.avatar_url ? 'החלפת תמונה' : 'העלאת תמונה'}
              </button>
              {user.avatar_url && (
                <>
                  <span className="text-slate-600 text-xs">·</span>
                  <button
                    type="button"
                    onClick={handleRemoveAvatar}
                    disabled={isUploadingAvatar}
                    className="text-xs text-rose-400 hover:text-rose-300 transition-colors"
                  >
                    הסרת תמונה
                  </button>
                </>
              )}
            </div>
            {avatarError && <p className="text-xs text-rose-400 mt-1">{avatarError}</p>}
          </div>
        </div>

        {/* Quota for processing new videos (fetched each time the profile opens) */}
        <div className="p-4 rounded-2xl bg-slate-950 border border-slate-800 space-y-2">
          <h3 className="text-sm font-bold text-white">מכסת עיבוד סרטונים</h3>
          <QuotaInfo />
        </div>

        {/* 1. Update Display Name */}
        <form onSubmit={handleUpdateName} className="p-4 rounded-2xl bg-slate-950 border border-slate-800 space-y-3">
          <h3 className="text-sm font-bold text-white">עדכון שם מוצג</h3>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="flex-1 px-3.5 py-2 bg-slate-900 border border-slate-800 rounded-xl text-white text-sm focus:outline-none focus:border-indigo-500"
            />
            <button
              type="submit"
              disabled={isLoadingName}
              className="sm:shrink-0 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-sm font-medium transition-colors"
            >
              {isLoadingName ? 'שומר...' : 'עדכן שם'}
            </button>
          </div>
          {nameSuccess && <p className="text-xs text-emerald-400">{nameSuccess}</p>}
          {nameError && <p className="text-xs text-rose-400">{nameError}</p>}
        </form>

        {/* 2. Change Password: verified email -> link by email; otherwise the form below */}
        {user.email_verified ? (
          <div className="p-4 rounded-2xl bg-slate-950 border border-slate-800 space-y-3">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Key className="w-4 h-4 text-indigo-400" />
              <span>{user.has_password === false ? 'הגדרת סיסמה' : 'שינוי סיסמה'}</span>
            </h3>
            <p className="text-xs text-slate-400">
              קישור לבחירת סיסמה חדשה יישלח לכתובת האימייל המאומתת של החשבון.
            </p>
            <button
              type="button"
              onClick={handleSendResetLink}
              disabled={isSendingReset}
              className="w-full py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-xl text-sm font-medium transition-colors disabled:opacity-60"
            >
              {isSendingReset
                ? 'שולח קישור...'
                : user.has_password === false ? 'הגדרת סיסמה' : 'שליחת קישור לאיפוס סיסמה'}
            </button>
            {resetSuccess && <p role="status" className="text-xs text-emerald-400">{resetSuccess}</p>}
            {resetError && <p role="alert" className="text-xs text-rose-400">{resetError}</p>}
          </div>
        ) : (
        <form onSubmit={handleChangePassword} className="p-4 rounded-2xl bg-slate-950 border border-slate-800 space-y-3">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Key className="w-4 h-4 text-indigo-400" />
            <span>שינוי סיסמה</span>
          </h3>
          <div className="space-y-2">
            {user.has_password !== false && (
              <input
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="סיסמה נוכחית"
                dir="ltr"
                className="w-full px-3.5 py-2 bg-slate-900 border border-slate-800 rounded-xl text-white text-sm text-left focus:outline-none focus:border-indigo-500"
              />
            )}
            <input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="סיסמה חדשה (לפחות 8 תווים)"
              maxLength={PASSWORD_MAX_LENGTH}
              dir="ltr"
              className="w-full px-3.5 py-2 bg-slate-900 border border-slate-800 rounded-xl text-white text-sm text-left focus:outline-none focus:border-indigo-500"
            />
          </div>
          <button
            type="submit"
            disabled={isLoadingPwd}
            className="w-full py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-xl text-sm font-medium transition-colors"
          >
            {isLoadingPwd ? 'מעדכן סיסמה...' : 'החלף סיסמה'}
          </button>
          {pwdSuccess && <p className="text-xs text-emerald-400">{pwdSuccess}</p>}
          {pwdError && <p className="text-xs text-rose-400">{pwdError}</p>}
        </form>
        )}

        {/* 3. Delete Account with Confirmation */}
        <div className="p-4 rounded-2xl bg-rose-950/20 border border-rose-900/40 space-y-3">
          <h3 className="text-sm font-bold text-rose-300 flex items-center gap-2">
            <Trash2 className="w-4 h-4" />
            <span>מחיקת חשבון לצמיתות</span>
          </h3>
          <p className="text-xs text-slate-400">
            פעולה זו תמחק לצמיתות את החשבון שלך ואת כל נתוני המדידה והסרטונים שלך.
          </p>

          {showConfirmDelete ? (
            <div className="flex items-center gap-2 pt-2">
              <button
                type="button"
                onClick={handleDeleteAccount}
                disabled={isDeleting}
                className="flex-1 py-2 bg-rose-600 hover:bg-rose-500 text-white rounded-xl text-sm font-bold transition-colors"
              >
                {isDeleting ? 'מוחק חשבון...' : 'אני בטוח/ה, מחק את החשבון'}
              </button>
              <button
                type="button"
                onClick={() => setShowConfirmDelete(false)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-sm transition-colors"
              >
                ביטול
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setShowConfirmDelete(true)}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-rose-400 hover:bg-rose-900/30 border border-rose-800/40 transition-colors"
            >
              מחק את החשבון שלי
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
