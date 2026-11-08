/**
 * FocusTube UI - form fields. A visible label is always tied to its control (htmlFor),
 * hints and errors are announced with it (aria-describedby), placeholders never replace
 * labels. Controls are thin wrappers: value/onChange/required pass straight through.
 */

import React, { cloneElement, forwardRef, isValidElement } from 'react';
import { Search } from 'lucide-react';
import { cn } from './utils';

const CONTROL = cn(
  'w-full rounded-field border bg-surface text-body text-ink placeholder:text-ink-muted transition-colors',
  'disabled:cursor-not-allowed disabled:bg-surface-muted disabled:text-ink-muted'
);
const borderFor = (invalid?: boolean) => (invalid ? 'border-danger border-2' : 'border-border-strong');

interface FormFieldProps {
  label: string;
  htmlFor: string;
  hint?: string;
  error?: string | null;
  required?: boolean;
  className?: string;
  children: React.ReactElement<{ 'aria-describedby'?: string; 'aria-invalid'?: boolean }>;
}

export const FormField: React.FC<FormFieldProps> = ({ label, htmlFor, hint, error, required, className, children }) => {
  const hintId = hint ? `${htmlFor}-hint` : undefined;
  const errorId = error ? `${htmlFor}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined;
  const control = isValidElement(children)
    ? cloneElement(children, { 'aria-describedby': describedBy, 'aria-invalid': error ? true : undefined })
    : children;

  return (
    <div className={cn('space-y-1.5', className)}>
      <label htmlFor={htmlFor} className="block text-small font-medium text-ink">
        {label}
        {required && <span className="ms-1 text-ink-muted">(חובה)</span>}
      </label>
      {control}
      {hint && <p id={hintId} className="text-caption text-ink-muted">{hint}</p>}
      {error && <p id={errorId} className="text-small text-danger">{error}</p>}
    </div>
  );
};

type InputProps = React.InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean };

export const TextInput = forwardRef<HTMLInputElement, InputProps>(({ invalid, className, ...rest }, ref) => (
  <input ref={ref} className={cn(CONTROL, 'h-11 px-3.5', borderFor(invalid), className)} {...rest} />
));
TextInput.displayName = 'TextInput';

type TextareaProps = React.TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean };

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(({ invalid, className, ...rest }, ref) => (
  <textarea ref={ref} className={cn(CONTROL, 'px-3.5 py-2.5', borderFor(invalid), className)} {...rest} />
));
Textarea.displayName = 'Textarea';

type SelectProps = React.SelectHTMLAttributes<HTMLSelectElement> & { invalid?: boolean };

export const Select = forwardRef<HTMLSelectElement, SelectProps>(({ invalid, className, children, ...rest }, ref) => (
  <select ref={ref} className={cn(CONTROL, 'h-11 px-3', borderFor(invalid), className)} {...rest}>
    {children}
  </select>
));
Select.displayName = 'Select';

interface CheckboxProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type'> {
  label: React.ReactNode;
}

// The label wraps the box, so the whole text is clickable.
export const Checkbox = forwardRef<HTMLInputElement, CheckboxProps>(({ label, className, ...rest }, ref) => (
  <label className={cn('flex items-start gap-2.5 text-small text-ink cursor-pointer', className)}>
    <input ref={ref} type="checkbox" className="mt-0.5 size-5 shrink-0 accent-primary cursor-pointer" {...rest} />
    <span>{label}</span>
  </label>
));
Checkbox.displayName = 'Checkbox';

interface SearchInputProps extends Omit<InputProps, 'type'> {
  label: string; // read by screen readers; the placeholder is only a hint
}

export const SearchInput = forwardRef<HTMLInputElement, SearchInputProps>(({ label, className, id, ...rest }, ref) => (
  <div className={cn('relative', className)}>
    <Search aria-hidden="true" className="pointer-events-none absolute start-3.5 top-1/2 size-5 -translate-y-1/2 text-ink-muted" />
    <TextInput ref={ref} id={id} type="search" aria-label={label} className="ps-11" {...rest} />
  </div>
));
SearchInput.displayName = 'SearchInput';
