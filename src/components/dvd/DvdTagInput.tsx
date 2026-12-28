'use client';

import { useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, Plus, X } from 'lucide-react';
import { normalizeSearchText } from '@/lib/dvd/domain';

interface DvdTagInputProps {
  label: string;
  values: string[];
  onChange: (next: string[]) => void;
  suggestions?: readonly string[];
  placeholder?: string;
  reorderable?: boolean;
  helperText?: string;
}

export function DvdTagInput({
  label,
  values,
  onChange,
  suggestions = [],
  placeholder = 'Ajouter…',
  reorderable = false,
  helperText,
}: DvdTagInputProps) {
  const [draft, setDraft] = useState('');
  const [focused, setFocused] = useState(false);

  const normalizedValues = useMemo(
    () => new Set(values.map(normalizeSearchText)),
    [values],
  );

  const filteredSuggestions = useMemo(() => {
    const q = normalizeSearchText(draft);
    return suggestions
      .filter((s) => !normalizedValues.has(normalizeSearchText(s)))
      .filter((s) => !q || normalizeSearchText(s).includes(q))
      .slice(0, 8);
  }, [draft, normalizedValues, suggestions]);

  const addValue = (raw: string) => {
    const parts = raw
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean);
    if (parts.length === 0) return;

    const next = [...values];
    const seen = new Set(values.map(normalizeSearchText));
    for (const part of parts) {
      const key = normalizeSearchText(part);
      if (seen.has(key)) continue;
      seen.add(key);
      next.push(part);
    }
    onChange(next);
    setDraft('');
  };

  const removeValue = (target: string) => {
    onChange(values.filter((v) => v !== target));
  };

  const moveValue = (index: number, delta: -1 | 1) => {
    const nextIndex = index + delta;
    if (nextIndex < 0 || nextIndex >= values.length) return;
    const next = [...values];
    const [moved] = next.splice(index, 1);
    next.splice(nextIndex, 0, moved);
    onChange(next);
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-baseline justify-between gap-1">
        <label className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
          {label}
        </label>
        {helperText && (
          <span className="text-[10px] text-[var(--text-muted)]">{helperText}</span>
        )}
      </div>

      {values.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {values.map((val, idx) => (
            <span
              key={val}
              className="inline-flex items-center gap-1 rounded-full border border-[#f59e0b]/40 bg-[#f59e0b]/15 px-2.5 py-1 text-xs font-medium text-amber-800 dark:text-amber-200"
            >
              {reorderable && values.length > 1 && (
                <button
                  type="button"
                  disabled={idx === 0}
                  aria-label={`Déplacer ${val} à gauche`}
                  onClick={() => moveValue(idx, -1)}
                  className="rounded-full p-0.5 text-amber-700 dark:text-amber-300/80 hover:text-[var(--text-primary)] disabled:opacity-25"
                >
                  <ArrowLeft className="h-3 w-3" />
                </button>
              )}
              <span>{val}</span>
              {reorderable && values.length > 1 && (
                <button
                  type="button"
                  disabled={idx === values.length - 1}
                  aria-label={`Déplacer ${val} à droite`}
                  onClick={() => moveValue(idx, 1)}
                  className="rounded-full p-0.5 text-amber-700 dark:text-amber-300/80 hover:text-[var(--text-primary)] disabled:opacity-25"
                >
                  <ArrowRight className="h-3 w-3" />
                </button>
              )}
              <button
                type="button"
                aria-label={`Retirer ${val}`}
                onClick={() => removeValue(val)}
                className="text-amber-700 dark:text-amber-300/80 hover:text-[var(--text-primary)]"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      )}

      <div className="flex gap-2">
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => setTimeout(() => setFocused(false), 150)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ',') {
              e.preventDefault();
              addValue(draft);
            }
          }}
          placeholder={placeholder}
          className="min-w-0 flex-1 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-[16px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[#f59e0b] focus:outline-none"
        />
        <button
          type="button"
          onClick={() => addValue(draft)}
          disabled={!draft.trim()}
          aria-label={`Ajouter à ${label}`}
          className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-2xl border border-[#f59e0b]/40 bg-[#f59e0b]/15 text-amber-700 dark:text-[#f59e0b] disabled:opacity-40"
        >
          <Plus className="h-4 w-4" />
        </button>
      </div>

      {focused && filteredSuggestions.length > 0 && (
        <div className="flex flex-wrap gap-1.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/90 p-2">
          {filteredSuggestions.map((s) => (
            <button
              key={s}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                addValue(s);
              }}
              className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1 text-[11px] font-medium text-zinc-700 dark:text-zinc-300 hover:border-[#f59e0b]/50 hover:text-[var(--text-primary)]"
            >
              + {s}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
