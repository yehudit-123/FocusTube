/**
 * FocusTube - Student card of a class (Students tab grid and the "by student" grid of
 * the viewing data tab), plus the shared avatar.
 */

import React, { useState } from 'react';
import { ClassMember } from '../../types';
import { CalendarDays, Crown } from 'lucide-react';

const initials = (name: string) =>
  name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase() || '?';

const AVATAR_TONES = {
  indigo: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
  amber: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  purple: 'bg-purple-500/15 text-purple-300 border-purple-500/30',
};

const AVATAR_SIZES = { md: 'w-10 h-10 text-sm', lg: 'w-14 h-14 text-base' };

// Shows the profile image when there is one, otherwise (or if it fails to load) the initials.
export const Avatar: React.FC<{
  name: string;
  imageUrl?: string | null;
  tone?: keyof typeof AVATAR_TONES;
  size?: keyof typeof AVATAR_SIZES;
}> = ({ name, imageUrl, tone = 'indigo', size = 'md' }) => {
  const [failed, setFailed] = useState(false);
  const classes = `${AVATAR_SIZES[size]} shrink-0 rounded-full border flex items-center justify-center font-bold overflow-hidden ${AVATAR_TONES[tone]}`;
  if (imageUrl && !failed) {
    return (
      <div className={classes}>
        <img src={imageUrl} alt="" className="w-full h-full object-cover" onError={() => setFailed(true)} />
      </div>
    );
  }
  return <div className={classes}>{initials(name)}</div>;
};

interface StudentCardProps {
  member: ClassMember;
  isCurrentUser?: boolean;
  isTeacherClass: boolean;
  onOpen?: () => void; // makes the card clickable
  actions?: React.ReactNode; // e.g. the remove button; clicks here never open the card
  footer?: React.ReactNode;
}

export const StudentCard: React.FC<StudentCardProps> = ({
  member,
  isCurrentUser = false,
  isTeacherClass,
  onOpen,
  actions,
  footer,
}) => {
  const clickableProps = onOpen
    ? {
        role: 'button',
        tabIndex: 0,
        onClick: onOpen,
        onKeyDown: (e: React.KeyboardEvent) => {
          if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            onOpen();
          }
        },
        'aria-label': `נתוני הצפייה של ${member.display_name}`,
      }
    : {};

  return (
    <div
      {...clickableProps}
      className={`flex flex-col gap-3 p-4 rounded-2xl bg-slate-950 border border-slate-800 transition-all ${
        onOpen ? 'cursor-pointer hover:border-indigo-500/60 hover:bg-slate-900 focus:outline-none focus-visible:border-indigo-500' : ''
      }`}
    >
      <div className="flex items-start gap-3">
        <Avatar name={member.display_name} imageUrl={member.avatar_url} tone={member.is_owner ? 'purple' : 'indigo'} size="lg" />
        <div className="flex-1 min-w-0 space-y-0.5">
          <p className="text-sm font-bold text-white truncate">
            {member.display_name}
            {isCurrentUser && <span className="text-xs font-normal text-slate-400"> (את/ה)</span>}
          </p>
          {member.email && <p className="text-xs text-slate-400 font-mono truncate" dir="ltr">{member.email}</p>}
          {member.created_at && (
            <p className="flex items-center gap-1 text-[11px] text-slate-500">
              <CalendarDays className="w-3 h-3" />
              ב־FocusTube מאז {new Date(member.created_at).toLocaleDateString('he-IL', { month: 'short', year: 'numeric' })}
            </p>
          )}
        </div>
        {member.is_owner && (
          <span className="shrink-0 flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-purple-500/20 text-purple-300 border border-purple-500/30">
            <Crown className="w-3 h-3" />
            {isTeacherClass ? 'מורה' : 'יוצר/ת הקבוצה'}
          </span>
        )}
      </div>

      {footer}

      {actions && (
        <div
          className="flex items-center justify-end gap-1.5 pt-2 border-t border-slate-800/60"
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => e.stopPropagation()}
        >
          {actions}
        </div>
      )}
    </div>
  );
};
