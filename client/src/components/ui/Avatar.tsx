/**
 * FocusTube UI - avatar: the profile image when there is one (and it loads), otherwise
 * the initials.
 */

import React, { useState } from 'react';
import { cn } from './utils';

const initials = (name: string) =>
  name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase() || '?';

const TONES = {
  primary: 'bg-primary-tint text-primary',
  accent: 'bg-accent-tint text-accent-ink',
  neutral: 'bg-surface-muted text-ink-secondary',
};

const SIZES = { sm: 'size-8 text-caption', md: 'size-10 text-small', lg: 'size-14 text-body' };

interface AvatarProps {
  name: string;
  imageUrl?: string | null;
  tone?: keyof typeof TONES;
  size?: keyof typeof SIZES;
  className?: string;
}

export const Avatar: React.FC<AvatarProps> = ({ name, imageUrl, tone = 'primary', size = 'md', className }) => {
  const [failed, setFailed] = useState(false);
  const classes = cn('flex shrink-0 items-center justify-center overflow-hidden rounded-full font-bold', SIZES[size], TONES[tone], className);
  if (imageUrl && !failed) {
    return (
      <span className={classes}>
        <img src={imageUrl} alt="" className="size-full object-cover" onError={() => setFailed(true)} />
      </span>
    );
  }
  return <span aria-hidden="true" className={classes}>{initials(name)}</span>;
};
