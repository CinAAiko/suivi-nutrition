'use client';

import type { MacroKey, Macros, SugarSource } from '@/types';
import { computeAddedSugars, formatNumber } from '@/lib/nutrition';

interface MacroSummaryRowProps {
  macros: Macros;
  showAll?: boolean;
  compact?: boolean;
  addedSugars?: number | null;
  sugarSource?: SugarSource | null;
}

export function MacroSummaryRow({
  macros,
  showAll = false,
  compact = false,
  addedSugars,
  sugarSource,
}: MacroSummaryRowProps) {
  const resolvedAddedSugars =
    addedSugars !== undefined && addedSugars !== null
      ? addedSugars
      : sugarSource
        ? computeAddedSugars(macros.sugars, sugarSource)
        : null;

  const primary: Array<{
    key: MacroKey;
    label: string;
    unit: string;
    textClass: string;
    decimals: number;
  }> = [
    { key: 'protein', label: 'Prot.', unit: 'g', textClass: 'text-sky-700 dark:text-[#38bdf8]', decimals: 1 },
    { key: 'calories', label: 'Cal.', unit: '', textClass: 'text-red-600 dark:text-[#ef4444]', decimals: 0 },
    { key: 'carbs', label: 'Gluc.', unit: 'g', textClass: 'text-cyan-700 dark:text-cyan-400', decimals: 1 },
    { key: 'fat', label: 'Lip.', unit: 'g', textClass: 'text-yellow-700 dark:text-yellow-400', decimals: 1 },
  ];

  const secondary: Array<{
    key: MacroKey;
    label: string;
    unit: string;
    textClass: string;
    decimals: number;
  }> = [
    { key: 'sugars', label: 'dont Sucres', unit: 'g', textClass: 'text-rose-600 dark:text-[#f43f5e]', decimals: 1 },
    {
      key: 'saturated_fat',
      label: 'dont Sat.',
      unit: 'g',
      textClass: 'text-orange-600 dark:text-[#f97316]',
      decimals: 1,
    },
    { key: 'fiber', label: 'Fibres', unit: 'g', textClass: 'text-green-700 dark:text-[#22c55e]', decimals: 1 },
    { key: 'salt', label: 'Sel', unit: 'g', textClass: 'text-purple-700 dark:text-[#a855f7]', decimals: 2 },
  ];

  if (compact) {
    return (
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] font-medium tabular-nums">
        {primary.map((item) => (
          <span key={item.key} className={item.textClass}>
            {formatNumber(macros[item.key], item.decimals)}
            {item.unit === 'g' ? 'g' : ''}{' '}
            <span className="opacity-75">{item.label}</span>
          </span>
        ))}
        {macros.saturated_fat > 0 && (
          <span className="text-[10px] text-orange-600 dark:text-[#f97316]">
            {formatNumber(macros.saturated_fat, 1)}g{' '}
            <span className="opacity-75">Sat.</span>
          </span>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-4 gap-2 text-center">
        {primary.map((item) => (
          <div
            key={item.key}
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-2"
          >
            <div className={`text-sm font-bold tabular-nums ${item.textClass}`}>
              {formatNumber(macros[item.key], item.decimals)}
              {item.unit === 'g' && <span className="text-[10px] font-normal">g</span>}
            </div>
            <div className="text-[10px] text-[var(--text-secondary)]">{item.label}</div>
            {item.key === 'carbs' && !showAll && (
              <div className="mt-0.5 text-[9px] font-medium tabular-nums text-rose-600 dark:text-[#f43f5e]">
                suc. {formatNumber(macros.sugars, 1)}g
              </div>
            )}
            {item.key === 'fat' && !showAll && (
              <div className="mt-0.5 text-[9px] font-medium tabular-nums text-orange-600 dark:text-[#f97316]">
                sat. {formatNumber(macros.saturated_fat, 1)}g
              </div>
            )}
          </div>
        ))}
      </div>

      {!showAll && resolvedAddedSugars !== null && macros.sugars > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-[10px] tabular-nums text-[var(--text-secondary)]">
          <span>
            <span className="font-semibold text-rose-600 dark:text-[#f43f5e]">
              dont Sucres {formatNumber(macros.sugars, 1)}g
            </span>{' '}
            (≈ {formatNumber(resolvedAddedSugars, 1)}g ajoutés)
          </span>
          <span className="font-semibold text-orange-600 dark:text-[#f97316]">
            dont Saturés {formatNumber(macros.saturated_fat, 1)}g
          </span>
        </div>
      )}

      {showAll && (
        <div className="grid grid-cols-4 gap-2 text-center">
          {secondary.map((item) => (
            <div
              key={item.key}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-1.5"
            >
              <div className={`text-xs font-semibold tabular-nums ${item.textClass}`}>
                {formatNumber(macros[item.key], item.decimals)}
                {item.unit}
              </div>
              <div className="text-[10px] text-[var(--text-muted)]">{item.label}</div>
              {item.key === 'sugars' && resolvedAddedSugars !== null && (
                <div className="mt-0.5 text-[9px] tabular-nums text-[var(--text-secondary)]">
                  ≈ {formatNumber(resolvedAddedSugars, 1)}g aj.
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
