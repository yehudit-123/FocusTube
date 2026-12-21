/**
 * FocusTube Top Navigation Bar (RTL Hebrew) - Responsive with mobile hamburger menu
 */

import React, { useState } from 'react';
import { NavLink } from 'react-router-dom';
import { User } from '../types';
import { BookOpen, Video, Users, History, LogOut, Menu, X } from 'lucide-react';
import { UserAvatar } from './UserAvatar';
import { Logo } from './Logo';

interface NavbarProps {
  user: User | null;
  onLogout: () => void;
  onOpenProfile: () => void;
  onLogin: () => void;
  onRegister: () => void;
}

const navLinkClass = ({ isActive }: { isActive: boolean }) =>
  `flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-all ${isActive
    ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/30'
    : 'text-slate-300 hover:text-white hover:bg-slate-800/80'
  }`;

const mobileNavLinkClass = ({ isActive }: { isActive: boolean }) =>
  `flex items-center gap-3 px-4 py-3 rounded-xl text-base font-medium transition-all ${isActive
    ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/30'
    : 'text-slate-300 hover:text-white hover:bg-slate-800/80'
  }`;

export const Navbar: React.FC<NavbarProps> = ({
  user,
  onLogout,
  onOpenProfile,
  onLogin,
  onRegister,
}) => {
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  const closeMobileMenu = () => setIsMobileMenuOpen(false);

  return (
    <header className="sticky top-0 z-40 bg-slate-900/90 backdrop-blur-md border-b border-slate-800">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16">
          {/* Logo */}
          <NavLink to="/library" className="flex items-center gap-3 shrink-0" onClick={closeMobileMenu}>
            <Logo size={40} className="rounded-xl text-slate-950 shadow-lg shadow-indigo-500/25" />
            <div>
              <span className="text-xl font-bold bg-gradient-to-l from-indigo-400 to-violet-200 bg-clip-text text-transparent">
                FocusTube
              </span>
              <span className="hidden sm:inline-block text-xs text-slate-400 mr-2">
                מיקוד ולמידה
              </span>
            </div>
          </NavLink>

          {/* Desktop Nav Links */}
          <nav className="hidden md:flex items-center gap-1 sm:gap-2">
            <NavLink to="/library" end className={navLinkClass}>
              <BookOpen className="w-4 h-4" />
              <span>ספרייה</span>
            </NavLink>
            <NavLink to="/my-videos" className={navLinkClass}>
              <Video className="w-4 h-4" />
              <span>הסרטונים שלי</span>
            </NavLink>
            <NavLink to="/classes" className={navLinkClass}>
              <Users className="w-4 h-4" />
              <span>כיתות</span>
            </NavLink>
            <NavLink to="/history" className={navLinkClass}>
              <History className="w-4 h-4" />
              <span>היסטוריה</span>
            </NavLink>
          </nav>

          {/* Desktop User Controls */}
          <div className="hidden md:flex items-center gap-3">
            {user ? (
              <>
                <button
                  onClick={onOpenProfile}
                  className="flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm text-slate-300 hover:text-white hover:bg-slate-800 transition-colors border border-slate-700/60"
                  title="הגדרות פרופיל משתמש"
                >
                  <UserAvatar
                    displayName={user.display_name || 'משתמש'}
                    avatarUrl={user.avatar_url}
                    size="w-6 h-6"
                  />
                  <span className="max-w-[120px] truncate font-medium">
                    {user.display_name || 'משתמש'}
                  </span>
                </button>

                <button
                  onClick={onLogout}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm text-rose-300 hover:text-white hover:bg-rose-600/20 border border-rose-500/30 transition-colors"
                  title="התנתקות מהחשבון"
                >
                  <LogOut className="w-4 h-4" />
                  <span className="hidden sm:inline">התנתקות</span>
                </button>
              </>
            ) : (
              <>
                <button
                  onClick={onLogin}
                  className="px-3 py-1.5 rounded-lg text-sm text-slate-200 hover:text-white border border-slate-700/60 hover:bg-slate-800 transition-colors"
                >
                  התחברות
                </button>
                <button
                  onClick={onRegister}
                  className="px-3 py-1.5 rounded-lg text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-500 transition-colors"
                >
                  הרשמה
                </button>
              </>
            )}
          </div>

          {/* Mobile: User controls + Hamburger */}
          <div className="flex md:hidden items-center gap-2">
            {user ? (
              <button
                onClick={onOpenProfile}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-sm text-slate-300 hover:text-white hover:bg-slate-800 transition-colors border border-slate-700/60"
                title="פרופיל"
              >
                <UserAvatar
                  displayName={user.display_name || 'משתמש'}
                  avatarUrl={user.avatar_url}
                  size="w-6 h-6"
                />
                <span className="max-w-[80px] truncate font-medium text-xs">
                  {user.display_name || 'משתמש'}
                </span>
              </button>
            ) : (
              <>
                <button
                  onClick={onLogin}
                  className="px-2 py-1.5 rounded-lg text-xs text-slate-200 border border-slate-700/60"
                >
                  התחברות
                </button>
                <button
                  onClick={onRegister}
                  className="px-2 py-1.5 rounded-lg text-xs font-medium text-white bg-indigo-600"
                >
                  הרשמה
                </button>
              </>
            )}
            <button
              onClick={() => setIsMobileMenuOpen((prev) => !prev)}
              className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition-colors"
              aria-label={isMobileMenuOpen ? 'סגירת תפריט' : 'פתיחת תפריט'}
            >
              {isMobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile Dropdown Menu */}
      {isMobileMenuOpen && (
        <div className="md:hidden border-t border-slate-800 bg-slate-900/95 backdrop-blur-md">
          <div className="max-w-7xl mx-auto px-4 py-3 space-y-1">
            <NavLink to="/library" end className={mobileNavLinkClass} onClick={closeMobileMenu}>
              <BookOpen className="w-5 h-5" />
              <span>ספרייה</span>
            </NavLink>
            <NavLink to="/my-videos" className={mobileNavLinkClass} onClick={closeMobileMenu}>
              <Video className="w-5 h-5" />
              <span>הסרטונים שלי</span>
            </NavLink>
            <NavLink to="/classes" className={mobileNavLinkClass} onClick={closeMobileMenu}>
              <Users className="w-5 h-5" />
              <span>כיתות</span>
            </NavLink>
            <NavLink to="/history" className={mobileNavLinkClass} onClick={closeMobileMenu}>
              <History className="w-5 h-5" />
              <span>היסטוריה</span>
            </NavLink>

            {user && (
              <div className="pt-2 mt-2 border-t border-slate-800">
                <button
                  onClick={() => { onLogout(); closeMobileMenu(); }}
                  className="w-full flex items-center gap-3 px-4 py-3 rounded-xl text-base font-medium text-rose-300 hover:text-white hover:bg-rose-600/20 transition-colors"
                >
                  <LogOut className="w-5 h-5" />
                  <span>התנתקות</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </header>
  );
};
