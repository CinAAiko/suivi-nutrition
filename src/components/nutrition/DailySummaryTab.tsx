'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Pencil,
  Plus,
  Settings,
  Utensils,
} from 'lucide-react';
import type {
  Food,
  MacroKey,
  MacroTargetsConfig,
  MealWithItems,
  Profile,
  RecipeWithItems,
  WeightLog,
} from '@/types';
import { getMealsByDate, type MealInput, type MealItemInput } from '@/lib/dataStore';
import {
  addDaysLocalDate,
  extractLocalTime,
  formatFrenchSummaryDate,
  getTodayLocalDate,
} from '@/lib/dates';
import {
  computeEnergyDistribution,
  evaluateMacroGauge,
  MACRO_TARGET_META,
  resolveMacroTargetsForDate,
  type ResolvedMacroTarget,
} from '@/lib/macroTargets';
import {
  deriveMealTitle,
  extractMacros,
  formatNumber,
  sumAddedSugars,
  sumMacros,
} from '@/lib/nutrition';
import { MacroSummaryRow } from '@/components/MacroSummaryRow';
import { SugarSourceBadge } from '@/components/SugarSourceSelector';
import { EditMealModal } from './EditMealModal';
import { MacroTargetsModal } from './MacroTargetsModal';

interface DailySummaryTabProps {
  profile: Profile;
  weightLogs: WeightLog[];
  foods: Food[];
  recipes: RecipeWithItems[];
  mealsRevision: number;
  onSaveMacroTargets: (config: MacroTargetsConfig) => Promise<void>;
  onUpdateMeal: (
    mealId: string,
    meal: MealInput,
    items: MealItemInput[],
  ) => Promise<void>;
  onDeleteMeal: (mealId: string) => Promise<void>;
  onAddMealForDate: (localDate: string) => void;
  onOpenQuestSettings: () => void;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

function formatValueAgainstTarget(
  value: number,
  target: ResolvedMacroTarget,
  decimals: number,
  unit: string,
): { main: string; rangeText: string | null } {
  const formattedVal = formatNumber(value, decimals);
  const unitSuffix = unit === 'kcal' ? ' kcal' : ` ${unit}`;

  if (target.min !== null && target.max !== null) {
    return {
      main: `${formattedVal} / ${formatNumber(target.max, decimals)}${unitSuffix}`,
      rangeText: `${formatNumber(target.min, decimals)} – ${formatNumber(target.max, decimals)}${unitSuffix}`,
    };
  }
  if (target.max !== null) {
    return {
      main: `${formattedVal} / ${formatNumber(target.max, decimals)}${unitSuffix}`,
      rangeText: null,
    };
  }
  if (target.min !== null) {
    return {
      main: `${formattedVal} / ${formatNumber(target.min, decimals)}+${unitSuffix}`,
      rangeText: null,
    };
  }
  return {
    main: `${formattedVal}${unitSuffix}`,
    rangeText: null,
  };
}

function statusTextClass(status: 'ok' | 'low' | 'high' | 'neutral'): string {
  if (status === 'ok') return 'text-emerald-700 dark:text-[#10b981]';
  if (status === 'low' || status === 'high') return 'text-red-600 dark:text-red-400';
  return 'text-zinc-700 dark:text-zinc-300';
}

interface MacroGaugeBarProps {
  value: number;
  target: ResolvedMacroTarget;
  compact?: boolean;
}

function MacroGaugeBar({ value, target, compact = false }: MacroGaugeBarProps) {
  const evaluation = evaluateMacroGauge(value, target.min, target.max);
  if (evaluation.mode === 'none') return null;

  const heightClass = compact ? 'h-2' : 'h-2.5';
  const cursorHeightClass = compact ? 'h-3.5' : 'h-4';

  if (evaluation.mode === 'both') {
    const greenStart = evaluation.greenStartPercent;
    const greenWidth = Math.max(0, evaluation.greenEndPercent - greenStart);
    const highStart = evaluation.greenEndPercent;
    const highWidth = Math.max(0, 100 - highStart);

    return (
      <div className="relative py-1">
        <div
          className={`relative w-full overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-900 ${heightClass}`}
        >
          {/* Low red zone */}
          <div
            className="absolute inset-y-0 left-0 bg-red-500/45"
            style={{ width: `${greenStart}%` }}
          />
          {/* Target green zone */}
          <div
            className="absolute inset-y-0 bg-[#10b981]/65"
            style={{ left: `${greenStart}%`, width: `${greenWidth}%` }}
          />
          {/* High red zone */}
          <div
            className="absolute inset-y-0 bg-red-500/45"
            style={{ left: `${highStart}%`, width: `${highWidth}%` }}
          />
          {/* Subtle ticks for min and max */}
          <div
            className="absolute inset-y-0 w-px bg-zinc-200 dark:bg-zinc-800/50 dark:bg-zinc-100/70"
            style={{ left: `${greenStart}%` }}
          />
          <div
            className="absolute inset-y-0 w-px bg-zinc-200 dark:bg-zinc-800/50 dark:bg-zinc-100/70"
            style={{ left: `${highStart}%` }}
          />
        </div>
        {/* Value cursor */}
        <div
          className={`pointer-events-none absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-1 rounded-full bg-zinc-100 dark:bg-zinc-900 shadow ring-1 ring-white/70 dark:bg-white dark:ring-black/60 ${cursorHeightClass}`}
          style={{ left: `${evaluation.cursorPercent}%` }}
        />
      </div>
    );
  }

  // max_only or min_only: adaptive single-bar fill (green when ok, red otherwise)
  const isOk = evaluation.status === 'ok';
  const fillClass = isOk ? 'bg-[#10b981]' : 'bg-red-500';
  const fillWidth = evaluation.cursorPercent;

  return (
    <div className="relative py-1">
      <div
        className={`relative w-full overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-900 ${heightClass}`}
      >
        <div
          className={`h-full rounded-full transition-all duration-300 ${fillClass}`}
          style={{ width: `${fillWidth}%` }}
        />
      </div>
    </div>
  );
}

interface MacroCardSectionProps {
  macroKey: MacroKey;
  value: number;
  target: ResolvedMacroTarget;
  compact?: boolean;
  subtitle?: string | null;
}

function MacroMetricBlock({
  macroKey,
  value,
  target,
  compact = false,
  subtitle = null,
}: MacroCardSectionProps) {
  const meta = MACRO_TARGET_META[macroKey];
  const evaluation = evaluateMacroGauge(value, target.min, target.max);
  const { main, rangeText } = formatValueAgainstTarget(
    value,
    target,
    meta.decimals,
    meta.unit,
  );

  return (
    <div className="min-w-0 space-y-1">
      <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
        <span
          className={`font-semibold ${compact ? 'text-xs' : 'text-sm'} ${meta.textClass}`}
        >
          {meta.label}
        </span>
        <span
          className={`tabular-nums font-bold ${compact ? 'text-xs' : 'text-sm'} ${statusTextClass(evaluation.status)}`}
        >
          {main}
        </span>
      </div>
      <MacroGaugeBar value={value} target={target} compact={compact} />
      {(rangeText || subtitle || !target.isAuto) && (
        <div className="flex flex-wrap items-center justify-between gap-x-2 text-[10px] tabular-nums text-[var(--text-muted)]">
          <span>
            {subtitle ?? (rangeText ? `Plage : ${rangeText}` : '')}
          </span>
          {!target.isAuto && <span className="text-[var(--text-secondary)]">Perso</span>}
        </div>
      )}
    </div>
  );
}

export function DailySummaryTab({
  profile,
  weightLogs,
  foods,
  recipes,
  mealsRevision,
  onSaveMacroTargets,
  onUpdateMeal,
  onDeleteMeal,
  onAddMealForDate,
  onOpenQuestSettings,
  onNotify,
}: DailySummaryTabProps) {
  const today = getTodayLocalDate();
  const [selectedDate, setSelectedDate] = useState<string>(today);
  const [dayMeals, setDayMeals] = useState<MealWithItems[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [localReloadKey, setLocalReloadKey] = useState<number>(0);
  const [expandedMealIds, setExpandedMealIds] = useState<Record<string, boolean>>({});
  const [editingMeal, setEditingMeal] = useState<MealWithItems | null>(null);
  const [targetsModalOpen, setTargetsModalOpen] = useState<boolean>(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    getMealsByDate(profile.id, selectedDate)
      .then((rows) => {
        if (active) setDayMeals(rows);
      })
      .catch(() => {
        if (active) {
          setDayMeals([]);
          onNotify('Erreur lors du chargement du bilan du jour.', 'error');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [profile.id, selectedDate, mealsRevision, localReloadKey, onNotify]);

  const targetsResult = useMemo(
    () => resolveMacroTargetsForDate(profile, weightLogs, selectedDate),
    [profile, weightLogs, selectedDate],
  );

  const dayTotals = useMemo(
    () => sumMacros(dayMeals.flatMap((m) => m.items)),
    [dayMeals],
  );

  const dayAddedSugars = useMemo(
    () => sumAddedSugars(dayMeals.flatMap((m) => m.items)),
    [dayMeals],
  );

  const dayIsExact = useMemo(
    () =>
      dayMeals.every(
        (meal) => meal.is_exact && meal.items.every((item) => item.is_exact),
      ),
    [dayMeals],
  );

  const energyDist = useMemo(
    () => computeEnergyDistribution(dayTotals),
    [dayTotals],
  );

  const caloriesTarget = targetsResult.targets.calories;
  const caloriesEval = evaluateMacroGauge(
    dayTotals.calories,
    caloriesTarget.min,
    caloriesTarget.max,
  );
  const caloriesDisplay = formatValueAgainstTarget(
    dayTotals.calories,
    caloriesTarget,
    0,
    'kcal',
  );

  const caloriesSubtext = useMemo(() => {
    if (caloriesTarget.max !== null) {
      const diff = Math.round(caloriesTarget.max - dayTotals.calories);
      if (diff >= 0) {
        return {
          text: `Reste ${formatNumber(diff, 0)} kcal`,
          className: 'text-emerald-700 dark:text-[#10b981]',
        };
      }
      return {
        text: `+${formatNumber(Math.abs(diff), 0)} kcal de surplus`,
        className: 'text-red-600 dark:text-red-400 font-semibold',
      };
    }
    if (caloriesTarget.min !== null) {
      const diff = Math.round(caloriesTarget.min - dayTotals.calories);
      if (diff > 0) {
        return {
          text: `Manque ${formatNumber(diff, 0)} kcal`,
          className: 'text-red-600 dark:text-red-400',
        };
      }
      return {
        text: 'Minimum atteint',
        className: 'text-emerald-700 dark:text-[#10b981]',
      };
    }
    return { text: 'Aucun seuil défini', className: 'text-[var(--text-secondary)]' };
  }, [caloriesTarget, dayTotals.calories]);

  const toggleMealExpanded = (mealId: string) => {
    setExpandedMealIds((prev) => ({
      ...prev,
      [mealId]: !prev[mealId],
    }));
  };

  const handleDateInputChange = (rawDate: string) => {
    if (!rawDate) return;
    setSelectedDate(rawDate > today ? today : rawDate);
  };

  const handlePrevDay = () => {
    setSelectedDate((prev) => addDaysLocalDate(prev, -1));
  };

  const handleNextDay = () => {
    setSelectedDate((prev) => {
      const next = addDaysLocalDate(prev, 1);
      return next > today ? today : next;
    });
  };

  const isPastDay = selectedDate < today;

  return (
    <div className="space-y-4">
      {/* 1. Barre de navigation par jour (sticky en haut) */}
      <div className="sticky top-[52px] z-20 rounded-2xl border border-[var(--border-subtle)] bg-white/95 p-2.5 shadow-sm backdrop-blur-md dark:bg-[#121216]/95 dark:shadow-lg dark:shadow-black/40">
        <div className="flex items-center justify-between gap-1.5">
          <button
            type="button"
            onClick={handlePrevDay}
            aria-label="Jour précédent"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-zinc-800 dark:text-zinc-200 transition active:scale-95"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>

          <div className="relative flex min-w-0 flex-1 items-center justify-center rounded-xl px-2 py-1.5 text-center transition hover:bg-zinc-200/70 dark:hover:bg-zinc-100 dark:bg-zinc-900/70">
            <span className="truncate text-xs font-bold capitalize text-[var(--text-primary)]">
              {formatFrenchSummaryDate(selectedDate, today)}
            </span>
            <input
              type="date"
              value={selectedDate}
              max={today}
              onChange={(e) => handleDateInputChange(e.target.value)}
              aria-label="Choisir une date"
              className="absolute inset-0 h-full w-full cursor-pointer text-[16px] opacity-0"
            />
          </div>

          <button
            type="button"
            onClick={handleNextDay}
            disabled={selectedDate >= today}
            aria-label="Jour suivant"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-zinc-800 dark:text-zinc-200 transition active:scale-95 disabled:cursor-not-allowed disabled:opacity-35"
          >
            <ChevronRight className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => setTargetsModalOpen(true)}
            aria-label="Configurer les seuils de macronutriments"
            title="Configurer les seuils"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-zinc-700 dark:text-zinc-300 transition hover:text-emerald-700 dark:text-[#10b981] active:scale-95"
          >
            <Settings className="h-4 w-4" />
          </button>
        </div>

        {(dayMeals.length > 0 || isPastDay) && (
          <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
            {dayMeals.length > 0 &&
              (dayIsExact ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#10b981]/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-[#10b981]">
                  <Check className="h-2.5 w-2.5" />
                  Sûr
                </span>
              ) : (
                <span className="inline-flex items-center rounded-full bg-purple-500/15 dark:bg-[#9333ea]/25 px-2 py-0.5 text-[10px] font-semibold text-purple-700 dark:text-purple-300">
                  Estimation
                </span>
              ))}

            {isPastDay && (
              <button
                type="button"
                onClick={() => setSelectedDate(today)}
                className="rounded-full border border-[#10b981]/40 bg-[#10b981]/10 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-[#10b981] transition active:scale-95"
              >
                Revenir à aujourd&apos;hui
              </button>
            )}
          </div>
        )}
      </div>

      {/* Bandeau discret si profil incomplet pour les seuils auto */}
      {targetsResult.hasIncompleteAutoProfile && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-amber-500/35 bg-amber-500/10 p-3 text-[11px] leading-relaxed text-amber-800 dark:text-amber-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
          <div className="min-w-0 flex-1 space-y-1.5">
            <p>
              Certains seuils automatiques nécessitent votre poids et profil
              complets.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={onOpenQuestSettings}
                className="font-semibold text-amber-700 dark:text-amber-300 underline underline-offset-2"
              >
                Quête → Réglages
              </button>
              <button
                type="button"
                onClick={() => setTargetsModalOpen(true)}
                className="font-semibold text-emerald-700 dark:text-[#10b981] underline underline-offset-2"
              >
                Seuils personnalisés
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 2. Carte principale Calories */}
      <section className="space-y-2.5 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-sm dark:shadow-none p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-sm font-bold" style={{ color: '#ef4444' }}>
            Calories
          </h2>
          <span
            className={`text-base font-extrabold tabular-nums ${statusTextClass(caloriesEval.status)}`}
          >
            {caloriesDisplay.main}
          </span>
        </div>

        <MacroGaugeBar value={dayTotals.calories} target={caloriesTarget} />

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
          <span className={caloriesSubtext.className}>
            {caloriesSubtext.text}
          </span>
          <span className="text-[var(--text-secondary)]">
            {dayMeals.length} repas
          </span>
        </div>

        {caloriesDisplay.rangeText && (
          <div className="flex items-center justify-between text-[10px] tabular-nums text-[var(--text-muted)]">
            <span>Plage : {caloriesDisplay.rangeText}</span>
            {!caloriesTarget.isAuto && (
              <span className="text-[var(--text-secondary)]">Perso</span>
            )}
          </div>
        )}
      </section>

      {/* 3. Barre de répartition énergétique P / G / L */}
      <section className="space-y-2.5 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-sm dark:shadow-none p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
            Répartition énergétique
          </h2>
          <span className="text-[11px] font-semibold tabular-nums text-zinc-800 dark:text-zinc-200">
            <span className="text-[#3b82f6]">P {energyDist.proteinPercent}%</span>
            <span className="mx-1.5 text-zinc-400 dark:text-zinc-600">·</span>
            <span className="text-cyan-700 dark:text-[#22d3ee]">G {energyDist.carbsPercent}%</span>
            <span className="mx-1.5 text-zinc-400 dark:text-zinc-600">·</span>
            <span className="text-yellow-700 dark:text-[#eab308]">L {energyDist.fatPercent}%</span>
          </span>
        </div>
        <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-900">
          {energyDist.hasEnergy ? (
            <>
              <div
                className="h-full bg-[#3b82f6] transition-all duration-300"
                style={{ width: `${energyDist.proteinPercent}%` }}
              />
              <div
                className="h-full bg-[#22d3ee] transition-all duration-300"
                style={{ width: `${energyDist.carbsPercent}%` }}
              />
              <div
                className="h-full bg-[#eab308] transition-all duration-300"
                style={{ width: `${energyDist.fatPercent}%` }}
              />
            </>
          ) : null}
        </div>
      </section>

      {/* 4. Cartes des 7 autres macronutriments */}
      <section className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-sm dark:shadow-none p-4">
        <MacroMetricBlock
          macroKey="protein"
          value={dayTotals.protein}
          target={targetsResult.targets.protein}
        />
      </section>

      <section className="space-y-3 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-sm dark:shadow-none p-4">
        <MacroMetricBlock
          macroKey="carbs"
          value={dayTotals.carbs}
          target={targetsResult.targets.carbs}
        />
        <div className="border-t border-[var(--border-subtle)] pt-2.5">
          <MacroMetricBlock
            macroKey="sugars"
            value={dayAddedSugars}
            target={targetsResult.targets.sugars}
            compact
            subtitle={`Total : ${formatNumber(dayTotals.sugars, 1)} g · Ajoutés est. : ${formatNumber(dayAddedSugars, 1)} g`}
          />
        </div>
      </section>

      <section className="space-y-3 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-sm dark:shadow-none p-4">
        <MacroMetricBlock
          macroKey="fat"
          value={dayTotals.fat}
          target={targetsResult.targets.fat}
        />
        <div className="border-t border-[var(--border-subtle)] pt-2.5">
          <MacroMetricBlock
            macroKey="saturated_fat"
            value={dayTotals.saturated_fat}
            target={targetsResult.targets.saturated_fat}
            compact
          />
        </div>
      </section>

      <div className="grid grid-cols-2 gap-3">
        <section className="min-w-0 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-sm dark:shadow-none p-3.5">
          <MacroMetricBlock
            macroKey="fiber"
            value={dayTotals.fiber}
            target={targetsResult.targets.fiber}
            compact
          />
        </section>
        <section className="min-w-0 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-sm dark:shadow-none p-3.5">
          <MacroMetricBlock
            macroKey="salt"
            value={dayTotals.salt}
            target={targetsResult.targets.salt}
            compact
          />
        </section>
      </div>

      {/* 5. Liste des repas du jour (accordéon compact) */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
            Repas du jour
          </h2>
          {dayMeals.length > 0 && (
            <button
              type="button"
              onClick={() => onAddMealForDate(selectedDate)}
              className="inline-flex items-center gap-1 rounded-full border border-[#10b981]/40 bg-[#10b981]/10 px-2.5 py-1 text-[10px] font-semibold text-emerald-700 dark:text-[#10b981]"
            >
              <Plus className="h-3 w-3" />
              Ajouter
            </button>
          )}
        </div>

        {loading ? (
          <div className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-sm dark:shadow-none p-6 text-center text-xs text-[var(--text-secondary)]">
            Chargement...
          </div>
        ) : dayMeals.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-card)] px-5 py-8 text-center">
            <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-[#10b981]/15 text-emerald-700 dark:text-[#10b981]">
              <Utensils className="h-5 w-5" />
            </div>
            <p className="text-sm font-semibold text-[var(--text-primary)]">
              Aucun repas enregistré
            </p>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Ajoutez un repas pour suivre vos 8 macronutriments sur cette journée.
            </p>
            <button
              type="button"
              onClick={() => onAddMealForDate(selectedDate)}
              className="mt-4 inline-flex items-center gap-1.5 rounded-2xl bg-[#10b981] px-4 py-2.5 text-xs font-bold text-black shadow-lg shadow-[#10b981]/20 transition active:scale-[0.99]"
            >
              <Plus className="h-4 w-4" />
              Ajouter un repas à cette date
            </button>
          </div>
        ) : (
          <div className="space-y-2.5">
            {dayMeals.map((meal) => {
              const expanded = Boolean(expandedMealIds[meal.id]);
              const mealMacros = sumMacros(meal.items);
              const mealIsExact =
                meal.is_exact && meal.items.every((it) => it.is_exact);
              const title = deriveMealTitle(meal.items, meal.title);

              return (
                <article
                  key={meal.id}
                  className="overflow-hidden rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-sm dark:shadow-none"
                >
                  <button
                    type="button"
                    onClick={() => toggleMealExpanded(meal.id)}
                    className="flex w-full items-center justify-between gap-2 p-3.5 text-left transition hover:bg-zinc-200 dark:hover:bg-zinc-100 dark:bg-zinc-900/40"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="shrink-0 text-xs font-bold tabular-nums text-emerald-700 dark:text-[#10b981]">
                          {extractLocalTime(meal.consumed_at)}
                        </span>
                        <span className="truncate text-xs font-semibold text-[var(--text-primary)]">
                          {title}
                        </span>
                      </div>
                      <div className="mt-1 flex items-center gap-1.5">
                        {mealIsExact ? (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-[#10b981]/15 px-1.5 py-0.5 text-[9px] font-semibold text-emerald-700 dark:text-[#10b981]">
                            <Check className="h-2.5 w-2.5" />
                            Sûr
                          </span>
                        ) : (
                          <span className="rounded-full bg-purple-500/15 dark:bg-[#9333ea]/25 px-1.5 py-0.5 text-[9px] font-semibold text-purple-700 dark:text-purple-300">
                            Estimation
                          </span>
                        )}
                        <span className="text-[10px] text-[var(--text-muted)]">
                          {meal.items.length} aliment{meal.items.length > 1 ? 's' : ''}
                        </span>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <span className="text-xs font-bold tabular-nums text-red-600 dark:text-[#ef4444]">
                        {formatNumber(mealMacros.calories, 0)} kcal
                      </span>
                      {expanded ? (
                        <ChevronUp className="h-4 w-4 text-[var(--text-secondary)]" />
                      ) : (
                        <ChevronDown className="h-4 w-4 text-[var(--text-secondary)]" />
                      )}
                    </div>
                  </button>

                  {expanded && (
                    <div className="space-y-2.5 border-t border-[var(--border-subtle)] bg-zinc-100/80 dark:bg-zinc-950/50 px-3.5 py-3">
                      <div className="divide-y divide-[var(--border-subtle)]/60">
                        {meal.items.map((item) => (
                          <div
                            key={item.id}
                            className="py-2 first:pt-0 last:pb-0"
                          >
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-xs font-medium text-zinc-800 dark:text-zinc-200">
                                {item.name}
                              </span>
                              <span className="text-[10px] tabular-nums text-[var(--text-muted)]">
                                {formatNumber(item.quantity, 1)} {item.unit}
                              </span>
                              {!item.is_exact && (
                                <span className="rounded bg-purple-500/15 dark:bg-[#9333ea]/20 px-1 text-[9px] text-purple-700 dark:text-purple-300">
                                  Est.
                                </span>
                              )}
                              {item.sugars > 0 && (
                                <SugarSourceBadge source={item.sugar_source} short />
                              )}
                            </div>
                            <div className="mt-0.5">
                              <MacroSummaryRow
                                macros={extractMacros(item)}
                                compact
                              />
                            </div>
                          </div>
                        ))}
                      </div>

                      <div className="flex justify-end pt-1">
                        <button
                          type="button"
                          onClick={() => setEditingMeal(meal)}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-1.5 text-[11px] font-semibold text-zinc-800 dark:text-zinc-200 transition hover:border-[#10b981] hover:text-emerald-700 dark:text-[#10b981]"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          Modifier ce repas
                        </button>
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      <EditMealModal
        meal={editingMeal}
        profileId={profile.id}
        foods={foods}
        recipes={recipes}
        onClose={() => setEditingMeal(null)}
        onSave={async (mealId, mealInput, items) => {
          await onUpdateMeal(mealId, mealInput, items);
          setLocalReloadKey((k) => k + 1);
        }}
        onDelete={async (mealId) => {
          await onDeleteMeal(mealId);
          setLocalReloadKey((k) => k + 1);
        }}
        onNotify={onNotify}
      />

      <MacroTargetsModal
        open={targetsModalOpen}
        profile={profile}
        autoTargets={targetsResult.autoTargets}
        onClose={() => setTargetsModalOpen(false)}
        onSave={onSaveMacroTargets}
        onNotify={onNotify}
      />
    </div>
  );
}
