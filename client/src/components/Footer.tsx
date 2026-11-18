import React from 'react';

interface FooterProps {
  onNavigate: (path: '/privacy' | '/terms') => void;
}

export const Footer: React.FC<FooterProps> = ({ onNavigate }) => {
  const handleNavigate = (
    event: React.MouseEvent<HTMLAnchorElement>,
    path: '/privacy' | '/terms',
  ) => {
    event.preventDefault();
    onNavigate(path);
  };

  return (
    <footer
      dir="rtl"
      className="border-t border-slate-700 bg-slate-900 py-4 text-center text-sm text-slate-300"
    >
      <span>© {new Date().getFullYear()} FocusTube</span>
      <span className="mx-2 text-slate-500">·</span>
      <a
        href="/terms"
        onClick={(event) => handleNavigate(event, '/terms')}
        className="underline decoration-slate-500 underline-offset-4 transition-colors hover:text-white"
      >
        תנאי שימוש
      </a>
      <span className="mx-2 text-slate-500">·</span>
      <a
        href="/privacy"
        onClick={(event) => handleNavigate(event, '/privacy')}
        className="underline decoration-slate-500 underline-offset-4 transition-colors hover:text-white"
      >
        מדיניות פרטיות
      </a>
    </footer>
  );
};
