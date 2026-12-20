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
  profile: Pick<Profile, 'sex' | 'height_cm' | 'birth_date' | 'current_weight_kg' | 'start_weight_kg'>,
  todayLocalDate?: string,
): number | null {
  const weight = profile.current_weight_kg ?? profile.start_weight_kg;
  const height = profile.height_cm;
  const age = calculateAgeFromBirthDate(profile.birth_date, todayLocalDate);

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
    'sex' | 'height_cm' | 'birth_date' | 'current_weight_kg' | 'start_weight_kg' | 'activity_factor'
  >,
  todayLocalDate?: string,
): number | null {
  const bmr = calculateBMR(profile, todayLocalDate);
  if (bmr === null) return null;
  const factor = profile.activity_factor > 0 ? profile.activity_factor : DEFAULT_ACTIVITY_FACTOR;
  return Math.round(bmr * factor);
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

  const ageYears = calculateAgeFromBirthDate(profile.birth_date, today);
  const bmr = calculateBMR(profile, today);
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

  // Keep latest weight log per local_date
  const weightByDate = new Map<string, number>();
  const sortedWeights = [...weightLogs].sort((a, b) =>
    a.recorded_at.localeCompare(b.recorded_at),
  );
  for (const log of sortedWeights) {
    weightByDate.set(log.local_date, Number(log.weight_kg));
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
    const isIgnored = Boolean(setting?.is_ignored);
    const baseline = dailyBaseline ?? 0;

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
      deficit = baseline > 0 ? baseline - ingested : 0;
    }

    runningCumulative += deficit;

    return {
      local_date: localDate,
      meal_count: mealCount,
      ingested_calories: ingested,
      baseline_calories: baseline,
      status,
      is_ignored: isIgnored,
      reason: setting?.reason ?? null,
      deficit_kcal: Math.round(deficit),
      cumulative_deficit_kcal: Math.round(runningCumulative),
      weight_kg: weightByDate.has(localDate) ? weightByDate.get(localDate)! : null,
    };
  });

  const todayEntry =
    daysAsc.find((d) => d.local_date === today) ??
    (() => {
      const row = caloriesByDate.get(today);
      const setting = settingsByDate.get(today);
      const mealCount = row ? Math.max(0, Number(row.meal_count) || 0) : 0;
      const ingested = row ? Math.round(Number(row.total_calories) || 0) : 0;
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
        status,
        is_ignored: isIgnored,
        reason: setting?.reason ?? null,
        deficit_kcal: Math.round(deficit),
        cumulative_deficit_kcal: Math.round(runningCumulative),
        weight_kg: weightByDate.has(today) ? weightByDate.get(today)! : null,
      };
    })();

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
    todayEntry,
    days: [...daysAsc].reverse(),
    milestones,
    currentMilestone,
  };
}
