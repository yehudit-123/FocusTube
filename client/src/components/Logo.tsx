import React from 'react';

interface LogoProps {
  size?: number;
  className?: string;
  animated?: boolean;
}

export const Logo: React.FC<LogoProps> = ({ size = 40, className = '', animated = false }) => (
  <svg
    className={className}
    style={{ width: size, height: size }}
    viewBox="0 0 120 100"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
    stroke="currentColor"
    strokeWidth="5"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    {!animated && <rect width="120" height="100" rx="22" fill="white" stroke="none" />}
    <g className={animated ? 'eye-open' : undefined} transform="translate(0 6)">
      <path d="M10 50C26 30 42 24 60 24s34 6 50 26C94 70 78 76 60 76S26 70 10 50Z" />
      <circle cx="60" cy="50" r="16" />
      <circle cx="60" cy="50" r="8" fill="currentColor" stroke="none" />
      <circle cx="65" cy="45" r="3" fill="white" stroke="none" />
      <path d="M28 34L18 22M44 27L38 12M60 24V9M76 27L82 12M92 34L102 22" />
    </g>
    {animated && (
      <g className="eye-closed">
        <path d="M10 50C30 70 90 70 110 50" />
        <path d="M24 59L16 69M42 65L38 77M60 68V80M78 65L82 77M96 59L104 69" />
      </g>
    )}
  </svg>
);
