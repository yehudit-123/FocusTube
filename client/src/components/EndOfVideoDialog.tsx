import React, { useState } from 'react';
import { CheckCircle2, Download, Mail, PencilLine, X } from 'lucide-react';

interface EndOfVideoDialogProps {
  onOpenQuiz: () => boolean;
  onDownloadPdf: () => Promise<void>;
  onEmailPdf: () => Promise<void>;
  onSkip?: () => void; // the "to history" link (end of a session only)
  onClose: () => void;
  // Defaults: the end-of-session texts. The class teacher's menu has its own.
  title?: string;
  description?: string;
}

export const EndOfVideoDialog: React.FC<EndOfVideoDialogProps> = ({
  onOpenQuiz,
  onDownloadPdf,
  onEmailPdf,
  onSkip,
  onClose,
  title = 'הסשן הסתיים!',
  description = 'אפשר עכשיו לענות על מבחן המסכם את השאלות שנוצרו לסרטון או לייצא אותן לקובץ.',
}) => {
  const [isWorking, setIsWorking] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const runAction = async (action: () => Promise<void>, successMessage: string) => {
    setIsWorking(true);
    setError(null);
    setNotice(null);
    try {
      await action();
      setNotice(successMessage);
    } catch (err: any) {
      setError(err?.message || 'הפעולה נכשלה');
    } finally {
      setIsWorking(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center-safe justify-center overflow-y-auto p-4 bg-black/80 backdrop-blur-md">
      <div className="w-full max-w-lg rounded-3xl border border-slate-800 bg-slate-900 p-6 sm:p-8 shadow-2xl" dir="rtl">
        <button
          type="button"
          onClick={onClose}
          className="float-left rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-white"
          aria-label="סגירה"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl border border-emerald-500/20 bg-emerald-500/10 text-emerald-400">
          <CheckCircle2 className="h-8 w-8" />
        </div>
        <div className="text-center">
          <h2 className="text-2xl font-bold text-white">{title}</h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-300">
            {description}
          </p>
        </div>

        {error && <p role="alert" className="mt-4 rounded-xl bg-rose-500/10 p-3 text-center text-sm text-rose-300">{error}</p>}
        {notice && <p role="status" className="mt-4 rounded-xl bg-emerald-500/10 p-3 text-center text-sm text-emerald-300">{notice}</p>}

        <div className="mt-6 grid gap-3">
          <button
            type="button"
            disabled={isWorking}
            onClick={() => onOpenQuiz()}
            className="flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
          >
            <PencilLine className="h-4 w-4" />
            מעבר למבחן
          </button>
          <button
            type="button"
            disabled={isWorking}
            onClick={() => void runAction(onDownloadPdf, 'הקובץ הורד בהצלחה')}
            className="flex items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-800 px-5 py-3 text-sm font-medium text-slate-100 hover:bg-slate-700 disabled:opacity-50"
          >
            <Download className="h-4 w-4" />
            הורדת שאלות ב-PDF
          </button>
          <button
            type="button"
            disabled={isWorking}
            onClick={() => void runAction(onEmailPdf, 'המבחן נשליחה למייל')}
            className="flex items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-800 px-5 py-3 text-sm font-medium text-slate-100 hover:bg-slate-700 disabled:opacity-50"
          >
            <Mail className="h-4 w-4" />
            שליחה למייל
          </button>
        </div>

        {onSkip && (
          <button
            type="button"
            onClick={onSkip}
            className="mt-5 w-full text-center text-sm text-slate-400 hover:text-white"
          >
            לדף ההיסטוריה
          </button>
        )}
      </div>
    </div>
  );
};
