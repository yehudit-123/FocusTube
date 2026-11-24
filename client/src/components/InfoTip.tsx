/**
 * FocusTube - a small trigger (an icon or a short text) that shows a longer text in a tooltip.
 * Opens on mouse hover, on keyboard focus and on tap; closes on leave, blur, Escape, an
 * outside tap or a second tap. The tooltip is rendered on <body> (cards clip their overflow),
 * placed under the trigger (above it when there is no room) and kept inside the screen.
 */

import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

const MARGIN = 8; // px kept between the tooltip and the screen edges
const GAP = 6; // px between the trigger and the tooltip

interface InfoTipProps {
  label: string; // the trigger's accessible name (Hebrew)
  content: React.ReactNode; // the full text shown in the tooltip
  children: React.ReactNode; // the trigger's visible content
  className?: string; // the trigger's classes
}

export const InfoTip: React.FC<InfoTipProps> = ({ label, content, children, className = '' }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);
  const pinnedRef = useRef(false); // opened by a tap/click: stays until closed explicitly
  const triggerRef = useRef<HTMLButtonElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const tipId = useId();

  const open = () => setIsOpen(true);
  const close = () => {
    pinnedRef.current = false;
    setIsOpen(false);
  };

  // Place it after it rendered (its size is known then), and again on scroll and resize.
  useLayoutEffect(() => {
    if (!isOpen) {
      setPosition(null);
      return;
    }
    const place = () => {
      const trigger = triggerRef.current?.getBoundingClientRect();
      const tip = tipRef.current?.getBoundingClientRect();
      if (!trigger || !tip) return;
      const fitsBelow = trigger.bottom + GAP + tip.height <= window.innerHeight - MARGIN;
      const top = fitsBelow ? trigger.bottom + GAP : Math.max(MARGIN, trigger.top - GAP - tip.height);
      const centered = trigger.left + trigger.width / 2 - tip.width / 2;
      const left = Math.min(Math.max(MARGIN, centered), window.innerWidth - MARGIN - tip.width);
      setPosition({ top, left });
    };
    place();
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
    };
  }, [isOpen]);

  // Escape and a tap outside close it.
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!triggerRef.current?.contains(target) && !tipRef.current?.contains(target)) close();
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [isOpen]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-label={label}
        aria-describedby={isOpen ? tipId : undefined}
        onPointerEnter={(e) => e.pointerType === 'mouse' && open()}
        onPointerLeave={(e) => e.pointerType === 'mouse' && !pinnedRef.current && close()}
        onFocus={open}
        onBlur={close}
        onClick={(e) => {
          e.stopPropagation(); // a card's own click (watch) must not run
          pinnedRef.current = !pinnedRef.current;
          setIsOpen(pinnedRef.current);
        }}
        className={`cursor-help focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 ${className}`}
      >
        {children}
      </button>
      {isOpen &&
        createPortal(
          <div
            ref={tipRef}
            id={tipId}
            role="tooltip"
            dir="rtl"
            style={{ top: position?.top ?? 0, left: position?.left ?? 0, visibility: position ? 'visible' : 'hidden' }}
            className="fixed z-[300] w-max max-w-[min(20rem,calc(100vw-16px))] whitespace-normal [overflow-wrap:anywhere] px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-xs leading-relaxed text-slate-100 shadow-2xl"
          >
            {content}
          </div>,
          document.body
        )}
    </>
  );
};
