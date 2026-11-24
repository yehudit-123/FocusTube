/**
 * FocusTube - the current category (as a filled pill) and a "קטגוריות" dropdown to change it.
 * One category at a time; the first option (for example "הכל") shows everything.
 */

import React, { useEffect, useId, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';

interface CategoryPickerProps {
  categories: readonly string[];
  value: string;
  onChange: (category: string) => void;
}

export const CategoryPicker: React.FC<CategoryPickerProps> = ({ categories, value, onChange }) => {
  // A selected value missing from the list (stale) is still shown and can be switched from.
  const options = categories.includes(value) ? [...categories] : [...categories, value];
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const baseId = useId();
  const optionId = (index: number) => `${baseId}-option-${index}`;

  const open = () => {
    setActiveIndex(Math.max(0, options.indexOf(value)));
    setIsOpen(true);
  };
  const close = (focusButton = true) => {
    setIsOpen(false);
    if (focusButton) buttonRef.current?.focus();
  };
  const select = (category: string) => {
    close();
    onChange(category);
  };

  // Keyboard focus moves into the list when it opens.
  useEffect(() => {
    if (isOpen) listRef.current?.focus();
  }, [isOpen]);

  // Keep the active option visible while moving with the arrows.
  useEffect(() => {
    if (isOpen) document.getElementById(optionId(activeIndex))?.scrollIntoView({ block: 'nearest' });
  }, [isOpen, activeIndex]);

  // A click outside closes the list.
  useEffect(() => {
    if (!isOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) close(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [isOpen]);

  const onButtonKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      open();
    }
  };

  const onListKeyDown = (event: React.KeyboardEvent) => {
    const last = options.length - 1;
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        setActiveIndex((i) => Math.min(last, i + 1));
        break;
      case 'ArrowUp':
        event.preventDefault();
        setActiveIndex((i) => Math.max(0, i - 1));
        break;
      case 'Home':
        event.preventDefault();
        setActiveIndex(0);
        break;
      case 'End':
        event.preventDefault();
        setActiveIndex(last);
        break;
      case 'Enter':
      case ' ':
        event.preventDefault();
        select(options[activeIndex]);
        break;
      case 'Escape':
        event.preventDefault();
        close();
        break;
      case 'Tab':
        close(false);
        break;
    }
  };

  return (
    <div ref={containerRef} className="relative flex items-center gap-2">
      {/* The current category, styled like the selected category pill. */}
      <span className="px-4 py-2 rounded-xl text-xs sm:text-sm font-medium whitespace-nowrap bg-indigo-600 text-white shadow-md shadow-indigo-600/30">
        <span className="sr-only">קטגוריה נבחרת: </span>
        {value}
      </span>

      <button
        ref={buttonRef}
        type="button"
        onClick={() => (isOpen ? close() : open())}
        onKeyDown={onButtonKeyDown}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={isOpen ? `${baseId}-list` : undefined}
        className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-medium whitespace-nowrap transition-all cursor-pointer bg-slate-900 text-slate-300 hover:text-white hover:bg-slate-800 border border-slate-800"
      >
        <span>קטגוריות</span>
        <ChevronDown className={`w-4 h-4 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
      </button>

      {isOpen && (
        <ul
          ref={listRef}
          id={`${baseId}-list`}
          role="listbox"
          aria-label="בחירת קטגוריה"
          aria-activedescendant={optionId(activeIndex)}
          tabIndex={-1}
          onKeyDown={onListKeyDown}
          className="absolute top-full start-0 mt-2 z-50 w-56 max-w-[calc(100vw-2rem)] max-h-[60vh] overflow-y-auto p-1.5 rounded-2xl bg-slate-900 border border-slate-700 shadow-2xl focus:outline-none"
        >
          {options.map((category, index) => {
            const selected = category === value;
            const active = index === activeIndex;
            return (
              <li
                key={category}
                id={optionId(index)}
                role="option"
                aria-selected={selected}
                onMouseDown={(e) => e.preventDefault()} // keep focus in the list
                onMouseEnter={() => setActiveIndex(index)}
                onClick={() => select(category)}
                className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-sm cursor-pointer ${
                  active ? 'bg-slate-800' : ''
                } ${selected ? 'text-indigo-300 font-semibold' : 'text-slate-300'}`}
              >
                <span>{category}</span>
                {selected && <Check className="w-4 h-4 shrink-0" />}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};
