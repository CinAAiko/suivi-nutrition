'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceArea,
  ReferenceLine,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ChevronLeft } from 'lucide-react';
import type { Profile, TrendsScale, TrendSeriesKey, WeightLog } from '@/types';
import { resolveMacroTargetsForDate, type MacroBounds } from '@/lib/macroTargets';
import { useTheme } from '@/components/ThemeProvider';
import { formatNumber } from '@/lib/nutrition';
import {
  buildMacroChartSeries,
  TREND_MACRO_META,
  TREND_SERIES_ORDER,
  type MacroChartDatum,
  type TrendsBucket,
} from '@/lib/stats';

interface MacrosWeightTrendsTabProps {
  profile: Profile;
  weightLogs: WeightLog[];
  todayLocalDate: string;
  scale: TrendsScale;
  onChangeScale: (scale: TrendsScale) => void;
  buckets: TrendsBucket[];
  loadingOlder: boolean;
  canLoadOlder: boolean;
  onLoadOlder: () => void;
}

const CHART_HEIGHT = 232;
const X_AXIS_HEIGHT = 24;
const CHART_MARGIN = { top: 14, right: 10, bottom: 4, left: 0 };
const SCALES: readonly TrendsScale[] = ['S', 'M', '6M', 'A'] as const;

type FlatChartRow = MacroChartDatum & Record<string, unknown>;

export function MacrosWeightTrendsTab({
  profile,
  weightLogs,
  todayLocalDate,
  scale,
  onChangeScale,
  buckets,
  loadingOlder,
  canLoadOlder,
  onLoadOlder,
}: MacrosWeightTrendsTabProps) {
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === 'dark';
  const gridStroke = isDark ? '#27272a' : '#e4e4e7';
  const leftTickColor = isDark ? '#a1a1aa' : '#52525b';
  const xTickColor = isDark ? '#71717a' : '#52525b';
  const rightTickColor = isDark ? '#d4d4d8' : '#3f3f46';
  const cursorStroke = isDark ? '#52525b' : '#a1a1aa';
  const weightLineColor = isDark ? '#f4f4f5' : '#18181b';
  const weightActiveStroke = isDark ? '#09090b' : '#ffffff';
  const weightActiveFill = isDark ? '#ffffff' : '#09090b';
  const getSeriesColor = (key: TrendSeriesKey): string => {
    if (!isDark) {
      if (key === 'fat') return '#ca8a04';
      if (key === 'carbs') return '#0891b2';
      if (key === 'protein') return '#2563eb';
      if (key === 'fiber') return '#15803d';
    }
    return TREND_MACRO_META[key].color;
  };

  const [selectedMacros, setSelectedMacros] = useState<TrendSeriesKey[]>(['calories']);
  const [showWeight, setShowWeight] = useState<boolean>(true);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const prevScrollWidthRef = useRef<number>(0);
  const shouldScrollRightRef = useRef<boolean>(true);
  const loadingOlderTriggerRef = useRef<boolean>(false);

  const targetsByKey = useMemo<Record<TrendSeriesKey, MacroBounds>>(() => {
    const resolved = resolveMacroTargetsForDate(
      profile,
      weightLogs,
      todayLocalDate,
    );
    const bounds = {} as Record<TrendSeriesKey, MacroBounds>;
    for (const key of TREND_SERIES_ORDER) {
      if (key === 'added_sugars') {
        // OMS < 10% threshold applies to estimated added sugars
        bounds.added_sugars = {
          min: resolved.targets.sugars.min,
          max: resolved.targets.sugars.max,
        };
      } else if (key === 'sugars') {
        // Total sugars have no forced OMS ceiling (displayed with reference to period average in multi-macro mode)
        bounds.sugars = { min: null, max: null };
      } else {
        bounds[key] = {
          min: resolved.targets[key].min,
          max: resolved.targets[key].max,
        };
      }
    }
    return bounds;
  }, [profile, weightLogs, todayLocalDate]);

  const series = useMemo(
    () => buildMacroChartSeries(buckets, selectedMacros, targetsByKey),
    [buckets, selectedMacros, targetsByKey],
  );

  const flatData = useMemo<FlatChartRow[]>(() => {
    return series.data.map((datum) => {
      const row: Record<string, unknown> = {
        ...datum,
        weightKg: datum.weightKg,
      };
      for (const key of selectedMacros) {
        row[`m_${key}`] = datum.plotted[key];
      }
      return row as FlatChartRow;
    });
  }, [series.data, selectedMacros]);

  const pointStep = scale === 'S' ? 44 : scale === 'M' ? 30 : scale === '6M' ? 38 : 44;
  const chartWidth = Math.max(300, flatData.length * pointStep);

  useEffect(() => {
    shouldScrollRightRef.current = true;
    setSelectedKey(null);
  }, [scale]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;

    if (shouldScrollRightRef.current) {
      el.scrollLeft = el.scrollWidth;
      shouldScrollRightRef.current = false;
      prevScrollWidthRef.current = el.scrollWidth;
      return;
    }

    const diff = el.scrollWidth - prevScrollWidthRef.current;
    if (diff > 0 && loadingOlderTriggerRef.current) {
      el.scrollLeft += diff;
      loadingOlderTriggerRef.current = false;
    }
    prevScrollWidthRef.current = el.scrollWidth;
  }, [flatData.length, scale]);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el || loadingOlder || !canLoadOlder) return;
    if (el.scrollLeft <= 24) {
      prevScrollWidthRef.current = el.scrollWidth;
      loadingOlderTriggerRef.current = true;
      onLoadOlder();
    }
  };

  const toggleMacro = (key: TrendSeriesKey) => {
    setSelectedMacros((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
    );
  };

  const selectedDatum = useMemo(() => {
    if (selectedKey) {
      return series.data.find((d) => d.key === selectedKey) ?? null;
    }
    return [...series.data].reverse().find((d) => d.countedDays > 0 || d.weightKg !== null) ?? null;
  }, [series.data, selectedKey]);

  const modeBadgeLabel =
    series.mode === 'raw'
      ? `Valeurs réelles (${TREND_MACRO_META[selectedMacros[0]].unit})`
      : series.mode === 'normalized'
        ? 'Normalisé (norme = 100)'
        : showWeight
          ? 'Poids seul (kg)'
          : 'Aucune courbe active';

  const hasLeftAxis = selectedMacros.length > 0;
  const hasRightAxis = showWeight;

  return (
    <div className="space-y-4">
      {/* Scale Selector + Active Mode Badge */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="grid grid-cols-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-1">
          {SCALES.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => onChangeScale(s)}
              className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                scale === s
                  ? 'bg-[#38bdf8] text-black shadow'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {s}
            </button>
          ))}
        </div>

        <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1 text-[10px] font-semibold text-sky-700 dark:text-[#38bdf8]">
          {modeBadgeLabel}
        </span>
      </div>

      {/* Horizontal scrollable pills: 9 macro series + Poids (kg) */}
      <div className="flex gap-1.5 overflow-x-auto pb-1 no-scrollbar">
        {TREND_SERIES_ORDER.map((key) => {
          const meta = TREND_MACRO_META[key];
          const seriesColor = getSeriesColor(key);
          const active = selectedMacros.includes(key);
          return (
            <button
              key={key}
              type="button"
              onClick={() => toggleMacro(key)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-semibold transition ${
                active
                  ? 'text-[var(--text-primary)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
              style={
                active
                  ? {
                      borderColor: seriesColor,
                      backgroundColor: `${meta.color}22`,
                    }
                  : undefined
              }
            >
              <span
                className="h-2 w-2 rounded-full"
                style={{
                  backgroundColor: seriesColor,
                  opacity: active ? 1 : 0.45,
                }}
              />
              {meta.label}
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => setShowWeight((prev) => !prev)}
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-semibold transition ${
            showWeight
              ? 'border-[var(--border-strong)] bg-zinc-100 dark:bg-zinc-900/10 text-[var(--text-primary)] dark:border-zinc-200 dark:bg-zinc-200/15'
              : 'border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          <span className="h-0.5 w-3 border-t-2 border-dashed border-zinc-800 dark:border-zinc-100" />
          Poids (kg)
        </button>
      </div>

      {/* Scrollable Line Chart with fixed Left & Right Y-axes */}
      <section className="space-y-2 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-sm dark:shadow-none p-3.5">
        <div className="flex items-center justify-between gap-2 px-0.5 text-[10px] text-[var(--text-muted)]">
          <span>
            {series.mode === 'normalized'
              ? 'Bande verte : zone cible (80–120)'
              : series.mode === 'raw' && series.referenceBand
                ? 'Zone verte : fourchette cible'
                : series.mode === 'raw' && series.referenceLine
                  ? `Ligne seuil : ${formatNumber(series.referenceLine.y, TREND_MACRO_META[selectedMacros[0]].decimals)} ${TREND_MACRO_META[selectedMacros[0]].unit}`
                  : 'Moyenne par jour valide'}
          </span>
          {loadingOlder ? (
            <span className="text-sky-700 dark:text-[#38bdf8]">Chargement...</span>
          ) : (
            canLoadOlder && (
              <span className="inline-flex items-center gap-0.5">
                <ChevronLeft className="h-3 w-3" />
                Historique
              </span>
            )
          )}
        </div>

        {!hasLeftAxis && !hasRightAxis ? (
          <div className="flex h-[220px] items-center justify-center text-xs text-[var(--text-muted)]">
            Sélectionnez au moins un macronutriment ou Poids (kg).
          </div>
        ) : (
          <div className="flex w-full overflow-hidden">
            {/* Fixed Left Y-axis (Macros / Index 100) */}
            {hasLeftAxis && (
              <div className="w-[46px] shrink-0">
                <LineChart
                  width={46}
                  height={CHART_HEIGHT}
                  data={[{ label: '' }]}
                  margin={{ ...CHART_MARGIN, right: 0 }}
                >
                  <YAxis
                    yAxisId="left"
                    domain={series.leftDomain}
                    width={46}
                    tick={{ fill: leftTickColor, fontSize: 10 }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(val: number) => {
                      if (Math.abs(val) >= 1000) {
                        return `${(val / 1000).toFixed(1).replace(/\.0$/, '')}k`;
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
                </LineChart>
              </div>
            )}

            {/* Scrollable chart plot */}
            <div
              ref={scrollRef}
              onScroll={handleScroll}
              className="min-w-0 flex-1 overflow-x-auto no-scrollbar"
              style={{ WebkitOverflowScrolling: 'touch' }}
            >
              <LineChart
                width={chartWidth}
                height={CHART_HEIGHT}
                data={flatData}
                margin={CHART_MARGIN}
                onClick={(state) => {
                  if (state && typeof state.activeTooltipIndex === 'number') {
                    const clicked = series.data[state.activeTooltipIndex];
                    if (clicked) setSelectedKey(clicked.key);
                  }
                }}
              >
                <CartesianGrid
                  vertical={false}
                  stroke={gridStroke}
                  strokeDasharray="3 3"
                />
                <XAxis
                  dataKey="label"
                  height={X_AXIS_HEIGHT}
                  tick={{ fill: xTickColor, fontSize: 10 }}
                  axisLine={{ stroke: gridStroke }}
                  tickLine={false}
                  interval={scale === 'M' ? 2 : 0}
                />
                {hasLeftAxis && (
                  <YAxis yAxisId="left" hide domain={series.leftDomain} />
                )}
                {hasRightAxis && (
                  <YAxis
                    yAxisId="weight"
                    orientation="right"
                    hide
                    domain={series.weightDomain}
                  />
                )}

                {/* Target green band */}
                {hasLeftAxis && series.referenceBand && (
                  <ReferenceArea
                    yAxisId="left"
                    y1={series.referenceBand.y1}
                    y2={series.referenceBand.y2}
                    fill="#10b981"
                    fillOpacity={0.14}
                  />
                )}
                {hasLeftAxis && series.referenceLine && (
                  <ReferenceLine
                    yAxisId="left"
                    y={series.referenceLine.y}
                    stroke="#10b981"
                    strokeDasharray="4 4"
                    strokeOpacity={0.85}
                  />
                )}

                <Tooltip
                  cursor={{ stroke: cursorStroke, strokeDasharray: '3 3' }}
                  content={({ active, payload }) => {
                    if (!active || !payload || payload.length === 0) return null;
                    const datum = payload[0].payload as MacroChartDatum;
                    return (
                      <div className="min-w-[160px] space-y-1 rounded-2xl border border-[var(--border-subtle)] bg-white/95 px-3 py-2 text-[11px] shadow-xl dark:bg-[#0e0e12]/95">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold capitalize text-[var(--text-primary)]">
                            {datum.tooltipLabel}
                          </span>
                        </div>
                        <div className="text-[10px] text-[var(--text-secondary)]">
                          {datum.countedDays}/{datum.totalDays} j comptés
                          {datum.hasEstimation && (
                            <span className="ml-1.5 rounded-full bg-purple-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-purple-700 dark:bg-[#9333ea]/25 dark:text-purple-300">
                              Estimation
                            </span>
                          )}
                        </div>
                        <div className="space-y-0.5 pt-0.5 tabular-nums">
                          {selectedMacros.map((key) => {
                            const meta = TREND_MACRO_META[key];
                            const val = datum.raw[key];
                            return (
                              <div
                                key={key}
                                className="flex items-center justify-between gap-3"
                              >
                                <span style={{ color: getSeriesColor(key) }}>
                                  {meta.shortLabel}
                                </span>
                                <span className="font-semibold text-[var(--text-primary)]">
                                  {val !== null
                                    ? `${formatNumber(val, meta.decimals)} ${meta.unit}`
                                    : '—'}
                                </span>
                              </div>
                            );
                          })}
                          {selectedMacros.includes('sugars') &&
                            !selectedMacros.includes('added_sugars') &&
                            datum.raw.added_sugars !== null && (
                              <div className="flex items-center justify-between gap-3 text-[10px]">
                                <span className="text-rose-600 dark:text-[#f43f5e]/90">dont aj. est.</span>
                                <span className="text-zinc-800 dark:text-zinc-200">
                                  {formatNumber(datum.raw.added_sugars, 1)} g
                                </span>
                              </div>
                            )}
                          {selectedMacros.includes('added_sugars') &&
                            !selectedMacros.includes('sugars') &&
                            datum.raw.sugars !== null && (
                              <div className="flex items-center justify-between gap-3 text-[10px]">
                                <span className="text-rose-600 dark:text-[#fb7185]/90">sucres tot.</span>
                                <span className="text-zinc-800 dark:text-zinc-200">
                                  {formatNumber(datum.raw.sugars, 1)} g
                                </span>
                              </div>
                            )}
                          {selectedMacros.includes('fat') &&
                            !selectedMacros.includes('saturated_fat') &&
                            datum.raw.saturated_fat !== null && (
                              <div className="flex items-center justify-between gap-3 text-[10px]">
                                <span className="text-orange-600 dark:text-[#f97316]/90">dont sat.</span>
                                <span className="text-zinc-800 dark:text-zinc-200">
                                  {formatNumber(datum.raw.saturated_fat, 1)} g
                                </span>
                              </div>
                            )}
                          {showWeight && (
                            <div className="flex items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-0.5">
                              <span className="text-zinc-700 dark:text-zinc-300">Poids</span>
                              <span className="font-semibold text-[var(--text-primary)]">
                                {datum.weightKg !== null
                                  ? `${formatNumber(datum.weightKg, 1)} kg`
                                  : '—'}
                              </span>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  }}
                />

                {/* Macro lines: subtle dashed connector across gaps + solid segments */}
                {selectedMacros.map((key) => {
                  const seriesColor = getSeriesColor(key);
                  const dataKey = `m_${key}`;
                  return (
                    <Line
                      key={`gap_${key}`}
                      yAxisId="left"
                      type="monotone"
                      dataKey={dataKey}
                      stroke={seriesColor}
                      strokeWidth={1.5}
                      strokeDasharray="3 3"
                      strokeOpacity={0.35}
                      dot={false}
                      activeDot={false}
                      connectNulls
                      isAnimationActive={false}
                    />
                  );
                })}
                {selectedMacros.map((key) => {
                  const seriesColor = getSeriesColor(key);
                  const dataKey = `m_${key}`;
                  return (
                    <Line
                      key={`line_${key}`}
                      yAxisId="left"
                      type="monotone"
                      dataKey={dataKey}
                      stroke={seriesColor}
                      strokeWidth={2.2}
                      dot={{ r: scale === 'S' ? 3 : 2, fill: seriesColor, strokeWidth: 0 }}
                      activeDot={{ r: 5, fill: seriesColor, stroke: weightActiveFill, strokeWidth: 1.5 }}
                      connectNulls={false}
                      isAnimationActive={false}
                    />
                  );
                })}

                {/* Weight dashed line on right Y-axis */}
                {showWeight && (
                  <Line
                    yAxisId="weight"
                    type="monotone"
                    dataKey="weightKg"
                    stroke={weightLineColor}
                    strokeWidth={2}
                    strokeDasharray="5 4"
                    dot={{ r: 3, fill: weightLineColor, strokeWidth: 0 }}
                    activeDot={{ r: 5, fill: weightActiveFill, stroke: weightActiveStroke, strokeWidth: 1.5 }}
                    connectNulls
                    isAnimationActive={false}
                  />
                )}
              </LineChart>
            </div>

            {/* Fixed Right Y-axis (Weight kg — only when Poids pill is active) */}
            {hasRightAxis && (
              <div className="w-[42px] shrink-0">
                <LineChart
                  width={42}
                  height={CHART_HEIGHT}
                  data={[{ label: '' }]}
                  margin={{ ...CHART_MARGIN, left: 0, right: 0 }}
                >
                  <YAxis
                    yAxisId="weight"
                    orientation="right"
                    domain={series.weightDomain}
                    width={42}
                    tick={{ fill: rightTickColor, fontSize: 10 }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(val: number) => `${formatNumber(val, 1)}`}
                  />
                  <XAxis
                    dataKey="label"
                    height={X_AXIS_HEIGHT}
                    tick={false}
                    axisLine={false}
                    tickLine={false}
                  />
                </LineChart>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Selected point summary card (real units) */}
      {selectedDatum && (
        <section className="space-y-2.5 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-sm dark:shadow-none p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-bold capitalize text-[var(--text-primary)]">
              {selectedDatum.tooltipLabel}
            </h3>
            <div className="flex items-center gap-1.5">
              {selectedDatum.hasEstimation && (
                <span className="rounded-full bg-purple-500/15 dark:bg-[#9333ea]/25 px-2 py-0.5 text-[10px] font-semibold text-purple-700 dark:text-purple-300">
                  Estimation
                </span>
              )}
              <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 text-[10px] tabular-nums text-[var(--text-secondary)]">
                {selectedDatum.countedDays}/{selectedDatum.totalDays} j comptés
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 text-xs tabular-nums">
            {selectedMacros.map((key) => {
              const meta = TREND_MACRO_META[key];
              const val = selectedDatum.raw[key];
              return (
                <div
                  key={key}
                  className="flex items-center justify-between rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2"
                >
                  <span className="font-medium" style={{ color: getSeriesColor(key) }}>
                    {meta.shortLabel}
                  </span>
                  <span className="font-bold text-[var(--text-primary)]">
                    {val !== null
                      ? `${formatNumber(val, meta.decimals)} ${meta.unit}`
                      : '—'}
                  </span>
                </div>
              );
            })}
            {showWeight && (
              <div className="flex items-center justify-between rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2">
                <span className="font-medium text-zinc-700 dark:text-zinc-300">Poids</span>
                <span className="font-bold text-[var(--text-primary)]">
                  {selectedDatum.weightKg !== null
                    ? `${formatNumber(selectedDatum.weightKg, 1)} kg`
                    : '—'}
                </span>
              </div>
            )}
          </div>
          {(selectedMacros.includes('sugars') ||
            selectedMacros.includes('added_sugars') ||
            selectedMacros.includes('fat')) &&
            selectedDatum.countedDays > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2 text-[10px] tabular-nums text-[var(--text-secondary)]">
                {(selectedMacros.includes('sugars') ||
                  selectedMacros.includes('added_sugars')) && (
                  <span>
                    Sucres totaux :{' '}
                    <strong className="text-rose-600 dark:text-[#fb7185]">
                      {selectedDatum.raw.sugars !== null
                        ? `${formatNumber(selectedDatum.raw.sugars, 1)} g`
                        : '—'}
                    </strong>{' '}
                    · Ajoutés est. :{' '}
                    <strong className="text-rose-600 dark:text-[#f43f5e]">
                      {selectedDatum.raw.added_sugars !== null
                        ? `${formatNumber(selectedDatum.raw.added_sugars, 1)} g`
                        : '—'}
                    </strong>
                  </span>
                )}
                {selectedMacros.includes('fat') && (
                  <span>
                    dont Saturés :{' '}
                    <strong className="text-orange-600 dark:text-[#f97316]">
                      {selectedDatum.raw.saturated_fat !== null
                        ? `${formatNumber(selectedDatum.raw.saturated_fat, 1)} g`
                        : '—'}
                    </strong>
                  </span>
                )}
              </div>
            )}
        </section>
      )}
    </div>
  );
}
