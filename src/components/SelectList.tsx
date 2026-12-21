import type { FocusEvent, KeyboardEvent, ReactNode } from 'react';
import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export interface SelectOption {
  value: string;
  text: string;
  icon?: ReactNode;
}

interface SelectListProps {
  value: string;
  options: readonly SelectOption[];
  onChange: (value: string) => void;
  'aria-label': string;
}

interface Place {
  top: number;
  left: number;
  width: number;
  maxHeight: number;
}

/** Between the control and its list */
const GAP = 3.5;
/** Tall enough for every built-in filter and a few labels; the rest scrolls */
const MAX_HEIGHT = 500;
/** Left free under the list, so its last edge can be seen */
const MARGIN = 6;

/** Keys that do something here, and must not reach the shortcuts of the page */
const OPENING = new Set(['ArrowDown', 'ArrowUp', 'Enter', ' ']);

const Content = ({ option }: { option: SelectOption | undefined }) => (
  <>
    {option?.icon}
    <span className="text" title={option?.text || undefined}>
      {option?.text}
    </span>
  </>
);

/**
 * A drop-down whose entries can carry an icon, which a native one cannot.
 *
 * The focus stays on the control: the entry the keyboard is on is given by
 * `aria-activedescendant`. A screen reader can still move it into the list, where
 * the keys do the same. The list closes once the focus is in neither.
 */
const SelectList = ({ value, options, onChange, 'aria-label': label }: SelectListProps) => {
  const listId = useId();
  const refControl = useRef<HTMLDivElement>(null);
  const refList = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<Place | null>(null);
  const [active, setActive] = useState(value);
  const open = place !== null;

  const close = useCallback(() => setPlace(null), []);

  const show = () => {
    const control = refControl.current;
    if (!control) return;
    const { left, bottom, width } = control.getBoundingClientRect();
    const top = bottom + GAP;
    const maxHeight = Math.min(MAX_HEIGHT, window.innerHeight - top - MARGIN);
    setActive(value);
    setPlace({ top, left, width, maxHeight });
    control.focus();
  };

  const dismiss = () => {
    close();
    refControl.current?.focus();
  };

  const handleBlur = (e: FocusEvent) => {
    const to = e.relatedTarget;
    if (!refControl.current?.contains(to) && !refList.current?.contains(to)) close();
  };

  const choose = (chosen: string) => {
    dismiss();
    if (chosen !== value) onChange(chosen);
  };

  // The list is placed once: it would stay behind when the window changes
  useEffect(() => {
    if (!open) return;
    window.addEventListener('resize', close);
    return () => window.removeEventListener('resize', close);
  }, [open, close]);

  useLayoutEffect(() => {
    if (open) refList.current?.querySelector('.active')?.scrollIntoView?.({ block: 'nearest' });
  }, [open, active]);

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const at = options.findIndex((option) => option.value === active);
    const last = options.length - 1;

    if (!open) {
      if (!OPENING.has(e.key)) return;
      show();
    } else if (e.key === 'Escape') {
      // Left alone, the key would close the whole popup
      dismiss();
    } else if (e.key === 'Enter' || e.key === ' ') {
      choose(active);
    } else {
      const target = {
        ArrowDown: at < last ? at + 1 : 0,
        ArrowUp: at > 0 ? at - 1 : last,
        Home: 0,
        End: last,
      }[e.key];
      if (target === undefined) return;
      setActive(options[target]?.value ?? value);
    }
    e.preventDefault();
    e.stopPropagation();
  };

  const optionId = (index: number) => `${listId}-${index}`;
  const activeIndex = options.findIndex((option) => option.value === active);

  return (
    <>
      <div
        ref={refControl}
        className="select-control"
        role="combobox"
        tabIndex={0}
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open && activeIndex >= 0 ? optionId(activeIndex) : undefined}
        onClick={open ? close : show}
        onKeyDown={handleKeyDown}
        onBlur={handleBlur}
      >
        <Content option={options.find((option) => option.value === value)} />
      </div>
      {place &&
        // Outside the toolbar, which has colours of its own in the modern layout
        createPortal(
          <div
            ref={refList}
            id={listId}
            className="select-list"
            role="listbox"
            tabIndex={-1}
            aria-label={label}
            onBlur={handleBlur}
            style={place}
            // Keeps the focus on the control, for the scrollbar too
            onMouseDown={(e) => e.preventDefault()}
          >
            {options.map((option, index) => (
              <div
                key={option.value}
                id={optionId(index)}
                role="option"
                tabIndex={-1}
                aria-selected={option.value === value}
                className={option.value === active ? 'active' : undefined}
                onMouseMove={() => setActive(option.value)}
                onClick={() => choose(option.value)}
                onKeyDown={handleKeyDown}
              >
                <Content option={option} />
              </div>
            ))}
          </div>,
          document.body
        )}
    </>
  );
};

export default SelectList;
