'use client';

import type { SugarSource } from '@/types';

export function nextSugarSource(current: SugarSource): SugarSource {
  if (current === 'natural') return 'mixed';
  if (current === 'mixed') return 'added';
  return 'natural';
}

const SUGAR_SOURCE_META: Record<
  SugarSource,
  {
    label: string;
    shortLabel: string;
    percentText: string;
    activeClass: string;
    badgeClass: string;
  }
> = {
  natural: {
    label: 'Naturel',
    shortLabel: 'Nat.',
    percentText: '0%',
    activeClass: 'border-[#10b981]/60 bg-[#10b981]/20 text-emerald-700 dark:text-[#10b981]',
    badgeClass: 'bg-[#10b981]/15 text-emerald-700 dark:text-[#10b981] border-[#10b981]/30',
  },
  mixed: {
    label: 'Mixte',
    shortLabel: 'Mix.',
    percentText: '50%',
    activeClass: 'border-amber-500/60 bg-amber-500/20 text-amber-700 dark:text-amber-300',
    badgeClass: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
  },
  added: {
    label: 'Ajouté',
    shortLabel: 'Aj.',
    percentText: '100%',
    activeClass: 'border-[#f43f5e]/60 bg-[#f43f5e]/20 text-rose-600 dark:text-[#f43f5e]',
    badgeClass: 'bg-[#f43f5e]/15 text-rose-600 dark:text-[#f43f5e] border-[#f43f5e]/30',
  },
};

const ORDER: readonly SugarSource[] = ['natural', 'mixed', 'added'] as const;

interface SugarSourceSelectorProps {
  value: SugarSource;
  onChange: (value: SugarSource) => void;
  compact?: boolean;
  inline?: boolean;
}

export function SugarSourceSelector({
  value,
  onChange,
  compact = false,
  inline = false,
}: SugarSourceSelectorProps) {
  if (inline) {
    return (
      <div className="flex items-center gap-2.5">
        <span className="shrink-0 whitespace-nowrap text-xs font-semibold text-[var(--text-secondary)]">
          Origine
        </span>
        <div className="grid flex-1 grid-cols-3 gap-1 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1">
          {ORDER.map((source) => {
            const meta = SUGAR_SOURCE_META[source];
            const active = value === source;
            return (
              <button
                key={source}
                type="button"
                onClick={() => onChange(source)}
                className={`whitespace-nowrap rounded-xl border py-1.5 text-xs font-semibold transition active:scale-[0.98] ${
                  active
                    ? meta.activeClass
                    : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {meta.label}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
          Origine des sucres
        </span>
        <span className="text-[10px] text-[var(--text-muted)]">
          {value === 'natural'
            ? '0 % ajouté (fruit, lait nature)'
            : value === 'mixed'
              ? '50 % ajouté (produit mixte)'
              : '100 % ajouté (sucré / transformé)'}
        </span>
      </div>
      <div className="grid grid-cols-3 gap-1 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1">
        {ORDER.map((source) => {
          const meta = SUGAR_SOURCE_META[source];
          const active = value === source;
          return (
            <button
              key={source}
              type="button"
              onClick={() => onChange(source)}
              className={`rounded-xl border font-semibold transition active:scale-[0.98] ${
                compact ? 'py-1 text-[10px]' : 'py-1.5 text-[11px]'
              } ${
                active
                  ? meta.activeClass
                  : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {meta.label} ({meta.percentText})
            </button>
          );
        })}
      </div>
    </div>
  );
}

interface SugarSourceBadgeProps {
  source?: SugarSource | null;
  short?: boolean;
  onClick?: () => void;
}

export function SugarSourceBadge({
  source,
  short = false,
  onClick,
}: SugarSourceBadgeProps) {
  const safeSource: SugarSource =
    source === 'natural' || source === 'mixed' || source === 'added'
      ? source
      : 'added';
  const meta = SUGAR_SOURCE_META[safeSource];
  const text = short
    ? `Sucre ${meta.percentText}`
    : `Sucres : ${meta.label} (${meta.percentText})`;

  if (onClick) {
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onClick();
        }}
        title="Changer l'origine des sucres (0 % / 50 % / 100 %)"
        className={`inline-flex items-center rounded-full border px-1.5 py-0.5 text-[9px] font-semibold transition active:scale-95 ${meta.badgeClass}`}
      >
        {text}
      </button>
    );
  }

  return (
    <span
      className={`inline-flex items-center rounded-full border px-1.5 py-0.5 text-[9px] font-semibold ${meta.badgeClass}`}
    >
      {text}
    </span>
  );
}
