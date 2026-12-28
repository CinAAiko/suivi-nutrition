import type { MacroKey, Macros, Profile, WeightLog } from '@/types';
import { calculateDailyBaseline, getWeightForDate } from './quest';

export const MACRO_TARGET_ORDER: readonly MacroKey[] = [
  'calories',
  'protein',
  'carbs',
  'sugars',
  'fat',
  'saturated_fat',
  'fiber',
  'salt',
] as const;

export interface MacroTargetMeta {
  key: MacroKey;
  label: string;
  unit: string;
  color: string;
  textClass: string;
  decimals: number;
  autoDescription: string;
}

export const MACRO_TARGET_META: Record<MacroKey, MacroTargetMeta> = {
  calories: {
    key: 'calories',
    label: 'Calories',
    unit: 'kcal',
    color: '#ef4444',
    textClass: 'text-red-600 dark:text-[#ef4444]',
    decimals: 0,
    autoDescription: 'Formule du profil (Mifflin-St Jeor)',
  },
  protein: {
    key: 'protein',
    label: 'Protéines',
    unit: 'g',
    color: '#38bdf8',
    textClass: 'text-sky-700 dark:text-[#38bdf8]',
    decimals: 1,
    autoDescription: '0,8 g/kg · OMS',
  },
  carbs: {
    key: 'carbs',
    label: 'Glucides',
    unit: 'g',
    color: '#22d3ee',
    textClass: 'text-cyan-700 dark:text-cyan-400',
    decimals: 1,
    autoDescription: '40–55 % des kcal',
  },
  sugars: {
    key: 'sugars',
    label: 'dont Sucres',
    unit: 'g',
    color: '#f43f5e',
    textClass: 'text-rose-600 dark:text-[#f43f5e]',
    decimals: 1,
    autoDescription: '< 10 % des kcal · OMS (sucres ajoutés est.)',
  },
  fat: {
    key: 'fat',
    label: 'Lipides',
    unit: 'g',
    color: '#eab308',
    textClass: 'text-yellow-700 dark:text-yellow-400',
    decimals: 1,
    autoDescription: '20–35 % des kcal',
  },
  saturated_fat: {
    key: 'saturated_fat',
    label: 'dont Saturés',
    unit: 'g',
    color: '#f97316',
    textClass: 'text-orange-600 dark:text-[#f97316]',
    decimals: 1,
    autoDescription: '< 10 % des kcal · OMS',
  },
  fiber: {
    key: 'fiber',
    label: 'Fibres',
    unit: 'g',
    color: '#22c55e',
    textClass: 'text-green-700 dark:text-[#22c55e]',
    decimals: 1,
    autoDescription: '25 g min · OMS / EFSA',
  },
  salt: {
    key: 'salt',
    label: 'Sel',
    unit: 'g',
    color: '#a855f7',
    textClass: 'text-purple-700 dark:text-[#a855f7]',
    decimals: 2,
    autoDescription: '5 g max · OMS',
  },
};

export interface MacroBounds {
  min: number | null;
  max: number | null;
}

export interface ResolvedMacroTarget extends MacroBounds {
  key: MacroKey;
  isAuto: boolean;
}

export interface DailyMacroTargetsResult {
  localDate: string;
  weightKg: number | null;
  socleKcal: number | null;
  hasIncompleteAutoProfile: boolean;
  autoTargets: Record<MacroKey, MacroBounds>;
  targets: Record<MacroKey, ResolvedMacroTarget>;
}

const SOCLE_DEPENDENT_KEYS: ReadonlySet<MacroKey> = new Set<MacroKey>([
  'calories',
  'carbs',
  'sugars',
  'fat',
  'saturated_fat',
]);

function sanitizePositive(value: number | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  const num = Number(value);
  return Number.isFinite(num) && num > 0 ? num : null;
}

function sanitizeBound(value: number | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  const num = Number(value);
  return Number.isFinite(num) && num >= 0 ? num : null;
}

export function getAutoMacroTargets(
  socleKcal: number | null,
  weightKg: number | null,
): Record<MacroKey, MacroBounds> {
  const socle = sanitizePositive(socleKcal);
  const weight = sanitizePositive(weightKg);

  return {
    calories: {
      min: null,
      max: socle !== null ? Math.round(socle) : null,
    },
    protein: {
      min: weight !== null ? Math.round(0.8 * weight) : null,
      max: null,
    },
    carbs: {
      min: socle !== null ? Math.round((socle * 0.4) / 4) : null,
      max: socle !== null ? Math.round((socle * 0.55) / 4) : null,
    },
    sugars: {
      min: null,
      max: socle !== null ? Math.round((socle * 0.1) / 4) : null,
    },
    fat: {
      min: socle !== null ? Math.round((socle * 0.2) / 9) : null,
      max: socle !== null ? Math.round((socle * 0.35) / 9) : null,
    },
    saturated_fat: {
      min: null,
      max: socle !== null ? Math.round((socle * 0.1) / 9) : null,
    },
    fiber: {
      min: 25,
      max: null,
    },
    salt: {
      min: null,
      max: 5,
    },
  };
}

export function resolveMacroTargetsForDate(
  profile: Profile,
  weightLogs: ReadonlyArray<WeightLog>,
  localDate: string,
): DailyMacroTargetsResult {
  const sortedWeightsDesc = [...weightLogs].sort((a, b) => {
    const byDate = b.local_date.localeCompare(a.local_date);
    if (byDate !== 0) return byDate;
    return b.recorded_at.localeCompare(a.recorded_at);
  });

  const weightKg = getWeightForDate(
    localDate,
    sortedWeightsDesc,
    profile.start_weight_kg,
    profile.current_weight_kg,
  );
  const socleKcal = calculateDailyBaseline(profile, localDate, weightKg);
  const autoTargets = getAutoMacroTargets(socleKcal, weightKg);
  const overrides = profile.macro_targets ?? {};

  let hasIncompleteAutoProfile = false;
  const targets = {} as Record<MacroKey, ResolvedMacroTarget>;

  for (const key of MACRO_TARGET_ORDER) {
    const override = overrides[key];
    const isAuto = !override || override.isAuto !== false;

    if (isAuto) {
      const auto = autoTargets[key];
      if (
        (SOCLE_DEPENDENT_KEYS.has(key) && sanitizePositive(socleKcal) === null) ||
        (key === 'protein' && sanitizePositive(weightKg) === null)
      ) {
        hasIncompleteAutoProfile = true;
      }
      targets[key] = {
        key,
        min: auto.min,
        max: auto.max,
        isAuto: true,
      };
    } else {
      targets[key] = {
        key,
        min: sanitizeBound(override.min),
        max: sanitizeBound(override.max),
        isAuto: false,
      };
    }
  }

  return {
    localDate,
    weightKg: sanitizePositive(weightKg),
    socleKcal: sanitizePositive(socleKcal),
    hasIncompleteAutoProfile,
    autoTargets,
    targets,
  };
}

export type MacroGaugeMode = 'both' | 'min_only' | 'max_only' | 'none';
export type MacroGaugeStatus = 'ok' | 'low' | 'high' | 'neutral';

export interface MacroGaugeEvaluation {
  mode: MacroGaugeMode;
  status: MacroGaugeStatus;
  cursorPercent: number;
  greenStartPercent: number;
  greenEndPercent: number;
  scaleMax: number | null;
}

function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value * 10) / 10));
}

export function evaluateMacroGauge(
  rawValue: number,
  rawMin: number | null,
  rawMax: number | null,
): MacroGaugeEvaluation {
  const value = Number.isFinite(rawValue) && rawValue >= 0 ? rawValue : 0;
  let min = sanitizeBound(rawMin);
  let max = sanitizeBound(rawMax);

  if (min !== null && max !== null && min > max) {
    [min, max] = [max, min];
  }

  if (min === null && max === null) {
    return {
      mode: 'none',
      status: 'neutral',
      cursorPercent: 0,
      greenStartPercent: 0,
      greenEndPercent: 0,
      scaleMax: null,
    };
  }

  if (min !== null && max !== null) {
    const status: MacroGaugeStatus =
      value < min ? 'low' : value > max ? 'high' : 'ok';
    if (max === 0) {
      return {
        mode: 'both',
        status,
        cursorPercent: value > 0 ? 100 : 0,
        greenStartPercent: 0,
        greenEndPercent: 0,
        scaleMax: 1,
      };
    }
    const scaleMax = max * 1.35;
    return {
      mode: 'both',
      status,
      cursorPercent: clampPercent((value / scaleMax) * 100),
      greenStartPercent: clampPercent((min / scaleMax) * 100),
      greenEndPercent: clampPercent((max / scaleMax) * 100),
      scaleMax,
    };
  }

  if (max !== null) {
    const status: MacroGaugeStatus = value > max ? 'high' : 'ok';
    if (max === 0) {
      return {
        mode: 'max_only',
        status,
        cursorPercent: value > 0 ? 100 : 0,
        greenStartPercent: 0,
        greenEndPercent: 0,
        scaleMax: 1,
      };
    }
    return {
      mode: 'max_only',
      status,
      cursorPercent: clampPercent((value / max) * 100),
      greenStartPercent: 0,
      greenEndPercent: 100,
      scaleMax: max,
    };
  }

  // min_only (min !== null && max === null)
  const safeMin = min as number;
  const status: MacroGaugeStatus = value < safeMin ? 'low' : 'ok';
  if (safeMin === 0) {
    return {
      mode: 'min_only',
      status,
      cursorPercent: 100,
      greenStartPercent: 0,
      greenEndPercent: 100,
      scaleMax: 1,
    };
  }
  return {
    mode: 'min_only',
    status,
    cursorPercent: clampPercent((value / safeMin) * 100),
    greenStartPercent: 100,
    greenEndPercent: 100,
    scaleMax: safeMin,
  };
}

export interface EnergyDistribution {
  proteinPercent: number;
  carbsPercent: number;
  fatPercent: number;
  hasEnergy: boolean;
}

export function computeEnergyDistribution(
  macros: Pick<Macros, 'protein' | 'carbs' | 'fat'>,
): EnergyDistribution {
  const p = Number.isFinite(macros.protein) && macros.protein > 0 ? macros.protein * 4 : 0;
  const c = Number.isFinite(macros.carbs) && macros.carbs > 0 ? macros.carbs * 4 : 0;
  const f = Number.isFinite(macros.fat) && macros.fat > 0 ? macros.fat * 9 : 0;
  const total = p + c + f;

  if (total <= 0) {
    return {
      proteinPercent: 0,
      carbsPercent: 0,
      fatPercent: 0,
      hasEnergy: false,
    };
  }

  const raw = [
    { key: 'p' as const, exact: (p / total) * 100 },
    { key: 'c' as const, exact: (c / total) * 100 },
    { key: 'f' as const, exact: (f / total) * 100 },
  ];

  const floored = raw.map((item) => ({
    ...item,
    floor: Math.floor(item.exact),
    remainder: item.exact - Math.floor(item.exact),
  }));

  let remaining = 100 - floored.reduce((acc, item) => acc + item.floor, 0);
  const byRemainder = [...floored].sort((a, b) => b.remainder - a.remainder);
  for (let i = 0; i < byRemainder.length && remaining > 0; i += 1) {
    byRemainder[i].floor += 1;
    remaining -= 1;
  }

  const result = { p: 0, c: 0, f: 0 };
  for (const item of byRemainder) {
    result[item.key] = item.floor;
  }

  return {
    proteinPercent: result.p,
    carbsPercent: result.c,
    fatPercent: result.f,
    hasEnergy: true,
  };
}
