/**
 * FocusTube UI - buttons. Pill-shaped (as in the reference), always with visible text.
 * No orange variant: orange is for attention badges only.
 */

import React, { forwardRef } from 'react';
import { Link } from 'react-router-dom';
import type { LucideIcon } from 'lucide-react';
import { Spinner } from './States';
import { Tooltip } from './Tooltip';
import { cn } from './utils';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary: 'bg-primary text-on-primary hover:bg-primary-hover shadow-card',
  secondary: 'border border-border-strong bg-surface text-primary hover:bg-primary-tint',
  ghost: 'text-ink-secondary hover:bg-surface-muted hover:text-ink',
  danger: 'bg-danger text-on-danger hover:bg-danger-hover shadow-card',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'h-9 px-3.5 text-small gap-1.5',
  md: 'h-10 px-5 text-small gap-2',
  lg: 'h-12 px-6 text-body gap-2',
};

const ICON_SIZE: Record<ButtonSize, string> = { sm: 'size-4', md: 'size-4', lg: 'size-5' };

interface ButtonLookProps {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: LucideIcon;
  iconPosition?: 'start' | 'end';
  fullWidth?: boolean;
}

export const buttonClasses = ({
  variant = 'primary',
  size = 'md',
  fullWidth = false,
}: Pick<ButtonLookProps, 'variant' | 'size' | 'fullWidth'>) =>
  cn(
    'inline-flex shrink-0 items-center justify-center rounded-full font-medium whitespace-nowrap transition-colors cursor-pointer',
    'disabled:cursor-not-allowed disabled:opacity-50',
    VARIANT_CLASSES[variant],
    SIZE_CLASSES[size],
    fullWidth && 'w-full'
  );

export interface ButtonProps extends ButtonLookProps, React.ButtonHTMLAttributes<HTMLButtonElement> {
  loading?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  (
    { variant, size = 'md', icon: Icon, iconPosition = 'start', fullWidth, loading = false, type = 'button', className, disabled, children, ...rest },
    ref
  ) => {
    const iconNode = loading ? <Spinner className={ICON_SIZE[size]} /> : Icon ? <Icon aria-hidden="true" className={ICON_SIZE[size]} /> : null;
    return (
      <button
        ref={ref}
        type={type}
        disabled={disabled || loading}
        aria-busy={loading || undefined}
        className={cn(buttonClasses({ variant, size, fullWidth }), className)}
        {...rest}
      >
        {iconPosition === 'start' && iconNode}
        <span>{children}</span>
        {iconPosition === 'end' && iconNode}
      </button>
    );
  }
);
Button.displayName = 'Button';

interface LinkButtonProps extends ButtonLookProps {
  to: string;
  className?: string;
  children: React.ReactNode;
}

// Real navigation styled as a button.
export const LinkButton: React.FC<LinkButtonProps> = ({ to, variant, size = 'md', icon: Icon, iconPosition = 'start', fullWidth, className, children }) => {
  const iconNode = Icon ? <Icon aria-hidden="true" className={ICON_SIZE[size]} /> : null;
  return (
    <Link to={to} className={cn(buttonClasses({ variant, size, fullWidth }), className)}>
      {iconPosition === 'start' && iconNode}
      <span>{children}</span>
      {iconPosition === 'end' && iconNode}
    </Link>
  );
};

interface IconButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  icon: LucideIcon;
  label: string; // accessible name and tooltip text
  tooltipSide?: 'start' | 'end' | 'top' | 'bottom';
  size?: 'sm' | 'md';
}

// Only for the collapsed sidebar and modal close buttons: everywhere else use Button.
export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(
  ({ icon: Icon, label, tooltipSide = 'top', size = 'md', type = 'button', className, ...rest }, ref) => (
    <Tooltip label={label} side={tooltipSide} describe={false}>
      <button
        ref={ref}
        type={type}
        aria-label={label}
        className={cn(
          'inline-flex shrink-0 items-center justify-center rounded-full text-ink-secondary transition-colors cursor-pointer hover:bg-surface-muted hover:text-ink disabled:opacity-50',
          size === 'sm' ? 'size-9' : 'size-11',
          className
        )}
        {...rest}
      >
        <Icon aria-hidden="true" className="size-5" />
      </button>
    </Tooltip>
  )
);
IconButton.displayName = 'IconButton';
