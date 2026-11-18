import React, { useEffect, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { Logo } from '../components/Logo';

interface LegalViewProps {
  source: 'privacy.html' | 'terms.html';
  title: string;
  onBack: () => void;
  onNavigate: (path: '/privacy' | '/terms') => void;
}

export const LegalView: React.FC<LegalViewProps> = ({ source, title, onBack, onNavigate }) => {
  const [content, setContent] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    fetch(`/${source}`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(`לא ניתן לטעון את ${title} (שגיאה ${response.status})`);
        }
        const documentText = await response.text();
        const legalDocument = new DOMParser().parseFromString(documentText, 'text/html');
        const main = legalDocument.querySelector('main');
        if (!main) throw new Error(`לא נמצא תוכן עבור ${title}`);
        setContent(main.innerHTML);
      })
      .catch((loadError: Error) => {
        if (loadError.name !== 'AbortError') setError(loadError.message);
      });

    return () => controller.abort();
  }, [source, title]);

  const handleContentClick = (event: React.MouseEvent<HTMLDivElement>) => {
    if (!(event.target instanceof Element)) return;
    const link = event.target.closest('a');
    const href = link?.getAttribute('href');
    if (href === '/privacy.html' || href === '/terms.html') {
      event.preventDefault();
      onNavigate(href === '/privacy.html' ? '/privacy' : '/terms');
    }
  };

  return (
    <div className="flex-1 bg-slate-950 px-4 py-8 text-slate-200 sm:py-12" dir="rtl">
      <div className="mx-auto max-w-4xl">
        <header className="mb-8 flex items-center justify-between gap-4 border-b border-slate-800 pb-5">
          <div className="flex items-center gap-3">
            <Logo size={40} className="shrink-0 text-slate-950" />
            <div>
              <p className="font-bold text-white">FocusTube</p>
              <p className="text-sm text-slate-400">{title}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onBack}
            className="inline-flex shrink-0 items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 text-sm font-medium text-slate-100 transition-colors hover:border-indigo-500 hover:bg-slate-800"
          >
            <ArrowRight className="h-4 w-4" />
            חזרה
          </button>
        </header>

        {error ? (
          <p role="alert" className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-4 text-rose-200">
            {error}
          </p>
        ) : content === null ? (
          <p role="status" className="py-12 text-center text-slate-400">טוען...</p>
        ) : (
          <div
            className="legal-content"
            onClick={handleContentClick}
            dangerouslySetInnerHTML={{ __html: content }}
          />
        )}
      </div>
    </div>
  );
};
