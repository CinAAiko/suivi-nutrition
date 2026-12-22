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

        <span className="rounded-full border border-[#27272a] bg-[#121216] px-2.5 py-1 text-[10px] font-semibold text-[#38bdf8]">
          {modeBadgeLabel}
        </span>
      </div>

      {/* Horizontal scrollable pills: 9 macro series + Poids (kg) */}
      <div className="flex gap-1.5 overflow-x-auto pb-1 no-scrollbar">
        {TREND_SERIES_ORDER.map((key) => {
          const meta = TREND_MACRO_META[key];
          const active = selectedMacros.includes(key);
          return (
            <button
              key={key}
              type="button"
              onClick={() => toggleMacro(key)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-semibold transition ${
                active
                  ? 'text-white'
                  : 'border-[#27272a] bg-[#121216] text-zinc-400 hover:text-zinc-200'
              }`}
              style={
                active
                  ? {
                      borderColor: meta.color,
                      backgroundColor: `${meta.color}22`,
                    }
                  : undefined
              }
            >
              <span
                className="h-2 w-2 rounded-full"
                style={{
                  backgroundColor: meta.color,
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
              ? 'border-zinc-200 bg-zinc-200/15 text-white'
              : 'border-[#27272a] bg-[#121216] text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <span className="h-0.5 w-3 border-t-2 border-dashed border-zinc-100" />
          Poids (kg)
        </button>
      </div>

      {/* Scrollable Line Chart with fixed Left & Right Y-axes */}
      <section className="space-y-2 rounded-3xl border border-[#27272a] bg-[#121216] p-3.5">
        <div className="flex items-center justify-between gap-2 px-0.5 text-[10px] text-zinc-500">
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
            <span className="text-[#38bdf8]">Chargement...</span>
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
          <div className="flex h-[220px] items-center justify-center text-xs text-zinc-500">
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
                    tick={{ fill: '#a1a1aa', fontSize: 10 }}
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
                  cursor={{ stroke: '#52525b', strokeDasharray: '3 3' }}
                  content={({ active, payload }) => {
                    if (!active || !payload || payload.length === 0) return null;
                    const datum = payload[0].payload as MacroChartDatum;
                    return (
                      <div className="min-w-[160px] space-y-1 rounded-2xl border border-[#27272a] bg-[#0e0e12]/95 px-3 py-2 text-[11px] shadow-xl">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold capitalize text-white">
                            {datum.tooltipLabel}
                          </span>
                        </div>
                        <div className="text-[10px] text-zinc-400">
                          {datum.countedDays}/{datum.totalDays} j comptés
                          {datum.hasEstimation && (
                            <span className="ml-1.5 rounded-full bg-[#9333ea]/25 px-1.5 py-0.5 text-[9px] font-semibold text-purple-300">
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
                                <span style={{ color: meta.color }}>
                                  {meta.shortLabel}
                                </span>
                                <span className="font-semibold text-white">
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
                                <span className="text-[#f43f5e]/90">dont aj. est.</span>
                                <span className="text-zinc-200">
                                  {formatNumber(datum.raw.added_sugars, 1)} g
                                </span>
                              </div>
                            )}
                          {selectedMacros.includes('added_sugars') &&
                            !selectedMacros.includes('sugars') &&
                            datum.raw.sugars !== null && (
                              <div className="flex items-center justify-between gap-3 text-[10px]">
                                <span className="text-[#fb7185]/90">sucres tot.</span>
                                <span className="text-zinc-200">
                                  {formatNumber(datum.raw.sugars, 1)} g
                                </span>
                              </div>
                            )}
                          {selectedMacros.includes('fat') &&
                            !selectedMacros.includes('saturated_fat') &&
                            datum.raw.saturated_fat !== null && (
                              <div className="flex items-center justify-between gap-3 text-[10px]">
                                <span className="text-[#f97316]/90">dont sat.</span>
                                <span className="text-zinc-200">
                                  {formatNumber(datum.raw.saturated_fat, 1)} g
                                </span>
                              </div>
                            )}
                          {showWeight && (
                            <div className="flex items-center justify-between gap-3 border-t border-[#27272a]/70 pt-0.5">
                              <span className="text-zinc-300">Poids</span>
                              <span className="font-semibold text-white">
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
                  const meta = TREND_MACRO_META[key];
                  const dataKey = `m_${key}`;
                  return (
                    <Line
                      key={`gap_${key}`}
                      yAxisId="left"
                      type="monotone"
                      dataKey={dataKey}
                      stroke={meta.color}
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
                  const meta = TREND_MACRO_META[key];
                  const dataKey = `m_${key}`;
                  return (
                    <Line
                      key={`line_${key}`}
                      yAxisId="left"
                      type="monotone"
                      dataKey={dataKey}
                      stroke={meta.color}
                      strokeWidth={2.2}
                      dot={{ r: scale === 'S' ? 3 : 2, fill: meta.color, strokeWidth: 0 }}
                      activeDot={{ r: 5, fill: meta.color, stroke: '#ffffff', strokeWidth: 1.5 }}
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
                    stroke="#f4f4f5"
                    strokeWidth={2}
                    strokeDasharray="5 4"
                    dot={{ r: 3, fill: '#f4f4f5', strokeWidth: 0 }}
                    activeDot={{ r: 5, fill: '#ffffff', stroke: '#09090b', strokeWidth: 1.5 }}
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
                    tick={{ fill: '#d4d4d8', fontSize: 10 }}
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
        <section className="space-y-2.5 rounded-3xl border border-[#27272a] bg-[#121216] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-bold capitalize text-white">
              {selectedDatum.tooltipLabel}
            </h3>
            <div className="flex items-center gap-1.5">
              {selectedDatum.hasEstimation && (
                <span className="rounded-full bg-[#9333ea]/25 px-2 py-0.5 text-[10px] font-semibold text-purple-300">
                  Estimation
                </span>
              )}
              <span className="rounded-full border border-[#27272a] bg-zinc-950 px-2 py-0.5 text-[10px] tabular-nums text-zinc-400">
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
                  className="flex items-center justify-between rounded-2xl border border-[#27272a] bg-zinc-950/70 px-3 py-2"
                >
                  <span className="font-medium" style={{ color: meta.color }}>
                    {meta.shortLabel}
                  </span>
                  <span className="font-bold text-white">
                    {val !== null
                      ? `${formatNumber(val, meta.decimals)} ${meta.unit}`
                      : '—'}
                  </span>
                </div>
              );
            })}
            {showWeight && (
              <div className="flex items-center justify-between rounded-2xl border border-[#27272a] bg-zinc-950/70 px-3 py-2">
                <span className="font-medium text-zinc-300">Poids</span>
                <span className="font-bold text-white">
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
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#27272a]/70 pt-2 text-[10px] tabular-nums text-zinc-400">
                {(selectedMacros.includes('sugars') ||
                  selectedMacros.includes('added_sugars')) && (
                  <span>
                    Sucres totaux :{' '}
                    <strong className="text-[#fb7185]">
                      {selectedDatum.raw.sugars !== null
                        ? `${formatNumber(selectedDatum.raw.sugars, 1)} g`
                        : '—'}
                    </strong>{' '}
                    · Ajoutés est. :{' '}
                    <strong className="text-[#f43f5e]">
                      {selectedDatum.raw.added_sugars !== null
                        ? `${formatNumber(selectedDatum.raw.added_sugars, 1)} g`
                        : '—'}
                    </strong>
                  </span>
                )}
                {selectedMacros.includes('fat') && (
                  <span>
                    dont Saturés :{' '}
                    <strong className="text-[#f97316]">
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
