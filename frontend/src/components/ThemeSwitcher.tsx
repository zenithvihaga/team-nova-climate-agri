/** @jsxImportSource ../i18n/auto */
import React from 'react';
import { Monitor, Moon, Sun } from 'lucide-react';
import { ThemePreference, useTheme } from '../context/ThemeContext';

const OPTIONS: Array<{
  id: ThemePreference;
  label: string;
  icon: React.ReactNode;
}> = [
  { id: 'light', label: 'Light', icon: <Sun className="h-3.5 w-3.5" /> },
  { id: 'dark', label: 'Dark', icon: <Moon className="h-3.5 w-3.5" /> },
  { id: 'system', label: 'System', icon: <Monitor className="h-3.5 w-3.5" /> },
];

export const ThemeSwitcher: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { theme, resolvedTheme, setTheme } = useTheme();
  const isLight = resolvedTheme === 'light';

  return (
    <div
      role="group"
      aria-label="Color theme selector"
      className={`nova-theme-seg inline-flex items-center rounded-xl border p-0.5 backdrop-blur-md transition-colors ${
        isLight
          ? 'border-[#0C2B22]/15 bg-white/75 text-[#0C2B22]'
          : 'border-white/15 bg-black/30 text-[#F4F2E8]'
      }`}
    >
      {OPTIONS.map((opt) => {
        const active = theme === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            onClick={() => setTheme(opt.id)}
            aria-pressed={active}
            title={`${opt.label} theme`}
            className={`inline-flex min-h-9 items-center gap-1 rounded-lg px-2 text-xs font-medium transition ${
              active
                ? 'bg-[#168B61] text-white shadow-xs'
                : isLight
                ? 'text-[#0C2B22]/75 hover:bg-[#0C2B22]/8'
                : 'text-[#F4F2E8]/75 hover:bg-white/10'
            }`}
          >
            {opt.icon}
            {!compact && <span className="hidden sm:inline">{opt.label}</span>}
          </button>
        );
      })}
    </div>
  );
};
