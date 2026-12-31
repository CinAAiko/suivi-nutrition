'use client';

import { useMemo, useState } from 'react';
import {
  BookOpen,
  Braces,
  Calendar,
  Check,
  Copy,
  History,
  Pencil,
  Trash2,
  X,
} from 'lucide-react';
import type {
  DraftMealItem,
  DraftRecipeItem,
  Food,
  MealItem,
  MealWithItems,
  NormalizedManualDraft,
  RecipeWithItems,
} from '@/types';
import {
  buildConsumedAtISO,
  extractLocalTime,
  formatFrenchLongDate,
  getCurrentLocalTime,
  getTodayLocalDate,
} from '@/lib/dates';
import {
  buildDraftMealItemFromMealItem,
  deriveMealTitle,
  extractMacros,
  formatNumber,
  generateClientId,
  normalizePastItemToManualDraft,
  normalizeSugarSource,
  sumAddedSugars,
  sumMacros,
} from '@/lib/nutrition';
import type { FoodInput, MealInput, MealItemInput } from '@/lib/dataStore';
import { buildFoodJsonExport, buildMealJsonExport } from '@/lib/jsonExport';
import { MacroSummaryRow } from '@/components/MacroSummaryRow';
import { SugarSourceBadge } from '@/components/SugarSourceSelector';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { EditMealModal } from './EditMealModal';

interface MealHistoryTabProps {
  profileId: string;
  foods: Food[];
  recipes: RecipeWithItems[];
  meals: MealWithItems[];
  onCopyMeal: (
    sourceMeal: MealWithItems,
    localDate: string,
    consumedAt: string,
  ) => Promise<void>;
  onLoadMealIntoComposer: (items: DraftMealItem[]) => void;
  onCopyItemToManual: (draft: NormalizedManualDraft) => void;
  onSaveAsRecipe: (items: DraftRecipeItem[], suggestedName?: string) => void;
  onAddFoodToCatalog: (input: FoodInput) => Promise<Food>;
  onUpdateMeal: (
    mealId: string,
    meal: MealInput,
    items: MealItemInput[],
  ) => Promise<void>;
  onDeleteMeal: (mealId: string) => Promise<void>;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

async function copyJsonToClipboard(payload: unknown): Promise<boolean> {
  const text = JSON.stringify(payload, null, 2);
  if (typeof navigator !== 'undefined' && typeof navigator.clipboard?.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below (e.g. Safari iOS / restricted clipboard permission)
    }
  }
  if (typeof document === 'undefined') return false;
  let textarea: HTMLTextAreaElement | null = null;
  try {
    textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '0';
    textarea.style.left = '-9999px';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    if (textarea && textarea.parentNode) {
      textarea.parentNode.removeChild(textarea);
    }
  }
}

export function MealHistoryTab({
  profileId,
  foods,
  recipes,
  meals,
  onCopyMeal,
  onLoadMealIntoComposer,
  onCopyItemToManual,
  onSaveAsRecipe,
  onAddFoodToCatalog,
  onUpdateMeal,
  onDeleteMeal,
  onNotify,
}: MealHistoryTabProps) {
  const [editingMeal, setEditingMeal] = useState<MealWithItems | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<MealWithItems | null>(null);
  const [copyMenuMeal, setCopyMenuMeal] = useState<MealWithItems | null>(null);
  const [customDateModalMeal, setCustomDateModalMeal] =
    useState<MealWithItems | null>(null);
  const [customDate, setCustomDate] = useState(() => getTodayLocalDate());
  const [customTime, setCustomTime] = useState(() => getCurrentLocalTime());
  const [itemActionTarget, setItemActionTarget] = useState<MealItem | null>(null);

  const groupedByDate = useMemo(() => {
    const map = new Map<string, MealWithItems[]>();
    for (const meal of meals) {
      const arr = map.get(meal.local_date) ?? [];
      arr.push(meal);
      map.set(meal.local_date, arr);
    }
    return [...map.entries()].sort(([a], [b]) => b.localeCompare(a));
  }, [meals]);

  const mealToRecipeItems = (meal: MealWithItems): DraftRecipeItem[] =>
    meal.items.map((it) => {
      const macros = extractMacros(it);
      return {
        clientId: generateClientId(),
        food_id: it.food_id,
        source_type: 'history',
        name: it.name,
        food_type: it.food_type,
        quantity: it.quantity,
        unit: it.unit,
        is_exact: it.is_exact,
        sugar_source: normalizeSugarSource(it.sugar_source),
        ...macros,
        baseQuantity: it.quantity > 0 ? it.quantity : 1,
        baseMacros: macros,
      };
    });

  const handleSaveItemToCatalog = async (item: MealItem) => {
    const refBasis = item.unit === 'unité' ? 'per_unit' : 'per_100';
    const factor =
      refBasis === 'per_100'
        ? item.quantity > 0
          ? 100 / item.quantity
          : 1
        : item.quantity > 0
          ? 1 / item.quantity
          : 1;
    try {
      await onAddFoodToCatalog({
        name: item.name,
        food_type: item.food_type,
        categories: [],
        ref_basis: refBasis,
        sugar_source: normalizeSugarSource(item.sugar_source),
        protein: Math.round(item.protein * factor * 10) / 10,
        calories: Math.round(item.calories * factor),
        carbs: Math.round(item.carbs * factor * 10) / 10,
        sugars: Math.round(item.sugars * factor * 10) / 10,
        fat: Math.round(item.fat * factor * 10) / 10,
        saturated_fat: Math.round(item.saturated_fat * factor * 10) / 10,
        fiber: Math.round(item.fiber * factor * 10) / 10,
        salt: Math.round(item.salt * factor * 100) / 100,
      });
      onNotify(`« ${item.name} » ajouté au catalogue partagé.`, 'success');
    } catch {
      onNotify("Erreur lors de l'ajout au catalogue.", 'error');
    }
    setItemActionTarget(null);
  };

  if (meals.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-card)] px-6 py-12 text-center">
        <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#10b981]/15 text-emerald-700 dark:text-[#10b981]">
          <History className="h-6 w-6" />
        </div>
        <p className="text-sm font-semibold text-[var(--text-primary)]">
          Aucun repas enregistré
        </p>
        <p className="mt-1 max-w-xs text-xs text-[var(--text-secondary)]">
          Composez votre premier repas dans l&apos;onglet Repas &amp; Aliments
          pour démarrer votre historique.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {groupedByDate.map(([localDate, dayMeals]) => {
        const dayTotal = sumMacros(dayMeals.flatMap((m) => m.items));
        return (
          <section key={localDate} className="space-y-2.5">
            <div className="flex items-baseline justify-between gap-2 px-1">
              <h2 className="text-sm font-bold capitalize text-[var(--text-primary)]">
                {formatFrenchLongDate(localDate)}
              </h2>
              <span className="shrink-0 text-[11px] font-semibold tabular-nums text-[var(--text-secondary)]">
                {formatNumber(dayTotal.calories, 0)} kcal
              </span>
            </div>

            <div className="space-y-3">
              {dayMeals.map((meal) => {
                const mealMacros = sumMacros(meal.items);
                const mealIsExact =
                  meal.is_exact && meal.items.every((it) => it.is_exact);
                const displayTitle = deriveMealTitle(meal.items, meal.title);

                return (
                  <article
                    key={meal.id}
                    className="space-y-3 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-sm dark:shadow-none p-4"
                  >
                    {/* Header de la carte repas */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="shrink-0 text-xs font-bold tabular-nums text-emerald-700 dark:text-[#10b981]">
                            {extractLocalTime(meal.consumed_at)}
                          </span>
                          <h3 className="truncate text-sm font-semibold text-[var(--text-primary)]">
                            {displayTitle}
                          </h3>
                        </div>
                        <div className="mt-1 flex items-center gap-1.5">
                          {mealIsExact ? (
                            <span className="inline-flex items-center gap-0.5 rounded-full bg-[#10b981]/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-[#10b981]">
                              <Check className="h-2.5 w-2.5" />
                              Sûr
                            </span>
                          ) : (
                            <span className="rounded-full bg-purple-500/15 dark:bg-[#9333ea]/25 px-2 py-0.5 text-[10px] font-semibold text-purple-700 dark:text-purple-300">
                              Estimation
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Actions : Copier, Recette, Crayon, Corbeille */}
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setCopyMenuMeal(meal)}
                          title="Copier ce repas"
                          className="flex h-8 w-8 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-zinc-700 dark:text-zinc-300 hover:text-[var(--text-primary)]"
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onSaveAsRecipe(mealToRecipeItems(meal), displayTitle)
                          }
                          title="Enregistrer en recette"
                          className="flex h-8 w-8 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-emerald-700 dark:text-[#10b981] hover:bg-[#10b981]/15"
                        >
                          <BookOpen className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingMeal(meal)}
                          title="Modifier"
                          className="flex h-8 w-8 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-zinc-700 dark:text-zinc-300 hover:text-[var(--text-primary)]"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(meal)}
                          title="Supprimer"
                          className="flex h-8 w-8 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-red-600 dark:text-red-400 hover:bg-red-500/15"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    <MacroSummaryRow
                      macros={mealMacros}
                      addedSugars={sumAddedSugars(meal.items)}
                    />

                    {/* Aliments du repas */}
                    <div className="space-y-1.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                        Aliments du repas ({meal.items.length})
                      </p>
                      <div className="divide-y divide-[var(--border-subtle)]/60">
                        {meal.items.map((item) => (
                          <div
                            key={item.id}
                            className="flex items-center justify-between gap-2 py-1.5 first:pt-0 last:pb-0"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="truncate text-xs font-medium text-zinc-800 dark:text-zinc-200">
                                  {item.name}
                                </span>
                                <span className="text-[10px] text-[var(--text-muted)]">
                                  {formatNumber(item.quantity, 1)} {item.unit}
                                </span>
                                {!item.is_exact && (
                                  <span className="rounded bg-purple-500/15 dark:bg-[#9333ea]/20 px-1 py-0.2 text-[9px] text-purple-700 dark:text-purple-300">
                                    Est.
                                  </span>
                                )}
                                {item.sugars > 0 && (
                                  <SugarSourceBadge source={item.sugar_source} short />
                                )}
                              </div>
                              <MacroSummaryRow macros={extractMacros(item)} compact />
                            </div>
                            <button
                              type="button"
                              onClick={() => setItemActionTarget(item)}
                              title={`Actions pour ${item.name}`}
                              className="shrink-0 rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-zinc-200 dark:hover:bg-zinc-200 dark:bg-zinc-800 hover:text-[var(--text-primary)]"
                            >
                              <Copy className="h-3 w-3" />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>

                    {meal.note && (
                      <p className="text-[11px] italic text-[var(--text-secondary)]">
                        Note : {meal.note}
                      </p>
                    )}
                  </article>
                );
              })}
            </div>
          </section>
        );
      })}

      {/* Menu rapide Copier (4 options) */}
      {copyMenuMeal && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-3 backdrop-blur-sm sm:items-center">
          <div className="w-full max-w-sm space-y-2 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 shadow-2xl">
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-sm font-bold text-[var(--text-primary)]">Copier ce repas</h3>
              <button
                type="button"
                onClick={() => setCopyMenuMeal(null)}
                className="rounded-lg p-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <button
              type="button"
              onClick={async () => {
                const target = copyMenuMeal;
                setCopyMenuMeal(null);
                const today = getTodayLocalDate();
                const nowTime = getCurrentLocalTime();
                await onCopyMeal(
                  target,
                  today,
                  buildConsumedAtISO(today, nowTime),
                );
                onNotify('Repas copié à aujourd’hui.', 'success');
              }}
              className="w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 text-left text-xs font-semibold text-[var(--text-primary)] hover:border-[#10b981]"
            >
              Copier à aujourd&apos;hui (maintenant)
            </button>
            <button
              type="button"
              onClick={() => {
                setCustomDate(getTodayLocalDate());
                setCustomTime(getCurrentLocalTime());
                setCustomDateModalMeal(copyMenuMeal);
                setCopyMenuMeal(null);
              }}
              className="flex w-full items-center gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 text-left text-xs font-semibold text-[var(--text-primary)] hover:border-[#10b981]"
            >
              <Calendar className="h-4 w-4 text-emerald-700 dark:text-[#10b981]" />
              Copier vers une date/heure au choix
            </button>
            <button
              type="button"
              onClick={() => {
                const loaded = copyMenuMeal.items.map((it) =>
                  buildDraftMealItemFromMealItem(it),
                );
                setCopyMenuMeal(null);
                onLoadMealIntoComposer(loaded);
              }}
              className="w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 text-left text-xs font-semibold text-emerald-700 dark:text-[#10b981] hover:border-[#10b981]"
            >
              Charger dans « Repas &amp; Aliments » pour ajuster
            </button>
            <button
              type="button"
              onClick={async () => {
                const target = copyMenuMeal;
                setCopyMenuMeal(null);
                const ok = await copyJsonToClipboard(buildMealJsonExport(target));
                if (ok) {
                  onNotify('✓ JSON du repas copié', 'success');
                } else {
                  onNotify(
                    'Impossible de copier le JSON dans le presse-papiers.',
                    'error',
                  );
                }
              }}
              className="flex w-full items-center gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 text-left text-xs font-semibold text-violet-700 hover:border-violet-400 dark:text-violet-300 dark:hover:border-violet-400"
            >
              <Braces className="h-4 w-4 shrink-0 text-violet-600 dark:text-violet-400" />
              Copier en JSON (format repas)
            </button>
          </div>
        </div>
      )}

      {/* Modale choix date/heure pour copie */}
      {customDateModalMeal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm space-y-3 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5 shadow-2xl">
            <h3 className="text-sm font-bold text-[var(--text-primary)]">
              Copier vers une date/heure
            </h3>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="date"
                value={customDate}
                onChange={(e) => setCustomDate(e.target.value)}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-primary)] outline-none"
              />
              <input
                type="time"
                value={customTime}
                onChange={(e) => setCustomTime(e.target.value)}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-primary)] outline-none"
              />
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setCustomDateModalMeal(null)}
                className="flex-1 rounded-2xl border border-[var(--border-subtle)] bg-zinc-100 dark:bg-zinc-900 py-2.5 text-xs font-semibold text-zinc-700 dark:text-zinc-300"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={async () => {
                  const target = customDateModalMeal;
                  setCustomDateModalMeal(null);
                  await onCopyMeal(
                    target,
                    customDate,
                    buildConsumedAtISO(customDate, customTime),
                  );
                  onNotify(`Repas copié au ${customDate}.`, 'success');
                }}
                className="flex-1 rounded-2xl bg-[#10b981] py-2.5 text-xs font-bold text-black"
              >
                Copier
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Action rapide sur un aliment individuel */}
      {itemActionTarget && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-3 backdrop-blur-sm sm:items-center">
          <div className="w-full max-w-sm space-y-2 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 shadow-2xl">
            <div className="mb-1 flex items-center justify-between gap-2">
              <h3 className="truncate text-sm font-bold text-[var(--text-primary)]">
                {itemActionTarget.name}
              </h3>
              <button
                type="button"
                onClick={() => setItemActionTarget(null)}
                className="rounded-lg p-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <button
              type="button"
              onClick={() => {
                onLoadMealIntoComposer([
                  buildDraftMealItemFromMealItem(itemActionTarget),
                ]);
                setItemActionTarget(null);
              }}
              className="w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 text-left text-xs font-semibold text-[var(--text-primary)] hover:border-[#10b981]"
            >
              Ajouter au repas en cours
            </button>
            <button
              type="button"
              onClick={() => {
                onCopyItemToManual(
                  normalizePastItemToManualDraft(itemActionTarget),
                );
                setItemActionTarget(null);
              }}
              className="w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 text-left text-xs font-semibold text-sky-700 dark:text-[#38bdf8] hover:border-[#38bdf8]"
            >
              Copier en libre (Manuel)
            </button>
            <button
              type="button"
              onClick={() => handleSaveItemToCatalog(itemActionTarget)}
              className="w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 text-left text-xs font-semibold text-[var(--text-primary)] hover:border-[#10b981]"
            >
              Ajouter au catalogue partagé
            </button>
            <button
              type="button"
              onClick={() => {
                const it = itemActionTarget;
                const macros = extractMacros(it);
                setItemActionTarget(null);
                onSaveAsRecipe(
                  [
                    {
                      clientId: generateClientId(),
                      food_id: it.food_id,
                      source_type: 'history',
                      name: it.name,
                      food_type: it.food_type,
                      quantity: it.quantity,
                      unit: it.unit,
                      is_exact: it.is_exact,
                      sugar_source: normalizeSugarSource(it.sugar_source),
                      ...macros,
                      baseQuantity: it.quantity > 0 ? it.quantity : 1,
                      baseMacros: macros,
                    },
                  ],
                  it.name,
                );
              }}
              className="w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 text-left text-xs font-semibold text-emerald-700 dark:text-[#10b981] hover:border-[#10b981]"
            >
              Envoyer dans une nouvelle recette
            </button>
            <button
              type="button"
              onClick={async () => {
                const target = itemActionTarget;
                setItemActionTarget(null);
                const ok = await copyJsonToClipboard(buildFoodJsonExport(target));
                if (ok) {
                  onNotify("✓ JSON de l'aliment copié", 'success');
                } else {
                  onNotify(
                    'Impossible de copier le JSON dans le presse-papiers.',
                    'error',
                  );
                }
              }}
              className="flex w-full items-center gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 text-left text-xs font-semibold text-indigo-700 hover:border-indigo-400 dark:text-indigo-300 dark:hover:border-indigo-400"
            >
              <Braces className="h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
              Copier en JSON (format aliment)
            </button>
          </div>
        </div>
      )}

      <EditMealModal
        meal={editingMeal}
        profileId={profileId}
        foods={foods}
        recipes={recipes}
        onClose={() => setEditingMeal(null)}
        onSave={onUpdateMeal}
        onDelete={onDeleteMeal}
        onNotify={onNotify}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Supprimer ce repas ?"
        description="Cette action supprimera définitivement ce repas et tous ses aliments de l'historique."
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          const target = deleteTarget;
          setDeleteTarget(null);
          await onDeleteMeal(target.id);
          onNotify('Repas supprimé.', 'success');
        }}
      />
    </div>
  );
}
