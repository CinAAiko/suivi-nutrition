'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertCircle, ChevronLeft } from 'lucide-react';
import type {
  DeficitDisplayMode,
  TrendsScale,
} from '@/types';
import type { DeficitKpis, TrendsBucket } from '@/lib/stats';
import { formatNumber } from '@/lib/nutrition';

interface DeficitTrendsTabProps {
  scale: TrendsScale;
  onChangeScale: (scale: TrendsScale) => void;
  displayMode: DeficitDisplayMode;
  onChangeDisplayMode: (mode: DeficitDisplayMode) => void;
  buckets: TrendsBucket[];
  kpis: DeficitKpis;
  loadingOlder: boolean;
  canLoadOlder: boolean;
  onLoadOlder: () => void;
  onOpenQuestSettings: () => void;
}

const CHART_HEIGHT = 220;
const X_AXIS_HEIGHT = 24;
const CHART_MARGIN = { top: 14, right: 12, bottom: 4, left: 0 };

const SCALES: readonly TrendsScale[] = ['S', 'M', '6M', 'A'] as const;

interface BarDatum extends TrendsBucket {
  value: number;
  hasValue: boolean;
}

export function DeficitTrendsTab({
  scale,
  onChangeScale,
  displayMode,
  onChangeDisplayMode,
  buckets,
  kpis,
  loadingOlder,
  canLoadOlder,
  onLoadOlder,
  onOpenQuestSettings,
}: DeficitTrendsTabProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const prevScrollWidthRef = useRef<number>(0);
  const shouldScrollRightRef = useRef<boolean>(true);
  const loadingOlderTriggerRef = useRef<boolean>(false);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  const chartData = useMemo<BarDatum[]>(() => {
    return buckets.map((b) => {
      const raw = displayMode === 'total' ? b.deficitTotal : b.deficitAvg;
      return {
        ...b,
        value: raw !== null ? raw : 0,
        hasValue: raw !== null,
      };
    });
  }, [buckets, displayMode]);

  const yDomain = useMemo<[number, number]>(() => {
    let minVal = 0;
    let maxVal = 0;
    for (const d of chartData) {
      if (!d.hasValue) continue;
      if (d.value < minVal) minVal = d.value;
      if (d.value > maxVal) maxVal = d.value;
    }
    if (minVal === 0 && maxVal === 0) {
      return [-300, 500];
    }
    const pad = Math.max(100, Math.round(Math.max(Math.abs(minVal), Math.abs(maxVal)) * 0.16));
    const low = minVal < 0 ? Math.floor((minVal - pad) / 100) * 100 : 0;
    const high = maxVal > 0 ? Math.ceil((maxVal + pad) / 100) * 100 : 0;
    return [low, high === low ? high + 200 : high];
  }, [chartData]);

  const pointStep = scale === 'S' ? 44 : scale === 'M' ? 30 : scale === '6M' ? 38 : 44;
  const chartWidth = Math.max(300, chartData.length * pointStep);

  // When scale or displayMode changes, reset scroll to the rightmost (most recent) edge
  useEffect(() => {
    shouldScrollRightRef.current = true;
    setSelectedKey(null);
  }, [scale, displayMode]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;

    if (shouldScrollRightRef.current) {
      el.scrollLeft = el.scrollWidth;
      shouldScrollRightRef.current = false;
      prevScrollWidthRef.current = el.scrollWidth;
      return;
    }

    // Preserve visual anchor when older buckets are prepended on the left
    const diff = el.scrollWidth - prevScrollWidthRef.current;
    if (diff > 0 && loadingOlderTriggerRef.current) {
      el.scrollLeft += diff;
      loadingOlderTriggerRef.current = false;
    }
    prevScrollWidthRef.current = el.scrollWidth;
  }, [chartData.length, scale]);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el || loadingOlder || !canLoadOlder) return;
    if (el.scrollLeft <= 24) {
      prevScrollWidthRef.current = el.scrollWidth;
      loadingOlderTriggerRef.current = true;
      onLoadOlder();
    }
  };

  const selectedBucket = useMemo(
    () =>
      selectedKey
        ? chartData.find((d) => d.key === selectedKey) ?? null
        : chartData.length > 0
          ? [...chartData].reverse().find((d) => d.hasValue) ?? null
          : null,
    [chartData, selectedKey],
  );

  const avgPositive = kpis.avgDeficitPerCountedDay >= 0;
  const totalPositive = kpis.totalDeficitKcal >= 0;
  const periodLabel =
    scale === 'S'
      ? '7 derniers jours'
      : scale === 'M'
        ? '30 derniers jours'
        : scale === '6M'
          ? '6 derniers mois'
          : '12 derniers mois';

  return (
    <div className="space-y-4">
      {/* Controls: Scale + Total / Moy./jour */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="grid grid-cols-4 rounded-2xl border border-[#27272a] bg-[#121216] p-1">
          {SCALES.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => onChangeScale(s)}
              className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                scale === s
                  ? 'bg-[#38bdf8] text-black shadow'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              {s}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 rounded-2xl border border-[#27272a] bg-[#121216] p-1">
          {(
            [
              { id: 'total', label: 'Total' },
              { id: 'avg', label: 'Moy./jour' },
            ] as const
          ).map((mode) => (
            <button
              key={mode.id}
              type="button"
              onClick={() => onChangeDisplayMode(mode.id)}
              className={`rounded-xl px-2.5 py-1.5 text-[11px] font-semibold transition ${
                displayMode === mode.id
                  ? 'bg-[#38bdf8]/20 text-[#38bdf8]'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              {mode.label}
            </button>
          ))}
        </div>
      </div>

      {/* Incomplete profile banner if Socle(D) is missing */}
      {kpis.hasMissingSocle && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-amber-500/35 bg-amber-500/10 p-3 text-[11px] leading-relaxed text-amber-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
          <div className="min-w-0 flex-1">
            <span>
              Complétez votre profil physiologique pour calculer le déficit
              journalier.{' '}
            </span>
            <button
              type="button"
              onClick={onOpenQuestSettings}
              className="font-semibold text-amber-300 underline underline-offset-2"
            >
              Quête → Réglages
            </button>
          </div>
        </div>
      )}

      {/* KPI Banner */}
      <section className="space-y-3 rounded-3xl border border-[#27272a] bg-[#121216] p-4">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            Déficit · {periodLabel}
          </span>
          <span className="rounded-full border border-[#27272a] bg-zinc-950 px-2.5 py-0.5 text-[10px] font-semibold tabular-nums text-zinc-300">
            {kpis.countedDays}/{kpis.totalDays} j comptés
          </span>
        </div>

        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <div
              className={`text-2xl font-extrabold tabular-nums ${
                kpis.countedDays === 0
                  ? 'text-zinc-400'
                  : avgPositive
                    ? 'text-[#10b981]'
                    : 'text-[#ef4444]'
              }`}
            >
              {kpis.countedDays === 0
                ? '—'
                : `${avgPositive ? '+' : '−'}${formatNumber(Math.abs(kpis.avgDeficitPerCountedDay), 0)} kcal/j`}
            </div>
            <div className="mt-0.5 text-[11px] text-zinc-400">
              Moyenne par jour compté
            </div>
          </div>

          <div className="rounded-2xl border border-[#27272a] bg-zinc-950 px-3 py-2 text-right tabular-nums">
            <div
              className={`text-xs font-bold ${
                totalPositive ? 'text-[#10b981]' : 'text-[#ef4444]'
              }`}
            >
              {totalPositive ? '+' : '−'}
              {formatNumber(Math.abs(kpis.totalDeficitKcal), 0)} kcal
            </div>
            <div className="text-[10px] text-zinc-400">
              {kpis.fatGramsEquivalent >= 0 ? '≈ −' : '≈ +'}
              {formatNumber(Math.abs(kpis.fatGramsEquivalent), 0)} g de gras
            </div>
          </div>
        </div>
      </section>

      {/* Scrollable Bar Chart with fixed left Y-axis */}
      <section className="space-y-2 rounded-3xl border border-[#27272a] bg-[#121216] p-3.5">
        <div className="flex items-center justify-between gap-2 px-0.5">
          <div className="flex items-center gap-3 text-[10px] text-zinc-400">
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-sm bg-[#10b981]" />
              Déficit
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-sm bg-[#ef4444]" />
              Surplus
            </span>
          </div>
          {loadingOlder ? (
            <span className="text-[10px] text-[#38bdf8]">Chargement...</span>
          ) : (
            canLoadOlder && (
              <span className="inline-flex items-center gap-0.5 text-[10px] text-zinc-500">
                <ChevronLeft className="h-3 w-3" />
                Défiler pour l&apos;historique
              </span>
            )
          )}
        </div>

        <div className="flex w-full overflow-hidden">
          {/* Fixed Y-axis */}
          <div className="w-[46px] shrink-0">
            <BarChart
              width={46}
              height={CHART_HEIGHT}
              data={[{ label: '', value: 0 }]}
              margin={{ ...CHART_MARGIN, right: 0 }}
            >
              <YAxis
                domain={yDomain}
                width={46}
                tick={{ fill: '#a1a1aa', fontSize: 10 }}
                axisLine={false}
                tickLine={false}
                tickFormatter={(val: number) => {
                  const abs = Math.abs(val);
                  if (abs >= 1000) {
                    return `${val < 0 ? '-' : ''}${(abs / 1000).toFixed(1).replace(/\.0$/, '')}k`;
                  }
                  return String(Math.round(val));
                }}
              />
              <XAxis
                dataKey="label"
                height={X_AXIS_HEIGHT}
                tick={false}
                axisLine={false}
                tickLine={false}
              />
            </BarChart>
          </div>

          {/* Scrollable Bars */}
          <div
            ref={scrollRef}
            onScroll={handleScroll}
            className="min-w-0 flex-1 overflow-x-auto no-scrollbar"
            style={{ WebkitOverflowScrolling: 'touch' }}
          >
            <BarChart
              width={chartWidth}
              height={CHART_HEIGHT}
              data={chartData}
              margin={CHART_MARGIN}
              barCategoryGap="24%"
              onClick={(state) => {
                if (state && typeof state.activeTooltipIndex === 'number') {
                  const clicked = chartData[state.activeTooltipIndex];
                  if (clicked) setSelectedKey(clicked.key);
                }
              }}
            >
              <CartesianGrid
                vertical={false}
                stroke="#27272a"
                strokeDasharray="3 3"
              />
              <XAxis
                dataKey="label"
                height={X_AXIS_HEIGHT}
                tick={{ fill: '#71717a', fontSize: 10 }}
                axisLine={{ stroke: '#27272a' }}
                tickLine={false}
                interval={scale === 'M' ? 2 : 0}
              />
              <YAxis hide domain={yDomain} />
              <ReferenceLine y={0} stroke="#71717a" strokeWidth={1.5} />
              <Tooltip
                cursor={{ fill: 'rgba(255,255,255,0.04)' }}
                content={({ active, payload }) => {
                  if (!active || !payload || payload.length === 0) return null;
                  const item = payload[0].payload as BarDatum;
                  return (
                    <div className="rounded-2xl border border-[#27272a] bg-[#0e0e12]/95 px-3 py-2 text-[11px] shadow-xl">
                      <div className="font-bold capitalize text-white">
                        {item.tooltipLabel}
                      </div>
                      <div className="mt-1 tabular-nums text-zinc-300">
                        {item.hasValue ? (
                          <>
                            <span
                              className={
                                item.value >= 0
                                  ? 'font-bold text-[#10b981]'
                                  : 'font-bold text-[#ef4444]'
                              }
                            >
                              {item.value >= 0 ? '+' : '−'}
                              {formatNumber(Math.abs(item.value), 0)} kcal
                              {displayMode === 'avg' ? '/j' : ''}
                            </span>
                            <div className="text-[10px] text-zinc-400">
                              {item.countedDays}/{item.totalDays} j comptés
                            </div>
                          </>
                        ) : (
                          <span className="text-zinc-500">
                            Aucune donnée comptée
                          </span>
                        )}
                      </div>
                      {item.hasEstimation && (
                        <span className="mt-1 inline-block rounded-full bg-[#9333ea]/25 px-1.5 py-0.5 text-[9px] font-semibold text-purple-300">
                          Estimation
                        </span>
                      )}
                    </div>
                  );
                }}
              />
              <Bar dataKey="value" radius={[4, 4, 0, 0]} maxBarSize={26}>
                {chartData.map((entry) => {
                  const isSelected = selectedBucket?.key === entry.key;
                  const fill = !entry.hasValue
                    ? 'transparent'
                    : entry.value >= 0
                      ? '#10b981'
                      : '#ef4444';
                  return (
                    <Cell
                      key={entry.key}
                      fill={fill}
                      fillOpacity={
                        !entry.hasValue ? 0 : isSelected ? 1 : 0.85
                      }
                      stroke={isSelected && entry.hasValue ? '#ffffff' : 'none'}
                      strokeWidth={isSelected && entry.hasValue ? 1 : 0}
                    />
                  );
                })}
              </Bar>
            </BarChart>
          </div>
        </div>
      </section>

      {/* Selected bar detail card (tap on bar) */}
      {selectedBucket && (
        <section className="space-y-2 rounded-3xl border border-[#27272a] bg-[#121216] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-bold capitalize text-white">
              {selectedBucket.tooltipLabel}
            </h3>
            <div className="flex items-center gap-1.5">
              {selectedBucket.hasEstimation && (
                <span className="rounded-full bg-[#9333ea]/25 px-2 py-0.5 text-[10px] font-semibold text-purple-300">
                  Estimation
                </span>
              )}
              <span className="rounded-full border border-[#27272a] bg-zinc-950 px-2 py-0.5 text-[10px] tabular-nums text-zinc-400">
                {selectedBucket.countedDays}/{selectedBucket.totalDays} j comptés
              </span>
            </div>
          </div>

          {selectedBucket.deficitTotal !== null &&
          selectedBucket.deficitAvg !== null ? (
            <div className="grid grid-cols-2 gap-2.5 text-center tabular-nums">
              <div className="rounded-2xl border border-[#27272a] bg-zinc-950/70 p-2.5">
                <div className="text-[10px] text-zinc-400">Total</div>
                <div
                  className={`mt-0.5 text-sm font-bold ${
                    selectedBucket.deficitTotal >= 0
                      ? 'text-[#10b981]'
                      : 'text-[#ef4444]'
                  }`}
                >
                  {selectedBucket.deficitTotal >= 0 ? '+' : '−'}
                  {formatNumber(Math.abs(selectedBucket.deficitTotal), 0)} kcal
                </div>
              </div>
              <div className="rounded-2xl border border-[#27272a] bg-zinc-950/70 p-2.5">
                <div className="text-[10px] text-zinc-400">Moyenne / jour</div>
                <div
                  className={`mt-0.5 text-sm font-bold ${
                    selectedBucket.deficitAvg >= 0
                      ? 'text-[#10b981]'
                      : 'text-[#ef4444]'
                  }`}
                >
                  {selectedBucket.deficitAvg >= 0 ? '+' : '−'}
                  {formatNumber(Math.abs(selectedBucket.deficitAvg), 0)} kcal/j
                </div>
              </div>
            </div>
          ) : (
            <p className="text-xs text-zinc-500">
              Aucun jour compté (jours vides ou ignorés exclus du calcul).
            </p>
          )}
        </section>
      )}
    </div>
  );
}
