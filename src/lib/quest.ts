import type {
  DailyCalorieRow,
  Profile,
  QuestDayEntry,
  QuestDaySetting,
  QuestDayStatus,
  QuestMilestone,
  QuestState,
  WeightLog,
} from '@/types';
import { DEFAULT_ACTIVITY_FACTOR, KCAL_PER_KG } from './constants';
import {
  calculateAgeFromBirthDate,
  enumerateLocalDates,
  getTodayLocalDate,
} from './dates';
import { roundMacro } from './nutrition';

/**
 * Calculates BMR using Mifflin-St Jeor equation:
 * - Male:   10 × weight_kg + 6.25 × height_cm − 5 × age + 5
 * - Female: 10 × weight_kg + 6.25 × height_cm − 5 × age − 161
 */
export function calculateBMR(
  profile: Pick<
    Profile,
    'sex' | 'height_cm' | 'birth_date' | 'current_weight_kg' | 'start_weight_kg'
  >,
  targetLocalDate?: string,
  overrideWeightKg?: number | null,
): number | null {
  const weight =
    overrideWeightKg !== undefined
      ? overrideWeightKg
      : (profile.current_weight_kg ?? profile.start_weight_kg);
  const height = profile.height_cm;
  const age = calculateAgeFromBirthDate(profile.birth_date, targetLocalDate);

  if (
    !profile.sex ||
    !weight ||
    weight <= 0 ||
    !height ||
    height <= 0 ||
    age === null
  ) {
    return null;
  }

  const base = 10 * weight + 6.25 * height - 5 * age;
  return Math.round(profile.sex === 'male' ? base + 5 : base - 161);
}

export function calculateDailyBaseline(
  profile: Pick<
    Profile,
    | 'sex'
    | 'height_cm'
    | 'birth_date'
    | 'current_weight_kg'
    | 'start_weight_kg'
    | 'activity_factor'
  >,
  targetLocalDate?: string,
  overrideWeightKg?: number | null,
): number | null {
  const bmr = calculateBMR(profile, targetLocalDate, overrideWeightKg);
  if (bmr === null) return null;
  const factor =
    profile.activity_factor > 0 ? profile.activity_factor : DEFAULT_ACTIVITY_FACTOR;
  return Math.round(bmr * factor);
}

/**
 * Returns the effective weight on date D: the latest weight_log with
 * local_date <= D (ordered by local_date DESC, recorded_at DESC).
 * Falls back to start_weight_kg, then current_weight_kg.
 */
export function getWeightForDate(
  localDate: string,
  sortedWeightLogsDesc: ReadonlyArray<WeightLog>,
  startWeightKg: number | null,
  currentWeightKg: number | null,
): number | null {
  for (const log of sortedWeightLogsDesc) {
    if (log.local_date <= localDate) {
      const w = Number(log.weight_kg);
      if (Number.isFinite(w) && w > 0) return w;
    }
  }
  if (startWeightKg !== null && startWeightKg > 0) return startWeightKg;
  if (currentWeightKg !== null && currentWeightKg > 0) return currentWeightKg;
  return null;
}

export interface ComputeQuestStateInput {
  profile: Profile;
  dailyCalories: DailyCalorieRow[];
  daySettings: QuestDaySetting[];
  weightLogs: WeightLog[];
  todayLocalDate?: string;
}

export function computeQuestState({
  profile,
  dailyCalories,
  daySettings,
  weightLogs,
  todayLocalDate,
}: ComputeQuestStateInput): QuestState {
  const today = todayLocalDate ?? getTodayLocalDate();
  const startDate = profile.start_date || today;
  const activityFactor =
    profile.activity_factor > 0 ? profile.activity_factor : DEFAULT_ACTIVITY_FACTOR;

  // Sort weight logs by local_date DESC, recorded_at DESC for historical lookup
  const sortedWeightsDesc = [...weightLogs].sort((a, b) => {
    const byDate = b.local_date.localeCompare(a.local_date);
    if (byDate !== 0) return byDate;
    return b.recorded_at.localeCompare(a.recorded_at);
  });

  // Exact weigh-in recorded on each date (for display badge)
  const weightOnExactDate = new Map<string, number>();
  for (const log of sortedWeightsDesc) {
    if (!weightOnExactDate.has(log.local_date)) {
      weightOnExactDate.set(log.local_date, Number(log.weight_kg));
    }
  }

  const todayWeightUsed = getWeightForDate(
    today,
    sortedWeightsDesc,
    profile.start_weight_kg,
    profile.current_weight_kg,
  );
  const ageYears = calculateAgeFromBirthDate(profile.birth_date, today);
  const bmr = calculateBMR(profile, today, todayWeightUsed);
  const dailyBaseline = bmr !== null ? Math.round(bmr * activityFactor) : null;

  const missingFields: string[] = [];
  if (!profile.sex) missingFields.push('Sexe');
  if (!profile.height_cm || profile.height_cm <= 0) missingFields.push('Taille');
  if (!profile.birth_date || ageYears === null) missingFields.push('Date de naissance');
  if (!profile.start_weight_kg || profile.start_weight_kg <= 0) {
    missingFields.push('Poids de départ (J0)');
  }
  if (!profile.target_weight_kg || profile.target_weight_kg <= 0) {
    missingFields.push('Poids objectif');
  }
  if (
    profile.start_weight_kg &&
    profile.target_weight_kg &&
    profile.start_weight_kg <= profile.target_weight_kg
  ) {
    missingFields.push('Objectif inférieur au poids de départ');
  }

  const isConfigured = missingFields.length === 0 && dailyBaseline !== null;

  const caloriesByDate = new Map<string, DailyCalorieRow>();
  for (const row of dailyCalories) {
    caloriesByDate.set(row.local_date, row);
  }

  const settingsByDate = new Map<string, QuestDaySetting>();
  for (const setting of daySettings) {
    settingsByDate.set(setting.local_date, setting);
  }

  const allDates = enumerateLocalDates(startDate, today);
  const effectiveDates = allDates.length > 0 ? allDates : [today];

  let runningCumulative = 0;
  let countedDays = 0;
  let emptyDays = 0;
  let ignoredDays = 0;

  const daysAsc: QuestDayEntry[] = effectiveDates.map((localDate) => {
    const row = caloriesByDate.get(localDate);
    const setting = settingsByDate.get(localDate);
    const mealCount = row ? Math.max(0, Number(row.meal_count) || 0) : 0;
    const ingested = row ? Math.round(Number(row.total_calories) || 0) : 0;
    const hasEstimation = Boolean(row?.has_estimation);
    const isIgnored = Boolean(setting?.is_ignored);

    // Per-date historical weight, age, BMR and baseline
    const weightUsed = getWeightForDate(
      localDate,
      sortedWeightsDesc,
      profile.start_weight_kg,
      profile.current_weight_kg,
    );
    const dayBmr = calculateBMR(profile, localDate, weightUsed);
    const dayBaseline = dayBmr !== null ? Math.round(dayBmr * activityFactor) : 0;

    let status: QuestDayStatus;
    let deficit = 0;

    if (isIgnored) {
      status = 'ignored';
      ignoredDays += 1;
      deficit = 0;
    } else if (mealCount === 0) {
      status = 'empty';
      emptyDays += 1;
      deficit = 0;
    } else {
      status = 'counted';
      countedDays += 1;
      deficit = dayBaseline > 0 ? dayBaseline - ingested : 0;
    }

    runningCumulative += deficit;

    return {
      local_date: localDate,
      meal_count: mealCount,
      ingested_calories: ingested,
      baseline_calories: dayBaseline,
      weight_used_kg: weightUsed,
      has_estimation: hasEstimation,
      status,
      is_ignored: isIgnored,
      reason: setting?.reason ?? null,
      deficit_kcal: Math.round(deficit),
      cumulative_deficit_kcal: Math.round(runningCumulative),
      weight_kg: weightOnExactDate.has(localDate)
        ? weightOnExactDate.get(localDate)!
        : null,
    };
  });

  const todayEntry =
    daysAsc.find((d) => d.local_date === today) ??
    (() => {
      const row = caloriesByDate.get(today);
      const setting = settingsByDate.get(today);
      const mealCount = row ? Math.max(0, Number(row.meal_count) || 0) : 0;
      const ingested = row ? Math.round(Number(row.total_calories) || 0) : 0;
      const hasEstimation = Boolean(row?.has_estimation);
      const isIgnored = Boolean(setting?.is_ignored);
      const baseline = dailyBaseline ?? 0;
      const status: QuestDayStatus = isIgnored
        ? 'ignored'
        : mealCount === 0
          ? 'empty'
          : 'counted';
      const deficit = status === 'counted' && baseline > 0 ? baseline - ingested : 0;
      return {
        local_date: today,
        meal_count: mealCount,
        ingested_calories: ingested,
        baseline_calories: baseline,
        weight_used_kg: todayWeightUsed,
        has_estimation: hasEstimation,
        status,
        is_ignored: isIgnored,
        reason: setting?.reason ?? null,
        deficit_kcal: Math.round(deficit),
        cumulative_deficit_kcal: Math.round(runningCumulative),
        weight_kg: weightOnExactDate.has(today)
          ? weightOnExactDate.get(today)!
          : null,
      };
    })();

  // Live deficit for today's gauge (even when meal_count === 0 unless ignored)
  const todayLiveDeficitKcal = todayEntry.is_ignored
    ? 0
    : todayEntry.baseline_calories > 0
      ? Math.round(todayEntry.baseline_calories - todayEntry.ingested_calories)
      : 0;

  const startWeightKg = profile.start_weight_kg;
  const targetWeightKg = profile.target_weight_kg;
  const currentWeightKg = profile.current_weight_kg ?? profile.start_weight_kg;

  const initialDeltaKg =
    startWeightKg !== null && targetWeightKg !== null && startWeightKg > targetWeightKg
      ? roundMacro(startWeightKg - targetWeightKg, 1)
      : 0;
  const initialDeltaKcal = Math.round(initialDeltaKg * KCAL_PER_KG);

  const cumulativeDeficitKcal = Math.round(runningCumulative);
  const cumulativeFatGrams = Math.round((cumulativeDeficitKcal / KCAL_PER_KG) * 1000);
  const cumulativeFatKg = roundMacro(cumulativeDeficitKcal / KCAL_PER_KG, 2);

  const remainingKcal = Math.round(initialDeltaKcal - cumulativeDeficitKcal);
  const progressPercent =
    initialDeltaKcal > 0
      ? roundMacro(
          Math.max(0, Math.min(100, (cumulativeDeficitKcal / initialDeltaKcal) * 100)),
          1,
        )
      : 0;

  const estimatedWeightKg =
    startWeightKg !== null
      ? roundMacro(startWeightKg - cumulativeDeficitKcal / KCAL_PER_KG, 2)
      : null;

  const averageDailyDeficit =
    countedDays > 0 ? Math.round(cumulativeDeficitKcal / countedDays) : 0;

  const level = Math.floor(Math.max(0, cumulativeDeficitKcal) / KCAL_PER_KG) + 1;

  // Build neutral 1 kg milestones (Palier #1, Palier #2, ...)
  const milestones: QuestMilestone[] = [];
  if (initialDeltaKg > 0 && startWeightKg !== null) {
    const totalMilestones = Math.ceil(initialDeltaKg);
    const positiveCumul = Math.max(0, cumulativeDeficitKcal);

    for (let i = 1; i <= totalMilestones; i += 1) {
      const startKcal = (i - 1) * KCAL_PER_KG;
      const endKcal = i * KCAL_PER_KG;
      const milestoneTargetWeight = roundMacro(
        Math.max(targetWeightKg ?? 0, startWeightKg - i),
        1,
      );

      let status: QuestMilestone['status'];
      let validated = 0;

      if (positiveCumul >= endKcal) {
        status = 'reached';
        validated = KCAL_PER_KG;
      } else if (positiveCumul >= startKcal) {
        status = 'current';
        validated = Math.round(positiveCumul - startKcal);
      } else {
        status = 'upcoming';
        validated = 0;
      }

      milestones.push({
        index: i,
        label: `Palier #${i}`,
        target_weight_kg: milestoneTargetWeight,
        start_kcal: startKcal,
        end_kcal: endKcal,
        validated_kcal: validated,
        remaining_kcal: Math.max(0, KCAL_PER_KG - validated),
        progress_percent: roundMacro((validated / KCAL_PER_KG) * 100, 1),
        status,
      });
    }
  }

  const currentMilestone =
    milestones.find((m) => m.status === 'current') ??
    (milestones.length > 0 ? milestones[milestones.length - 1] : null);

  return {
    isConfigured,
    missingFields,
    ageYears,
    bmr,
    dailyBaseline,
    activityFactor,
    startDate,
    startWeightKg,
    targetWeightKg,
    currentWeightKg,
    initialDeltaKg,
    initialDeltaKcal,
    cumulativeDeficitKcal,
    cumulativeFatGrams,
    cumulativeFatKg,
    remainingKcal,
    progressPercent,
    estimatedWeightKg,
    averageDailyDeficit,
    level,
    countedDays,
    emptyDays,
    ignoredDays,
    totalDays: daysAsc.length,
    todayLiveDeficitKcal,
    todayEntry,
    days: [...daysAsc].reverse(),
    milestones,
    currentMilestone,
  };
}
