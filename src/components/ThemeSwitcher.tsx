import React, { useEffect, useRef, useState } from 'react';
import { Check, LucideIcon, Moon, Palette, Sun, Sunset, Trees } from 'lucide-react';
import { THEME_OPTIONS } from '../palette';
import { ThemeMode } from '../types';

interface ThemeSwitcherProps {
  value: ThemeMode;
  onChange: (next: ThemeMode) => void;
}

const THEME_ICONS: Record<ThemeMode, LucideIcon> = {
  light: Sun,
  dark: Moon,
  sunset: Sunset,
  forest: Trees,
};

const THEME_SHORT_LABEL: Record<ThemeMode, string> = {
  light: 'روز',
  dark: 'شب',
  sunset: 'غروب',
  forest: 'جنگل',
};

export const ThemeSwitcher: React.FC<ThemeSwitcherProps> = ({ value, onChange }) => {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const activeOption = THEME_OPTIONS.find((t) => t.id === value) || THEME_OPTIONS[0];
  const ActiveIcon = THEME_ICONS[value];

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div className="theme-menu-wrap" ref={wrapRef}>
      <button
        type="button"
        className={`hud-glass-pill theme-trigger-btn ${open ? 'open' : ''}`}
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="تغییر تم ظاهری"
        title={`تم فعلی: ${activeOption.labelFa}`}
      >
        <span
          className="theme-trigger-orb"
          style={{ background: activeOption.swatch, borderColor: activeOption.border }}
          aria-hidden="true"
        >
          <ActiveIcon size={10} />
        </span>
        <span className="theme-trigger-label">{THEME_SHORT_LABEL[value]}</span>
        <Palette size={13} className="theme-trigger-palette" aria-hidden="true" />
      </button>

      {open && (
        <div className="theme-popover" role="menu" aria-label="انتخاب تم رنگی">
          <div className="theme-popover-grid">
            {THEME_OPTIONS.map((opt) => {
              const Icon = THEME_ICONS[opt.id];
              const isSelected = opt.id === value;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={isSelected}
                  className={`theme-tile ${isSelected ? 'active' : ''}`}
                  onClick={() => {
                    onChange(opt.id);
                    setOpen(false);
                  }}
                >
                  <span
                    className="theme-tile-preview"
                    style={{ background: opt.swatch, borderColor: opt.border }}
                    aria-hidden="true"
                  >
                    <Icon size={14} />
                    {isSelected && (
                      <span className="theme-tile-check">
                        <Check size={9} strokeWidth={3} />
                      </span>
                    )}
                  </span>
                  <span className="theme-tile-name">{THEME_SHORT_LABEL[opt.id]}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
