/**
 * FocusTube - app shell: skip link, the collapsible right sidebar (desktop), the top
 * bar + navigation drawer (mobile), and the main content area.
 *
 * Besides layout state, it loads one number for the sidebar: how many of the user's
 * classes have pending join requests. That's one read-only GET /api/classes on login
 * and on each navigation, with no polling.
 */

import React, { useEffect, useRef, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { Brain, Menu } from 'lucide-react';
import { User } from '../../types';
import { api } from '../../services/api';
import { Button, useFocusTrap } from '../ui';
import { Sidebar } from './Sidebar';

const SIDEBAR_STORAGE_KEY = 'FocusTube_sidebar';
const WIDE_SCREEN_QUERY = '(min-width: 1280px)';
const DRAWER_SCREEN_QUERY = '(max-width: 767px)';

// Temporary: screens not migrated yet expect the old dark page and light text. Removed
// route by route as each screen moves to the tokens, and gone by the cleanup step.
const LEGACY_SCREEN_CLASSES = 'bg-slate-950 text-slate-100';

// The saved choice, otherwise expanded on wide screens and collapsed below.
function initialCollapsed(): boolean {
  try {
    const saved = localStorage.getItem(SIDEBAR_STORAGE_KEY);
    if (saved === 'collapsed') return true;
    if (saved === 'expanded') return false;
  } catch {
    // Blocked storage: use the screen-width default.
  }
  try {
    return !window.matchMedia(WIDE_SCREEN_QUERY).matches;
  } catch {
    return false;
  }
}

interface AppShellProps {
  user: User;
  onLogout: () => void;
  onOpenProfile: () => void;
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({ user, onLogout, onOpenProfile, children }) => {
  const location = useLocation();
  const [collapsed, setCollapsed] = useState(initialCollapsed);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [classesWithRequests, setClassesWithRequests] = useState(0);
  const drawerRef = useRef<HTMLDivElement | null>(null);
  const mainRef = useRef<HTMLElement | null>(null);

  const toggleCollapsed = () => {
    const next = !collapsed;
    setCollapsed(next);
    try {
      localStorage.setItem(SIDEBAR_STORAGE_KEY, next ? 'collapsed' : 'expanded');
    } catch {
      // Not remembered; the choice still applies for this visit.
    }
  };

  // Classes the user owns that have join requests waiting (the orange sidebar badge).
  useEffect(() => {
    let active = true;
    api.getClasses()
      .then((classes) => {
        if (active) {
          setClassesWithRequests(classes.filter((c) => c.membership === 'owner' && c.join_requests.length > 0).length);
        }
      })
      .catch(() => {
        // The badge just keeps its last value.
      });
    return () => {
      active = false;
    };
  }, [location.pathname]);

  // The drawer closes on navigation, and when the screen grows past the drawer layout.
  useEffect(() => {
    setIsDrawerOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!isDrawerOpen) return;
    let media: MediaQueryList | null = null;
    const handleChange = () => {
      if (media && !media.matches) setIsDrawerOpen(false);
    };
    try {
      media = window.matchMedia(DRAWER_SCREEN_QUERY);
      media.addEventListener('change', handleChange);
    } catch {
      media = null;
    }
    return () => media?.removeEventListener('change', handleChange);
  }, [isDrawerOpen]);

  useFocusTrap(isDrawerOpen, drawerRef, { onEscape: () => setIsDrawerOpen(false) });

  const skipToContent = (e: React.MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    mainRef.current?.focus();
  };

  return (
    <div className="flex min-h-screen bg-canvas text-ink">
      <a
        href="#main-content"
        onClick={skipToContent}
        className="sr-only focus:not-sr-only focus:fixed focus:start-3 focus:top-3 focus:z-[60] focus:rounded-full focus:bg-surface focus:px-4 focus:py-2 focus:text-small focus:font-bold focus:text-primary focus:shadow-raised"
      >
        דלג לתוכן הראשי
      </a>

      {/* Desktop rail (the right side in RTL) */}
      <div className="sticky top-0 hidden h-screen shrink-0 md:block">
        <Sidebar
          id="app-sidebar"
          user={user}
          collapsed={collapsed}
          classesWithRequests={classesWithRequests}
          onLogout={onLogout}
          onOpenProfile={onOpenProfile}
          onToggle={toggleCollapsed}
        />
      </div>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile top bar */}
        <header className="sticky top-0 z-40 flex h-14 items-center gap-3 border-b border-border bg-surface px-4 md:hidden">
          <NavLink to="/library" className="flex items-center gap-2 rounded-item text-ink">
            <span className="flex size-9 items-center justify-center rounded-item bg-primary text-on-primary">
              <Brain aria-hidden="true" className="size-5" />
            </span>
            <span className="text-heading">FocusTube</span>
          </NavLink>
          <Button
            variant="secondary"
            size="sm"
            icon={Menu}
            className="ms-auto"
            aria-expanded={isDrawerOpen}
            aria-controls="app-drawer"
            onClick={() => setIsDrawerOpen(true)}
          >
            תפריט
          </Button>
        </header>

        <main id="main-content" ref={mainRef} tabIndex={-1} className={`min-w-0 flex-1 pb-16 focus:outline-none ${LEGACY_SCREEN_CLASSES}`}>
          {children}
        </main>
      </div>

      {/* Mobile navigation drawer, from the right */}
      {isDrawerOpen && (
        <div className="fixed inset-0 z-50 md:hidden">
          <div aria-hidden="true" className="absolute inset-0 bg-scrim animate-enter" onClick={() => setIsDrawerOpen(false)} />
          <div
            ref={drawerRef}
            id="app-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="תפריט ניווט"
            className="absolute inset-y-0 start-0 max-w-[85vw] shadow-modal animate-enter"
          >
            <Sidebar
              id="app-drawer-sidebar"
              user={user}
              collapsed={false}
              classesWithRequests={classesWithRequests}
              onLogout={onLogout}
              onOpenProfile={() => {
                setIsDrawerOpen(false);
                onOpenProfile();
              }}
              onClose={() => setIsDrawerOpen(false)}
            />
          </div>
        </div>
      )}
    </div>
  );
};
