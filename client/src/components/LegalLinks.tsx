import React from 'react';

interface LegalLinksProps {
  onNavigate: (path: '/privacy' | '/terms') => void;
  compact?: boolean;
}

export const LegalLinks: React.FC<LegalLinksProps> = ({ onNavigate, compact = false }) => {
  const handleNavigate = (
    event: React.MouseEvent<HTMLAnchorElement>,
    path: '/privacy' | '/terms',
  ) => {
    event.preventDefault();
    onNavigate(path);
  };

  return (
    <>
      <a
        href="/terms"
        onClick={(event) => handleNavigate(event, '/terms')}
        className={compact
          ? 'text-xs text-slate-400 transition-colors hover:text-white'
          : 'rounded-lg border border-slate-700/80 bg-slate-950/60 px-4 py-3 text-sm text-slate-300 transition-colors hover:border-indigo-500/60 hover:text-white'}
      >
        תנאי שימוש
      </a>
      <a
        href="/privacy"
        onClick={(event) => handleNavigate(event, '/privacy')}
        className={compact
          ? 'text-xs text-slate-400 transition-colors hover:text-white'
          : 'rounded-lg border border-slate-700/80 bg-slate-950/60 px-4 py-3 text-sm text-slate-300 transition-colors hover:border-indigo-500/60 hover:text-white'}
      >
        מדיניות פרטיות
      </a>
    </>
  );
};
