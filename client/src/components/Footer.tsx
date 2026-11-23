import React from 'react';
import { Link } from 'react-router-dom';
import { LegalLinks } from './LegalLinks';

interface FooterProps {
  onNavigate: (path: '/privacy' | '/terms') => void;
  showSitemap?: boolean;
}

export const Footer: React.FC<FooterProps> = ({ onNavigate, showSitemap = false }) => {
  if (!showSitemap) {
    return (
      <footer
        dir="rtl"
        className="border-t border-slate-800 bg-slate-900 px-4 py-2 text-xs text-slate-400"
      >
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3">
          <span className="shrink-0">© {new Date().getFullYear()} FocusTube</span>
          <nav aria-label="מידע משפטי" className="flex items-center gap-4">
            <LegalLinks onNavigate={onNavigate} compact />
          </nav>
        </div>
      </footer>
    );
  }

  return (
    <footer
      dir="rtl"
      className="border-t border-slate-800 bg-slate-900 px-4 py-8 text-sm text-slate-300"
    >
      <div className={`mx-auto grid max-w-5xl gap-8 ${showSitemap ? 'sm:grid-cols-2' : ''}`}>
        {showSitemap && (
          <nav aria-label="מפת האתר">
            <h2 className="mb-3 text-sm font-semibold text-white">מפת האתר</h2>
            <ul className="grid grid-cols-2 gap-x-6 gap-y-2">
              <li><Link to="/library" className="transition-colors hover:text-white">ספרייה</Link></li>
              <li><Link to="/my-videos" className="transition-colors hover:text-white">הסרטונים שלי</Link></li>
              <li><Link to="/classes" className="transition-colors hover:text-white">כיתות</Link></li>
              <li><Link to="/history" className="transition-colors hover:text-white">היסטוריה</Link></li>
            </ul>
          </nav>
        )}
        <nav aria-label="מידע משפטי">
          <h2 className="mb-3 text-sm font-semibold text-white">מידע משפטי</h2>
          <div className="flex flex-wrap gap-2">
            <LegalLinks onNavigate={onNavigate} />
          </div>
        </nav>
      </div>
      <div className="mx-auto mt-8 max-w-5xl border-t border-slate-800 pt-4 text-xs text-slate-500">
        © {new Date().getFullYear()} FocusTube
      </div>
    </footer>
  );
};
