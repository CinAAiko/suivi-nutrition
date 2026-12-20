'use client';

import { CheckCircle2, Clock, Flame, Trophy } from 'lucide-react';
import type { QuestState } from '@/types';
import { KCAL_PER_KG } from '@/lib/constants';
import { formatNumber } from '@/lib/nutrition';

interface MilestonesTabProps {
  questState: QuestState;
  onOpenSettings: () => void;
}

export function MilestonesTab({
  questState,
  onOpenSettings,
}: MilestonesTabProps) {
  const { milestones, startWeightKg, targetWeightKg, isConfigured } = questState;

  if (!isConfigured || milestones.length === 0) {
    return (
      <div className="rounded-3xl border border-[#27272a] bg-[#121216] p-6 text-center">
        <Trophy className="mx-auto mb-3 h-8 w-8 text-zinc-600" />
        <p className="text-sm font-semibold text-white">
          Aucun palier généré pour l&apos;instant
        </p>
        <p className="mt-1 text-xs text-zinc-400">
          Renseignez votre poids de départ et un poids objectif inférieur dans
          Réglages.
        </p>
        <button
          type="button"
          onClick={onOpenSettings}
          className="mt-4 rounded-2xl bg-[#f97316] px-4 py-2 text-xs font-bold text-black"
        >
          Configurer les objectifs
        </button>
      </div>
    );
  }

  const reachedCount = milestones.filter((m) => m.status === 'reached').length;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between rounded-3xl border border-[#27272a] bg-[#121216] p-4">
        <div>
          <h2 className="text-base font-bold text-white">Paliers de 1 kg</h2>
          <p className="text-[11px] text-zinc-400">
            {formatNumber(startWeightKg ?? 0, 1)} kg →{' '}
            {formatNumber(targetWeightKg ?? 0, 1)} kg · 7 700 kcal par palier
          </p>
        </div>
        <span className="rounded-full bg-[#f97316]/15 px-3 py-1 text-xs font-bold text-[#f97316]">
          {reachedCount} / {milestones.length}
        </span>
      </div>

      <div className="space-y-2.5">
        {milestones.map((m) => {
          const isReached = m.status === 'reached';
          const isCurrent = m.status === 'current';

          return (
            <div
              key={m.index}
              className={`space-y-2.5 rounded-3xl border p-4 transition ${
                isCurrent
                  ? 'border-purple-500/60 bg-purple-500/10'
                  : isReached
                    ? 'border-[#10b981]/40 bg-[#10b981]/5'
                    : 'border-[#27272a] bg-[#121216]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span
                    className={`flex h-9 w-9 items-center justify-center rounded-xl ${
                      isReached
                        ? 'bg-[#10b981]/20 text-[#10b981]'
                        : isCurrent
                          ? 'bg-purple-500/25 text-purple-300'
                          : 'bg-zinc-900 text-zinc-500'
                    }`}
                  >
                    {isReached ? (
                      <CheckCircle2 className="h-4 w-4" />
                    ) : isCurrent ? (
                      <Flame className="h-4 w-4" />
                    ) : (
                      <Clock className="h-4 w-4" />
                    )}
                  </span>
                  <div>
                    <h3 className="text-sm font-bold text-white">{m.label}</h3>
                    <p className="text-[11px] text-zinc-400">
                      Cible : {formatNumber(m.target_weight_kg, 1)} kg
                    </p>
                  </div>
                </div>

                <span
                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                    isReached
                      ? 'bg-[#10b981]/20 text-[#10b981]'
                      : isCurrent
                        ? 'bg-purple-500/25 text-purple-300'
                        : 'bg-zinc-900 text-zinc-500'
                  }`}
                >
                  {isReached ? 'Atteint' : isCurrent ? 'En cours' : 'À venir'}
                </span>
              </div>

              <div className="h-2 overflow-hidden rounded-full bg-zinc-900">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${
                    isReached
                      ? 'bg-[#10b981]'
                      : isCurrent
                        ? 'bg-gradient-to-r from-purple-500 to-pink-500'
                        : 'bg-zinc-700'
                  }`}
                  style={{ width: `${m.progress_percent}%` }}
                />
              </div>

              <div className="flex items-center justify-between text-[11px] tabular-nums text-zinc-400">
                <span>
                  {formatNumber(m.validated_kcal, 0)} /{' '}
                  {formatNumber(KCAL_PER_KG, 0)} kcal
                </span>
                <span>{formatNumber(m.progress_percent, 0)}%</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
