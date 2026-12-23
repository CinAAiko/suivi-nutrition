'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Check,
  ClipboardPaste,
  Copy,
  History,
  Pencil,
  Plus,
  RotateCw,
  Search,
  Sparkles,
  Trash2,
  Utensils,
  X,
} from 'lucide-react';
import type {
  DraftMealItem,
  Food,
  FoodType,
  FoodUpdateOptions,
  ItemUnit,
  MacroKey,
  MealWithItems,
  NormalizedManualDraft,
  PastMealItemRow,
  RecipeWithItems,
  RefBasis,
  SugarSource,
} from '@/types';
import { FOOD_CATEGORIES, ITEM_UNITS } from '@/lib/constants';
import {
  buildConsumedAtISO,
  formatFrenchShortDate,
  getCurrentLocalTime,
  getTodayLocalDate,
} from '@/lib/dates';
import {
  applyManualMacroEdit,
  buildDraftMealItemFromFood,
  buildDraftMealItemFromMealItem,
  buildMealItemsFromRecipe,
  calculateProRataMacros,
  computeRecipeStats,
  deriveMealTitle,
  extractMacros,
  formatFoodDefaultBadge,
  formatNumber,
  generateClientId,
  getDefaultQuantityForFood,
  MAX_FOOD_DEFAULT_LABEL_LENGTH,
  normalizeFoodDefaults,
  normalizePastItemToManualDraft,
  normalizeSugarSource,
  parseDecimalInput,
  resolveItemMacroAnchor,
  sumAddedSugars,
  sumMacros,
  updateDraftItemQuantity,
} from '@/lib/nutrition';
import {
  AI_MEAL_JSON_PROMPT,
  formatMealImportToast,
  mergeMealJsonImportIntoDraft,
  parseMealJsonImport,
  type ParsedAiFoodData,
} from '@/lib/aiJson';
import { searchPastMealItems, type FoodInput, type MealInput, type MealItemInput } from '@/lib/dataStore';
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
import { EditFoodModal } from './EditFoodModal';
import { EditItemMacrosModal } from './EditItemMacrosModal';

type SourceMode = 'catalog' | 'manual' | 'history';
type HistorySubMode = 'items' | 'meals';

interface MealComposerTabProps {
  profileId: string;
  foods: Food[];
  recipes: RecipeWithItems[];
  meals: MealWithItems[];
  draftItems: DraftMealItem[];
  setDraftItems: React.Dispatch<React.SetStateAction<DraftMealItem[]>>;
  todayCaloriesSummary?: {
    ingested: number;
    baseline: number | null;
  };
  preselectedFoodId: string | null;
  onClearPreselectedFood: () => void;
  preselectedRecipeId: string | null;
  onClearPreselectedRecipe: () => void;
  prefilledManualDraft: NormalizedManualDraft | null;
  onClearPrefilledManualDraft: () => void;
  preselectedDate?: string | null;
  onClearPreselectedDate?: () => void;
  onCreateFood: (input: FoodInput) => Promise<Food>;
  onUpdateFood: (
    id: string,
    patch: FoodInput,
    options?: FoodUpdateOptions,
  ) => Promise<void>;
  onDeleteFood: (id: string) => Promise<void>;
  onSaveMeal: (meal: MealInput, items: MealItemInput[]) => Promise<void>;
  onOpenFoodsTab: () => void;
  onOpenRecipesTab: () => void;
  onSaveAsRecipe: (items: DraftMealItem[], suggestedName?: string) => void;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

export function MealComposerTab({
  profileId,
  foods,
  recipes,
  meals,
  draftItems,
  setDraftItems,
  todayCaloriesSummary,
  preselectedFoodId,
  onClearPreselectedFood,
  preselectedRecipeId,
  onClearPreselectedRecipe,
  prefilledManualDraft,
  onClearPrefilledManualDraft,
  preselectedDate,
  onClearPreselectedDate,
  onCreateFood,
  onUpdateFood,
  onDeleteFood,
  onSaveMeal,
  onOpenFoodsTab,
  onOpenRecipesTab,
  onSaveAsRecipe,
  onNotify,
}: MealComposerTabProps) {
  const [localDate, setLocalDate] = useState<string>(() => getTodayLocalDate());
  const [timeHHmm, setTimeHHmm] = useState<string>(() => getCurrentLocalTime());
  const [sourceMode, setSourceMode] = useState<SourceMode>('catalog');
  const [isExact, setIsExact] = useState(true);
  const [showTotalEstimation, setShowTotalEstimation] = useState(true);
  const [mealTitle, setMealTitle] = useState('');
  const [note, setNote] = useState('');
  const [savingMeal, setSavingMeal] = useState(false);

  // Catalog state
  const [catalogSearch, setCatalogSearch] = useState('');
  const [catalogFilter, setCatalogFilter] = useState<string>('Tous');
  const [selectedFoodId, setSelectedFoodId] = useState<string | null>(null);
  const [selectedRecipeId, setSelectedRecipeId] = useState<string | null>(null);
  const [catalogQty, setCatalogQty] = useState<string>('100');
  const [recipeUnit, setRecipeUnit] = useState<'portion' | 'g' | 'ml'>('portion');
  const [decomposeRecipe, setDecomposeRecipe] = useState(false);
  const [editingFood, setEditingFood] = useState<Food | null>(null);
  const [editingDraftItem, setEditingDraftItem] =
    useState<DraftMealItem | null>(null);
  const [qtyInputs, setQtyInputs] = useState<Record<string, string>>({});

  // Full meal JSON import modal state
  const [mealPasteModalOpen, setMealPasteModalOpen] = useState(false);
  const [rawMealPaste, setRawMealPaste] = useState('');
  const [mealPasteError, setMealPasteError] = useState('');

  // Manual state
  const [manualName, setManualName] = useState('');
  const [manualFoodType, setManualFoodType] = useState<FoodType>('solid');
  const [manualQty, setManualQty] = useState('100');
  const [manualUnit, setManualUnit] = useState<ItemUnit>('g');
  const [manualRefBasis, setManualRefBasis] = useState<RefBasis>('per_100');
  const [manualSugarSource, setManualSugarSource] = useState<SugarSource>('added');
  const [manualMacros, setManualMacros] = useState<MacroInputStrings>({
    ...EMPTY_MACRO_STRINGS,
  });
  const [saveToCatalog, setSaveToCatalog] = useState(false);
  const [manualCategories, setManualCategories] = useState<string[]>([]);
  const [manualDefaultQty, setManualDefaultQty] = useState('');
  const [manualDefaultLabel, setManualDefaultLabel] = useState('');

  // History state
  const [historySubMode, setHistorySubMode] = useState<HistorySubMode>('items');
  const [historyQuery, setHistoryQuery] = useState('');
  const [pastItems, setPastItems] = useState<PastMealItemRow[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  const applyNormalizedToManual = (draft: NormalizedManualDraft) => {
    setManualName(draft.name);
    setManualFoodType(draft.food_type);
    setManualQty(String(draft.quantity));
    setManualUnit(draft.unit);
    setManualRefBasis(draft.ref_basis);
    setManualSugarSource(normalizeSugarSource(draft.sugar_source));
    setIsExact(draft.is_exact);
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
    setSourceMode('manual');
  };

  // Handle preselected date coming from DailySummaryTab
  useEffect(() => {
    if (!preselectedDate) return;
    setLocalDate(preselectedDate);
    onClearPreselectedDate?.();
  }, [preselectedDate, onClearPreselectedDate]);

  // Handle "Copier en libre" coming from MealHistoryTab
  useEffect(() => {
    if (!prefilledManualDraft) return;
    applyNormalizedToManual(prefilledManualDraft);
    onClearPrefilledManualDraft();
    onNotify('Entrée copiée dans le formulaire Manuel.', 'success');
  }, [prefilledManualDraft, onClearPrefilledManualDraft, onNotify]);

  // Handle preselected food coming from Aliments tab
  useEffect(() => {
    if (!preselectedFoodId) return;
    const food = foods.find((f) => f.id === preselectedFoodId);
    setSourceMode('catalog');
    setSelectedRecipeId(null);
    setSelectedFoodId(preselectedFoodId);
    setCatalogQty(food ? String(getDefaultQuantityForFood(food)) : '100');
    onClearPreselectedFood();
  }, [preselectedFoodId, foods, onClearPreselectedFood]);

  // Handle preselected recipe coming from Recettes tab
  useEffect(() => {
    if (!preselectedRecipeId) return;
    setSourceMode('catalog');
    setSelectedFoodId(null);
    setSelectedRecipeId(preselectedRecipeId);
    setCatalogQty('1');
    setRecipeUnit('portion');
    setDecomposeRecipe(false);
    onClearPreselectedRecipe();
  }, [preselectedRecipeId, onClearPreselectedRecipe]);

  // Fetch past meal items via RPC when History mode is active
  useEffect(() => {
    if (sourceMode !== 'history' || historySubMode !== 'items') return;
    let active = true;
    const timer = setTimeout(async () => {
      setLoadingHistory(true);
      try {
        const rows = await searchPastMealItems(profileId, historyQuery, 50);
        if (active) setPastItems(rows);
      } catch {
        if (active) onNotify("Erreur lors de la recherche dans l'historique.", 'error');
      } finally {
        if (active) setLoadingHistory(false);
      }
    }, 150);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [sourceMode, historySubMode, historyQuery, profileId, meals, onNotify]);

  const selectedFood = useMemo(
    () => foods.find((f) => f.id === selectedFoodId) ?? null,
    [foods, selectedFoodId],
  );

  const selectedRecipe = useMemo(
    () => recipes.find((r) => r.id === selectedRecipeId) ?? null,
    [recipes, selectedRecipeId],
  );

  const filteredFoods = useMemo(() => {
    if (catalogFilter === 'Recettes') return [];
    const q = catalogSearch.trim().toLowerCase();
    return foods.filter((f) => {
      const matchesQuery = !q || f.name.toLowerCase().includes(q);
      const matchesCat =
        catalogFilter === 'Tous' || f.categories.includes(catalogFilter);
      return matchesQuery && matchesCat;
    });
  }, [foods, catalogSearch, catalogFilter]);

  const filteredRecipes = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    return recipes.filter((r) => {
      const matchesQuery = !q || r.name.toLowerCase().includes(q);
      const matchesCat =
        catalogFilter === 'Tous' ||
        catalogFilter === 'Recettes' ||
        r.categories.includes(catalogFilter);
      return matchesQuery && matchesCat;
    });
  }, [recipes, catalogSearch, catalogFilter]);

  const filteredPastMeals = useMemo(() => {
    const q = historyQuery.trim().toLowerCase();
    return meals
      .filter((m) => {
        if (!q) return true;
        if (m.title?.toLowerCase().includes(q)) return true;
        return m.items.some((it) => it.name.toLowerCase().includes(q));
      })
      .slice(0, 30);
  }, [meals, historyQuery]);

  const manualRefMacros = useMemo(
    () => ({
      protein: parseDecimalInput(manualMacros.protein),
      calories: parseDecimalInput(manualMacros.calories),
      carbs: parseDecimalInput(manualMacros.carbs),
      sugars: parseDecimalInput(manualMacros.sugars),
      fat: parseDecimalInput(manualMacros.fat),
      saturated_fat: parseDecimalInput(manualMacros.saturated_fat),
      fiber: parseDecimalInput(manualMacros.fiber),
      salt: parseDecimalInput(manualMacros.salt),
    }),
    [manualMacros],
  );

  const manualCalculated = useMemo(
    () =>
      calculateProRataMacros(
        manualRefMacros,
        manualRefBasis,
        parseDecimalInput(manualQty),
      ),
    [manualRefMacros, manualRefBasis, manualQty],
  );

  const mealTotalMacros = useMemo(() => sumMacros(draftItems), [draftItems]);
  const mealAddedSugars = useMemo(() => sumAddedSugars(draftItems), [draftItems]);

  const handleResetNow = () => {
    setLocalDate(getTodayLocalDate());
    setTimeHHmm(getCurrentLocalTime());
    onNotify('Date et heure remises à maintenant.', 'success');
  };

  const handleSelectFood = (food: Food) => {
    setSelectedRecipeId(null);
    setSelectedFoodId(food.id);
    setCatalogQty(String(getDefaultQuantityForFood(food)));
  };

  const handleSelectRecipe = (recipe: RecipeWithItems) => {
    setSelectedFoodId(null);
    setSelectedRecipeId(recipe.id);
    setRecipeUnit('portion');
    setCatalogQty('1');
    setDecomposeRecipe(false);
  };

  const handleAddFromCatalog = () => {
    const qty = parseDecimalInput(catalogQty);
    if (qty <= 0) {
      onNotify('Veuillez saisir une quantité supérieure à 0.', 'error');
      return;
    }

    if (selectedFood) {
      const item = buildDraftMealItemFromFood(selectedFood, qty, isExact);
      setDraftItems((prev) => [...prev, item]);
      onNotify(`${selectedFood.name} ajouté au repas.`, 'success');
      return;
    }

    if (selectedRecipe) {
      const added = buildMealItemsFromRecipe(
        selectedRecipe,
        qty,
        recipeUnit,
        decomposeRecipe,
      );
      setDraftItems((prev) => [...prev, ...added]);
      onNotify(
        decomposeRecipe
          ? `${added.length} ingrédients de « ${selectedRecipe.name} » ajoutés.`
          : `« ${selectedRecipe.name} » ajouté au repas.`,
        'success',
      );
      return;
    }

    onNotify('Sélectionnez un aliment ou une recette.', 'error');
  };

  const handleManualMacroChange = (key: MacroKey, value: string) => {
    setManualMacros((prev) => ({ ...prev, [key]: value }));
  };

  const handleAiParsed = (data: ParsedAiFoodData) => {
    if (data.name) setManualName(data.name);
    setManualFoodType(data.food_type);
    setManualRefBasis(data.ref_basis);
    setManualSugarSource(normalizeSugarSource(data.sugar_source));
    if (data.ref_basis === 'per_unit') {
      setManualUnit('unité');
      setManualQty(
        data.default_quantity != null ? String(data.default_quantity) : '1',
      );
    } else {
      setManualUnit(data.food_type === 'drink' ? 'ml' : 'g');
      setManualQty(
        data.default_quantity != null ? String(data.default_quantity) : '100',
      );
    }
    setManualDefaultQty(
      data.default_quantity != null ? String(data.default_quantity) : '',
    );
    setManualDefaultLabel(data.default_label ?? '');
    if (data.categories.length > 0) setManualCategories(data.categories);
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

  const toggleManualCategory = (cat: string) => {
    setManualCategories((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat],
    );
  };

  const handleAddManual = async () => {
    const trimmedName = manualName.trim();
    if (!trimmedName) {
      onNotify("Veuillez saisir le nom de l'aliment.", 'error');
      return;
    }
    const qty = parseDecimalInput(manualQty);
    if (qty <= 0) {
      onNotify('Veuillez saisir une quantité supérieure à 0.', 'error');
      return;
    }

    let foodId: string | null = null;
    if (saveToCatalog) {
      const trimmedDefaultQty = manualDefaultQty.trim();
      if (trimmedDefaultQty !== '') {
        const parsedDefaultQty = Number(
          trimmedDefaultQty.replace(/\s+/g, '').replace(',', '.'),
        );
        if (!Number.isFinite(parsedDefaultQty) || parsedDefaultQty <= 0) {
          onNotify(
            'La quantité par défaut doit être strictement supérieure à 0 (ou laissée vide).',
            'error',
          );
          return;
        }
      }
      const defaults = normalizeFoodDefaults(trimmedDefaultQty, manualDefaultLabel);
      try {
        const created = await onCreateFood({
          name: trimmedName,
          food_type: manualFoodType,
          ref_basis: manualRefBasis,
          sugar_source: manualSugarSource,
          categories: manualCategories,
          default_quantity: defaults.default_quantity,
          default_label: defaults.default_label,
          ...manualRefMacros,
        });
        foodId = created.id;
      } catch {
        onNotify("Impossible d'enregistrer dans le catalogue.", 'error');
        return;
      }
    }

    const draft: DraftMealItem = {
      clientId: generateClientId(),
      food_id: foodId,
      recipe_id: null,
      name: trimmedName,
      food_type: manualFoodType,
      quantity: qty,
      unit: manualUnit,
      is_exact: isExact,
      sugar_source: manualSugarSource,
      ...manualCalculated,
      baseQuantity: manualRefBasis === 'per_100' ? 100 : 1,
      baseMacros: manualRefMacros,
    };

    setDraftItems((prev) => [...prev, draft]);
    setManualName('');
    setManualSugarSource('added');
    setManualMacros({ ...EMPTY_MACRO_STRINGS });
    setSaveToCatalog(false);
    setManualCategories([]);
    setManualDefaultQty('');
    setManualDefaultLabel('');
    onNotify(
      foodId
        ? `${trimmedName} ajouté au repas et au catalogue partagé.`
        : `${trimmedName} ajouté au repas.`,
      'success',
    );
  };

  const handleAddPastItem = (row: PastMealItemRow) => {
    const macros = extractMacros(row);
    const anchor = resolveItemMacroAnchor({
      quantity: row.quantity,
      unit: row.unit,
      ...macros,
    });
    const draft: DraftMealItem = {
      clientId: generateClientId(),
      food_id: row.food_id,
      recipe_id: row.recipe_id,
      name: row.name,
      food_type: row.food_type,
      quantity: row.quantity,
      unit: row.unit,
      is_exact: row.is_exact,
      sugar_source: normalizeSugarSource(row.sugar_source),
      ...macros,
      baseQuantity: anchor.anchorQuantity,
      baseMacros: anchor.anchorMacros,
    };
    setDraftItems((prev) => [...prev, draft]);
    onNotify(`${row.name} ajouté au repas.`, 'success');
  };

  const handleLoadPastMeal = (meal: MealWithItems) => {
    const loaded = meal.items.map((it) => buildDraftMealItemFromMealItem(it));
    setDraftItems(loaded);
    setQtyInputs({});
    setMealTitle(meal.title ?? '');
    setNote(meal.note ?? '');
    setIsExact(meal.is_exact);
    onNotify(`Repas « ${deriveMealTitle(meal.items, meal.title)} » chargé.`, 'success');
  };

  const handleDraftQtyChange = (clientId: string, rawQty: string) => {
    setQtyInputs((prev) => ({ ...prev, [clientId]: rawQty }));
    const newQty = parseDecimalInput(rawQty);
    setDraftItems((prev) =>
      prev.map((item) =>
        item.clientId === clientId ? updateDraftItemQuantity(item, newQty) : item,
      ),
    );
  };

  const handleDraftQtyBlur = (clientId: string) => {
    setQtyInputs((prev) => {
      if (!(clientId in prev)) return prev;
      const next = { ...prev };
      delete next[clientId];
      return next;
    });
  };

  const handleRemoveDraftItem = (clientId: string) => {
    setDraftItems((prev) => prev.filter((item) => item.clientId !== clientId));
    handleDraftQtyBlur(clientId);
  };

  const handleCopyMealPrompt = async () => {
    try {
      await navigator.clipboard.writeText(AI_MEAL_JSON_PROMPT);
      onNotify('Prompt repas IA copié dans le presse-papiers.', 'success');
    } catch {
      onNotify("Impossible d'accéder au presse-papiers.", 'error');
    }
  };

  const handleApplyMealJson = (text: string): boolean => {
    const result = parseMealJsonImport(text);
    if (!result.ok) {
      setMealPasteError(result.error);
      onNotify(result.error, 'error');
      return false;
    }

    const merged = mergeMealJsonImportIntoDraft({
      existingItems: draftItems,
      existingTitle: mealTitle,
      existingIsExact: isExact,
      imported: result.data,
    });

    setDraftItems(merged.items);
    setMealTitle(merged.mealTitle);
    setIsExact(merged.isExact);
    setMealPasteError('');
    setRawMealPaste('');
    setMealPasteModalOpen(false);
    onNotify(formatMealImportToast(merged), 'success');
    return true;
  };

  const handlePasteMealJson = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) {
        setMealPasteModalOpen(true);
        return;
      }
      const ok = handleApplyMealJson(text);
      if (!ok) {
        setRawMealPaste(text);
        setMealPasteModalOpen(true);
      }
    } catch {
      // Clipboard API unavailable/denied on some mobile browsers: open manual paste modal
      setMealPasteModalOpen(true);
    }
  };

  const handleSaveCurrentMeal = async () => {
    if (draftItems.length === 0) {
      onNotify('Ajoutez au moins un aliment avant d’enregistrer.', 'error');
      return;
    }
    setSavingMeal(true);
    try {
      const mealIsExact = draftItems.every((it) => it.is_exact);
      const consumedAt = buildConsumedAtISO(localDate, timeHHmm);
      await onSaveMeal(
        {
          title: deriveMealTitle(draftItems, mealTitle),
          consumed_at: consumedAt,
          local_date: localDate,
          is_exact: mealIsExact,
          note: note.trim() || null,
        },
        draftItems.map((it) => ({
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
      setDraftItems([]);
      setQtyInputs({});
      setMealTitle('');
      setNote('');
      setTimeHHmm(getCurrentLocalTime());
      onNotify('Repas enregistré dans l’historique !', 'success');
    } catch {
      onNotify('Erreur lors de l’enregistrement du repas.', 'error');
    } finally {
      setSavingMeal(false);
    }
  };

  const catalogEmpty = foods.length === 0 && recipes.length === 0;

  return (
    <div className="space-y-4">
      {/* Mini-bandeau calorique discret */}
      {todayCaloriesSummary?.baseline && todayCaloriesSummary.baseline > 0 && (
        (() => {
          const remaining = Math.round(
            todayCaloriesSummary.baseline - todayCaloriesSummary.ingested,
          );
          const isSurplus = remaining < 0;
          return (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#27272a] bg-[#121216] px-3.5 py-2 text-[11px] tabular-nums">
              <span className="text-zinc-400">
                Ingéré aujourd&apos;hui :{' '}
                <strong className="text-white">
                  {formatNumber(todayCaloriesSummary.ingested, 0)}
                </strong>{' '}
                / {formatNumber(todayCaloriesSummary.baseline, 0)} kcal
              </span>
              <span
                className={`font-bold ${
                  isSurplus ? 'text-red-400' : 'text-[#10b981]'
                }`}
              >
                {isSurplus
                  ? `+${formatNumber(Math.abs(remaining), 0)} kcal de surplus`
                  : `reste ${formatNumber(remaining, 0)} kcal`}
              </span>
            </div>
          );
        })()
      )}

      {/* 1. Date & Heure */}
      <section className="rounded-3xl border border-[#27272a] bg-[#121216] p-3.5">
        <div className="flex items-center gap-2">
          <div className="flex-1">
            <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
              Date
            </label>
            <input
              type="date"
              value={localDate}
              onChange={(e) => setLocalDate(e.target.value)}
              className="w-full rounded-xl border border-[#27272a] bg-zinc-950 px-3 py-2 text-xs font-medium text-white outline-none focus:border-[#10b981]"
            />
          </div>
          <div className="w-28">
            <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
              Heure
            </label>
            <input
              type="time"
              value={timeHHmm}
              onChange={(e) => setTimeHHmm(e.target.value)}
              className="w-full rounded-xl border border-[#27272a] bg-zinc-950 px-3 py-2 text-xs font-medium text-white outline-none focus:border-[#10b981]"
            />
          </div>
          <div className="pt-4">
            <button
              type="button"
              onClick={handleResetNow}
              title="Remettre à maintenant"
              className="flex h-9 w-9 items-center justify-center rounded-full bg-[#10b981] text-black shadow-lg shadow-[#10b981]/25 transition active:scale-95"
            >
              <RotateCw className="h-4 w-4" />
            </button>
          </div>
        </div>
      </section>

      {/* 2. Composer mon repas */}
      <section className="rounded-3xl border border-[#27272a] bg-[#121216] p-4">
        <div className="mb-3 space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white">Composer mon repas</h2>
            <span className="rounded-full border border-[#27272a] bg-zinc-900 px-2.5 py-0.5 text-[10px] font-medium text-zinc-400">
              {draftItems.length} élément{draftItems.length > 1 ? 's' : ''}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={handleCopyMealPrompt}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#27272a] bg-zinc-900 px-2.5 py-1.5 text-[11px] font-medium text-zinc-200 transition hover:border-zinc-600"
            >
              <Copy className="h-3 w-3 text-[#10b981]" />
              Copier prompt repas
            </button>
            <button
              type="button"
              onClick={handlePasteMealJson}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#27272a] bg-zinc-900 px-2.5 py-1.5 text-[11px] font-medium text-zinc-200 transition hover:border-zinc-600"
            >
              <ClipboardPaste className="h-3 w-3 text-[#38bdf8]" />
              Coller repas JSON
            </button>
          </div>
        </div>

        {draftItems.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#27272a] bg-zinc-950/50 px-4 py-6 text-center">
            <Utensils className="mb-2 h-6 w-6 text-zinc-600" />
            <p className="text-xs text-zinc-400">
              Aucun aliment ajouté pour le moment. Votre repas est vide.
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {draftItems.map((item) => (
              <div
                key={item.clientId}
                className="rounded-2xl border border-[#27272a] bg-zinc-950/70 p-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate text-xs font-semibold text-white">
                        {item.name}
                      </span>
                      {item.is_exact ? (
                        <span className="inline-flex items-center gap-0.5 rounded-full bg-[#10b981]/15 px-1.5 py-0.5 text-[9px] font-semibold text-[#10b981]">
                          <Check className="h-2.5 w-2.5" />
                          Sûr
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-0.5 rounded-full bg-[#9333ea]/20 px-1.5 py-0.5 text-[9px] font-semibold text-purple-300">
                          Estimation
                        </span>
                      )}
                      {item.sugars > 0 && (
                        <SugarSourceBadge
                          source={item.sugar_source}
                          short
                          onClick={() =>
                            setDraftItems((prev) =>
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
                    <div className="mt-1">
                      <MacroSummaryRow macros={extractMacros(item)} compact />
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <div className="flex items-center rounded-xl border border-[#27272a] bg-[#121216] px-2 py-1">
                      <input
                        type="text"
                        inputMode="decimal"
                        value={qtyInputs[item.clientId] ?? String(item.quantity)}
                        onChange={(e) =>
                          handleDraftQtyChange(item.clientId, e.target.value)
                        }
                        onBlur={() => handleDraftQtyBlur(item.clientId)}
                        aria-label={`Quantité pour ${item.name}`}
                        className="w-16 bg-transparent text-right text-[16px] font-semibold tabular-nums text-white outline-none"
                      />
                      <span className="ml-1 text-[10px] text-zinc-400">
                        {item.unit}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setEditingDraftItem(item)}
                      aria-label={`Éditer macros de ${item.name}`}
                      title="Éditer macros"
                      className="rounded-xl p-1.5 text-zinc-400 transition hover:bg-zinc-800 hover:text-[#10b981]"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveDraftItem(item.clientId)}
                      aria-label={`Supprimer ${item.name}`}
                      className="rounded-xl p-1.5 text-zinc-500 transition hover:bg-red-500/15 hover:text-red-400"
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

      {/* 3. Sélecteur de source & Précision */}
      <section className="space-y-3 rounded-3xl border border-[#27272a] bg-[#121216] p-4">
        <div className="grid grid-cols-3 rounded-2xl border border-[#27272a] bg-zinc-950 p-1">
          {(
            [
              { id: 'catalog', label: 'Catalogue' },
              { id: 'manual', label: 'Manuel' },
              { id: 'history', label: 'Historique' },
            ] as const
          ).map((mode) => (
            <button
              key={mode.id}
              type="button"
              onClick={() => setSourceMode(mode.id)}
              className={`rounded-xl py-2 text-xs font-semibold transition ${
                sourceMode === mode.id
                  ? 'bg-[#10b981] text-black shadow'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              {mode.label}
            </button>
          ))}
        </div>

        {/* Segmented control Précision */}
        {sourceMode !== 'history' && (
          <div className="grid grid-cols-2 rounded-2xl border border-[#27272a] bg-zinc-950 p-1">
            <button
              type="button"
              onClick={() => setIsExact(true)}
              className={`flex items-center justify-center gap-1 rounded-xl py-1.5 text-[11px] font-semibold transition ${
                isExact
                  ? 'bg-[#10b981]/20 text-[#10b981]'
                  : 'text-zinc-400'
              }`}
            >
              <Check className="h-3 w-3" />
              Valeur Exacte
            </button>
            <button
              type="button"
              onClick={() => setIsExact(false)}
              className={`flex items-center justify-center gap-1 rounded-xl py-1.5 text-[11px] font-semibold transition ${
                !isExact
                  ? 'bg-[#9333ea]/25 text-purple-300'
                  : 'text-zinc-400'
              }`}
            >
              <Sparkles className="h-3 w-3" />
              Estimation (IA / Café...)
            </button>
          </div>
        )}

        {/* Mode CATALOGUE */}
        {sourceMode === 'catalog' && (
          <div className="space-y-3">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
              <input
                type="text"
                value={catalogSearch}
                onChange={(e) => setCatalogSearch(e.target.value)}
                placeholder="Rechercher un aliment ou une recette..."
                className="w-full rounded-2xl border border-[#27272a] bg-zinc-950 py-2.5 pl-9 pr-3 text-xs text-white placeholder-zinc-500 outline-none focus:border-[#10b981]"
              />
            </div>

            <div className="flex gap-1.5 overflow-x-auto pb-1 no-scrollbar">
              {['Tous', 'Recettes', ...FOOD_CATEGORIES].map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCatalogFilter(cat)}
                  className={`shrink-0 rounded-full border px-3 py-1 text-[11px] font-medium transition ${
                    catalogFilter === cat
                      ? 'border-[#10b981] bg-[#10b981] text-black'
                      : 'border-[#27272a] bg-zinc-950 text-zinc-400 hover:text-white'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            {catalogEmpty ? (
              <div className="rounded-2xl border border-dashed border-[#27272a] bg-zinc-950/60 p-5 text-center">
                <p className="text-xs font-medium text-zinc-300">
                  Le catalogue partagé est vide pour l&apos;instant.
                </p>
                <p className="mt-1 text-[11px] text-zinc-500">
                  Ajoutez votre premier aliment en mode Manuel ou créez une
                  recette partagée.
                </p>
                <div className="mt-3 flex flex-wrap justify-center gap-2">
                  <button
                    type="button"
                    onClick={onOpenFoodsTab}
                    className="rounded-xl bg-[#10b981]/15 px-3 py-1.5 text-[11px] font-semibold text-[#10b981]"
                  >
                    Ouvrir Aliments
                  </button>
                  <button
                    type="button"
                    onClick={() => setSourceMode('manual')}
                    className="rounded-xl border border-[#27272a] bg-zinc-900 px-3 py-1.5 text-[11px] font-semibold text-zinc-200"
                  >
                    Aller à Manuel
                  </button>
                  <button
                    type="button"
                    onClick={onOpenRecipesTab}
                    className="rounded-xl border border-[#27272a] bg-zinc-900 px-3 py-1.5 text-[11px] font-semibold text-zinc-200"
                  >
                    Ouvrir Recettes
                  </button>
                </div>
              </div>
            ) : filteredFoods.length === 0 && filteredRecipes.length === 0 ? (
              <p className="py-4 text-center text-xs text-zinc-500">
                Aucun résultat pour ce filtre.
              </p>
            ) : (
              <div className="max-h-56 space-y-1.5 overflow-y-auto pr-0.5">
                {filteredRecipes.map((recipe) => {
                  const stats = computeRecipeStats(recipe);
                  const isSelected = selectedRecipeId === recipe.id;
                  return (
                    <div
                      key={`r-${recipe.id}`}
                      onClick={() => handleSelectRecipe(recipe)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          handleSelectRecipe(recipe);
                        }
                      }}
                      className={`cursor-pointer rounded-2xl border p-2.5 transition ${
                        isSelected
                          ? 'border-[#10b981] bg-[#10b981]/10'
                          : 'border-[#27272a] bg-zinc-950/70 hover:border-zinc-700'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <BookOpen className="h-3.5 w-3.5 shrink-0 text-[#10b981]" />
                          <span className="truncate text-xs font-semibold text-white">
                            {recipe.name}
                          </span>
                          <span className="shrink-0 rounded-full bg-zinc-800 px-1.5 py-0.5 text-[9px] text-zinc-300">
                            Recette
                          </span>
                        </div>
                        {!stats.isExact && (
                          <span className="shrink-0 rounded-full bg-[#9333ea]/20 px-1.5 py-0.5 text-[9px] font-semibold text-purple-300">
                            Est.
                          </span>
                        )}
                      </div>
                      <div className="mt-1 flex items-center justify-between gap-2">
                        <MacroSummaryRow macros={stats.perServingMacros} compact />
                        <span className="shrink-0 text-[10px] text-zinc-500">
                          / portion
                        </span>
                      </div>
                    </div>
                  );
                })}

                {filteredFoods.map((food) => {
                  const isSelected = selectedFoodId === food.id;
                  return (
                    <div
                      key={`f-${food.id}`}
                      onClick={() => handleSelectFood(food)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          handleSelectFood(food);
                        }
                      }}
                      className={`cursor-pointer rounded-2xl border p-2.5 transition ${
                        isSelected
                          ? 'border-[#10b981] bg-[#10b981]/10'
                          : 'border-[#27272a] bg-zinc-950/70 hover:border-zinc-700'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <span className="truncate text-xs font-semibold text-white">
                            {food.name}
                          </span>
                          {(() => {
                            const defaultBadge = formatFoodDefaultBadge(food);
                            if (!defaultBadge) return null;
                            return (
                              <span className="shrink-0 text-[10px] font-medium tabular-nums text-zinc-400">
                                {defaultBadge}
                              </span>
                            );
                          })()}
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <span className="text-[10px] text-zinc-500">
                            {food.ref_basis === 'per_unit'
                              ? '/ 1 unité'
                              : food.food_type === 'drink'
                                ? '/ 100ml'
                                : '/ 100g'}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setEditingFood(food);
                            }}
                            aria-label={`Modifier ${food.name}`}
                            className="rounded-lg p-1 text-zinc-500 hover:bg-zinc-800 hover:text-white"
                          >
                            <Pencil className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                      <div className="mt-1">
                        <MacroSummaryRow macros={extractMacros(food)} compact />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Panneau de quantité quand un aliment ou une recette est sélectionné */}
            {(selectedFood || selectedRecipe) && (
              <div className="space-y-2.5 rounded-2xl border border-[#10b981]/40 bg-[#10b981]/5 p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-xs font-semibold text-white">
                    {selectedFood?.name ?? selectedRecipe?.name}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      inputMode="decimal"
                      value={catalogQty}
                      onChange={(e) => setCatalogQty(e.target.value)}
                      className="w-20 rounded-xl border border-[#27272a] bg-zinc-950 px-2.5 py-1.5 text-right text-xs font-semibold tabular-nums text-white outline-none focus:border-[#10b981]"
                    />
                    {selectedRecipe ? (
                      <select
                        value={recipeUnit}
                        onChange={(e) => {
                          const nextUnit = e.target.value as 'portion' | 'g' | 'ml';
                          setRecipeUnit(nextUnit);
                          if (nextUnit === 'portion') {
                            setCatalogQty('1');
                          } else {
                            setCatalogQty(
                              String(selectedRecipe.total_weight_g ?? 100),
                            );
                          }
                        }}
                        className="rounded-xl border border-[#27272a] bg-zinc-950 px-2 py-1.5 text-xs text-white outline-none"
                      >
                        <option value="portion">portion</option>
                        {selectedRecipe.total_weight_g &&
                          selectedRecipe.total_weight_g > 0 && (
                            <option
                              value={selectedRecipe.is_liquid ? 'ml' : 'g'}
                            >
                              {selectedRecipe.is_liquid ? 'ml' : 'g'}
                            </option>
                          )}
                      </select>
                    ) : (
                      <span className="text-xs text-zinc-400">
                        {selectedFood?.ref_basis === 'per_unit'
                          ? 'unité'
                          : selectedFood?.food_type === 'drink'
                            ? 'ml'
                            : 'g'}
                      </span>
                    )}
                  </div>
                </div>

                {selectedRecipe && (
                  <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-[#27272a] bg-zinc-950/70 px-3 py-2 text-[11px] text-zinc-300">
                    <input
                      type="checkbox"
                      checked={decomposeRecipe}
                      onChange={(e) => setDecomposeRecipe(e.target.checked)}
                      className="h-3.5 w-3.5 accent-[#10b981]"
                    />
                    <span>
                      Décomposer les ingrédients ({selectedRecipe.items.length})
                      pour ajuster un dosage
                    </span>
                  </label>
                )}

                <button
                  type="button"
                  onClick={handleAddFromCatalog}
                  className="flex w-full items-center justify-center gap-1.5 rounded-2xl bg-[#10b981] py-2.5 text-xs font-bold text-black transition active:scale-[0.99]"
                >
                  <Plus className="h-4 w-4" />
                  Ajouter l&apos;aliment au repas
                </button>
              </div>
            )}
          </div>
        )}

        {/* Mode MANUEL */}
        {sourceMode === 'manual' && (
          <div className="space-y-3">
            <input
              type="text"
              value={manualName}
              onChange={(e) => setManualName(e.target.value)}
              placeholder="Nom de l'aliment"
              className="w-full rounded-2xl border border-[#27272a] bg-zinc-950 px-3.5 py-2.5 text-xs text-white placeholder-zinc-500 outline-none focus:border-[#10b981]"
            />

            <div className="grid grid-cols-2 rounded-2xl border border-[#27272a] bg-zinc-950 p-1">
              <button
                type="button"
                onClick={() => {
                  setManualFoodType('solid');
                  if (manualUnit === 'ml') setManualUnit('g');
                }}
                className={`rounded-xl py-1.5 text-xs font-medium transition ${
                  manualFoodType === 'solid'
                    ? 'bg-zinc-800 text-white'
                    : 'text-zinc-400'
                }`}
              >
                Solide (g)
              </button>
              <button
                type="button"
                onClick={() => {
                  setManualFoodType('drink');
                  if (manualUnit === 'g') setManualUnit('ml');
                }}
                className={`rounded-xl py-1.5 text-xs font-medium transition ${
                  manualFoodType === 'drink'
                    ? 'bg-zinc-800 text-white'
                    : 'text-zinc-400'
                }`}
              >
                Boisson (ml)
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                  Quantité consommée
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    inputMode="decimal"
                    value={manualQty}
                    onChange={(e) => setManualQty(e.target.value)}
                    className="w-full rounded-xl border border-[#27272a] bg-zinc-950 px-3 py-2 text-xs font-semibold tabular-nums text-white outline-none focus:border-[#10b981]"
                  />
                  <select
                    value={manualUnit}
                    onChange={(e) => setManualUnit(e.target.value as ItemUnit)}
                    className="rounded-xl border border-[#27272a] bg-zinc-950 px-2 py-2 text-xs text-white outline-none"
                  >
                    {ITEM_UNITS.filter((u) => u !== 'portion').map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                  Base de référence
                </label>
                <div className="grid grid-cols-2 rounded-xl border border-[#27272a] bg-zinc-950 p-0.5">
                  <button
                    type="button"
                    onClick={() => setManualRefBasis('per_100')}
                    className={`rounded-lg py-1.5 text-[10px] font-semibold transition ${
                      manualRefBasis === 'per_100'
                        ? 'bg-[#10b981]/20 text-[#10b981]'
                        : 'text-zinc-400'
                    }`}
                  >
                    100g/ml
                  </button>
                  <button
                    type="button"
                    onClick={() => setManualRefBasis('per_unit')}
                    className={`rounded-lg py-1.5 text-[10px] font-semibold transition ${
                      manualRefBasis === 'per_unit'
                        ? 'bg-[#10b981]/20 text-[#10b981]'
                        : 'text-zinc-400'
                    }`}
                  >
                    1 Unité
                  </button>
                </div>
              </div>
            </div>

            <MacroInputsGrid
              values={manualMacros}
              onChange={handleManualMacroChange}
              onAiParsed={handleAiParsed}
              onNotify={onNotify}
              refLabel={
                manualRefBasis === 'per_100' ? 'pour 100g / 100ml' : 'par 1 unité'
              }
            />

            <SugarSourceSelector
              value={manualSugarSource}
              onChange={setManualSugarSource}
            />

            {/* Option enregistrement catalogue partagé */}
            <div className="space-y-2 rounded-2xl border border-[#27272a] bg-zinc-950/60 p-3">
              <label className="flex cursor-pointer items-center gap-2 text-xs text-zinc-200">
                <input
                  type="checkbox"
                  checked={saveToCatalog}
                  onChange={(e) => setSaveToCatalog(e.target.checked)}
                  className="h-4 w-4 accent-[#10b981]"
                />
                Enregistrer aussi dans le catalogue partagé
              </label>
              {saveToCatalog && (
                <div className="space-y-2.5 pt-1">
                  <div className="flex flex-wrap gap-1.5">
                    {FOOD_CATEGORIES.map((cat) => {
                      const active = manualCategories.includes(cat);
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => toggleManualCategory(cat)}
                          className={`rounded-full border px-2.5 py-0.5 text-[10px] font-medium ${
                            active
                              ? 'border-[#10b981] bg-[#10b981]/20 text-[#10b981]'
                              : 'border-[#27272a] bg-zinc-900 text-zinc-400'
                          }`}
                        >
                          {cat}
                        </button>
                      );
                    })}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="mb-1 block text-[10px] font-medium text-zinc-500">
                        Quantité par défaut
                      </label>
                      <div className="flex items-center gap-1.5 rounded-xl border border-[#27272a] bg-zinc-950 px-2.5 py-1.5 focus-within:border-[#10b981]">
                        <input
                          type="text"
                          inputMode="decimal"
                          value={manualDefaultQty}
                          onChange={(e) => setManualDefaultQty(e.target.value)}
                          placeholder="ex. 250"
                          className="w-full bg-transparent text-[16px] font-semibold tabular-nums text-white placeholder-zinc-600 outline-none"
                        />
                        <span className="shrink-0 text-[10px] text-zinc-400">
                          {manualRefBasis === 'per_unit'
                            ? 'unité'
                            : manualFoodType === 'drink'
                              ? 'ml'
                              : 'g'}
                        </span>
                      </div>
                    </div>
                    <div>
                      <label className="mb-1 block text-[10px] font-medium text-zinc-500">
                        Mini-label portion
                      </label>
                      <input
                        type="text"
                        maxLength={MAX_FOOD_DEFAULT_LABEL_LENGTH}
                        value={manualDefaultLabel}
                        disabled={!manualDefaultQty.trim()}
                        onChange={(e) => setManualDefaultLabel(e.target.value)}
                        placeholder="ex. 1 canette"
                        className="w-full rounded-xl border border-[#27272a] bg-zinc-950 px-2.5 py-1.5 text-[16px] text-white placeholder-zinc-600 outline-none focus:border-[#10b981] disabled:opacity-40"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Encart orange/brun APPORTS TOTAUX CALCULÉS AU PRO RATA */}
            <div className="rounded-2xl border border-[#f97316]/40 bg-[#431407]/30 p-3">
              <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-[#fb923c]">
                Apports totaux calculés au pro rata ({manualQty || '0'} {manualUnit})
              </p>
              <MacroSummaryRow
                macros={manualCalculated}
                showAll
                sugarSource={manualSugarSource}
              />
            </div>

            <button
              type="button"
              onClick={handleAddManual}
              className="flex w-full items-center justify-center gap-1.5 rounded-2xl bg-[#10b981] py-2.5 text-xs font-bold text-black transition active:scale-[0.99]"
            >
              <Plus className="h-4 w-4" />
              Ajouter l&apos;aliment au repas
            </button>
          </div>
        )}

        {/* Mode HISTORIQUE */}
        {sourceMode === 'history' && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 rounded-xl border border-[#27272a] bg-zinc-950 p-1">
              <button
                type="button"
                onClick={() => setHistorySubMode('items')}
                className={`rounded-lg py-1.5 text-[11px] font-semibold transition ${
                  historySubMode === 'items'
                    ? 'bg-zinc-800 text-white'
                    : 'text-zinc-400'
                }`}
              >
                Aliments passés
              </button>
              <button
                type="button"
                onClick={() => setHistorySubMode('meals')}
                className={`rounded-lg py-1.5 text-[11px] font-semibold transition ${
                  historySubMode === 'meals'
                    ? 'bg-zinc-800 text-white'
                    : 'text-zinc-400'
                }`}
              >
                Repas complets
              </button>
            </div>

            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
              <input
                type="text"
                value={historyQuery}
                onChange={(e) => setHistoryQuery(e.target.value)}
                placeholder={
                  historySubMode === 'items'
                    ? 'Rechercher une entrée passée (max 50)...'
                    : 'Rechercher un repas passé...'
                }
                className="w-full rounded-2xl border border-[#27272a] bg-zinc-950 py-2.5 pl-9 pr-3 text-xs text-white placeholder-zinc-500 outline-none focus:border-[#10b981]"
              />
            </div>

            {historySubMode === 'items' ? (
              loadingHistory ? (
                <p className="py-4 text-center text-xs text-zinc-500">
                  Recherche en cours...
                </p>
              ) : pastItems.length === 0 ? (
                <div className="flex flex-col items-center py-6 text-center text-zinc-500">
                  <History className="mb-1.5 h-5 w-5" />
                  <p className="text-xs">Aucune entrée passée trouvée.</p>
                </div>
              ) : (
                <div className="max-h-64 space-y-1.5 overflow-y-auto pr-0.5">
                  {pastItems.map((row) => (
                    <div
                      key={row.id}
                      className="flex items-center justify-between gap-2 rounded-2xl border border-[#27272a] bg-zinc-950/70 p-2.5"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-xs font-semibold text-white">
                            {row.name}
                          </span>
                          {!row.is_exact && (
                            <span className="shrink-0 rounded-full bg-[#9333ea]/20 px-1.5 py-0.5 text-[9px] font-semibold text-purple-300">
                              Est.
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 text-[10px] text-zinc-500">
                          {formatNumber(row.quantity, 1)} {row.unit} ·{' '}
                          {formatFrenchShortDate(row.local_date)}
                        </div>
                        <div className="mt-1">
                          <MacroSummaryRow macros={extractMacros(row)} compact />
                        </div>
                      </div>
                      <div className="flex shrink-0 flex-col gap-1">
                        <button
                          type="button"
                          onClick={() => handleAddPastItem(row)}
                          className="rounded-xl bg-[#10b981]/15 px-2.5 py-1.5 text-[11px] font-semibold text-[#10b981] hover:bg-[#10b981]/25"
                        >
                          + Ajouter
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            applyNormalizedToManual(
                              normalizePastItemToManualDraft(row),
                            );
                            onNotify(
                              'Entrée copiée dans le formulaire Manuel.',
                              'success',
                            );
                          }}
                          className="rounded-xl border border-[#27272a] bg-zinc-900 px-2 py-1 text-[10px] font-medium text-[#38bdf8] hover:border-[#38bdf8]/50"
                        >
                          Copier en libre
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )
            ) : filteredPastMeals.length === 0 ? (
              <p className="py-6 text-center text-xs text-zinc-500">
                Aucun repas passé trouvé.
              </p>
            ) : (
              <div className="max-h-64 space-y-2 overflow-y-auto pr-0.5">
                {filteredPastMeals.map((meal) => {
                  const total = sumMacros(meal.items);
                  return (
                    <div
                      key={meal.id}
                      className="flex items-center justify-between gap-2 rounded-2xl border border-[#27272a] bg-zinc-950/70 p-2.5"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-semibold text-white">
                          {deriveMealTitle(meal.items, meal.title)}
                        </div>
                        <div className="text-[10px] text-zinc-500">
                          {formatFrenchShortDate(meal.local_date)} ·{' '}
                          {meal.items.length} aliment
                          {meal.items.length > 1 ? 's' : ''}
                        </div>
                        <div className="mt-1">
                          <MacroSummaryRow macros={total} compact />
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleLoadPastMeal(meal)}
                        className="shrink-0 rounded-xl bg-[#10b981]/15 px-2.5 py-1.5 text-[11px] font-semibold text-[#10b981]"
                      >
                        Charger
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </section>

      {/* 4. Bas du formulaire : Synthèse & Enregistrement */}
      <section className="space-y-3 rounded-3xl border border-[#27272a] bg-[#121216] p-4">
        <label className="flex cursor-pointer items-center justify-between text-xs text-zinc-300">
          <span>Afficher l&apos;estimation totale du repas</span>
          <input
            type="checkbox"
            checked={showTotalEstimation}
            onChange={(e) => setShowTotalEstimation(e.target.checked)}
            className="h-4 w-4 accent-[#10b981]"
          />
        </label>

        {showTotalEstimation && (
          <div className="rounded-2xl border border-[#10b981]/30 bg-zinc-950/60 p-3">
            <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#10b981]">
              Synthèse du Repas
            </h3>
            <MacroSummaryRow
              macros={mealTotalMacros}
              showAll
              addedSugars={mealAddedSugars}
            />
          </div>
        )}

        <input
          type="text"
          value={mealTitle}
          onChange={(e) => setMealTitle(e.target.value)}
          placeholder="Titre du repas (optionnel, auto-généré si vide)"
          className="w-full rounded-2xl border border-[#27272a] bg-zinc-950 px-3.5 py-2.5 text-xs text-white placeholder-zinc-500 outline-none focus:border-[#10b981]"
        />

        <textarea
          rows={2}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Note / Commentaire (optionnel)"
          className="w-full rounded-2xl border border-[#27272a] bg-zinc-950 px-3.5 py-2 text-xs text-white placeholder-zinc-500 outline-none focus:border-[#10b981]"
        />

        <button
          type="button"
          onClick={handleSaveCurrentMeal}
          disabled={savingMeal || draftItems.length === 0}
          className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#10b981] py-3.5 text-sm font-bold text-black shadow-lg shadow-[#10b981]/20 transition active:scale-[0.99] disabled:opacity-40"
        >
          <Check className="h-4 w-4" />
          {savingMeal ? 'Enregistrement...' : 'Enregistrer le Repas'}
        </button>

        <button
          type="button"
          disabled={draftItems.length === 0}
          onClick={() => onSaveAsRecipe(draftItems, mealTitle)}
          className="flex w-full items-center justify-center gap-1.5 rounded-2xl border border-[#27272a] bg-zinc-950 py-2.5 text-xs font-medium text-zinc-300 transition hover:border-zinc-600 disabled:opacity-40"
        >
          <BookOpen className="h-3.5 w-3.5 text-[#10b981]" />
          Enregistrer aussi comme recette
        </button>
      </section>

      <EditFoodModal
        food={editingFood}
        profileId={profileId}
        onClose={() => setEditingFood(null)}
        onSave={onUpdateFood}
        onDelete={async (id) => {
          await onDeleteFood(id);
          if (selectedFoodId === id) setSelectedFoodId(null);
          onNotify('Aliment supprimé du catalogue partagé.', 'success');
        }}
        onNotify={onNotify}
      />

      <EditItemMacrosModal
        open={Boolean(editingDraftItem)}
        item={editingDraftItem}
        availableUnits={ITEM_UNITS}
        onClose={() => setEditingDraftItem(null)}
        onSave={(edited) => {
          if (!editingDraftItem) return;
          const targetId = editingDraftItem.clientId;
          setDraftItems((prev) =>
            prev.map((it) =>
              it.clientId === targetId
                ? applyManualMacroEdit(it, {
                    ...edited,
                    unit: edited.unit as ItemUnit,
                  })
                : it,
            ),
          );
          handleDraftQtyBlur(targetId);
          onNotify('Macros mises à jour pour cette entrée.', 'success');
        }}
        onNotify={onNotify}
      />

      {mealPasteModalOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-3 backdrop-blur-sm sm:items-center">
          <div className="w-full max-w-md rounded-3xl border border-[#27272a] bg-[#121216] p-4 shadow-2xl">
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white">
                Coller le JSON du repas complet
              </h3>
              <button
                type="button"
                aria-label="Fermer"
                onClick={() => {
                  setMealPasteModalOpen(false);
                  setMealPasteError('');
                }}
                className="rounded-xl p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {draftItems.length > 0 && (
              <p className="mb-2 text-[11px] text-zinc-400">
                Les aliments importés seront ajoutés à la suite des{' '}
                {draftItems.length} élément{draftItems.length > 1 ? 's' : ''} déjà
                présents.
              </p>
            )}
            <textarea
              rows={8}
              value={rawMealPaste}
              onChange={(e) => {
                setRawMealPaste(e.target.value);
                setMealPasteError('');
              }}
              placeholder='{"meal_name":"Poulet et riz","items":[{"name":"Blanc de poulet cuit","food_type":"solid","ref_basis":"per_100","quantity":180,"unit":"g","is_exact":false,"sugar_source":"natural","protein":31,"calories":165,"carbs":0,"sugars":0,"fat":3.6,"saturated_fat":1,"fiber":0,"salt":0.1}]}'
              className="w-full rounded-2xl border border-[#27272a] bg-zinc-950 p-3 font-mono text-[16px] leading-snug text-zinc-100 placeholder-zinc-600 outline-none focus:border-[#10b981]"
            />
            {mealPasteError && (
              <p className="mt-2 text-xs text-red-400">{mealPasteError}</p>
            )}
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setMealPasteModalOpen(false);
                  setMealPasteError('');
                }}
                className="flex-1 rounded-2xl border border-[#27272a] bg-zinc-900 py-2.5 text-xs font-semibold text-zinc-300"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={() => handleApplyMealJson(rawMealPaste)}
                className="flex-1 rounded-2xl bg-[#10b981] py-2.5 text-xs font-semibold text-black"
              >
                {draftItems.length > 0 ? 'Ajouter à la suite' : 'Importer le repas'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
