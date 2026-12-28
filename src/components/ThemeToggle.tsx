'use client';

import { Monitor, Moon, Sun } from 'lucide-react';
import { useTheme } from '@/components/ThemeProvider';
import type { ThemePreference } from '@/lib/theme';

interface ThemeToggleProps {
  compact?: boolean;
  className?: string;
}

const OPTIONS: ReadonlyArray<{
  value: ThemePreference;
  label: string;
  icon: typeof Sun;
}> = [
  { value: 'light', label: 'Clair', icon: Sun },
  { value: 'dark', label: 'Sombre', icon: Moon },
  { value: 'system', label: 'Auto', icon: Monitor },
] as const;

export function ThemeToggle({ compact = false, className = '' }: ThemeToggleProps) {
  const { theme, setTheme, mounted } = useTheme();

  return (
    <div
      role="radiogroup"
      aria-label="Thème d'affichage"
      className={`inline-grid grid-cols-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5 ${
        compact ? 'gap-0.5' : 'w-full gap-1'
      } ${className}`}
    >
      {OPTIONS.map(({ value, label, icon: Icon }) => {
        const isActive = mounted && theme === value;
        return (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={isActive}
            aria-label={`Thème ${label}`}
            title={label}
            onClick={() => setTheme(value)}
            className={`inline-flex items-center justify-center rounded-xl border font-semibold transition active:scale-[0.97] ${
              compact ? 'gap-1 px-2 py-1 text-[10px]' : 'gap-1.5 px-2.5 py-2 text-[11px]'
            } ${
              isActive
                ? 'border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-primary)] shadow-sm dark:shadow-none'
                : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Icon className={compact ? 'h-3 w-3 shrink-0' : 'h-3.5 w-3.5 shrink-0'} />
            <span className={compact ? 'sr-only sm:not-sr-only' : ''}>{label}</span>
          </button>
        );
      })}
    </div>
  );
}
