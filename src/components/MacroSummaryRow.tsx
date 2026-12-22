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
    color: string;
    decimals: number;
  }> = [
    { key: 'protein', label: 'Prot.', unit: 'g', color: '#38bdf8', decimals: 1 },
    { key: 'calories', label: 'Cal.', unit: '', color: '#ef4444', decimals: 0 },
    { key: 'carbs', label: 'Gluc.', unit: 'g', color: '#22d3ee', decimals: 1 },
    { key: 'fat', label: 'Lip.', unit: 'g', color: '#eab308', decimals: 1 },
  ];

  const secondary: Array<{
    key: MacroKey;
    label: string;
    unit: string;
    color: string;
    decimals: number;
  }> = [
    { key: 'sugars', label: 'dont Sucres', unit: 'g', color: '#f43f5e', decimals: 1 },
    {
      key: 'saturated_fat',
      label: 'dont Sat.',
      unit: 'g',
      color: '#f97316',
      decimals: 1,
    },
    { key: 'fiber', label: 'Fibres', unit: 'g', color: '#22c55e', decimals: 1 },
    { key: 'salt', label: 'Sel', unit: 'g', color: '#a855f7', decimals: 2 },
  ];

  if (compact) {
    return (
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] font-medium tabular-nums">
        {primary.map((item) => (
          <span key={item.key} style={{ color: item.color }}>
            {formatNumber(macros[item.key], item.decimals)}
            {item.unit === 'g' ? 'g' : ''}{' '}
            <span className="opacity-75">{item.label}</span>
          </span>
        ))}
        {macros.saturated_fat > 0 && (
          <span className="text-[10px]" style={{ color: '#f97316' }}>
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
            className="rounded-xl border border-[#27272a] bg-zinc-950/60 px-1.5 py-2"
          >
            <div
              className="text-sm font-bold tabular-nums"
              style={{ color: item.color }}
            >
              {formatNumber(macros[item.key], item.decimals)}
              {item.unit === 'g' && <span className="text-[10px] font-normal">g</span>}
            </div>
            <div className="text-[10px] text-zinc-400">{item.label}</div>
            {item.key === 'carbs' && !showAll && (
              <div
                className="mt-0.5 text-[9px] font-medium tabular-nums"
                style={{ color: '#f43f5e' }}
              >
                suc. {formatNumber(macros.sugars, 1)}g
              </div>
            )}
            {item.key === 'fat' && !showAll && (
              <div
                className="mt-0.5 text-[9px] font-medium tabular-nums"
                style={{ color: '#f97316' }}
              >
                sat. {formatNumber(macros.saturated_fat, 1)}g
              </div>
            )}
          </div>
        ))}
      </div>

      {!showAll && resolvedAddedSugars !== null && macros.sugars > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-[10px] tabular-nums text-zinc-400">
          <span>
            <span style={{ color: '#f43f5e' }} className="font-semibold">
              dont Sucres {formatNumber(macros.sugars, 1)}g
            </span>{' '}
            (≈ {formatNumber(resolvedAddedSugars, 1)}g ajoutés)
          </span>
          <span style={{ color: '#f97316' }} className="font-semibold">
            dont Saturés {formatNumber(macros.saturated_fat, 1)}g
          </span>
        </div>
      )}

      {showAll && (
        <div className="grid grid-cols-4 gap-2 text-center">
          {secondary.map((item) => (
            <div
              key={item.key}
              className="rounded-xl border border-[#27272a]/70 bg-zinc-950/40 px-1.5 py-1.5"
            >
              <div
                className="text-xs font-semibold tabular-nums"
                style={{ color: item.color }}
              >
                {formatNumber(macros[item.key], item.decimals)}
                {item.unit}
              </div>
              <div className="text-[10px] text-zinc-500">{item.label}</div>
              {item.key === 'sugars' && resolvedAddedSugars !== null && (
                <div className="mt-0.5 text-[9px] tabular-nums text-zinc-400">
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
