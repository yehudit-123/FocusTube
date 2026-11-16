/**
 * UserAvatar — displays a user's profile picture as a circle.
 * Falls back to a colored circle with the first letter of the display name.
 */

import React from 'react';

interface UserAvatarProps {
  displayName: string;
  avatarUrl?: string | null;
  /** Tailwind size classes, e.g. "w-8 h-8". Defaults to "w-8 h-8". */
  size?: string;
  /** Extra classes added to the outer element */
  className?: string;
}

/** Deterministic color from a string — always returns the same color for the same name */
function getAvatarColor(name: string): string {
  const colors = [
    'bg-indigo-500',
    'bg-violet-500',
    'bg-sky-500',
    'bg-emerald-500',
    'bg-amber-500',
    'bg-rose-500',
    'bg-teal-500',
    'bg-orange-500',
    'bg-pink-500',
    'bg-cyan-500',
  ];
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) & 0xffff;
  }
  return colors[hash % colors.length];
}

export const UserAvatar: React.FC<UserAvatarProps> = ({
  displayName,
  avatarUrl,
  size = 'w-8 h-8',
  className = '',
}) => {
  const firstLetter = (displayName || '?')[0].toUpperCase();
  const colorClass = getAvatarColor(displayName || '');

  if (avatarUrl) {
    return (
      <img
        src={avatarUrl}
        alt={displayName}
        className={`${size} rounded-full object-cover shrink-0 ${className}`}
      />
    );
  }

  return (
    <div
      className={`${size} ${colorClass} rounded-full flex items-center justify-center shrink-0 text-white font-bold select-none ${className}`}
      aria-label={displayName}
    >
      <span className="leading-none" style={{ fontSize: 'clamp(10px, 45%, 18px)' }}>
        {firstLetter}
      </span>
    </div>
  );
};
