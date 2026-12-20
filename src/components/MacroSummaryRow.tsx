'use client';

import type { MacroKey, Macros } from '@/types';
import { formatNumber } from '@/lib/nutrition';

interface MacroSummaryRowProps {
  macros: Macros;
  showAll?: boolean;
  compact?: boolean;
}

export function MacroSummaryRow({
  macros,
  showAll = false,
  compact = false,
}: MacroSummaryRowProps) {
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
    { key: 'sugars', label: 'Sucres', unit: 'g', color: '#f43f5e', decimals: 1 },
    {
      key: 'saturated_fat',
      label: 'Sat.',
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
          </div>
        ))}
      </div>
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
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
