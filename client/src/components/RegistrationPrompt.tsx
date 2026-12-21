import React from 'react';
import { UserPlus, X } from 'lucide-react';

interface RegistrationPromptProps {
  onRegister: () => void;
  onClose: () => void;
}

export const RegistrationPrompt: React.FC<RegistrationPromptProps> = ({ onRegister, onClose }) => (
  <div
    className="fixed inset-0 z-[70] flex items-center-safe justify-center overflow-y-auto p-4 bg-black/80 backdrop-blur-sm"
    dir="rtl"
  >
    <section
      role="dialog"
      aria-modal="true"
      aria-labelledby="registration-prompt-title"
      className="relative w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-6 text-center shadow-2xl"
    >
      <button
        type="button"
        onClick={onClose}
        aria-label="סגירה והרשמה אחר כך"
        className="absolute left-3 top-3 rounded-lg p-2 text-slate-400 transition-colors hover:bg-slate-800 hover:text-white"
      >
        <X className="h-5 w-5" />
      </button>
      <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-indigo-500/30 bg-indigo-600/20 text-indigo-300">
        <UserPlus className="h-6 w-6" />
      </div>
      <h2 id="registration-prompt-title" className="text-xl font-bold text-white">
        נדרשת הרשמה
      </h2>
      <p className="mt-3 text-sm leading-relaxed text-slate-300">
        כדי לגשת למשאב הזה, צריך ליצור חשבון FocusTube. לאחר ההרשמה נחזיר אותך לכאן.
      </p>
      <button
        type="button"
        autoFocus
        onClick={onRegister}
        className="mt-6 w-full rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-indigo-500"
      >
        מעבר להרשמה
      </button>
      <button
        type="button"
        onClick={onClose}
        className="mt-3 w-full rounded-xl px-5 py-2.5 text-sm font-medium text-slate-300 transition-colors hover:bg-slate-800 hover:text-white"
      >
        הרשמה אחר כך
      </button>
    </section>
  </div>
);
