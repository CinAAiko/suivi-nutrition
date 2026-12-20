'use client';

import {
  EyeOff,
  Flame,
  RefreshCw,
  Settings,
  Utensils,
} from 'lucide-react';
import type { MealWithItems, QuestState } from '@/types';
import { KCAL_PER_KG } from '@/lib/constants';
import { extractLocalTime, formatFrenchShortDate } from '@/lib/dates';
import { deriveMealTitle, formatNumber, sumMacros } from '@/lib/nutrition';

interface QuestOverviewTabProps {
  questState: QuestState;
  todayMeals: MealWithItems[];
  onRefresh: () => Promise<void>;
  onToggleIgnoreToday: (ignore: boolean) => Promise<void>;
  onOpenSettings: () => void;
  onOpenComposer: () => void;
  refreshing: boolean;
}

export function QuestOverviewTab({
  questState,
  todayMeals,
  onRefresh,
  onToggleIgnoreToday,
  onOpenSettings,
  onOpenComposer,
  refreshing,
}: QuestOverviewTabProps) {
  const {
    isConfigured,
    missingFields,
    level,
    cumulativeFatKg,
    currentWeightKg,
    startDate,
    countedDays,
    totalDays,
    cumulativeDeficitKcal,
    cumulativeFatGrams,
    averageDailyDeficit,
    initialDeltaKg,
    initialDeltaKcal,
    remainingKcal,
    progressPercent,
    startWeightKg,
    targetWeightKg,
    estimatedWeightKg,
    dailyBaseline,
    activityFactor,
    todayEntry,
    currentMilestone,
  } = questState;

  if (!isConfigured) {
    return (
      <div className="rounded-3xl border border-[#f97316]/40 bg-[#121216] p-6 text-center">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#f97316]/15 text-[#f97316]">
          <Settings className="h-6 w-6" />
        </div>
        <h2 className="text-base font-bold text-white">
          Configurez votre profil pour démarrer la Quête
        </h2>
        <p className="mt-2 text-xs text-zinc-400">
          Champs requis manquants :{' '}
          <span className="font-semibold text-amber-300">
            {missingFields.join(', ')}
          </span>
        </p>
        <button
          type="button"
          onClick={onOpenSettings}
          className="mt-5 inline-flex items-center gap-2 rounded-2xl bg-[#f97316] px-5 py-2.5 text-xs font-bold text-black"
        >
          <Settings className="h-4 w-4" />
          Ouvrir les Réglages
        </button>
      </div>
    );
  }

  // Circular gauge math for today's intake vs baseline
  const radius = 58;
  const circumference = 2 * Math.PI * radius;
  const ratio =
    dailyBaseline && dailyBaseline > 0
      ? Math.min(1, Math.max(0, todayEntry.ingested_calories / dailyBaseline))
      : 0;
  const dashOffset = circumference * (1 - ratio);

  const todayFatGrams = Math.round((todayEntry.deficit_kcal / KCAL_PER_KG) * 1000);
  const todayDeficitSign = todayEntry.deficit_kcal >= 0 ? '+' : '';
  const cumulSign = cumulativeDeficitKcal >= 0 ? '+' : '';

  return (
    <div className="space-y-4">
      {/* 1. Carte Niveau */}
      <section className="flex items-center justify-between gap-3 rounded-3xl border border-[#27272a] bg-[#121216] p-4">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#10b981]/15 text-[#10b981]">
            <Flame className="h-6 w-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-[#10b981] px-2.5 py-0.5 text-[11px] font-extrabold text-black">
                NIV. {level}
              </span>
            </div>
            <p className="mt-1 text-xs font-medium text-zinc-300">
              {formatNumber(Math.max(0, cumulativeFatKg), 1)} kg de graisse perdus
            </p>
          </div>
        </div>
        <div className="rounded-2xl border border-[#27272a] bg-zinc-950 px-3.5 py-2 text-right">
          <div className="text-[9px] font-bold uppercase tracking-wider text-zinc-500">
            Poids actuel
          </div>
          <div className="text-base font-bold tabular-nums text-white">
            {currentWeightKg !== null ? `${formatNumber(currentWeightKg, 1)} kg` : '—'}
          </div>
        </div>
      </section>

      {/* 2. Carte CUMUL DEPUIS J0 */}
      <section className="space-y-4 rounded-3xl border border-[#27272a] bg-[#121216] p-4">
        <div className="flex flex-wrap items-center justify-between gap-1">
          <h2 className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
            Cumul depuis J0
          </h2>
          <span className="text-[11px] text-zinc-400">
            Depuis le {formatFrenchShortDate(startDate)} ·{' '}
            <strong className="text-white">{countedDays}j</strong> comptés /{' '}
            {totalDays}j
          </span>
        </div>

        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="text-3xl font-extrabold tabular-nums text-[#22d3ee]">
              {cumulSign}
              {formatNumber(cumulativeDeficitKcal, 0)} kcal
            </div>
            <div className="mt-0.5 text-xs font-semibold tabular-nums text-[#f97316]">
              {cumulativeFatGrams >= 0 ? '−' : '+'}
              {formatNumber(Math.abs(cumulativeFatGrams), 0)} g de gras pur
            </div>
          </div>
          <div className="rounded-2xl border border-[#27272a] bg-zinc-950 px-3 py-2 text-right">
            <div className="text-[9px] font-bold uppercase tracking-wider text-zinc-500">
              Rythme moyen
            </div>
            <div className="text-xs font-bold tabular-nums text-white">
              {averageDailyDeficit >= 0 ? '+' : ''}
              {formatNumber(averageDailyDeficit, 0)} kcal
            </div>
            <div className="text-[9px] text-zinc-500">/ jour compté</div>
          </div>
        </div>

        {/* Équation DELTA INITIAL - DÉFICIT GAGNÉ = RESTE À PERDRE */}
        <div className="grid grid-cols-[1fr_auto_1fr_auto_1fr] items-center gap-1 rounded-2xl border border-[#27272a] bg-zinc-950/70 p-2.5 text-center">
          <div>
            <div className="text-[9px] font-semibold uppercase text-zinc-500">
              Delta initial
            </div>
            <div className="text-xs font-bold tabular-nums text-white">
              {formatNumber(initialDeltaKcal, 0)}
            </div>
            <div className="text-[9px] text-zinc-500">
              −{formatNumber(initialDeltaKg, 1)} kg
            </div>
          </div>
          <span className="text-xs font-bold text-zinc-500">−</span>
          <div>
            <div className="text-[9px] font-semibold uppercase text-zinc-500">
              Déficit gagné
            </div>
            <div className="text-xs font-bold tabular-nums text-[#22d3ee]">
              {formatNumber(cumulativeDeficitKcal, 0)}
            </div>
            <div className="text-[9px] text-zinc-500">kcal</div>
          </div>
          <span className="text-xs font-bold text-zinc-500">=</span>
          <div>
            <div className="text-[9px] font-semibold uppercase text-zinc-500">
              Reste à perdre
            </div>
            <div className="text-xs font-bold tabular-nums text-[#eab308]">
              {formatNumber(remainingKcal, 0)}
            </div>
            <div className="text-[9px] text-zinc-500">kcal</div>
          </div>
        </div>

        {/* Barre de progression */}
        <div>
          <div className="h-3 overflow-hidden rounded-full bg-zinc-900">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#22d3ee] via-[#10b981] to-[#f97316] transition-all duration-500"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
          <div className="mt-1.5 flex items-center justify-between text-[10px] font-medium tabular-nums">
            <span className="text-zinc-400">
              {formatNumber(startWeightKg ?? 0, 1)} kg (J0)
            </span>
            <span className="font-bold text-[#10b981]">
              {formatNumber(progressPercent, 1)}% accompli
            </span>
            <span className="text-zinc-400">
              {formatNumber(targetWeightKg ?? 0, 1)} kg (Cible)
            </span>
          </div>
        </div>

        {/* Poids estimé vs Poids balance */}
        <div className="grid grid-cols-2 gap-2 border-t border-[#27272a]/70 pt-3">
          <div className="rounded-2xl bg-zinc-950/60 px-3 py-2">
            <div className="text-[10px] text-zinc-500">
              Poids estimé (par déficit)
            </div>
            <div className="text-sm font-bold tabular-nums text-[#22d3ee]">
              {estimatedWeightKg !== null
                ? `${formatNumber(estimatedWeightKg, 2)} kg`
                : '—'}
            </div>
          </div>
          <div className="rounded-2xl bg-zinc-950/60 px-3 py-2 text-right">
            <div className="text-[10px] text-zinc-500">Poids balance</div>
            <div className="text-sm font-bold tabular-nums text-white">
              {currentWeightKg !== null
                ? `${formatNumber(currentWeightKg, 1)} kg`
                : '—'}
            </div>
          </div>
        </div>
      </section>

      {/* 3. Carte AUJOURD'HUI (Déficit en direct) */}
      <section className="space-y-4 rounded-3xl border border-[#27272a] bg-[#121216] p-4">
        <div className="flex items-center justify-between">
          <h2 className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
            Aujourd&apos;hui
          </h2>
          <button
            type="button"
            onClick={() => onToggleIgnoreToday(!todayEntry.is_ignored)}
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[10px] font-semibold transition ${
              todayEntry.is_ignored
                ? 'border-[#10b981]/50 bg-[#10b981]/15 text-[#10b981]'
                : 'border-[#27272a] bg-zinc-950 text-zinc-400 hover:text-white'
            }`}
          >
            <EyeOff className="h-3 w-3" />
            {todayEntry.is_ignored
              ? "Recompter aujourd'hui"
              : "Ignorer aujourd'hui"}
          </button>
        </div>

        {/* Jauge circulaire */}
        <div className="relative mx-auto flex h-40 w-40 items-center justify-center">
          <svg className="h-full w-full -rotate-90" viewBox="0 0 140 140">
            <defs>
              <linearGradient id="questGaugeGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#22c55e" />
                <stop offset="40%" stopColor="#eab308" />
                <stop offset="72%" stopColor="#f97316" />
                <stop offset="100%" stopColor="#ef4444" />
              </linearGradient>
            </defs>
            <circle
              cx="70"
              cy="70"
              r={radius}
              stroke="#27272a"
              strokeWidth="12"
              fill="none"
            />
            {todayEntry.status === 'counted' && (
              <circle
                cx="70"
                cy="70"
                r={radius}
                stroke="url(#questGaugeGrad)"
                strokeWidth="12"
                strokeLinecap="round"
                fill="none"
                strokeDasharray={circumference}
                strokeDashoffset={dashOffset}
                className="transition-all duration-500"
              />
            )}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center px-3 text-center">
            {todayEntry.status === 'ignored' ? (
              <>
                <span className="text-xs font-bold text-zinc-400">
                  Jour ignoré
                </span>
                <span className="text-[10px] text-zinc-500">non compté</span>
              </>
            ) : todayEntry.status === 'empty' ? (
              <>
                <span className="text-xs font-bold text-zinc-300">
                  En attente
                </span>
                <span className="mt-0.5 text-[10px] leading-tight text-zinc-500">
                  0 kcal compté dans le cumul
                </span>
              </>
            ) : (
              <>
                <span
                  className={`text-xl font-extrabold tabular-nums ${
                    todayEntry.deficit_kcal >= 0
                      ? 'text-white'
                      : 'text-red-400'
                  }`}
                >
                  {todayDeficitSign}
                  {formatNumber(todayEntry.deficit_kcal, 0)}
                </span>
                <span className="text-[10px] text-zinc-400">kcal</span>
                <span className="mt-1 rounded-full bg-[#3b82f6]/20 px-2 py-0.5 text-[10px] font-semibold tabular-nums text-[#38bdf8]">
                  {todayFatGrams >= 0 ? '−' : '+'}
                  {formatNumber(Math.abs(todayFatGrams), 0)} g de gras
                </span>
              </>
            )}
          </div>
        </div>

        {/* 2 sous-cartes */}
        <div className="grid grid-cols-2 gap-2.5">
          <div className="rounded-2xl border border-[#f97316]/40 bg-[#f97316]/10 p-3">
            <div className="text-[9px] font-bold uppercase tracking-wider text-[#fb923c]">
              Socle quotidien
            </div>
            <div className="mt-1 text-lg font-extrabold tabular-nums text-[#f97316]">
              {formatNumber(dailyBaseline ?? 0, 0)} kcal
            </div>
            <div className="text-[10px] text-zinc-400">
              BMR × {formatNumber(activityFactor, 2)} sédentaire
            </div>
          </div>
          <div className="rounded-2xl border border-[#10b981]/40 bg-[#10b981]/10 p-3">
            <div className="text-[9px] font-bold uppercase tracking-wider text-[#34d399]">
              Ingéré aujourd&apos;hui
            </div>
            <div className="mt-1 text-lg font-extrabold tabular-nums text-[#10b981]">
              {formatNumber(todayEntry.ingested_calories, 0)} kcal
            </div>
            <div className="text-[10px] text-zinc-400">
              {todayEntry.meal_count} repas enregistré
              {todayEntry.meal_count > 1 ? 's' : ''}
            </div>
          </div>
        </div>
      </section>

      {/* 4. Carte PALIER EN COURS #X (neutre, sans nom RPG) */}
      {currentMilestone && (
        <section className="space-y-3 rounded-3xl border border-purple-500/35 bg-[#121216] p-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-purple-300">
                Palier en cours #{currentMilestone.index}
              </p>
              <h3 className="text-sm font-bold text-white">
                {currentMilestone.label} ({formatNumber(currentMilestone.target_weight_kg, 1)}{' '}
                kg)
              </h3>
            </div>
            <span className="rounded-full bg-purple-500/20 px-2.5 py-1 text-[10px] font-bold tabular-nums text-purple-300">
              {formatNumber(currentMilestone.progress_percent, 0)}%
            </span>
          </div>

          <div className="h-3 overflow-hidden rounded-full bg-zinc-900">
            <div
              className="h-full rounded-full bg-gradient-to-r from-purple-500 to-pink-500 transition-all duration-500"
              style={{ width: `${currentMilestone.progress_percent}%` }}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] tabular-nums">
            <span className="font-semibold text-zinc-200">
              {formatNumber(currentMilestone.validated_kcal, 0)} kcal validés
            </span>
            <span className="text-zinc-400">
              {formatNumber(currentMilestone.remaining_kcal, 0)} / 7 700 kcal
              restants
            </span>
          </div>

          <div className="rounded-xl bg-zinc-950/70 px-3 py-2 text-[11px] text-zinc-400">
            Impact du jour :{' '}
            <strong
              className={
                todayEntry.status === 'counted' && todayEntry.deficit_kcal > 0
                  ? 'text-pink-300'
                  : 'text-zinc-300'
              }
            >
              {todayEntry.status === 'counted'
                ? `${todayEntry.deficit_kcal >= 0 ? '−' : '+'}${formatNumber(Math.abs(todayEntry.deficit_kcal), 0)} kcal`
                : '0 kcal'}
            </strong>
          </div>
        </section>
      )}

      {/* 5. Carte REPAS DU SUIVI NUTRITIONNEL */}
      <section className="space-y-3 rounded-3xl border border-[#27272a] bg-[#121216] p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
            Repas du suivi nutritionnel
          </h2>
          <button
            type="button"
            onClick={onRefresh}
            disabled={refreshing}
            className="inline-flex items-center gap-1 rounded-xl border border-[#27272a] bg-zinc-950 px-2.5 py-1 text-[10px] font-semibold text-zinc-300 hover:text-white"
          >
            <RefreshCw
              className={`h-3 w-3 ${refreshing ? 'animate-spin' : ''}`}
            />
            Actualiser
          </button>
        </div>

        {todayMeals.length === 0 ? (
          <div className="flex flex-col items-center rounded-2xl border border-dashed border-[#27272a] bg-zinc-950/50 py-5 text-center">
            <Utensils className="mb-1.5 h-5 w-5 text-zinc-600" />
            <p className="text-xs text-zinc-400">
              Aucun repas saisi aujourd&apos;hui.
            </p>
            <button
              type="button"
              onClick={onOpenComposer}
              className="mt-2.5 rounded-xl bg-[#10b981]/15 px-3 py-1.5 text-[11px] font-semibold text-[#10b981]"
            >
              Ajouter un repas
            </button>
          </div>
        ) : (
          <div className="space-y-2">
            {todayMeals.map((meal) => {
              const total = sumMacros(meal.items);
              return (
                <div
                  key={meal.id}
                  className="flex items-center justify-between gap-2 rounded-2xl border border-[#27272a] bg-zinc-950/70 px-3 py-2.5"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-bold tabular-nums text-[#10b981]">
                        {extractLocalTime(meal.consumed_at)}
                      </span>
                      <span className="truncate text-xs font-semibold text-white">
                        {deriveMealTitle(meal.items, meal.title)}
                      </span>
                    </div>
                    <p className="text-[10px] text-zinc-500">
                      {meal.items.length} aliment
                      {meal.items.length > 1 ? 's' : ''} ·{' '}
                      {formatNumber(total.protein, 1)}g prot.
                    </p>
                  </div>
                  <span className="shrink-0 text-xs font-bold tabular-nums text-[#ef4444]">
                    {formatNumber(total.calories, 0)} kcal
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
