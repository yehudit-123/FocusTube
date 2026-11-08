/**
 * FocusTube - the main navigation sidebar (right side, RTL): solid blue in the light
 * theme, navy in the dark one. Used as the desktop rail (collapsible) and inside the
 * mobile drawer (always expanded). Same routes and callbacks as the old top Navbar.
 */

import React from 'react';
import { NavLink } from 'react-router-dom';
import type { LucideIcon } from 'lucide-react';
import { BookOpen, Brain, History, LogOut, Users, Video, X } from 'lucide-react';
import { User } from '../../types';
import { Avatar, CountBadge, DirIcon, ThemeSwitcher, Tooltip, cn, rovingIndex } from '../ui';

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { to: '/library', label: 'ספרייה', icon: BookOpen, end: true },
  { to: '/my-videos', label: 'הסרטונים שלי', icon: Video },
  { to: '/classes', label: 'כיתות', icon: Users },
  { to: '/history', label: 'היסטוריה', icon: History },
];

const requestsLabel = (count: number) =>
  count === 1 ? 'כיתה אחת עם בקשות הצטרפות ממתינות' : `${count} כיתות עם בקשות הצטרפות ממתינות`;

// Shared look of every row in the sidebar (links and buttons).
const rowClasses = (collapsed: boolean) =>
  cn(
    'relative flex h-11 shrink-0 items-center gap-3 rounded-item text-small transition-colors cursor-pointer focus-visible:outline-sidebar-focus',
    collapsed ? 'w-11 justify-center' : 'w-full px-3'
  );

// Tooltips only where the text is hidden (collapsed rail); they open toward the page.
const WithTooltip: React.FC<{ show: boolean; label: string; children: React.ComponentProps<typeof Tooltip>['children'] }> = ({ show, label, children }) =>
  show ? <Tooltip label={label} side="end" describe={false}>{children}</Tooltip> : children;

interface SidebarProps {
  id: string;
  user: User;
  collapsed: boolean;
  classesWithRequests: number;
  onLogout: () => void;
  onOpenProfile: () => void;
  onToggle?: () => void; // desktop rail
  onClose?: () => void; // mobile drawer
}

export const Sidebar: React.FC<SidebarProps> = ({
  id,
  user,
  collapsed,
  classesWithRequests,
  onLogout,
  onOpenProfile,
  onToggle,
  onClose,
}) => {
  const displayName = user.display_name || 'משתמש';

  // Arrow Up/Down move between the nav links (Tab still works as usual).
  const handleNavKeyDown = (e: React.KeyboardEvent<HTMLUListElement>) => {
    const links = Array.from(e.currentTarget.querySelectorAll<HTMLAnchorElement>('a'));
    const index = links.findIndex((link) => link === document.activeElement);
    if (index < 0) return;
    const next = rovingIndex(e, index, links.length, 'vertical');
    if (next === null) return;
    e.preventDefault();
    links[next].focus();
  };

  return (
    <aside
      id={id}
      className={cn(
        'flex h-full flex-col gap-4 bg-sidebar px-3 py-4 text-sidebar-ink motion-safe:transition-[width] motion-safe:duration-200',
        collapsed ? 'w-[72px] items-center' : 'w-[248px]'
      )}
    >
      {/* Brand */}
      <div className={cn('flex items-center gap-2', collapsed ? 'flex-col' : '')}>
        <NavLink
          to="/library"
          aria-label={collapsed ? 'FocusTube - לספרייה' : undefined}
          className={cn('flex min-w-0 flex-1 items-center gap-3 rounded-item p-1 focus-visible:outline-sidebar-focus', collapsed && 'justify-center')}
        >
          <span className="flex size-10 shrink-0 items-center justify-center rounded-item bg-sidebar-active text-sidebar-active-ink">
            <Brain aria-hidden="true" className="size-6" />
          </span>
          {!collapsed && (
            <span className="min-w-0">
              <span className="block text-heading leading-tight">FocusTube</span>
              <span className="block text-caption">מיקוד ולמידה</span>
            </span>
          )}
        </NavLink>
        {onClose && (
          <button type="button" onClick={onClose} className={cn(rowClasses(false), 'w-auto hover:bg-sidebar-hover')}>
            <X aria-hidden="true" className="size-5" />
            סגור תפריט
          </button>
        )}
      </div>

      {/* Main navigation */}
      <nav aria-label="ניווט ראשי" className="flex-1">
        <ul onKeyDown={handleNavKeyDown} className={cn('space-y-1', collapsed && 'flex flex-col items-center')}>
          {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => {
            const badge = to === '/classes' && classesWithRequests > 0 ? classesWithRequests : 0;
            return (
              <li key={to} className={collapsed ? '' : 'w-full'}>
                <WithTooltip show={collapsed} label={label}>
                  <NavLink
                    to={to}
                    end={end}
                    className={({ isActive }) =>
                      cn(
                        rowClasses(collapsed),
                        // Active: inverted pill, bold, and a bar on the outer edge - never color alone.
                        isActive
                          ? 'bg-sidebar-active font-bold text-sidebar-active-ink before:absolute before:inset-y-2 before:-start-3 before:w-1 before:rounded-full before:bg-sidebar-indicator'
                          : 'font-medium text-sidebar-ink hover:bg-sidebar-hover'
                      )
                    }
                  >
                    <Icon aria-hidden="true" className="size-5 shrink-0" />
                    <span className={collapsed ? 'sr-only' : 'flex-1 truncate'}>{label}</span>
                    {badge > 0 && (
                      <CountBadge
                        count={badge}
                        label={requestsLabel(badge)}
                        onSidebar
                        className={collapsed ? 'absolute -top-1.5 -end-1.5' : ''}
                      />
                    )}
                  </NavLink>
                </WithTooltip>
              </li>
            );
          })}
        </ul>
      </nav>

      {/* Footer: theme, profile, logout, collapse */}
      <div className={cn('space-y-1 border-t border-sidebar-hover pt-4', collapsed && 'flex flex-col items-center')}>
        <div className={collapsed ? '' : 'pb-2'}>
          <ThemeSwitcher onSidebar compact={collapsed} />
        </div>

        <WithTooltip show={collapsed} label={`פרופיל: ${displayName}`}>
          <button
            type="button"
            onClick={onOpenProfile}
            aria-label={collapsed ? `פרופיל: ${displayName}` : undefined}
            className={cn(rowClasses(collapsed), 'font-medium text-sidebar-ink hover:bg-sidebar-hover')}
          >
            <Avatar name={displayName} size="sm" />
            {!collapsed && (
              <span className="min-w-0 flex-1 text-start">
                <span className="block truncate font-bold">{displayName}</span>
                <span className="block text-caption">פרופיל</span>
              </span>
            )}
          </button>
        </WithTooltip>

        <WithTooltip show={collapsed} label="התנתק">
          <button
            type="button"
            onClick={onLogout}
            aria-label={collapsed ? 'התנתק' : undefined}
            className={cn(rowClasses(collapsed), 'font-medium text-sidebar-ink hover:bg-sidebar-hover')}
          >
            <LogOut aria-hidden="true" className="size-5 shrink-0" />
            {!collapsed && <span>התנתק</span>}
          </button>
        </WithTooltip>

        {onToggle && (
          <WithTooltip show={collapsed} label="הרחב תפריט">
            <button
              type="button"
              onClick={onToggle}
              aria-expanded={!collapsed}
              aria-controls={id}
              aria-label={collapsed ? 'הרחב תפריט' : undefined}
              className={cn(rowClasses(collapsed), 'font-medium text-sidebar-ink hover:bg-sidebar-hover')}
            >
              <DirIcon name={collapsed ? 'expand' : 'collapse'} className="size-5 shrink-0" />
              {!collapsed && <span>כווץ תפריט</span>}
            </button>
          </WithTooltip>
        )}
      </div>
    </aside>
  );
};
