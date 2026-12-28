'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Check,
  Copy,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Utensils,
} from 'lucide-react';
import type {
  DraftRecipeItem,
  Food,
  FoodType,
  MacroKey,
  MealWithItems,
  PastMealItemRow,
  RecipeWithItems,
  RefBasis,
  SugarSource,
} from '@/types';
import { FOOD_CATEGORIES } from '@/lib/constants';
import { formatFrenchShortDate } from '@/lib/dates';
import {
  applyManualMacroEdit,
  calculateProRataMacros,
  computeRecipeStats,
  deriveMealTitle,
  extractMacros,
  formatFoodDefaultBadge,
  formatNumber,
  generateClientId,
  getDefaultQuantityForFood,
  normalizePastItemToManualDraft,
  normalizeSugarSource,
  parseDecimalInput,
  resolveItemMacroAnchor,
  roundMacro,
  scaleMacros,
  sumAddedSugars,
  sumMacros,
  updateDraftItemQuantity,
} from '@/lib/nutrition';
import type { ParsedAiFoodData } from '@/lib/aiJson';
import {
  searchPastMealItems,
  type RecipeInput,
  type RecipeItemInput,
} from '@/lib/dataStore';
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

type IngredientSource = 'catalog' | 'history' | 'manual';

export interface RecipePrefillDraft {
  name?: string;
  items: DraftRecipeItem[];
}

interface RecipesTabProps {
  profileId: string;
  foods: Food[];
  recipes: RecipeWithItems[];
  meals: MealWithItems[];
  prefill: RecipePrefillDraft | null;
  onClearPrefill: () => void;
  onCreateRecipe: (recipe: RecipeInput, items: RecipeItemInput[]) => Promise<void>;
  onUpdateRecipe: (
    recipeId: string,
    recipe: RecipeInput,
    items: RecipeItemInput[],
  ) => Promise<void>;
  onDuplicateRecipe: (recipe: RecipeWithItems) => Promise<void>;
  onDeleteRecipe: (recipeId: string) => Promise<void>;
  onUseRecipeInMeal: (recipeId: string) => void;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

export function RecipesTab({
  profileId,
  foods,
  recipes,
  meals,
  prefill,
  onClearPrefill,
  onCreateRecipe,
  onUpdateRecipe,
  onDuplicateRecipe,
  onDeleteRecipe,
  onUseRecipeInMeal,
  onNotify,
}: RecipesTabProps) {
  const [search, setSearch] = useState('');
  const [filterCat, setFilterCat] = useState('Tous');
  const [deleteTarget, setDeleteTarget] = useState<RecipeWithItems | null>(null);

  // Editor state
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingRecipeId, setEditingRecipeId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [categories, setCategories] = useState<string[]>([]);
  const [servings, setServings] = useState('1');
  const [totalWeight, setTotalWeight] = useState('');
  const [isLiquid, setIsLiquid] = useState(false);
  const [note, setNote] = useState('');
  const [items, setItems] = useState<DraftRecipeItem[]>([]);
  const [saving, setSaving] = useState(false);

  // Ingredient adder state
  const [ingSource, setIngSource] = useState<IngredientSource>('catalog');
  const [ingSearch, setIngSearch] = useState('');
  const [selectedFoodId, setSelectedFoodId] = useState<string | null>(null);
  const [catalogQty, setCatalogQty] = useState('100');
  const [historySubMode, setHistorySubMode] = useState<'items' | 'meals'>('items');
  const [pastItems, setPastItems] = useState<PastMealItemRow[]>([]);

  // Manual ingredient state
  const [manualName, setManualName] = useState('');
  const [manualFoodType, setManualFoodType] = useState<FoodType>('solid');
  const [manualQty, setManualQty] = useState('100');
  const [manualUnit, setManualUnit] = useState<'g' | 'ml' | 'unité'>('g');
  const [manualRefBasis, setManualRefBasis] = useState<RefBasis>('per_100');
  const [manualSugarSource, setManualSugarSource] = useState<SugarSource>('added');
  const [manualExact, setManualExact] = useState(true);
  const [manualMacros, setManualMacros] = useState<MacroInputStrings>({
    ...EMPTY_MACRO_STRINGS,
  });
  const [editingIngredient, setEditingIngredient] =
    useState<DraftRecipeItem | null>(null);
  const [qtyInputs, setQtyInputs] = useState<Record<string, string>>({});

  // Handle prefill from MealComposer or MealHistory
  useEffect(() => {
    if (!prefill) return;
    setEditingRecipeId(null);
    setName(prefill.name ?? '');
    setCategories(['Repas']);
    setServings('1');
    setTotalWeight('');
    setIsLiquid(false);
    setNote('');
    setItems(
      prefill.items.map((it) => {
        const anchor = resolveItemMacroAnchor(it);
        return {
          ...it,
          baseQuantity: anchor.anchorQuantity,
          baseMacros: anchor.anchorMacros,
        };
      }),
    );
    setQtyInputs({});
    setEditorOpen(true);
    onClearPrefill();
  }, [prefill, onClearPrefill]);

  // Fetch past meal items when History source active in editor
  useEffect(() => {
    if (!editorOpen || ingSource !== 'history' || historySubMode !== 'items') return;
    let active = true;
    searchPastMealItems(profileId, '', 100)
      .then((rows) => {
        if (active) setPastItems(rows);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [editorOpen, ingSource, historySubMode, profileId]);

  const openNewEditor = () => {
    setEditingRecipeId(null);
    setName('');
    setCategories([]);
    setServings('1');
    setTotalWeight('');
    setIsLiquid(false);
    setNote('');
    setItems([]);
    setQtyInputs({});
    setIngSource('catalog');
    setEditorOpen(true);
  };

  const openEditEditor = (recipe: RecipeWithItems) => {
    setEditingRecipeId(recipe.id);
    setName(recipe.name);
    setCategories([...recipe.categories]);
    setServings(String(recipe.servings));
    setTotalWeight(recipe.total_weight_g ? String(recipe.total_weight_g) : '');
    setIsLiquid(recipe.is_liquid);
    setNote(recipe.note ?? '');
    setItems(
      recipe.items.map((it) => {
        const macros = extractMacros(it);
        const anchor = resolveItemMacroAnchor({
          quantity: it.quantity,
          unit: it.unit,
          ...macros,
        });
        return {
          clientId: generateClientId(),
          food_id: it.food_id,
          source_type: it.source_type,
          name: it.name,
          food_type: it.food_type,
          quantity: it.quantity,
          unit: it.unit,
          is_exact: it.is_exact,
          sugar_source: normalizeSugarSource(it.sugar_source),
          ...macros,
          baseQuantity: anchor.anchorQuantity,
          baseMacros: anchor.anchorMacros,
        };
      }),
    );
    setQtyInputs({});
    setEditorOpen(true);
  };

  const filteredRecipes = useMemo(() => {
    return recipes.filter(
      (r) =>
        (filterCat === 'Tous' || r.categories.includes(filterCat)) &&
        matchesAllTokens(
          [r.name, r.note ?? '', ...r.items.map((it) => it.name)].join(' '),
          search,
        ),
    );
  }, [recipes, search, filterCat]);

  const filteredCatalogFoods = useMemo(() => {
    const matched = foods.filter((f) => matchesAllTokens(f.name, ingSearch));
    if (!normalizeSearchText(ingSearch)) return matched;
    return [...matched].sort((a, b) => {
      const diff =
        getSearchRelevanceScore(b.name, ingSearch) -
        getSearchRelevanceScore(a.name, ingSearch);
      if (diff !== 0) return diff;
      return a.name.localeCompare(b.name, 'fr');
    });
  }, [foods, ingSearch]);

  const filteredPastItems = useMemo(
    () =>
      pastItems
        .filter((row) => matchesAllTokens(row.name, ingSearch))
        .slice(0, 50),
    [pastItems, ingSearch],
  );

  const filteredMealsForImport = useMemo(() => {
    return meals
      .filter((m) =>
        matchesAllTokens(
          [m.title ?? '', m.note ?? '', ...m.items.map((it) => it.name)].join(' '),
          ingSearch,
        ),
      )
      .slice(0, 25);
  }, [meals, ingSearch]);

  // Live 3-view synthesis for editor
  const liveTotalMacros = useMemo(() => sumMacros(items), [items]);
  const liveTotalAddedSugars = useMemo(() => sumAddedSugars(items), [items]);
  const liveServings = Math.max(0.1, parseDecimalInput(servings) || 1);
  const livePerServingMacros = useMemo(
    () => scaleMacros(liveTotalMacros, 1 / liveServings),
    [liveTotalMacros, liveServings],
  );
  const livePerServingAddedSugars = useMemo(
    () => roundMacro(liveTotalAddedSugars / liveServings, 1),
    [liveTotalAddedSugars, liveServings],
  );
  const liveTotalWeight = parseDecimalInput(totalWeight);
  const livePer100Macros = useMemo(
    () =>
      liveTotalWeight > 0
        ? scaleMacros(liveTotalMacros, 100 / liveTotalWeight)
        : null,
    [liveTotalMacros, liveTotalWeight],
  );
  const livePer100AddedSugars = useMemo(
    () =>
      liveTotalWeight > 0
        ? roundMacro((liveTotalAddedSugars * 100) / liveTotalWeight, 1)
        : null,
    [liveTotalAddedSugars, liveTotalWeight],
  );
  const ingredientsSumWeight = useMemo(
    () =>
      Math.round(
        items.reduce((acc, it) => {
          if (it.unit === 'g' || it.unit === 'ml') return acc + it.quantity;
          return acc;
        }, 0),
      ),
    [items],
  );

  const toggleCategory = (cat: string) => {
    setCategories((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat],
    );
  };

  const handleAddCatalogIngredient = () => {
    const food = foods.find((f) => f.id === selectedFoodId);
    if (!food) {
      onNotify('Sélectionnez un aliment du catalogue.', 'error');
      return;
    }
    const qty = parseDecimalInput(catalogQty);
    if (qty <= 0) {
      onNotify('Veuillez saisir une quantité > 0.', 'error');
      return;
    }
    const refMacros = extractMacros(food);
    const scaled = calculateProRataMacros(refMacros, food.ref_basis, qty);
    const unit =
      food.ref_basis === 'per_unit'
        ? 'unité'
        : food.food_type === 'drink'
          ? 'ml'
          : 'g';

    setItems((prev) => [
      ...prev,
      {
        clientId: generateClientId(),
        food_id: food.id,
        source_type: 'catalog',
        name: food.name,
        food_type: food.food_type,
        quantity: qty,
        unit,
        is_exact: true,
        sugar_source: normalizeSugarSource(food.sugar_source),
        ...scaled,
        baseQuantity: food.ref_basis === 'per_100' ? 100 : 1,
        baseMacros: refMacros,
      },
    ]);
    onNotify(`${food.name} ajouté à la recette.`, 'success');
  };

  const handleAddHistoryIngredient = (row: PastMealItemRow) => {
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
        source_type: 'history',
        name: row.name,
        food_type: row.food_type,
        quantity: row.quantity,
        unit: row.unit,
        is_exact: row.is_exact,
        sugar_source: normalizeSugarSource(row.sugar_source),
        ...macros,
        baseQuantity: anchor.anchorQuantity,
        baseMacros: anchor.anchorMacros,
      },
    ]);
    onNotify(`${row.name} importé dans la recette.`, 'success');
  };

  const handleImportWholeMeal = (meal: MealWithItems) => {
    const added: DraftRecipeItem[] = meal.items.map((it) => {
      const macros = extractMacros(it);
      const anchor = resolveItemMacroAnchor({
        quantity: it.quantity,
        unit: it.unit,
        ...macros,
      });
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
        baseQuantity: anchor.anchorQuantity,
        baseMacros: anchor.anchorMacros,
      };
    });
    setItems((prev) => [...prev, ...added]);
    if (!name.trim() && meal.title) setName(meal.title);
    onNotify(`${added.length} ingrédient(s) importé(s) du repas.`, 'success');
  };

  const handleAddManualIngredient = () => {
    if (!manualName.trim()) {
      onNotify("Veuillez saisir le nom de l'ingrédient.", 'error');
      return;
    }
    const qty = parseDecimalInput(manualQty);
    if (qty <= 0) {
      onNotify('Veuillez saisir une quantité > 0.', 'error');
      return;
    }
    const refMacros = {
      protein: parseDecimalInput(manualMacros.protein),
      calories: parseDecimalInput(manualMacros.calories),
      carbs: parseDecimalInput(manualMacros.carbs),
      sugars: parseDecimalInput(manualMacros.sugars),
      fat: parseDecimalInput(manualMacros.fat),
      saturated_fat: parseDecimalInput(manualMacros.saturated_fat),
      fiber: parseDecimalInput(manualMacros.fiber),
      salt: parseDecimalInput(manualMacros.salt),
    };
    const scaled = calculateProRataMacros(refMacros, manualRefBasis, qty);
    setItems((prev) => [
      ...prev,
      {
        clientId: generateClientId(),
        food_id: null,
        source_type: 'manual',
        name: manualName.trim(),
        food_type: manualFoodType,
        quantity: qty,
        unit: manualUnit,
        is_exact: manualExact,
        sugar_source: manualSugarSource,
        ...scaled,
        baseQuantity: manualRefBasis === 'per_100' ? 100 : 1,
        baseMacros: refMacros,
      },
    ]);
    setManualName('');
    setManualSugarSource('added');
    setManualMacros({ ...EMPTY_MACRO_STRINGS });
    onNotify('Ingrédient ajouté à la recette.', 'success');
  };

  const handleAiParsed = (data: ParsedAiFoodData) => {
    if (data.name) setManualName(data.name);
    setManualFoodType(data.food_type);
    setManualRefBasis(data.ref_basis);
    setManualSugarSource(normalizeSugarSource(data.sugar_source));
    setManualUnit(
      data.ref_basis === 'per_unit'
        ? 'unité'
        : data.food_type === 'drink'
          ? 'ml'
          : 'g',
    );
    setManualQty(data.ref_basis === 'per_unit' ? '1' : '100');
    setManualMacros({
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

  const handleIngredientQtyChange = (clientId: string, raw: string) => {
    setQtyInputs((prev) => ({ ...prev, [clientId]: raw }));
    const qty = parseDecimalInput(raw);
    setItems((prev) =>
      prev.map((it) =>
        it.clientId === clientId ? updateDraftItemQuantity(it, qty) : it,
      ),
    );
  };

  const handleIngredientQtyBlur = (clientId: string) => {
    setQtyInputs((prev) => {
      if (!(clientId in prev)) return prev;
      const next = { ...prev };
      delete next[clientId];
      return next;
    });
  };

  const handleSaveRecipe = async () => {
    if (!name.trim()) {
      onNotify('Veuillez saisir un nom de recette.', 'error');
      return;
    }
    if (items.length === 0) {
      onNotify('Ajoutez au moins un ingrédient à la recette.', 'error');
      return;
    }
    const parsedServings = parseDecimalInput(servings);
    if (!Number.isFinite(parsedServings) || parsedServings <= 0) {
      onNotify('Le nombre de portions doit être supérieur à 0.', 'error');
      return;
    }
    const trimmedTotalWeight = totalWeight.trim();
    const parsedTotalWeight = trimmedTotalWeight
      ? parseDecimalInput(trimmedTotalWeight)
      : 0;
    if (trimmedTotalWeight && (!Number.isFinite(parsedTotalWeight) || parsedTotalWeight <= 0)) {
      onNotify(
        'Le poids total doit être strictement supérieur à 0 (ou laissé vide).',
        'error',
      );
      return;
    }
    setSaving(true);
    try {
      const recipeInput: RecipeInput = {
        name: name.trim(),
        categories,
        servings: parsedServings,
        total_weight_g: parsedTotalWeight > 0 ? parsedTotalWeight : null,
        is_liquid: isLiquid,
        note: note.trim() || null,
      };
      const itemInputs: RecipeItemInput[] = items.map((it) => ({
        food_id: it.food_id,
        source_type: it.source_type,
        name: it.name,
        food_type: it.food_type,
        quantity: it.quantity,
        unit: it.unit,
        is_exact: it.is_exact,
        sugar_source: normalizeSugarSource(it.sugar_source),
        ...extractMacros(it),
      }));

      if (editingRecipeId) {
        await onUpdateRecipe(editingRecipeId, recipeInput, itemInputs);
        onNotify('Recette mise à jour (repas passés figés).', 'success');
      } else {
        await onCreateRecipe(recipeInput, itemInputs);
        onNotify('Recette partagée créée !', 'success');
      }
      setEditorOpen(false);
    } catch {
      onNotify('Erreur lors de la sauvegarde de la recette.', 'error');
    } finally {
      setSaving(false);
    }
  };

  // =========================================================================
  // Full-screen Recipe Creator / Editor View
  // =========================================================================
  if (editorOpen) {
    const sourceBadgeLabel: Record<IngredientSource, string> = {
      catalog: 'Catalogue',
      history: 'Historique',
      manual: 'Manuel',
    };

    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => setEditorOpen(false)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-2 text-xs font-medium text-zinc-700 dark:text-zinc-300"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Retour
          </button>
          <h2 className="text-sm font-bold text-[var(--text-primary)]">
            {editingRecipeId ? 'Modifier la recette' : 'Nouvelle recette'}
          </h2>
          <button
            type="button"
            onClick={handleSaveRecipe}
            disabled={saving}
            className="rounded-xl bg-[#10b981] px-3.5 py-2 text-xs font-bold text-black disabled:opacity-50"
          >
            {saving ? '...' : 'Enregistrer'}
          </button>
        </div>

        {/* Infos générales & Portionnement */}
        <section className="space-y-3 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-sm dark:shadow-none p-4">
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Nom de la recette"
            className="w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-sm font-medium text-[var(--text-primary)] placeholder-zinc-400 dark:placeholder-zinc-500 outline-none focus:border-[#10b981]"
          />

          <div className="flex flex-wrap gap-1.5">
            {FOOD_CATEGORIES.map((cat) => {
              const active = categories.includes(cat);
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => toggleCategory(cat)}
                  className={`rounded-full border px-3 py-1 text-[11px] font-medium ${
                    active
                      ? 'border-[#10b981] bg-[#10b981]/20 text-emerald-700 dark:text-[#10b981]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Nombre de portions
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={servings}
                onChange={(e) => setServings(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-semibold tabular-nums text-[var(--text-primary)] outline-none focus:border-[#10b981]"
              />
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Type
              </label>
              <div className="grid grid-cols-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5">
                <button
                  type="button"
                  onClick={() => setIsLiquid(false)}
                  className={`rounded-lg py-1.5 text-[11px] font-semibold ${
                    !isLiquid ? 'bg-zinc-200 dark:bg-zinc-800 text-[var(--text-primary)]' : 'text-[var(--text-secondary)]'
                  }`}
                >
                  Solide
                </button>
                <button
                  type="button"
                  onClick={() => setIsLiquid(true)}
                  className={`rounded-lg py-1.5 text-[11px] font-semibold ${
                    isLiquid ? 'bg-zinc-200 dark:bg-zinc-800 text-[var(--text-primary)]' : 'text-[var(--text-secondary)]'
                  }`}
                >
                  Liquide
                </button>
              </div>
            </div>
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between gap-2">
              <label className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Poids total cuit/final ({isLiquid ? 'ml' : 'g'}, optionnel)
              </label>
              {ingredientsSumWeight > 0 && (
                <button
                  type="button"
                  onClick={() => setTotalWeight(String(ingredientsSumWeight))}
                  className="text-[10px] font-semibold text-emerald-700 dark:text-[#10b981] hover:underline"
                >
                  Utiliser la somme ({ingredientsSumWeight} {isLiquid ? 'ml' : 'g'})
                </button>
              )}
            </div>
            <input
              type="text"
              inputMode="decimal"
              value={totalWeight}
              onChange={(e) => setTotalWeight(e.target.value)}
              placeholder="Permet de logger aussi au gramme / ml"
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-primary)] placeholder-zinc-400 dark:placeholder-zinc-500 outline-none focus:border-[#10b981]"
            />
          </div>

          <textarea
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Note / préparation (optionnel)"
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-primary)] placeholder-zinc-400 dark:placeholder-zinc-500 outline-none focus:border-[#10b981]"
          />
        </section>

        {/* Synthèse en direct (3 vues) */}
        <section className="space-y-3 rounded-3xl border border-[#10b981]/40 bg-[var(--bg-card)] p-4">
          <h3 className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-[#10b981]">
            Synthèse en direct
          </h3>
          <div>
            <p className="mb-1 text-[10px] font-semibold text-[var(--text-secondary)]">
              Par portion (1 / {formatNumber(liveServings, 2)})
            </p>
            <MacroSummaryRow
              macros={livePerServingMacros}
              addedSugars={livePerServingAddedSugars}
            />
          </div>
          <div>
            <p className="mb-1 text-[10px] font-semibold text-[var(--text-secondary)]">
              Total recette
            </p>
            <MacroSummaryRow
              macros={liveTotalMacros}
              showAll
              addedSugars={liveTotalAddedSugars}
            />
          </div>
          {livePer100Macros && (
            <div>
              <p className="mb-1 text-[10px] font-semibold text-[var(--text-secondary)]">
                Pour 100{isLiquid ? 'ml' : 'g'}
              </p>
              <MacroSummaryRow
                macros={livePer100Macros}
                compact
                addedSugars={livePer100AddedSugars}
              />
            </div>
          )}
        </section>

        {/* Liste des ingrédients ajoutés */}
        <section className="space-y-2.5 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-sm dark:shadow-none p-4">
          <h3 className="text-xs font-semibold text-[var(--text-primary)]">
            Ingrédients ({items.length})
          </h3>
          {items.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-[var(--border-subtle)] py-5 text-center text-xs text-[var(--text-muted)]">
              Aucun ingrédient ajouté. Utilisez une des 3 sources ci-dessous.
            </p>
          ) : (
            <div className="space-y-2">
              {items.map((it) => (
                <div
                  key={it.clientId}
                  className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate text-xs font-semibold text-[var(--text-primary)]">
                          {it.name}
                        </span>
                        <span className="rounded-full bg-zinc-200 dark:bg-zinc-800 px-1.5 py-0.5 text-[9px] font-medium text-zinc-700 dark:text-zinc-300">
                          {sourceBadgeLabel[it.source_type]}
                        </span>
                        {it.is_exact ? (
                          <span className="rounded-full bg-[#10b981]/15 px-1.5 py-0.5 text-[9px] font-semibold text-emerald-700 dark:text-[#10b981]">
                            ✓ Sûr
                          </span>
                        ) : (
                          <span className="rounded-full bg-purple-500/15 dark:bg-[#9333ea]/20 px-1.5 py-0.5 text-[9px] font-semibold text-purple-700 dark:text-purple-300">
                            Estimation
                          </span>
                        )}
                        {it.sugars > 0 && (
                          <SugarSourceBadge
                            source={it.sugar_source}
                            short
                            onClick={() =>
                              setItems((prev) =>
                                prev.map((x) =>
                                  x.clientId === it.clientId
                                    ? { ...x, sugar_source: nextSugarSource(x.sugar_source) }
                                    : x,
                                ),
                              )
                            }
                          />
                        )}
                      </div>
                      <div className="mt-1">
                        <MacroSummaryRow macros={extractMacros(it)} compact />
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <input
                        type="text"
                        inputMode="decimal"
                        value={qtyInputs[it.clientId] ?? String(it.quantity)}
                        onChange={(e) =>
                          handleIngredientQtyChange(it.clientId, e.target.value)
                        }
                        onBlur={() => handleIngredientQtyBlur(it.clientId)}
                        className="w-16 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2 py-1 text-right text-[16px] font-semibold tabular-nums text-[var(--text-primary)] outline-none focus:border-[#10b981]"
                      />
                      <span className="text-[10px] text-[var(--text-secondary)]">{it.unit}</span>
                      <button
                        type="button"
                        onClick={() => setEditingIngredient(it)}
                        aria-label={`Éditer macros de ${it.name}`}
                        title="Éditer macros"
                        className="rounded-lg p-1 text-[var(--text-secondary)] hover:bg-zinc-200 dark:hover:bg-zinc-200 dark:bg-zinc-800 hover:text-emerald-700 dark:text-[#10b981]"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setItems((prev) =>
                            prev.filter((x) => x.clientId !== it.clientId),
                          );
                          handleIngredientQtyBlur(it.clientId);
                        }}
                        className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-red-500/15 hover:text-red-600 dark:text-red-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Ajout d'ingrédients (3 sources) */}
        <section className="space-y-3 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-sm dark:shadow-none p-4">
          <h3 className="text-xs font-semibold text-[var(--text-primary)]">
            Ajouter un ingrédient
          </h3>

          <div className="grid grid-cols-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1">
            {(
              [
                { id: 'catalog', label: 'Catalogue' },
                { id: 'history', label: 'Historique' },
                { id: 'manual', label: 'Manuel / Est.' },
              ] as const
            ).map((src) => (
              <button
                key={src.id}
                type="button"
                onClick={() => setIngSource(src.id)}
                className={`rounded-xl py-1.5 text-[11px] font-semibold transition ${
                  ingSource === src.id
                    ? 'bg-[#10b981] text-black'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                {src.label}
              </button>
            ))}
          </div>

          {ingSource === 'catalog' && (
            <div className="space-y-2.5">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
                <input
                  type="text"
                  value={ingSearch}
                  onChange={(e) => setIngSearch(e.target.value)}
                  placeholder="Rechercher un aliment partagé..."
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-2 pl-8 pr-3 text-xs text-[var(--text-primary)] placeholder-zinc-400 dark:placeholder-zinc-500 outline-none focus:border-[#10b981]"
                />
              </div>
              {filteredCatalogFoods.length === 0 ? (
                <p className="py-3 text-center text-xs text-[var(--text-muted)]">
                  Aucun aliment dans le catalogue. Utilisez l&apos;onglet Manuel /
                  Est.
                </p>
              ) : (
                <div className="max-h-40 space-y-1 overflow-y-auto">
                  {filteredCatalogFoods.map((food) => {
                    const active = selectedFoodId === food.id;
                    const defaultBadge = formatFoodDefaultBadge(food);
                    return (
                      <button
                        key={food.id}
                        type="button"
                        onClick={() => {
                          setSelectedFoodId(food.id);
                          setCatalogQty(String(getDefaultQuantityForFood(food)));
                        }}
                        className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs ${
                          active
                            ? 'border-[#10b981] bg-[#10b981]/15 text-[var(--text-primary)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-zinc-800 dark:text-zinc-200'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-1.5">
                          <span className="truncate font-medium">{food.name}</span>
                          {defaultBadge && (
                            <span className="shrink-0 text-[10px] font-medium tabular-nums text-[var(--text-secondary)]">
                              {defaultBadge}
                            </span>
                          )}
                        </div>
                        <span className="shrink-0 text-[10px] text-[var(--text-secondary)]">
                          {formatNumber(food.calories, 0)} kcal /{' '}
                          {food.ref_basis === 'per_unit'
                            ? 'unité'
                            : food.food_type === 'drink'
                              ? '100ml'
                              : '100g'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
              {selectedFoodId && (
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    inputMode="decimal"
                    value={catalogQty}
                    onChange={(e) => setCatalogQty(e.target.value)}
                    className="w-24 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-right text-xs font-semibold text-[var(--text-primary)] outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleAddCatalogIngredient}
                    className="flex-1 rounded-xl bg-[#10b981] py-2 text-xs font-bold text-black"
                  >
                    + Ajouter à la recette
                  </button>
                </div>
              )}
            </div>
          )}

          {ingSource === 'history' && (
            <div className="space-y-2.5">
              <div className="grid grid-cols-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1">
                <button
                  type="button"
                  onClick={() => setHistorySubMode('items')}
                  className={`rounded-lg py-1 text-[11px] font-semibold ${
                    historySubMode === 'items'
                      ? 'bg-zinc-200 dark:bg-zinc-800 text-[var(--text-primary)]'
                      : 'text-[var(--text-secondary)]'
                  }`}
                >
                  Entrées passées
                </button>
                <button
                  type="button"
                  onClick={() => setHistorySubMode('meals')}
                  className={`rounded-lg py-1 text-[11px] font-semibold ${
                    historySubMode === 'meals'
                      ? 'bg-zinc-200 dark:bg-zinc-800 text-[var(--text-primary)]'
                      : 'text-[var(--text-secondary)]'
                  }`}
                >
                  Importer un repas
                </button>
              </div>
              <input
                type="text"
                value={ingSearch}
                onChange={(e) => setIngSearch(e.target.value)}
                placeholder="Rechercher..."
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-primary)] placeholder-zinc-400 dark:placeholder-zinc-500 outline-none focus:border-[#10b981]"
              />
              {historySubMode === 'items' ? (
                <div className="max-h-48 space-y-1.5 overflow-y-auto">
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
                          onClick={() => handleAddHistoryIngredient(row)}
                          className="rounded-lg bg-[#10b981]/20 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:text-[#10b981]"
                        >
                          + Ajouter
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const draft = normalizePastItemToManualDraft(row);
                            setManualName(draft.name);
                            setManualFoodType(draft.food_type);
                            setManualQty(String(draft.quantity));
                            setManualUnit(draft.unit);
                            setManualRefBasis(draft.ref_basis);
                            setManualSugarSource(normalizeSugarSource(draft.sugar_source));
                            setManualExact(draft.is_exact);
                            setManualMacros({
                              protein: String(draft.macros.protein),
                              calories: String(draft.macros.calories),
                              carbs: String(draft.macros.carbs),
                              sugars: String(draft.macros.sugars),
                              fat: String(draft.macros.fat),
                              saturated_fat: String(draft.macros.saturated_fat),
                              fiber: String(draft.macros.fiber),
                              salt: String(draft.macros.salt),
                            });
                            setIngSource('manual');
                            onNotify(
                              'Entrée copiée dans Manuel / Est.',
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
                    <p className="py-3 text-center text-xs text-[var(--text-muted)]">
                      Aucune entrée passée.
                    </p>
                  )}
                </div>
              ) : (
                <div className="max-h-48 space-y-1.5 overflow-y-auto">
                  {filteredMealsForImport.map((meal) => (
                    <div
                      key={meal.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-xs font-medium text-[var(--text-primary)]">
                          {deriveMealTitle(meal.items, meal.title)}
                        </div>
                        <div className="text-[10px] text-[var(--text-muted)]">
                          {meal.items.length} ingrédient(s) ·{' '}
                          {formatFrenchShortDate(meal.local_date)}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleImportWholeMeal(meal)}
                        className="shrink-0 rounded-lg bg-[#10b981]/20 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:text-[#10b981]"
                      >
                        Importer
                      </button>
                    </div>
                  ))}
                  {filteredMealsForImport.length === 0 && (
                    <p className="py-3 text-center text-xs text-[var(--text-muted)]">
                      Aucun repas passé.
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          {ingSource === 'manual' && (
            <div className="space-y-2.5">
              <div className="grid grid-cols-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1">
                <button
                  type="button"
                  onClick={() => setManualExact(true)}
                  className={`flex items-center justify-center gap-1 rounded-lg py-1 text-[11px] font-semibold ${
                    manualExact
                      ? 'bg-[#10b981]/20 text-emerald-700 dark:text-[#10b981]'
                      : 'text-[var(--text-secondary)]'
                  }`}
                >
                  <Check className="h-3 w-3" /> Valeur Exacte
                </button>
                <button
                  type="button"
                  onClick={() => setManualExact(false)}
                  className={`flex items-center justify-center gap-1 rounded-lg py-1 text-[11px] font-semibold ${
                    !manualExact
                      ? 'bg-purple-500/15 dark:bg-[#9333ea]/25 text-purple-700 dark:text-purple-300'
                      : 'text-[var(--text-secondary)]'
                  }`}
                >
                  <Sparkles className="h-3 w-3" /> Estimation
                </button>
              </div>
              <input
                type="text"
                value={manualName}
                onChange={(e) => setManualName(e.target.value)}
                placeholder="Nom de l'ingrédient"
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-primary)] placeholder-zinc-400 dark:placeholder-zinc-500 outline-none focus:border-[#10b981]"
              />
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  inputMode="decimal"
                  value={manualQty}
                  onChange={(e) => setManualQty(e.target.value)}
                  className="w-20 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2 text-right text-xs font-semibold text-[var(--text-primary)] outline-none"
                />
                <select
                  value={manualUnit}
                  onChange={(e) =>
                    setManualUnit(e.target.value as 'g' | 'ml' | 'unité')
                  }
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-2 text-xs text-[var(--text-primary)] outline-none"
                >
                  <option value="g">g</option>
                  <option value="ml">ml</option>
                  <option value="unité">unité</option>
                </select>
                <div className="grid flex-1 grid-cols-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5">
                  <button
                    type="button"
                    onClick={() => setManualRefBasis('per_100')}
                    className={`rounded-lg py-1.5 text-[10px] font-semibold ${
                      manualRefBasis === 'per_100'
                        ? 'bg-[#10b981]/20 text-emerald-700 dark:text-[#10b981]'
                        : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    100g/ml
                  </button>
                  <button
                    type="button"
                    onClick={() => setManualRefBasis('per_unit')}
                    className={`rounded-lg py-1.5 text-[10px] font-semibold ${
                      manualRefBasis === 'per_unit'
                        ? 'bg-[#10b981]/20 text-emerald-700 dark:text-[#10b981]'
                        : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    1 unité
                  </button>
                </div>
              </div>
              <MacroInputsGrid
                values={manualMacros}
                onChange={(k: MacroKey, v: string) =>
                  setManualMacros((prev) => ({ ...prev, [k]: v }))
                }
                onAiParsed={handleAiParsed}
                onNotify={onNotify}
                refLabel={
                  manualRefBasis === 'per_100' ? 'pour 100g/ml' : 'par 1 unité'
                }
              />
              <SugarSourceSelector
                value={manualSugarSource}
                onChange={setManualSugarSource}
                compact
              />
              <button
                type="button"
                onClick={handleAddManualIngredient}
                className="flex w-full items-center justify-center gap-1.5 rounded-2xl bg-[#10b981] py-2.5 text-xs font-bold text-black"
              >
                <Plus className="h-4 w-4" />
                Ajouter l&apos;ingrédient
              </button>
            </div>
          )}
        </section>
        <EditItemMacrosModal
          open={Boolean(editingIngredient)}
          item={editingIngredient}
          availableUnits={['g', 'ml', 'unité', 'portion']}
          onClose={() => setEditingIngredient(null)}
          onSave={(edited) => {
            if (!editingIngredient) return;
            const targetId = editingIngredient.clientId;
            setItems((prev) =>
              prev.map((it) =>
                it.clientId === targetId
                  ? applyManualMacroEdit(it, edited)
                  : it,
              ),
            );
            handleIngredientQtyBlur(targetId);
            onNotify('Macros mises à jour pour cet ingrédient.', 'success');
          }}
          onNotify={onNotify}
        />
      </div>
    );
  }

  // =========================================================================
  // Shared Recipes List View
  // =========================================================================
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-[var(--text-primary)]">Recettes partagées</h2>
          <p className="text-[11px] text-[var(--text-secondary)]">
            Partagées entre les 2 profils · Macros des repas passés figées
          </p>
        </div>
        <button
          type="button"
          onClick={openNewEditor}
          className="inline-flex shrink-0 items-center gap-1 rounded-2xl bg-[#10b981] px-3.5 py-2 text-xs font-bold text-black shadow-lg shadow-[#10b981]/20"
        >
          <Plus className="h-4 w-4" />
          Nouvelle
        </button>
      </div>

      <div className="relative">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Rechercher une recette..."
          className="w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] py-2.5 pl-9 pr-3 text-xs text-[var(--text-primary)] placeholder-zinc-400 dark:placeholder-zinc-500 outline-none focus:border-[#10b981]"
        />
      </div>

      <div className="flex gap-1.5 overflow-x-auto pb-1 no-scrollbar">
        {['Tous', ...FOOD_CATEGORIES].map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setFilterCat(cat)}
            className={`shrink-0 rounded-full border px-3 py-1 text-[11px] font-medium transition ${
              filterCat === cat
                ? 'border-[#10b981] bg-[#10b981] text-black'
                : 'border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-secondary)]'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {recipes.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-card)] px-6 py-12 text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#10b981]/15 text-emerald-700 dark:text-[#10b981]">
            <BookOpen className="h-6 w-6" />
          </div>
          <p className="text-sm font-semibold text-[var(--text-primary)]">
            Aucune recette pour le moment
          </p>
          <p className="mt-1 max-w-xs text-xs text-[var(--text-secondary)]">
            Combinez des aliments du catalogue, de l&apos;historique ou en saisie
            manuelle pour les réutiliser en 1 clic.
          </p>
          <button
            type="button"
            onClick={openNewEditor}
            className="mt-4 inline-flex items-center gap-1.5 rounded-2xl bg-[#10b981] px-4 py-2.5 text-xs font-bold text-black"
          >
            <Plus className="h-4 w-4" />
            Créer ma première recette
          </button>
        </div>
      ) : filteredRecipes.length === 0 ? (
        <p className="py-8 text-center text-xs text-[var(--text-muted)]">
          Aucune recette ne correspond à ce filtre.
        </p>
      ) : (
        <div className="space-y-3">
          {filteredRecipes.map((recipe) => {
            const stats = computeRecipeStats(recipe);
            return (
              <article
                key={recipe.id}
                className="space-y-3 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-sm dark:shadow-none p-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h3 className="truncate text-sm font-bold text-[var(--text-primary)]">
                        {recipe.name}
                      </h3>
                      {stats.isExact ? (
                        <span className="inline-flex items-center gap-0.5 rounded-full bg-[#10b981]/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-[#10b981]">
                          <Check className="h-3 w-3" /> Sûr
                        </span>
                      ) : (
                        <span className="rounded-full bg-purple-500/15 dark:bg-[#9333ea]/25 px-2 py-0.5 text-[10px] font-semibold text-purple-700 dark:text-purple-300">
                          Estimation ({stats.estimatedCount}/{recipe.items.length}{' '}
                          estimés)
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                      {recipe.items.length} ingrédient
                      {recipe.items.length > 1 ? 's' : ''} ·{' '}
                      {formatNumber(recipe.servings, 2)} portion
                      {recipe.servings > 1 ? 's' : ''}
                      {recipe.total_weight_g
                        ? ` · ${formatNumber(recipe.total_weight_g, 0)} ${recipe.is_liquid ? 'ml' : 'g'}`
                        : ''}
                    </p>
                  </div>
                </div>

                <div className="space-y-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
                  <div>
                    <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      Par portion
                    </p>
                    <MacroSummaryRow
                      macros={stats.perServingMacros}
                      addedSugars={stats.perServingAddedSugars}
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2">
                    <div className="text-[10px] text-[var(--text-secondary)]">
                      <span className="font-semibold text-zinc-700 dark:text-zinc-300">Total :</span>{' '}
                      {formatNumber(stats.totalMacros.calories, 0)} kcal ·{' '}
                      {formatNumber(stats.totalMacros.protein, 1)}g prot. ·{' '}
                      <span style={{ color: '#f43f5e' }}>
                        {formatNumber(stats.totalMacros.sugars, 1)}g suc.
                      </span>{' '}
                      (≈ {formatNumber(stats.totalAddedSugars, 1)}g aj.) ·{' '}
                      <span style={{ color: '#f97316' }}>
                        {formatNumber(stats.totalMacros.saturated_fat, 1)}g sat.
                      </span>
                    </div>
                    {stats.per100Macros && (
                      <div className="text-[10px] text-[var(--text-secondary)]">
                        <span className="font-semibold text-zinc-700 dark:text-zinc-300">
                          /100{recipe.is_liquid ? 'ml' : 'g'} :
                        </span>{' '}
                        {formatNumber(stats.per100Macros.calories, 0)} kcal ·{' '}
                        {formatNumber(stats.per100Macros.protein, 1)}g prot. ·{' '}
                        <span style={{ color: '#f97316' }}>
                          {formatNumber(stats.per100Macros.saturated_fat, 1)}g sat.
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onUseRecipeInMeal(recipe.id)}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-2xl bg-[#10b981] py-2 text-xs font-bold text-black"
                  >
                    <Utensils className="h-3.5 w-3.5" />
                    Ajouter à un repas
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditEditor(recipe)}
                    title="Modifier"
                    className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-zinc-700 dark:text-zinc-300 hover:text-[var(--text-primary)]"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDuplicateRecipe(recipe)}
                    title="Dupliquer"
                    className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-zinc-700 dark:text-zinc-300 hover:text-[var(--text-primary)]"
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(recipe)}
                    title="Supprimer"
                    className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-red-600 dark:text-red-400 hover:bg-red-500/15"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Supprimer cette recette ?"
        description={`« ${deleteTarget?.name ?? ''} » sera supprimée du catalogue partagé. Les repas déjà enregistrés dans l'historique ne seront pas modifiés.`}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          const target = deleteTarget;
          setDeleteTarget(null);
          await onDeleteRecipe(target.id);
          onNotify('Recette supprimée.', 'success');
        }}
      />
    </div>
  );
}
