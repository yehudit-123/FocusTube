/**
 * FocusTube UI - icons whose direction depends on the reading direction (DESIGN.md §3.2).
 * Icons point the way the user travels: in RTL "back" points right.
 */

import React from 'react';
import { ArrowLeft, ArrowRight, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react';

type DirIconName = 'back' | 'forward' | 'expand' | 'collapse';

const ICONS = {
  rtl: { back: ArrowRight, forward: ChevronLeft, expand: ChevronsLeft, collapse: ChevronsRight },
  ltr: { back: ArrowLeft, forward: ChevronRight, expand: ChevronsRight, collapse: ChevronsLeft },
};

export const DirIcon: React.FC<{ name: DirIconName; className?: string }> = ({ name, className = 'size-4' }) => {
  const Icon = ICONS[document.documentElement.dir === 'ltr' ? 'ltr' : 'rtl'][name];
  return <Icon aria-hidden="true" className={className} />;
};
