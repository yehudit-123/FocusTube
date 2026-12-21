/**
 * FocusTube - Unverified Email Banner
 *
 * Shown below the Navbar when the logged-in user's email is not verified.
 * Disappears immediately after successful verification.
 */

import React from 'react';
import { ShieldAlert } from 'lucide-react';

interface VerificationBannerProps {
  onVerifyClick: () => void;
}

export const VerificationBanner: React.FC<VerificationBannerProps> = ({ onVerifyClick }) => (
  <div
    className="w-full bg-amber-500/15 border-b border-amber-500/30 text-amber-200"
    dir="rtl"
    role="status"
    aria-live="polite"
  >
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2.5 flex items-center justify-between gap-3 flex-wrap">
      <div className="flex items-center gap-2 text-sm">
        <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0" />
        <span>החשבון שלך עדיין לא מאומת</span>
      </div>
      <button
        onClick={onVerifyClick}
        className="px-4 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-900 text-xs font-bold transition-colors shrink-0"
      >
        לאימות עכשיו
      </button>
    </div>
  </div>
);
