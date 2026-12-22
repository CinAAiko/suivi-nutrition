import type {
  DailyMacroRow,
  MacroKey,
  Profile,
  QuestDaySetting,
  TrendsScale,
  TrendSeriesKey,
  WeightLog,
} from '@/types';
import { KCAL_PER_KG } from './constants';
import { addDaysLocalDate, enumerateLocalDates } from './dates';
import type { MacroBounds } from './macroTargets';
import { roundMacro, roundSalt } from './nutrition';
import { calculateDailyBaseline, getWeightForDate } from './quest';

export const TREND_MACRO_ORDER: readonly MacroKey[] = [
  'calories',
  'protein',
  'carbs',
  'sugars',
  'fat',
  'saturated_fat',
  'fiber',
  'salt',
] as const;

export const TREND_SERIES_ORDER: readonly TrendSeriesKey[] = [
  'calories',
  'protein',
  'carbs',
  'sugars',
  'added_sugars',
  'fat',
  'saturated_fat',
  'fiber',
  'salt',
] as const;

export interface TrendMacroMeta {
  key: TrendSeriesKey;
  label: string;
  shortLabel: string;
  unit: string;
  color: string;
  decimals: number;
}

export const TREND_MACRO_META: Record<TrendSeriesKey, TrendMacroMeta> = {
  calories: {
    key: 'calories',
    label: 'Calories',
    shortLabel: 'Cal.',
    unit: 'kcal',
    color: '#ef4444',
    decimals: 0,
  },
  protein: {
    key: 'protein',
    label: 'Protéines',
    shortLabel: 'Prot.',
    unit: 'g',
    color: '#3b82f6',
    decimals: 1,
  },
  carbs: {
    key: 'carbs',
    label: 'Glucides',
    shortLabel: 'Gluc.',
    unit: 'g',
    color: '#22d3ee',
    decimals: 1,
  },
  sugars: {
    key: 'sugars',
    label: 'Sucres totaux',
    shortLabel: 'Sucres tot.',
    unit: 'g',
    color: '#fb7185',
    decimals: 1,
  },
  added_sugars: {
    key: 'added_sugars',
    label: 'Sucres ajoutés (est.)',
    shortLabel: 'Sucres aj.',
    unit: 'g',
    color: '#f43f5e',
    decimals: 1,
  },
  fat: {
    key: 'fat',
    label: 'Lipides',
    shortLabel: 'Lip.',
    unit: 'g',
    color: '#eab308',
    decimals: 1,
  },
  saturated_fat: {
    key: 'saturated_fat',
    label: 'dont Saturés',
    shortLabel: 'Sat.',
    unit: 'g',
    color: '#f97316',
    decimals: 1,
  },
  fiber: {
    key: 'fiber',
    label: 'Fibres',
    shortLabel: 'Fibres',
    unit: 'g',
    color: '#22c55e',
    decimals: 1,
  },
  salt: {
    key: 'salt',
    label: 'Sel',
    shortLabel: 'Sel',
    unit: 'g',
    color: '#a855f7',
    decimals: 2,
  },
};

export interface TrendsBucket {
  key: string;
  label: string;
  tooltipLabel: string;
  startDate: string;
  endDate: string;
  countedDays: number;
  totalDays: number;
  hasEstimation: boolean;
  deficitTotal: number | null;
  deficitAvg: number | null;
  macros: Record<TrendSeriesKey, number | null>;
  weightKg: number | null;
}

export interface DeficitKpis {
  countedDays: number;
  totalDays: number;
  totalDeficitKcal: number;
  avgDeficitPerCountedDay: number;
  fatGramsEquivalent: number;
  hasMissingSocle: boolean;
}

function parseYMDToUTC(localDate: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(localDate.trim());
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  return new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
}

function formatUTCDate(dt: Date): string {
  const y = String(dt.getUTCFullYear()).padStart(4, '0');
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getIsoWeekKey(localDate: string): string {
  const dt = parseYMDToUTC(localDate);
  if (!dt) return localDate;
  const dayNum = dt.getUTCDay() || 7; // 1 = Monday .. 7 = Sunday
  dt.setUTCDate(dt.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(dt.getUTCFullYear(), 0, 1, 12, 0, 0));
  const weekNo = Math.ceil(((dt.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${dt.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function getIsoWeekMonday(localDate: string): string {
  const dt = parseYMDToUTC(localDate);
  if (!dt) return localDate;
  const dayNum = dt.getUTCDay() || 7;
  dt.setUTCDate(dt.getUTCDate() - (dayNum - 1));
  return formatUTCDate(dt);
}

export function getMonthKey(localDate: string): string {
  return localDate.slice(0, 7);
}

function formatDayShortLabel(localDate: string): string {
  const dt = parseYMDToUTC(localDate);
  if (!dt) return localDate;
  return `${dt.getUTCDate()}/${dt.getUTCMonth() + 1}`;
}

function formatDayTooltipLabel(localDate: string): string {
  const dt = parseYMDToUTC(localDate);
  if (!dt) return localDate;
  return new Intl.DateTimeFormat('fr-FR', {
    timeZone: 'UTC',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(dt);
}

function formatShortDayMonth(localDate: string): string {
  const dt = parseYMDToUTC(localDate);
  if (!dt) return localDate;
  return new Intl.DateTimeFormat('fr-FR', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
  }).format(dt);
}

function formatMonthShortLabel(monthKey: string): string {
  const dt = parseYMDToUTC(`${monthKey}-01`);
  if (!dt) return monthKey;
  return new Intl.DateTimeFormat('fr-FR', {
    timeZone: 'UTC',
    month: 'short',
  })
    .format(dt)
    .replace(/\.$/, '');
}

function formatMonthTooltipLabel(monthKey: string): string {
  const dt = parseYMDToUTC(`${monthKey}-01`);
  if (!dt) return monthKey;
  return new Intl.DateTimeFormat('fr-FR', {
    timeZone: 'UTC',
    month: 'long',
    year: 'numeric',
  }).format(dt);
}

function roundForMacro(key: TrendSeriesKey, value: number): number {
  if (key === 'calories') return roundMacro(value, 0);
  if (key === 'salt') return roundSalt(value);
  return roundMacro(value, 1);
}

export function getScaleWindowDays(scale: TrendsScale): number {
  switch (scale) {
    case 'S':
      return 7;
    case 'M':
      return 30;
    case '6M':
      return 180;
    case 'A':
    default:
      return 365;
  }
}

export interface BuildTrendsSeriesInput {
  profile: Profile;
  dailyMacros: ReadonlyArray<DailyMacroRow>;
  daySettings: ReadonlyArray<QuestDaySetting>;
  weightLogs: ReadonlyArray<WeightLog>;
  startDate: string;
  endDate: string;
  scale: TrendsScale;
}

interface InternalDayRecord {
  localDate: string;
  isValid: boolean;
  hasEstimation: boolean;
  socleKcal: number | null;
  deficitKcal: number | null;
  macros: Record<TrendSeriesKey, number> | null;
  latestWeightOnDay: number | null;
}

function buildDailyRecords({
  profile,
  dailyMacros,
  daySettings,
  weightLogs,
  startDate,
  endDate,
}: Omit<BuildTrendsSeriesInput, 'scale'>): InternalDayRecord[] {
  const allDates = enumerateLocalDates(startDate, endDate);
  if (allDates.length === 0) return [];

  const macrosByDate = new Map<string, DailyMacroRow>();
  for (const row of dailyMacros) {
    if (Number(row.meal_count) > 0) {
      macrosByDate.set(row.local_date, row);
    }
  }

  const ignoredDates = new Set<string>();
  for (const setting of daySettings) {
    if (setting.is_ignored) ignoredDates.add(setting.local_date);
  }

  const sortedWeightsDesc = [...weightLogs].sort((a, b) => {
    const byDate = b.local_date.localeCompare(a.local_date);
    if (byDate !== 0) return byDate;
    return b.recorded_at.localeCompare(a.recorded_at);
  });

  const latestWeightByDate = new Map<string, number>();
  for (const log of sortedWeightsDesc) {
    const w = Number(log.weight_kg);
    if (Number.isFinite(w) && w > 0 && !latestWeightByDate.has(log.local_date)) {
      latestWeightByDate.set(log.local_date, w);
    }
  }

  return allDates.map((localDate) => {
    const row = macrosByDate.get(localDate);
    const isIgnored = ignoredDates.has(localDate);
    const isValid = Boolean(row && row.meal_count > 0 && !isIgnored);
    const latestWeightOnDay = latestWeightByDate.get(localDate) ?? null;

    if (!isValid || !row) {
      return {
        localDate,
        isValid: false,
        hasEstimation: false,
        socleKcal: null,
        deficitKcal: null,
        macros: null,
        latestWeightOnDay,
      };
    }

    const weightUsed = getWeightForDate(
      localDate,
      sortedWeightsDesc,
      profile.start_weight_kg,
      profile.current_weight_kg,
    );
    const socleKcal = calculateDailyBaseline(profile, localDate, weightUsed);
    const calories = Number(row.calories) || 0;
    const deficitKcal =
      socleKcal !== null ? Math.round(socleKcal - calories) : null;

    return {
      localDate,
      isValid: true,
      hasEstimation: Boolean(row.has_estimation),
      socleKcal,
      deficitKcal,
      macros: {
        calories,
        protein: Number(row.protein) || 0,
        carbs: Number(row.carbs) || 0,
        sugars: Number(row.sugars) || 0,
        added_sugars:
          row.added_sugars !== undefined && row.added_sugars !== null
            ? Number(row.added_sugars) || 0
            : Number(row.sugars) || 0,
        fat: Number(row.fat) || 0,
        saturated_fat: Number(row.saturated_fat) || 0,
        fiber: Number(row.fiber) || 0,
        salt: Number(row.salt) || 0,
      },
      latestWeightOnDay,
    };
  });
}

function createEmptyMacroTotals(): Record<TrendSeriesKey, number> {
  return {
    calories: 0,
    protein: 0,
    carbs: 0,
    sugars: 0,
    added_sugars: 0,
    fat: 0,
    saturated_fat: 0,
    fiber: 0,
    salt: 0,
  };
}

function createNullMacros(): Record<TrendSeriesKey, number | null> {
  return {
    calories: null,
    protein: null,
    carbs: null,
    sugars: null,
    added_sugars: null,
    fat: null,
    saturated_fat: null,
    fiber: null,
    salt: null,
  };
}

export function buildTrendsSeries(input: BuildTrendsSeriesInput): TrendsBucket[] {
  const days = buildDailyRecords(input);
  if (days.length === 0) return [];

  if (input.scale === 'S' || input.scale === 'M') {
    return days.map((day) => {
      const macros = day.macros
        ? {
            calories: roundForMacro('calories', day.macros.calories),
            protein: roundForMacro('protein', day.macros.protein),
            carbs: roundForMacro('carbs', day.macros.carbs),
            sugars: roundForMacro('sugars', day.macros.sugars),
            added_sugars: roundForMacro('added_sugars', day.macros.added_sugars),
            fat: roundForMacro('fat', day.macros.fat),
            saturated_fat: roundForMacro('saturated_fat', day.macros.saturated_fat),
            fiber: roundForMacro('fiber', day.macros.fiber),
            salt: roundForMacro('salt', day.macros.salt),
          }
        : createNullMacros();

      return {
        key: day.localDate,
        label: formatDayShortLabel(day.localDate),
        tooltipLabel: formatDayTooltipLabel(day.localDate),
        startDate: day.localDate,
        endDate: day.localDate,
        countedDays: day.isValid ? 1 : 0,
        totalDays: 1,
        hasEstimation: day.hasEstimation,
        deficitTotal: day.deficitKcal,
        deficitAvg: day.deficitKcal,
        macros,
        weightKg: day.latestWeightOnDay,
      };
    });
  }

  // Group into ISO weeks ('6M') or calendar months ('A')
  interface Accumulator {
    key: string;
    startDate: string;
    endDate: string;
    totalDays: number;
    countedDays: number;
    deficitSum: number;
    deficitCount: number;
    hasEstimation: boolean;
    macroSums: Record<TrendSeriesKey, number>;
    latestWeightKg: number | null;
    latestWeightDate: string;
  }

  const bucketsMap = new Map<string, Accumulator>();

  for (const day of days) {
    const key =
      input.scale === '6M'
        ? getIsoWeekKey(day.localDate)
        : getMonthKey(day.localDate);

    let acc = bucketsMap.get(key);
    if (!acc) {
      acc = {
        key,
        startDate: day.localDate,
        endDate: day.localDate,
        totalDays: 0,
        countedDays: 0,
        deficitSum: 0,
        deficitCount: 0,
        hasEstimation: false,
        macroSums: createEmptyMacroTotals(),
        latestWeightKg: null,
        latestWeightDate: '',
      };
      bucketsMap.set(key, acc);
    }

    acc.endDate = day.localDate;
    acc.totalDays += 1;

    if (day.latestWeightOnDay !== null && day.localDate >= acc.latestWeightDate) {
      acc.latestWeightKg = day.latestWeightOnDay;
      acc.latestWeightDate = day.localDate;
    }

    if (!day.isValid || !day.macros) continue;

    acc.countedDays += 1;
    if (day.hasEstimation) acc.hasEstimation = true;

    if (day.deficitKcal !== null) {
      acc.deficitSum += day.deficitKcal;
      acc.deficitCount += 1;
    }

    for (const mKey of TREND_SERIES_ORDER) {
      acc.macroSums[mKey] += day.macros[mKey];
    }
  }

  return [...bucketsMap.values()].map((acc) => {
    const macros =
      acc.countedDays > 0
        ? {
            calories: roundForMacro('calories', acc.macroSums.calories / acc.countedDays),
            protein: roundForMacro('protein', acc.macroSums.protein / acc.countedDays),
            carbs: roundForMacro('carbs', acc.macroSums.carbs / acc.countedDays),
            sugars: roundForMacro('sugars', acc.macroSums.sugars / acc.countedDays),
            added_sugars: roundForMacro(
              'added_sugars',
              acc.macroSums.added_sugars / acc.countedDays,
            ),
            fat: roundForMacro('fat', acc.macroSums.fat / acc.countedDays),
            saturated_fat: roundForMacro(
              'saturated_fat',
              acc.macroSums.saturated_fat / acc.countedDays,
            ),
            fiber: roundForMacro('fiber', acc.macroSums.fiber / acc.countedDays),
            salt: roundForMacro('salt', acc.macroSums.salt / acc.countedDays),
          }
        : createNullMacros();

    const weekMonday =
      input.scale === '6M' ? getIsoWeekMonday(acc.startDate) : acc.startDate;
    const label =
      input.scale === '6M'
        ? formatDayShortLabel(weekMonday)
        : formatMonthShortLabel(acc.key);
    const tooltipLabel =
      input.scale === '6M'
        ? `Sem. du ${formatShortDayMonth(acc.startDate)} au ${formatShortDayMonth(acc.endDate)}`
        : formatMonthTooltipLabel(acc.key);

    return {
      key: acc.key,
      label,
      tooltipLabel,
      startDate: acc.startDate,
      endDate: acc.endDate,
      countedDays: acc.countedDays,
      totalDays: acc.totalDays,
      hasEstimation: acc.hasEstimation,
      deficitTotal: acc.deficitCount > 0 ? Math.round(acc.deficitSum) : null,
      deficitAvg:
        acc.deficitCount > 0
          ? Math.round(acc.deficitSum / acc.deficitCount)
          : null,
      macros,
      weightKg: acc.latestWeightKg,
    };
  });
}

export function computeDeficitKpis(
  input: Omit<BuildTrendsSeriesInput, 'scale'> & {
    scale: TrendsScale;
    endDate: string;
  },
): DeficitKpis {
  const windowDays = getScaleWindowDays(input.scale);
  const windowStart = addDaysLocalDate(input.endDate, -(windowDays - 1));
  const effectiveStart =
    windowStart > input.startDate ? windowStart : input.startDate;

  const days = buildDailyRecords({
    profile: input.profile,
    dailyMacros: input.dailyMacros,
    daySettings: input.daySettings,
    weightLogs: input.weightLogs,
    startDate: effectiveStart,
    endDate: input.endDate,
  });

  let countedDays = 0;
  let deficitCount = 0;
  let totalDeficitKcal = 0;
  let hasMissingSocle = false;

  for (const day of days) {
    if (!day.isValid) continue;
    countedDays += 1;
    if (day.deficitKcal !== null) {
      totalDeficitKcal += day.deficitKcal;
      deficitCount += 1;
    } else {
      hasMissingSocle = true;
    }
  }

  const avgDeficitPerCountedDay =
    deficitCount > 0 ? Math.round(totalDeficitKcal / deficitCount) : 0;
  const fatGramsEquivalent = Math.round(totalDeficitKcal / (KCAL_PER_KG / 1000));

  return {
    countedDays,
    totalDays: days.length,
    totalDeficitKcal: Math.round(totalDeficitKcal),
    avgDeficitPerCountedDay,
    fatGramsEquivalent,
    hasMissingSocle,
  };
}

/**
 * Normalizes a macro value to a 100-centered index for multi-macro comparison:
 * - min & max: center = (min + max) / 2 -> min = 80, center = 100, max = 120
 *              (below min scales linearly 0 -> 0 to min -> 80)
 * - max only:  (value / max) * 100
 * - min only:  (value / min) * 100
 * - none:      fallback (value / periodAverage) * 100
 */
export function normalizeMacroValue(
  rawValue: number | null,
  bounds: MacroBounds,
  periodAverage: number | null,
): number | null {
  if (rawValue === null || !Number.isFinite(rawValue)) return null;
  const value = Math.max(0, rawValue);
  const hasMin = bounds.min !== null && Number.isFinite(bounds.min) && bounds.min >= 0;
  const hasMax = bounds.max !== null && Number.isFinite(bounds.max) && bounds.max >= 0;

  let result: number;

  if (hasMin && hasMax) {
    let min = bounds.min as number;
    let max = bounds.max as number;
    if (min > max) [min, max] = [max, min];
    const center = (min + max) / 2;
    const halfSpan = (max - min) / 2;

    if (halfSpan > 0) {
      if (value < min && min > 0) {
        result = (value / min) * 80;
      } else {
        result = 100 + ((value - center) / halfSpan) * 20;
      }
    } else if (center > 0) {
      result = (value / center) * 100;
    } else {
      result = value === 0 ? 100 : 0;
    }
  } else if (hasMax) {
    const max = bounds.max as number;
    if (max > 0) {
      result = (value / max) * 100;
    } else {
      result = value === 0 ? 0 : 100;
    }
  } else if (hasMin) {
    const min = bounds.min as number;
    if (min > 0) {
      result = (value / min) * 100;
    } else {
      result = 100;
    }
  } else if (periodAverage !== null && Number.isFinite(periodAverage) && periodAverage > 0) {
    result = (value / periodAverage) * 100;
  } else {
    result = 0;
  }

  return Math.round(result * 10) / 10;
}

export interface MacroChartDatum {
  key: string;
  label: string;
  tooltipLabel: string;
  countedDays: number;
  totalDays: number;
  hasEstimation: boolean;
  weightKg: number | null;
  raw: Record<TrendSeriesKey, number | null>;
  plotted: Record<TrendSeriesKey, number | null>;
}

export interface MacroChartSeriesResult {
  mode: 'raw' | 'normalized' | 'weight_only';
  data: MacroChartDatum[];
  leftDomain: [number, number];
  weightDomain: [number, number];
  hasWeightPoints: boolean;
  referenceBand: { y1: number; y2: number } | null;
  referenceLine: { y: number; kind: 'min' | 'max' | 'center' } | null;
}

export function buildMacroChartSeries(
  buckets: ReadonlyArray<TrendsBucket>,
  selectedMacros: ReadonlyArray<TrendSeriesKey>,
  targets: Record<TrendSeriesKey, MacroBounds>,
): MacroChartSeriesResult {
  const mode: MacroChartSeriesResult['mode'] =
    selectedMacros.length === 0
      ? 'weight_only'
      : selectedMacros.length === 1
        ? 'raw'
        : 'normalized';

  const periodAverages = {} as Record<TrendSeriesKey, number | null>;
  for (const key of TREND_SERIES_ORDER) {
    let sum = 0;
    let count = 0;
    for (const bucket of buckets) {
      const val = bucket.macros[key];
      if (val !== null && Number.isFinite(val)) {
        sum += val;
        count += 1;
      }
    }
    periodAverages[key] = count > 0 ? sum / count : null;
  }

  let leftMin = 0;
  let leftMax = 0;
  let hasLeftValues = false;
  let weightMin = Number.POSITIVE_INFINITY;
  let weightMax = Number.NEGATIVE_INFINITY;
  let hasWeightPoints = false;

  const data: MacroChartDatum[] = buckets.map((bucket) => {
    const plotted = createNullMacros();
    for (const key of selectedMacros) {
      const rawVal = bucket.macros[key];
      const val =
        mode === 'raw'
          ? rawVal
          : normalizeMacroValue(rawVal, targets[key], periodAverages[key]);
      plotted[key] = val;
      if (val !== null && Number.isFinite(val)) {
        hasLeftValues = true;
        if (val > leftMax) leftMax = val;
        if (val < leftMin) leftMin = val;
      }
    }

    if (bucket.weightKg !== null && Number.isFinite(bucket.weightKg)) {
      hasWeightPoints = true;
      if (bucket.weightKg < weightMin) weightMin = bucket.weightKg;
      if (bucket.weightKg > weightMax) weightMax = bucket.weightKg;
    }

    return {
      key: bucket.key,
      label: bucket.label,
      tooltipLabel: bucket.tooltipLabel,
      countedDays: bucket.countedDays,
      totalDays: bucket.totalDays,
      hasEstimation: bucket.hasEstimation,
      weightKg: bucket.weightKg,
      raw: bucket.macros,
      plotted,
    };
  });

  let referenceBand: MacroChartSeriesResult['referenceBand'] = null;
  let referenceLine: MacroChartSeriesResult['referenceLine'] = null;

  if (mode === 'raw') {
    const key = selectedMacros[0];
    const bounds = targets[key];
    if (bounds.min !== null && bounds.max !== null) {
      const y1 = Math.min(bounds.min, bounds.max);
      const y2 = Math.max(bounds.min, bounds.max);
      referenceBand = { y1, y2 };
      leftMax = Math.max(leftMax, y2);
      hasLeftValues = true;
    } else if (bounds.max !== null) {
      referenceLine = { y: bounds.max, kind: 'max' };
      leftMax = Math.max(leftMax, bounds.max);
      hasLeftValues = true;
    } else if (bounds.min !== null) {
      referenceLine = { y: bounds.min, kind: 'min' };
      leftMax = Math.max(leftMax, bounds.min);
      hasLeftValues = true;
    }
  } else if (mode === 'normalized') {
    const anyWithBoth = selectedMacros.some(
      (k) => targets[k].min !== null && targets[k].max !== null,
    );
    if (anyWithBoth) {
      referenceBand = { y1: 80, y2: 120 };
      referenceLine = { y: 100, kind: 'center' };
      leftMax = Math.max(leftMax, 130);
    } else {
      referenceLine = { y: 100, kind: 'center' };
      leftMax = Math.max(leftMax, 120);
    }
    hasLeftValues = true;
  }

  const paddedLeftMax = hasLeftValues
    ? Math.max(10, Math.ceil((leftMax * 1.12) / 10) * 10)
    : 100;
  const leftDomain: [number, number] = [Math.min(0, Math.floor(leftMin)), paddedLeftMax];

  let weightDomain: [number, number] = [50, 100];
  if (hasWeightPoints) {
    const span = Math.max(2, weightMax - weightMin);
    const pad = Math.max(0.5, span * 0.2);
    weightDomain = [
      Math.floor((weightMin - pad) * 2) / 2,
      Math.ceil((weightMax + pad) * 2) / 2,
    ];
  }

  return {
    mode,
    data,
    leftDomain,
    weightDomain,
    hasWeightPoints,
    referenceBand,
    referenceLine,
  };
}
