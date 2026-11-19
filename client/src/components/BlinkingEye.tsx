import React from 'react';

interface BlinkingEyeProps {
  text?: string;
  /** 'page' = full-screen centered (py-20), 'inline' = compact (no extra padding) */
  variant?: 'page' | 'inline';
  className?: string;
}

/**
 * FocusTube branded blinking-eye loading indicator.
 * Reuses the same SVG and CSS animation (.loading-eye) as the global auth loading screen.
 */
export const BlinkingEye: React.FC<BlinkingEyeProps> = ({
  text,
  variant = 'page',
  className,
}) => {
  const wrapperClass =
    variant === 'page'
      ? `flex min-h-64 flex-col items-center justify-center text-slate-400 gap-5 ${className ?? ''}`
      : `flex flex-col items-center justify-center text-slate-400 gap-5 ${className ?? ''}`;

  return (
    <div className={wrapperClass} role="status" aria-live="polite">
      <svg
        className="loading-eye text-indigo-400"
        width="96"
        height="96"
        viewBox="0 0 120 90"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        stroke="currentColor"
        strokeWidth="4"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <g className="eye-open">
          <path d="M10 55C26 35 42 29 60 29s34 6 50 26C94 75 78 81 60 81S26 75 10 55Z" />
          <circle cx="60" cy="55" r="16" />
          <circle cx="60" cy="55" r="8" fill="currentColor" stroke="none" />
          <circle cx="65" cy="50" r="3" fill="#020617" stroke="none" />
          <path d="M28 39L18 27M44 32L38 17M60 29V14M76 32L82 17M92 39L102 27" />
        </g>
        <g className="eye-closed">
          <path d="M10 50C30 70 90 70 110 50" />
          <path d="M24 59L16 69M42 65L38 77M60 68V80M78 65L82 77M96 59L104 69" />
        </g>
      </svg>
      {text && <p className="text-sm">{text}</p>}
    </div>
  );
};
