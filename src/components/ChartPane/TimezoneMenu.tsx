import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { ChartTimezone, ThemeMode } from '../../types/trading';
import { formatClockWithOffset, getTimezoneMenuOptions } from '../../utils/timezones';

interface TimezoneMenuProps {
  effectiveTimezone: string;
  selectedTimezone: ChartTimezone;
  onSelect: (timezone: ChartTimezone) => void;
  theme: ThemeMode;
}

export const TimezoneMenu: React.FC<TimezoneMenuProps> = ({
  effectiveTimezone,
  selectedTimezone,
  onSelect,
  theme: _theme,
}) => {
  const [open, setOpen] = useState(false);
  const [clockText, setClockText] = useState(() => formatClockWithOffset(effectiveTimezone));
  const [menuPos, setMenuPos] = useState<{ left: number; bottom: number; maxHeight: number }>({
    left: 0,
    bottom: 36,
    maxHeight: 540,
  });

  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const activeItemRef = useRef<HTMLButtonElement>(null);

  const options = useMemo(() => (open ? getTimezoneMenuOptions(new Date()) : []), [open]);

  useEffect(() => {
    const updateClock = () => setClockText(formatClockWithOffset(effectiveTimezone));
    updateClock();
    const id = window.setInterval(updateClock, 1000);
    return () => window.clearInterval(id);
  }, [effectiveTimezone]);

  useEffect(() => {
    if (!open) return;

    const updatePosition = () => {
      const btn = buttonRef.current;
      if (!btn) return;
      const rect = btn.getBoundingClientRect();
      const menuWidth = 230;
      const margin = 8;
      const left = Math.max(
        margin,
        Math.min(window.innerWidth - menuWidth - margin, rect.right - menuWidth)
      );
      const bottom = window.innerHeight - rect.top + 6;
      const availableHeight = rect.top - 14;
      setMenuPos({
        left,
        bottom,
        maxHeight: Math.max(160, Math.min(540, availableHeight)),
      });
    };

    updatePosition();
    const scrollRaf = window.requestAnimationFrame(() => {
      activeItemRef.current?.scrollIntoView({ block: 'center' });
    });

    const handleMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (buttonRef.current?.contains(target) || menuRef.current?.contains(target)) {
        return;
      }
      setOpen(false);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };

    window.addEventListener('mousedown', handleMouseDown);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', updatePosition);
    return () => {
      window.cancelAnimationFrame(scrollRaf);
      window.removeEventListener('mousedown', handleMouseDown);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', updatePosition);
    };
  }, [open]);

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className={`tv-btn h-[34px] shrink-0 whitespace-nowrap rounded-[6px] px-2 text-[14px] font-normal leading-[18px] tabular-nums ${
          open ? 'tv-btn-active' : ''
        }`}
        style={{
          color: open ? 'var(--tv-text-bright)' : 'var(--tv-text-primary)',
        }}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        title="Change timezone"
        aria-haspopup="listbox"
        aria-expanded={open}
        data-testid="timezone-selector-btn"
      >
        {clockText}
      </button>

      {open &&
        createPortal(
          <div
            ref={menuRef}
            role="listbox"
            aria-label="Chart timezone"
            data-testid="timezone-menu"
            className="tv-modal-enter fixed overflow-y-auto rounded-[6px] py-1.5"
            style={{
              left: `${menuPos.left}px`,
              bottom: `${menuPos.bottom}px`,
              width: '230px',
              maxHeight: `${menuPos.maxHeight}px`,
              zIndex: 9999,
              backgroundColor: 'var(--tv-bg-elevated)',
              border: '1px solid var(--tv-border)',
              boxShadow: 'var(--tv-shadow)',
            }}
            onMouseDown={(e) => e.stopPropagation()}
          >
            {options.map((opt) => {
              const isSelected = selectedTimezone === opt.id;
              return (
                <button
                  key={opt.id}
                  ref={isSelected ? activeItemRef : undefined}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  data-testid={`timezone-option-${opt.id}`}
                  className="flex w-full cursor-pointer items-center px-3 py-1.5 text-left text-[13.5px] transition-colors"
                  style={{
                    backgroundColor: isSelected ? 'var(--tv-bg-active)' : 'transparent',
                    color: isSelected ? 'var(--tv-text-white)' : 'var(--tv-text-primary)',
                    fontWeight: isSelected ? 500 : 400,
                  }}
                  onMouseEnter={(e) => {
                    if (!isSelected) {
                      e.currentTarget.style.backgroundColor = 'var(--tv-bg-hover)';
                    }
                  }}
                  onMouseLeave={(e) => {
                    if (!isSelected) {
                      e.currentTarget.style.backgroundColor = 'transparent';
                    }
                  }}
                  onClick={() => {
                    onSelect(opt.id);
                    setOpen(false);
                  }}
                >
                  <span className="truncate">{opt.label}</span>
                </button>
              );
            })}
          </div>,
          document.body
        )}
    </>
  );
};
