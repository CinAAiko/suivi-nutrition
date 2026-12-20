'use client';

import { useState } from 'react';
import { CheckCircle2, EyeOff, Scale } from 'lucide-react';
import type { QuestDayEntry, QuestState } from '@/types';
import { formatFrenchShortDate } from '@/lib/dates';
import { formatNumber } from '@/lib/nutrition';

interface QuestHistoryTabProps {
  questState: QuestState;
  onToggleDayIgnored: (
    localDate: string,
    isIgnored: boolean,
    reason: string | null,
  ) => Promise<void>;
}

export function QuestHistoryTab({
  questState,
  onToggleDayIgnored,
}: QuestHistoryTabProps) {
  const [editingDate, setEditingDate] = useState<string | null>(null);
  const [reasonDraft, setReasonDraft] = useState('');

  const { countedDays, emptyDays, ignoredDays, days } = questState;

  const handleToggle = async (day: QuestDayEntry) => {
    const nextIgnored = !day.is_ignored;
    if (nextIgnored) {
      setEditingDate(day.local_date);
      setReasonDraft(day.reason ?? '');
      await onToggleDayIgnored(day.local_date, true, day.reason ?? null);
    } else {
      setEditingDate(null);
      await onToggleDayIgnored(day.local_date, false, null);
    }
  };

  const handleSaveReason = async (localDate: string) => {
    await onToggleDayIgnored(localDate, true, reasonDraft.trim() || null);
    setEditingDate(null);
  };

  return (
    <div className="space-y-4">
      {/* Résumé */}
      <section className="rounded-3xl border border-[#27272a] bg-[#121216] p-4">
        <h2 className="text-sm font-bold text-white">Historique de la Quête</h2>
        <p className="mt-1 text-xs text-zinc-400">
          <strong className="text-[#10b981]">{countedDays}</strong> jours comptés ·{' '}
          <strong className="text-zinc-300">{emptyDays}</strong> jours vides ·{' '}
          <strong className="text-[#f97316]">{ignoredDays}</strong> jours ignorés
        </p>
        <p className="mt-1 text-[10px] text-zinc-500">
          Les jours sans repas (vides) ou ignorés manuellement comptent pour 0 kcal
          et sont exclus de la moyenne.
        </p>
      </section>

      {/* Liste des jours (plus récent -> J0) */}
      <div className="space-y-2.5">
        {days.map((day) => {
          const isCounted = day.status === 'counted';
          const isIgnored = day.status === 'ignored';
          const isEmpty = day.status === 'empty';

          return (
            <article
              key={day.local_date}
              className={`space-y-2.5 rounded-3xl border p-3.5 transition ${
                isIgnored
                  ? 'border-[#f97316]/35 bg-[#f97316]/5 opacity-85'
                  : isEmpty
                    ? 'border-[#27272a] bg-[#121216]/70'
                    : 'border-[#27272a] bg-[#121216]'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold capitalize text-white">
                      {formatFrenchShortDate(day.local_date)}
                    </span>
                    <span className="text-[10px] text-zinc-500">
                      {day.local_date}
                    </span>
                    {isIgnored && (
                      <span className="rounded-full bg-[#f97316]/20 px-2 py-0.5 text-[9px] font-bold text-[#fb923c]">
                        Ignoré
                      </span>
                    )}
                    {isEmpty && (
                      <span className="rounded-full bg-zinc-800 px-2 py-0.5 text-[9px] font-semibold text-zinc-400">
                        Vide (0 kcal)
                      </span>
                    )}
                    {day.has_estimation && (
                      <span className="rounded-full bg-[#9333ea]/25 px-2 py-0.5 text-[9px] font-semibold text-purple-300">
                        Estimation
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[10px] text-zinc-400">
                    <span>
                      {day.meal_count} repas
                    </span>
                    {day.weight_kg !== null && (
                      <span className="inline-flex items-center gap-0.5 font-semibold text-[#38bdf8]">
                        <Scale className="h-3 w-3" />
                        {formatNumber(day.weight_kg, 1)} kg
                      </span>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => handleToggle(day)}
                  className={`inline-flex shrink-0 items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[10px] font-bold transition ${
                    isIgnored
                      ? 'border-[#10b981]/50 bg-[#10b981]/15 text-[#10b981]'
                      : 'border-[#27272a] bg-zinc-950 text-zinc-300 hover:border-[#f97316]/50 hover:text-[#f97316]'
                  }`}
                >
                  {isIgnored ? (
                    <>
                      <CheckCircle2 className="h-3 w-3" /> Compter
                    </>
                  ) : (
                    <>
                      <EyeOff className="h-3 w-3" /> Ignorer
                    </>
                  )}
                </button>
              </div>

              <div className="grid grid-cols-4 gap-1.5 rounded-2xl bg-zinc-950/70 p-2 text-center text-[10px] tabular-nums">
                <div>
                  <div className="text-zinc-500">Socle</div>
                  <div className="font-semibold text-zinc-300">
                    {formatNumber(day.baseline_calories, 0)}
                  </div>
                  {day.weight_used_kg !== null && (
                    <div className="text-[9px] text-zinc-500">
                      {formatNumber(day.weight_used_kg, 1)} kg
                    </div>
                  )}
                </div>
                <div>
                  <div className="text-zinc-500">Ingéré</div>
                  <div className="font-semibold text-[#10b981]">
                    {formatNumber(day.ingested_calories, 0)}
                  </div>
                </div>
                <div>
                  <div className="text-zinc-500">Déficit</div>
                  <div
                    className={`font-bold ${
                      !isCounted
                        ? 'text-zinc-500'
                        : day.deficit_kcal >= 0
                          ? 'text-[#22d3ee]'
                          : 'text-red-400'
                    }`}
                  >
                    {isCounted
                      ? `${day.deficit_kcal >= 0 ? '+' : ''}${formatNumber(day.deficit_kcal, 0)}`
                      : '—'}
                  </div>
                </div>
                <div>
                  <div className="text-zinc-500">Cumul</div>
                  <div className="font-semibold text-white">
                    {day.cumulative_deficit_kcal >= 0 ? '+' : ''}
                    {formatNumber(day.cumulative_deficit_kcal, 0)}
                  </div>
                </div>
              </div>

              {isIgnored && day.reason && editingDate !== day.local_date && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingDate(day.local_date);
                    setReasonDraft(day.reason ?? '');
                  }}
                  className="text-[11px] italic text-amber-300/80 hover:underline"
                >
                  Raison : {day.reason}
                </button>
              )}

              {editingDate === day.local_date && isIgnored && (
                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="text"
                    value={reasonDraft}
                    onChange={(e) => setReasonDraft(e.target.value)}
                    placeholder="Note / raison optionnelle (ex. oubli saisie)"
                    className="flex-1 rounded-xl border border-[#27272a] bg-zinc-950 px-3 py-1.5 text-[11px] text-white placeholder-zinc-500 outline-none focus:border-[#f97316]"
                  />
                  <button
                    type="button"
                    onClick={() => handleSaveReason(day.local_date)}
                    className="rounded-xl bg-[#f97316] px-3 py-1.5 text-[11px] font-bold text-black"
                  >
                    OK
                  </button>
                </div>
              )}
            </article>
          );
        })}
      </div>
    </div>
  );
}
