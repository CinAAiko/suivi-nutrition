'use client';

import { useEffect, useMemo, useState } from 'react';
import { Check, Pencil, Plus, Search, Sparkles, Trash2 } from 'lucide-react';
import type {
  DraftMealItem,
  Food,
  FoodType,
  ItemUnit,
  MacroKey,
  MealWithItems,
  PastMealItemRow,
  RecipeWithItems,
  RefBasis,
  SugarSource,
} from '@/types';
import { FOOD_CATEGORIES, ITEM_UNITS } from '@/lib/constants';
import {
  buildConsumedAtISO,
  extractLocalTime,
  formatFrenchShortDate,
} from '@/lib/dates';
import {
  applyManualMacroEdit,
  areUnitsCompatibleForProRata,
  buildAnchorFromQuantityAndMacros,
  buildDraftMealItemFromFood,
  buildDraftMealItemFromMealItem,
  buildMealItemsFromRecipe,
  calculateProRataMacros,
  computeRecipeStats,
  extractMacros,
  formatFoodDefaultBadge,
  formatNumber,
  generateClientId,
  getDefaultQuantityForFood,
  normalizePastItemToManualDraft,
  normalizeSugarSource,
  parseDecimalInput,
  resolveItemMacroAnchor,
  sumAddedSugars,
  sumMacros,
  updateDraftItemQuantity,
} from '@/lib/nutrition';
import type { ParsedAiFoodData } from '@/lib/aiJson';
import { searchPastMealItems, type MealInput, type MealItemInput } from '@/lib/dataStore';
import {
  getSearchRelevanceScore,
  matchesAllTokens,
  normalizeSearchText,
} from '@/lib/nutritionSearch';
import {
  EMPTY_MACRO_STRINGS,
  MacroInputsGrid,
  type MacroInputStrings,
} from '@/components/MacroInputsGrid';
import { MacroSummaryRow } from '@/components/MacroSummaryRow';
import {
  nextSugarSource,
  SugarSourceBadge,
  SugarSourceSelector,
} from '@/components/SugarSourceSelector';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { EditItemMacrosModal } from './EditItemMacrosModal';

type AddMode = 'catalog' | 'free' | 'history';

interface EditMealModalProps {
  meal: MealWithItems | null;
  profileId: string;
  foods: Food[];
  recipes: RecipeWithItems[];
  onClose: () => void;
  onSave: (
    mealId: string,
    meal: MealInput,
    items: MealItemInput[],
  ) => Promise<void>;
  onDelete: (mealId: string) => Promise<void>;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

export function EditMealModal({
  meal,
  profileId,
  foods,
  recipes,
  onClose,
  onSave,
  onDelete,
  onNotify,
}: EditMealModalProps) {
  const [localDate, setLocalDate] = useState('');
  const [timeHHmm, setTimeHHmm] = useState('12:00');
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [isExact, setIsExact] = useState(true);
  const [items, setItems] = useState<DraftMealItem[]>([]);
  const [saving, setSaving] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  // Add extra item panel (cyan accent)
  const [addMode, setAddMode] = useState<AddMode>('catalog');
  const [search, setSearch] = useState('');
  const [filterCat, setFilterCat] = useState('Tous');
  const [selectedFoodId, setSelectedFoodId] = useState<string | null>(null);
  const [selectedRecipeId, setSelectedRecipeId] = useState<string | null>(null);
  const [extraQty, setExtraQty] = useState('100');
  const [extraUnit, setExtraUnit] = useState<ItemUnit>('g');
  const [extraApprox, setExtraApprox] = useState(false);

  // Free entry inside modal
  const [freeName, setFreeName] = useState('');
  const [freeFoodType, setFreeFoodType] = useState<FoodType>('solid');
  const [freeRefBasis, setFreeRefBasis] = useState<RefBasis>('per_100');
  const [freeSugarSource, setFreeSugarSource] = useState<SugarSource>('added');
  const [freeMacros, setFreeMacros] = useState<MacroInputStrings>({
    ...EMPTY_MACRO_STRINGS,
  });

  // History inside modal
  const [pastItems, setPastItems] = useState<PastMealItemRow[]>([]);
  const [editingItem, setEditingItem] = useState<DraftMealItem | null>(null);
  const [qtyInputs, setQtyInputs] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!meal) return;
    setLocalDate(meal.local_date);
    setTimeHHmm(extractLocalTime(meal.consumed_at));
    setTitle(meal.title ?? '');
    setNote(meal.note ?? '');
    setIsExact(meal.is_exact);
    setItems(meal.items.map((it) => buildDraftMealItemFromMealItem(it)));
    setQtyInputs({});
    setConfirmDeleteOpen(false);
  }, [meal]);

  useEffect(() => {
    if (!meal || addMode !== 'history') return;
    let active = true;
    searchPastMealItems(profileId, '', 100)
      .then((rows) => {
        if (active) setPastItems(rows);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [meal, addMode, profileId]);

  const totalMacros = useMemo(() => sumMacros(items), [items]);
  const totalAddedSugars = useMemo(() => sumAddedSugars(items), [items]);

  const filteredFoods = useMemo(() => {
    if (filterCat === 'Recettes') return [];
    const matched = foods.filter(
      (f) =>
        (filterCat === 'Tous' || f.categories.includes(filterCat)) &&
        matchesAllTokens(f.name, search),
    );
    if (!normalizeSearchText(search)) return matched;
    return [...matched].sort((a, b) => {
      const diff =
        getSearchRelevanceScore(b.name, search) -
        getSearchRelevanceScore(a.name, search);
      if (diff !== 0) return diff;
      return a.name.localeCompare(b.name, 'fr');
    });
  }, [foods, search, filterCat]);

  const filteredRecipes = useMemo(() => {
    const matched = recipes.filter(
      (r) =>
        (filterCat === 'Tous' ||
          filterCat === 'Recettes' ||
          r.categories.includes(filterCat)) &&
        matchesAllTokens(r.name, search),
    );
    if (!normalizeSearchText(search)) return matched;
    return [...matched].sort((a, b) => {
      const diff =
        getSearchRelevanceScore(b.name, search) -
        getSearchRelevanceScore(a.name, search);
      if (diff !== 0) return diff;
      return a.name.localeCompare(b.name, 'fr');
    });
  }, [recipes, search, filterCat]);

  const filteredPastItems = useMemo(
    () =>
      pastItems
        .filter((row) => matchesAllTokens(row.name, search))
        .slice(0, 50),
    [pastItems, search],
  );

  if (!meal) return null;

  const handleQtyChange = (clientId: string, raw: string) => {
    setQtyInputs((prev) => ({ ...prev, [clientId]: raw }));
    const qty = parseDecimalInput(raw);
    setItems((prev) =>
      prev.map((it) =>
        it.clientId === clientId ? updateDraftItemQuantity(it, qty) : it,
      ),
    );
  };

  const handleQtyBlur = (clientId: string) => {
    setQtyInputs((prev) => {
      if (!(clientId in prev)) return prev;
      const next = { ...prev };
      delete next[clientId];
      return next;
    });
  };

  const handleUnitChange = (clientId: string, unit: ItemUnit) => {
    setItems((prev) =>
      prev.map((it) => {
        if (it.clientId !== clientId) return it;
        if (areUnitsCompatibleForProRata(it.unit, unit)) {
          return { ...it, unit };
        }
        const reanchored = buildAnchorFromQuantityAndMacros(
          it.quantity,
          unit,
          extractMacros(it),
        );
        return {
          ...it,
          unit,
          baseQuantity: reanchored.anchorQuantity,
          baseMacros: reanchored.anchorMacros,
        };
      }),
    );
  };

  const handleToggleItemExact = (clientId: string) => {
    setItems((prev) =>
      prev.map((it) =>
        it.clientId === clientId ? { ...it, is_exact: !it.is_exact } : it,
      ),
    );
  };

  const handleRemoveItem = (clientId: string) => {
    setItems((prev) => prev.filter((it) => it.clientId !== clientId));
    handleQtyBlur(clientId);
  };

  const handleAddExtra = () => {
    const qty = parseDecimalInput(extraQty);
    if (qty <= 0) {
      onNotify('Veuillez saisir une quantité > 0.', 'error');
      return;
    }

    if (addMode === 'catalog') {
      const food = foods.find((f) => f.id === selectedFoodId);
      if (food) {
        setItems((prev) => [
          ...prev,
          buildDraftMealItemFromFood(food, qty, !extraApprox),
        ]);
        onNotify(`${food.name} ajouté.`, 'success');
        return;
      }
      const recipe = recipes.find((r) => r.id === selectedRecipeId);
      if (recipe) {
        const unitToUse: 'portion' | 'g' | 'ml' =
          extraUnit === 'g' || extraUnit === 'ml' ? extraUnit : 'portion';
        const added = buildMealItemsFromRecipe(recipe, qty, unitToUse, false);
        setItems((prev) => [
          ...prev,
          ...added.map((a) => ({ ...a, is_exact: !extraApprox && a.is_exact })),
        ]);
        onNotify(`${recipe.name} ajouté.`, 'success');
        return;
      }
      onNotify('Sélectionnez un aliment ou une recette.', 'error');
      return;
    }

    if (addMode === 'free') {
      if (!freeName.trim()) {
        onNotify('Veuillez saisir un nom.', 'error');
        return;
      }
      const refMacros = {
        protein: parseDecimalInput(freeMacros.protein),
        calories: parseDecimalInput(freeMacros.calories),
        carbs: parseDecimalInput(freeMacros.carbs),
        sugars: parseDecimalInput(freeMacros.sugars),
        fat: parseDecimalInput(freeMacros.fat),
        saturated_fat: parseDecimalInput(freeMacros.saturated_fat),
        fiber: parseDecimalInput(freeMacros.fiber),
        salt: parseDecimalInput(freeMacros.salt),
      };
      const calculated = calculateProRataMacros(refMacros, freeRefBasis, qty);
      setItems((prev) => [
        ...prev,
        {
          clientId: generateClientId(),
          food_id: null,
          recipe_id: null,
          name: freeName.trim(),
          food_type: freeFoodType,
          quantity: qty,
          unit: extraUnit,
          is_exact: !extraApprox,
          sugar_source: freeSugarSource,
          ...calculated,
          baseQuantity: freeRefBasis === 'per_100' ? 100 : 1,
          baseMacros: refMacros,
        },
      ]);
      setFreeName('');
      setFreeSugarSource('added');
      setFreeMacros({ ...EMPTY_MACRO_STRINGS });
      onNotify('Aliment ajouté au repas.', 'success');
    }
  };

  const handleAddHistoryItem = (row: PastMealItemRow) => {
    const macros = extractMacros(row);
    const anchor = resolveItemMacroAnchor({
      quantity: row.quantity,
      unit: row.unit,
      ...macros,
    });
    setItems((prev) => [
      ...prev,
      {
        clientId: generateClientId(),
        food_id: row.food_id,
        recipe_id: row.recipe_id,
        name: row.name,
        food_type: row.food_type,
        quantity: row.quantity,
        unit: row.unit,
        is_exact: !extraApprox && row.is_exact,
        sugar_source: normalizeSugarSource(row.sugar_source),
        ...macros,
        baseQuantity: anchor.anchorQuantity,
        baseMacros: anchor.anchorMacros,
      },
    ]);
    onNotify(`${row.name} ajouté.`, 'success');
  };

  const handleAiParsed = (data: ParsedAiFoodData) => {
    if (data.name) setFreeName(data.name);
    setFreeFoodType(data.food_type);
    setFreeRefBasis(data.ref_basis);
    setFreeSugarSource(normalizeSugarSource(data.sugar_source));
    setExtraUnit(
      data.ref_basis === 'per_unit'
        ? 'unité'
        : data.food_type === 'drink'
          ? 'ml'
          : 'g',
    );
    setFreeMacros({
      protein: String(data.protein),
      calories: String(data.calories),
      carbs: String(data.carbs),
      sugars: String(data.sugars),
      fat: String(data.fat),
      saturated_fat: String(data.saturated_fat),
      fiber: String(data.fiber),
      salt: String(data.salt),
    });
  };

  const handleSave = async () => {
    if (items.length === 0) {
      onNotify('Un repas doit contenir au moins un aliment.', 'error');
      return;
    }
    setSaving(true);
    try {
      await onSave(
        meal.id,
        {
          title: title.trim() || null,
          consumed_at: buildConsumedAtISO(localDate, timeHHmm),
          local_date: localDate,
          is_exact: isExact,
          note: note.trim() || null,
        },
        items.map((it) => ({
          food_id: it.food_id,
          recipe_id: it.recipe_id,
          name: it.name,
          food_type: it.food_type,
          quantity: it.quantity,
          unit: it.unit,
          is_exact: it.is_exact,
          sugar_source: normalizeSugarSource(it.sugar_source),
          ...extractMacros(it),
        })),
      );
      onNotify('Repas modifié.', 'success');
      onClose();
    } catch {
      onNotify('Erreur lors de la sauvegarde.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[var(--bg-app)]">
      {/* Header */}
      <header className="flex items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-card)] px-4 py-3 safe-pt">
        <button
          type="button"
          onClick={onClose}
          className="text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
        >
          Annuler
        </button>
        <h2 className="text-sm font-bold text-[var(--text-primary)]">Modifier le Repas</h2>
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="text-xs font-bold text-emerald-700 dark:text-[#10b981] disabled:opacity-50"
        >
          {saving ? '...' : 'Enregistrer'}
        </button>
      </header>

      <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4 pb-10">
        {/* Date, heure, titre & exactitude */}
        <section className="space-y-3 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-sm dark:shadow-none p-4">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Date
              </label>
              <input
                type="date"
                value={localDate}
                onChange={(e) => setLocalDate(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-primary)] outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Heure
              </label>
              <input
                type="time"
                value={timeHHmm}
                onChange={(e) => setTimeHHmm(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-primary)] outline-none"
              />
            </div>
          </div>

          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Titre du repas"
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-primary)] placeholder-zinc-400 dark:placeholder-zinc-500 outline-none focus:border-[#10b981]"
          />

          <label className="flex cursor-pointer items-center justify-between text-xs text-zinc-800 dark:text-zinc-200">
            <span>Repas exact / certain</span>
            <input
              type="checkbox"
              checked={isExact}
              onChange={(e) => setIsExact(e.target.checked)}
              className="h-4 w-4 accent-[#10b981]"
            />
          </label>
        </section>

        {/* Synthèse recalculée en temps réel */}
        <section className="rounded-3xl border border-[#10b981]/60 bg-[var(--bg-card)] p-4">
          <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-[#10b981]">
            Synthèse du repas (recalculée en temps réel)
          </p>
          <MacroSummaryRow
            macros={totalMacros}
            showAll
            addedSugars={totalAddedSugars}
          />
        </section>

        {/* Composition du repas */}
        <section className="space-y-2.5 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-sm dark:shadow-none p-4">
          <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
            Composition du repas ({items.length})
          </p>
          {items.map((item) => (
            <div
              key={item.clientId}
              className="space-y-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                  <span className="text-xs font-semibold text-[var(--text-primary)]">
                    {item.name}
                  </span>
                  {item.sugars > 0 && (
                    <SugarSourceBadge
                      source={item.sugar_source}
                      short
                      onClick={() =>
                        setItems((prev) =>
                          prev.map((d) =>
                            d.clientId === item.clientId
                              ? { ...d, sugar_source: nextSugarSource(d.sugar_source) }
                              : d,
                          ),
                        )
                      }
                    />
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleToggleItemExact(item.clientId)}
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      item.is_exact
                        ? 'bg-[#10b981]/15 text-emerald-700 dark:text-[#10b981]'
                        : 'bg-purple-500/15 dark:bg-[#9333ea]/25 text-purple-700 dark:text-purple-300'
                    }`}
                  >
                    {item.is_exact ? 'Sûr' : 'Approx.'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingItem(item)}
                    aria-label={`Éditer macros de ${item.name}`}
                    title="Éditer macros"
                    className="rounded-lg p-1 text-[var(--text-secondary)] hover:bg-zinc-200 dark:hover:bg-zinc-200 dark:bg-zinc-800 hover:text-emerald-700 dark:text-[#10b981]"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemoveItem(item.clientId)}
                    aria-label="Supprimer l'aliment"
                    className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-red-500/15 hover:text-red-600 dark:text-red-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    inputMode="decimal"
                    value={qtyInputs[item.clientId] ?? String(item.quantity)}
                    onChange={(e) =>
                      handleQtyChange(item.clientId, e.target.value)
                    }
                    onBlur={() => handleQtyBlur(item.clientId)}
                    className="w-20 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1 text-right text-[16px] font-semibold tabular-nums text-[var(--text-primary)] outline-none focus:border-[#10b981]"
                  />
                  <select
                    value={item.unit}
                    onChange={(e) =>
                      handleUnitChange(item.clientId, e.target.value as ItemUnit)
                    }
                    className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2 py-1 text-[16px] text-[var(--text-primary)] outline-none"
                  >
                    {ITEM_UNITS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>
                <MacroSummaryRow macros={extractMacros(item)} compact />
              </div>
            </div>
          ))}
        </section>

        {/* Ajouter un aliment supplémentaire (accent cyan) */}
        <section className="space-y-3 rounded-3xl border border-[#22d3ee]/40 bg-sky-50 dark:bg-[#082f49]/20 p-4">
          <p className="text-[10px] font-bold uppercase tracking-wider text-cyan-700 dark:text-[#22d3ee]">
            Ajouter un aliment supplémentaire au repas
          </p>

          <div className="grid grid-cols-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1">
            {(
              [
                { id: 'catalog', label: 'Catalogue' },
                { id: 'free', label: 'Entrée Libre' },
                { id: 'history', label: 'Historique' },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setAddMode(m.id)}
                className={`rounded-lg py-1.5 text-[11px] font-semibold transition ${
                  addMode === m.id
                    ? 'bg-[#22d3ee] text-black'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          {addMode !== 'free' && (
            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Rechercher..."
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-2 pl-8 pr-3 text-xs text-[var(--text-primary)] placeholder-zinc-400 dark:placeholder-zinc-500 outline-none focus:border-[#22d3ee]"
              />
            </div>
          )}

          {addMode === 'catalog' && (
            <>
              <div className="flex gap-1.5 overflow-x-auto pb-1 no-scrollbar">
                {['Tous', 'Recettes', ...FOOD_CATEGORIES].map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setFilterCat(cat)}
                    className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[10px] font-medium ${
                      filterCat === cat
                        ? 'border-[#22d3ee] bg-[#22d3ee]/20 text-cyan-700 dark:text-[#22d3ee]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
              <div className="max-h-40 space-y-1 overflow-y-auto">
                {filteredRecipes.map((r) => {
                  const stats = computeRecipeStats(r);
                  const selected = selectedRecipeId === r.id;
                  return (
                    <button
                      key={`er-${r.id}`}
                      type="button"
                      onClick={() => {
                        setSelectedFoodId(null);
                        setSelectedRecipeId(r.id);
                        setExtraQty('1');
                        setExtraUnit('portion');
                      }}
                      className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left text-xs ${
                        selected
                          ? 'border-[#22d3ee] bg-[#22d3ee]/15 text-[var(--text-primary)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-zinc-800 dark:text-zinc-200'
                      }`}
                    >
                      <span className="truncate font-medium">
                        {r.name} (Recette)
                      </span>
                      <span className="shrink-0 text-[10px] text-[var(--text-secondary)]">
                        {formatNumber(stats.perServingMacros.calories, 0)} kcal
                      </span>
                    </button>
                  );
                })}
                {filteredFoods.map((f) => {
                  const selected = selectedFoodId === f.id;
                  const defaultBadge = formatFoodDefaultBadge(f);
                  return (
                    <button
                      key={`ef-${f.id}`}
                      type="button"
                      onClick={() => {
                        setSelectedRecipeId(null);
                        setSelectedFoodId(f.id);
                        setExtraQty(String(getDefaultQuantityForFood(f)));
                        setExtraUnit(
                          f.ref_basis === 'per_unit'
                            ? 'unité'
                            : f.food_type === 'drink'
                              ? 'ml'
                              : 'g',
                        );
                      }}
                      className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs ${
                        selected
                          ? 'border-[#22d3ee] bg-[#22d3ee]/15 text-[var(--text-primary)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-zinc-800 dark:text-zinc-200'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span className="truncate font-medium">{f.name}</span>
                        {defaultBadge && (
                          <span className="shrink-0 text-[10px] font-medium tabular-nums text-[var(--text-secondary)]">
                            {defaultBadge}
                          </span>
                        )}
                      </div>
                      <span className="shrink-0 text-[10px] text-[var(--text-secondary)]">
                        {formatNumber(f.calories, 0)} kcal
                      </span>
                    </button>
                  );
                })}
                {filteredFoods.length === 0 && filteredRecipes.length === 0 && (
                  <p className="py-3 text-center text-[11px] text-[var(--text-muted)]">
                    Aucun aliment ou recette dans le catalogue.
                  </p>
                )}
              </div>
            </>
          )}

          {addMode === 'free' && (
            <div className="space-y-2.5">
              <input
                type="text"
                value={freeName}
                onChange={(e) => setFreeName(e.target.value)}
                placeholder="Nom de l'aliment"
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-primary)] placeholder-zinc-400 dark:placeholder-zinc-500 outline-none focus:border-[#22d3ee]"
              />
              <MacroInputsGrid
                values={freeMacros}
                onChange={(k: MacroKey, v: string) =>
                  setFreeMacros((prev) => ({ ...prev, [k]: v }))
                }
                onAiParsed={handleAiParsed}
                onNotify={onNotify}
                refLabel={
                  freeRefBasis === 'per_100' ? 'pour 100g/ml' : 'par 1 unité'
                }
              />
              <SugarSourceSelector
                value={freeSugarSource}
                onChange={setFreeSugarSource}
                compact
              />
            </div>
          )}

          {addMode === 'history' && (
            <div className="max-h-44 space-y-1.5 overflow-y-auto">
              {filteredPastItems.map((row) => (
                <div
                  key={row.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2"
                >
                  <div className="min-w-0">
                    <div className="truncate text-xs font-medium text-[var(--text-primary)]">
                      {row.name}
                    </div>
                    <div className="text-[10px] text-[var(--text-muted)]">
                      {formatNumber(row.quantity, 1)} {row.unit} ·{' '}
                      {formatFrenchShortDate(row.local_date)}
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-col gap-1">
                    <button
                      type="button"
                      onClick={() => handleAddHistoryItem(row)}
                      className="rounded-lg bg-[#22d3ee]/20 px-2.5 py-1 text-[11px] font-semibold text-cyan-700 dark:text-[#22d3ee]"
                    >
                      + Ajouter
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const draft = normalizePastItemToManualDraft(row);
                        setFreeName(draft.name);
                        setFreeFoodType(draft.food_type);
                        setFreeRefBasis(draft.ref_basis);
                        setFreeSugarSource(normalizeSugarSource(draft.sugar_source));
                        setExtraQty(String(draft.quantity));
                        setExtraUnit(draft.unit);
                        setExtraApprox(!draft.is_exact);
                        setFreeMacros({
                          protein: String(draft.macros.protein),
                          calories: String(draft.macros.calories),
                          carbs: String(draft.macros.carbs),
                          sugars: String(draft.macros.sugars),
                          fat: String(draft.macros.fat),
                          saturated_fat: String(draft.macros.saturated_fat),
                          fiber: String(draft.macros.fiber),
                          salt: String(draft.macros.salt),
                        });
                        setAddMode('free');
                        onNotify(
                          'Entrée copiée dans Entrée Libre.',
                          'success',
                        );
                      }}
                      className="rounded-lg border border-[var(--border-subtle)] bg-zinc-100 dark:bg-zinc-900 px-2 py-0.5 text-[10px] font-medium text-sky-700 dark:text-[#38bdf8]"
                    >
                      Copier en libre
                    </button>
                  </div>
                </div>
              ))}
              {filteredPastItems.length === 0 && (
                <p className="py-3 text-center text-[11px] text-[var(--text-muted)]">
                  Aucune entrée passée.
                </p>
              )}
            </div>
          )}

          {addMode !== 'history' && (
            <div className="space-y-2.5 pt-1">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  inputMode="decimal"
                  value={extraQty}
                  onChange={(e) => setExtraQty(e.target.value)}
                  className="w-20 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-right text-xs font-semibold tabular-nums text-[var(--text-primary)] outline-none"
                />
                <select
                  value={extraUnit}
                  onChange={(e) => setExtraUnit(e.target.value as ItemUnit)}
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1.5 text-xs text-[var(--text-primary)] outline-none"
                >
                  {ITEM_UNITS.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => setExtraApprox((v) => !v)}
                  className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-semibold ${
                    extraApprox
                      ? 'border-[#9333ea] bg-purple-500/15 dark:bg-[#9333ea]/25 text-purple-700 dark:text-purple-300'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                  }`}
                >
                  {extraApprox ? (
                    <>
                      <Sparkles className="h-3 w-3" /> Approx.
                    </>
                  ) : (
                    <>
                      <Check className="h-3 w-3" /> Sûr
                    </>
                  )}
                </button>
              </div>
              <button
                type="button"
                onClick={handleAddExtra}
                className="flex w-full items-center justify-center gap-1.5 rounded-2xl bg-[#22d3ee] py-2.5 text-xs font-bold text-black"
              >
                <Plus className="h-4 w-4" />
                Ajouter au repas
              </button>
            </div>
          )}
        </section>

        {/* Bouton rouge tout en bas */}
        <button
          type="button"
          onClick={() => setConfirmDeleteOpen(true)}
          className="flex w-full items-center justify-center gap-2 rounded-2xl border border-red-500/40 bg-red-500/10 py-3 text-xs font-bold text-red-600 dark:text-red-400 transition hover:bg-red-500/20"
        >
          <Trash2 className="h-4 w-4" />
          Supprimer tout ce repas de l&apos;historique
        </button>
      </div>

      <EditItemMacrosModal
        open={Boolean(editingItem)}
        item={editingItem}
        availableUnits={ITEM_UNITS}
        onClose={() => setEditingItem(null)}
        onSave={(edited) => {
          if (!editingItem) return;
          const targetId = editingItem.clientId;
          setItems((prev) =>
            prev.map((it) =>
              it.clientId === targetId
                ? applyManualMacroEdit(it, {
                    ...edited,
                    unit: edited.unit as ItemUnit,
                  })
                : it,
            ),
          );
          handleQtyBlur(targetId);
          onNotify('Macros mises à jour pour ce repas.', 'success');
        }}
        onNotify={onNotify}
      />

      <ConfirmDialog
        open={confirmDeleteOpen}
        title="Supprimer ce repas ?"
        description="Cette action supprimera définitivement ce repas et ses aliments de l'historique."
        confirmLabel="Supprimer"
        onCancel={() => setConfirmDeleteOpen(false)}
        onConfirm={async () => {
          setConfirmDeleteOpen(false);
          await onDelete(meal.id);
          onNotify('Repas supprimé.', 'success');
          onClose();
        }}
      />
    </div>
  );
}
