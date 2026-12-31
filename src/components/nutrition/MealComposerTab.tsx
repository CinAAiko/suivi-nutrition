'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Apple,
  BookOpen,
  Check,
  ChevronDown,
  ClipboardPaste,
  Copy,
  History,
  Pencil,
  Plus,
  RotateCw,
  Search,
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
  CATALOG_MAX_VISIBLE,
  applyManualMacroEdit,
  buildDraftMealItemFromFood,
  buildDraftMealItemFromMealItem,
  buildLastConsumedMaps,
  buildMealItemsFromRecipe,
  calculateProRataMacros,
  deriveMealTitle,
  extractMacros,
  filterMealTitleSuggestions,
  formatFoodDefaultBadge,
  formatNumber,
  generateClientId,
  getDefaultMealTitleForTime,
  getDefaultQuantityForFood,
  getRankedCatalogEntries,
  isAutoMealTitle,
  MAX_FOOD_DEFAULT_LABEL_LENGTH,
  MEAL_TITLE_SUGGESTIONS,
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
  AI_FOOD_JSON_PROMPT,
  AI_MEAL_JSON_PROMPT,
  formatMealImportToast,
  mergeMealJsonImportIntoDraft,
  parseAiFoodJson,
  parseMealJsonImport,
  type ParsedAiFoodData,
} from '@/lib/aiJson';
import { searchPastMealItems, type FoodInput, type MealInput, type MealItemInput } from '@/lib/dataStore';
import { matchesAllTokens } from '@/lib/nutritionSearch';
import {
  EMPTY_MACRO_STRINGS,
  MacroInputsGrid,
  type MacroInputStrings,
} from '@/components/MacroInputsGrid';
import { MacroSummaryRow } from '@/components/MacroSummaryRow';
import { SugarSourceSelector } from '@/components/SugarSourceSelector';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import {
  clearMealDraft,
  hasMealDraftContent,
  loadMealDraft,
  saveMealDraft,
} from '@/lib/mealDraft';
import { EditFoodModal } from './EditFoodModal';
import { EditItemMacrosModal } from './EditItemMacrosModal';

type SourceMode = 'catalog' | 'manual' | 'history';
type HistorySubMode = 'items' | 'meals';

// Mémorise le dernier profil hydraté dans la session courante afin de n'afficher
// la pastille « Brouillon restauré » qu'au chargement de l'app ou au changement de profil.
let lastHydratedSessionProfileId: string | null = null;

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
  onSaveAsRecipe?: (items: DraftMealItem[], suggestedName?: string) => void;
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
  onNotify,
}: MealComposerTabProps) {
  const [localDate, setLocalDate] = useState<string>(() => getTodayLocalDate());
  const [timeHHmm, setTimeHHmm] = useState<string>(() => getCurrentLocalTime());
  const [sourceMode, setSourceMode] = useState<SourceMode>('catalog');
  const [showTotalEstimation, setShowTotalEstimation] = useState(false);
  const [mealTitle, setMealTitle] = useState<string>(() =>
    getDefaultMealTitleForTime(getCurrentLocalTime()),
  );
  const [titleDropdownOpen, setTitleDropdownOpen] = useState(false);
  const [titleTypedSinceFocus, setTitleTypedSinceFocus] = useState(false);
  const titleBlurTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [note, setNote] = useState('');
  const [savingMeal, setSavingMeal] = useState(false);
  const [hydratedProfileId, setHydratedProfileId] = useState<string | null>(null);
  const [restoredDraftBadge, setRestoredDraftBadge] = useState(false);
  const [confirmClearDraftOpen, setConfirmClearDraftOpen] = useState(false);
  const skipNextSaveRef = useRef(false);
  const draftItemsRef = useRef(draftItems);
  draftItemsRef.current = draftItems;
  const preselectedDateRef = useRef(preselectedDate);
  preselectedDateRef.current = preselectedDate;

  // Catalog state
  const [catalogSearch, setCatalogSearch] = useState('');
  const [catalogPastItems, setCatalogPastItems] = useState<PastMealItemRow[]>([]);
  const [recentRefreshTick, setRecentRefreshTick] = useState(0);
  const [selectedFoodId, setSelectedFoodId] = useState<string | null>(null);
  const [selectedRecipeId, setSelectedRecipeId] = useState<string | null>(null);
  const [catalogQty, setCatalogQty] = useState<string>('100');
  const [recipeUnit, setRecipeUnit] = useState<'portion' | 'g' | 'ml'>('portion');
  const [decomposeRecipe, setDecomposeRecipe] = useState(false);
  const [catalogAddedConfirmation, setCatalogAddedConfirmation] = useState<string | null>(null);
  const catalogConfirmTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const catalogQtyInputRef = useRef<HTMLInputElement | null>(null);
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
  const [showManualDetails, setShowManualDetails] = useState(false);
  const [manualJsonFilled, setManualJsonFilled] = useState(false);
  const manualJsonTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [manualPasteModalOpen, setManualPasteModalOpen] = useState(false);
  const [rawManualPaste, setRawManualPaste] = useState('');
  const [manualPasteError, setManualPasteError] = useState('');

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

  // Restore persisted meal draft on mount or profile switch (TTL 12 h)
  useEffect(() => {
    const isLoadOrProfileSwitch = lastHydratedSessionProfileId !== profileId;
    lastHydratedSessionProfileId = profileId;

    const restored = loadMealDraft(profileId);
    const currentItems = draftItemsRef.current;
    const incomingDate = preselectedDateRef.current;

    if (restored) {
      setMealTitle(restored.title);
      setNote(restored.note);
      setTimeHHmm(restored.time);
      setLocalDate(incomingDate || restored.local_date);

      if (currentItems.length === 0) {
        setDraftItems(restored.items);
        skipNextSaveRef.current = !incomingDate;
      } else if (isLoadOrProfileSwitch) {
        const restoredIds = new Set(restored.items.map((it) => it.clientId));
        setDraftItems([
          ...restored.items,
          ...currentItems.filter((it) => !restoredIds.has(it.clientId)),
        ]);
        skipNextSaveRef.current = false;
      } else {
        skipNextSaveRef.current =
          !incomingDate &&
          currentItems.length === restored.items.length &&
          currentItems.every(
            (it, idx) => it.clientId === restored.items[idx]?.clientId,
          );
      }

      if (isLoadOrProfileSwitch) {
        setRestoredDraftBadge(true);
      }
    } else {
      setRestoredDraftBadge(false);
      const nowDate = incomingDate || getTodayLocalDate();
      const nowTime = getCurrentLocalTime();
      setLocalDate(nowDate);
      setTimeHHmm(nowTime);
      setMealTitle(getDefaultMealTitleForTime(nowTime));
      setNote('');

      if (isLoadOrProfileSwitch && currentItems.length === 0) {
        skipNextSaveRef.current = true;
      } else if (currentItems.length > 0) {
        skipNextSaveRef.current = false;
      }
    }

    setQtyInputs({});
    setHydratedProfileId(profileId);
  }, [profileId, setDraftItems]);

  // Auto-hide « Brouillon restauré » badge after ~2.5 s
  useEffect(() => {
    if (!restoredDraftBadge) return;
    const timer = setTimeout(() => {
      setRestoredDraftBadge(false);
    }, 2500);
    return () => clearTimeout(timer);
  }, [restoredDraftBadge]);

  // Persist meal draft automatically per profile (clears key when empty)
  useEffect(() => {
    if (hydratedProfileId !== profileId) return;
    if (skipNextSaveRef.current) {
      skipNextSaveRef.current = false;
      return;
    }
    saveMealDraft(profileId, {
      items: draftItems,
      title: mealTitle,
      note,
      local_date: localDate,
      time: timeHHmm,
    });
  }, [
    profileId,
    hydratedProfileId,
    draftItems,
    mealTitle,
    note,
    localDate,
    timeHHmm,
  ]);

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

  const clearCatalogConfirmation = useCallback(() => {
    if (catalogConfirmTimerRef.current) {
      clearTimeout(catalogConfirmTimerRef.current);
      catalogConfirmTimerRef.current = null;
    }
    setCatalogAddedConfirmation(null);
  }, []);

  const showCatalogConfirmation = useCallback(
    (message: string) => {
      clearCatalogConfirmation();
      setCatalogAddedConfirmation(message);
      catalogConfirmTimerRef.current = setTimeout(() => {
        setCatalogAddedConfirmation(null);
        catalogConfirmTimerRef.current = null;
      }, 2500);
    },
    [clearCatalogConfirmation],
  );

  useEffect(() => {
    return () => {
      if (catalogConfirmTimerRef.current) {
        clearTimeout(catalogConfirmTimerRef.current);
      }
      if (manualJsonTimerRef.current) {
        clearTimeout(manualJsonTimerRef.current);
      }
      if (titleBlurTimerRef.current) {
        clearTimeout(titleBlurTimerRef.current);
      }
    };
  }, []);

  // Handle preselected food coming from Aliments tab
  useEffect(() => {
    if (!preselectedFoodId) return;
    const food = foods.find((f) => f.id === preselectedFoodId);
    clearCatalogConfirmation();
    setSourceMode('catalog');
    setSelectedRecipeId(null);
    setSelectedFoodId(preselectedFoodId);
    setCatalogQty(food ? String(getDefaultQuantityForFood(food)) : '100');
    onClearPreselectedFood();
  }, [preselectedFoodId, foods, onClearPreselectedFood, clearCatalogConfirmation]);

  // Handle preselected recipe coming from Recettes tab
  useEffect(() => {
    if (!preselectedRecipeId) return;
    clearCatalogConfirmation();
    setSourceMode('catalog');
    setSelectedFoodId(null);
    setSelectedRecipeId(preselectedRecipeId);
    setCatalogQty('1');
    setRecipeUnit('portion');
    setDecomposeRecipe(false);
    onClearPreselectedRecipe();
  }, [preselectedRecipeId, onClearPreselectedRecipe, clearCatalogConfirmation]);

  // Load recent consumed food/recipe IDs for the active profile using existing RPC
  useEffect(() => {
    let active = true;
    searchPastMealItems(profileId, '', 50)
      .then((rows) => {
        if (active) setCatalogPastItems(rows);
      })
      .catch(() => {
        // Silent fallback: keep catalog ordered by creation/update date
      });
    return () => {
      active = false;
    };
  }, [profileId, meals, recentRefreshTick]);

  // Fetch past meal items via RPC when History mode is active
  useEffect(() => {
    if (sourceMode !== 'history' || historySubMode !== 'items') return;
    let active = true;
    setLoadingHistory(true);
    searchPastMealItems(profileId, '', 100)
      .then((rows) => {
        if (active) setPastItems(rows);
      })
      .catch(() => {
        if (active) onNotify("Erreur lors de la recherche dans l'historique.", 'error');
      })
      .finally(() => {
        if (active) setLoadingHistory(false);
      });
    return () => {
      active = false;
    };
  }, [sourceMode, historySubMode, profileId, meals, onNotify]);

  const selectedFood = useMemo(
    () => foods.find((f) => f.id === selectedFoodId) ?? null,
    [foods, selectedFoodId],
  );

  const selectedRecipe = useMemo(
    () => recipes.find((r) => r.id === selectedRecipeId) ?? null,
    [recipes, selectedRecipeId],
  );

  const hasSelectedCatalogItem = Boolean(selectedFood || selectedRecipe);

  useEffect(() => {
    if (sourceMode !== 'catalog' || !hasSelectedCatalogItem) return;
    const input = catalogQtyInputRef.current;
    if (!input) return;
    input.focus();
    input.select();
  }, [sourceMode, selectedFoodId, selectedRecipeId, hasSelectedCatalogItem]);

  const lastConsumedMaps = useMemo(
    () => buildLastConsumedMaps(catalogPastItems),
    [catalogPastItems],
  );

  const catalogResults = useMemo(
    () =>
      getRankedCatalogEntries({
        foods,
        recipes,
        query: catalogSearch,
        lastConsumed: lastConsumedMaps,
        limit: CATALOG_MAX_VISIBLE,
      }),
    [foods, recipes, catalogSearch, lastConsumedMaps],
  );

  const filteredPastItems = useMemo(
    () =>
      pastItems
        .filter((row) => matchesAllTokens(row.name, historyQuery))
        .slice(0, 50),
    [pastItems, historyQuery],
  );

  const filteredPastMeals = useMemo(() => {
    return meals
      .filter((m) =>
        matchesAllTokens(
          [m.title ?? '', m.note ?? '', ...m.items.map((it) => it.name)].join(' '),
          historyQuery,
        ),
      )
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

  const hasBaseline = Boolean(
    todayCaloriesSummary?.baseline && todayCaloriesSummary.baseline > 0,
  );
  const baselineKcal = hasBaseline ? todayCaloriesSummary!.baseline! : null;
  const beforeKcal = todayCaloriesSummary?.ingested ?? 0;
  const mealKcal = mealTotalMacros.calories;
  const afterKcal = beforeKcal + mealKcal;
  const remainingAfter =
    baselineKcal !== null ? Math.round(baselineKcal - afterKcal) : null;
  const isSurplusAfter = remainingAfter !== null && remainingAfter < 0;

  const handleTimeChange = (nextTime: string) => {
    setTimeHHmm(nextTime);
    setMealTitle((prev) =>
      isAutoMealTitle(prev) ? getDefaultMealTitleForTime(nextTime) : prev,
    );
  };

  const handleResetNow = () => {
    const nowTime = getCurrentLocalTime();
    setLocalDate(getTodayLocalDate());
    setTimeHHmm(nowTime);
    setMealTitle((prev) =>
      isAutoMealTitle(prev) ? getDefaultMealTitleForTime(nowTime) : prev,
    );
    onNotify('Date et heure remises à maintenant.', 'success');
  };

  const handleClearCatalogSelection = () => {
    setSelectedFoodId(null);
    setSelectedRecipeId(null);
    setDecomposeRecipe(false);
  };

  const handleSelectFood = (food: Food) => {
    clearCatalogConfirmation();
    setSelectedRecipeId(null);
    setSelectedFoodId(food.id);
    setCatalogQty(String(getDefaultQuantityForFood(food)));
  };

  const handleSelectRecipe = (recipe: RecipeWithItems) => {
    clearCatalogConfirmation();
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
      const item = buildDraftMealItemFromFood(selectedFood, qty, true);
      const unitLabel =
        selectedFood.ref_basis === 'per_unit'
          ? 'unité'
          : selectedFood.food_type === 'drink'
            ? 'ml'
            : 'g';
      setDraftItems((prev) => [...prev, item]);
      handleClearCatalogSelection();
      showCatalogConfirmation(
        `${selectedFood.name} (${formatNumber(qty, 2)} ${unitLabel}) ajouté à Mon repas`,
      );
      return;
    }

    if (selectedRecipe) {
      const added = buildMealItemsFromRecipe(
        selectedRecipe,
        qty,
        recipeUnit,
        decomposeRecipe,
      ).map((it) => ({ ...it, is_exact: true }));
      setDraftItems((prev) => [...prev, ...added]);
      handleClearCatalogSelection();
      showCatalogConfirmation(
        `${selectedRecipe.name} (${formatNumber(qty, 2)} ${recipeUnit}) ajouté à Mon repas`,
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

  const triggerManualJsonFilled = () => {
    if (manualJsonTimerRef.current) {
      clearTimeout(manualJsonTimerRef.current);
    }
    setManualJsonFilled(true);
    manualJsonTimerRef.current = setTimeout(() => {
      setManualJsonFilled(false);
      manualJsonTimerRef.current = null;
    }, 2500);
  };

  const handleCopyManualFoodPrompt = async () => {
    try {
      await navigator.clipboard.writeText(AI_FOOD_JSON_PROMPT);
      onNotify('Prompt JSON IA copié dans le presse-papiers.', 'success');
    } catch {
      onNotify("Impossible d'accéder au presse-papiers.", 'error');
    }
  };

  const applyManualFoodJsonText = (text: string): boolean => {
    const result = parseAiFoodJson(text);
    if (!result.ok) {
      setManualPasteError(result.error);
      onNotify(result.error, 'error');
      return false;
    }
    handleAiParsed(result.data);
    setManualPasteError('');
    setRawManualPaste('');
    setManualPasteModalOpen(false);
    triggerManualJsonFilled();
    onNotify('Aliment rempli depuis le JSON.', 'success');
    return true;
  };

  const handlePasteManualFoodJson = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) {
        setManualPasteModalOpen(true);
        return;
      }
      const ok = applyManualFoodJsonText(text);
      if (!ok) {
        setRawManualPaste(text);
        setManualPasteModalOpen(true);
      }
    } catch {
      // Clipboard API unavailable/denied on some mobile browsers: open manual paste modal
      setManualPasteModalOpen(true);
    }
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
      is_exact: true,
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
      existingIsExact: draftItems.every((it) => it.is_exact),
      imported: result.data,
    });

    const importedTitle = result.data.mealName?.trim();
    const nextTitle = importedTitle
      ? importedTitle
      : mealTitle.trim() === ''
        ? getDefaultMealTitleForTime(timeHHmm)
        : mealTitle;

    setDraftItems(merged.items);
    setMealTitle(nextTitle);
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
      const nowTime = getCurrentLocalTime();
      clearMealDraft(profileId);
      setRestoredDraftBadge(false);
      setDraftItems([]);
      setQtyInputs({});
      setMealTitle(getDefaultMealTitleForTime(nowTime));
      setTitleDropdownOpen(false);
      setTitleTypedSinceFocus(false);
      setNote('');
      setTimeHHmm(nowTime);
      setRecentRefreshTick((tick) => tick + 1);
      onNotify('Repas enregistré dans l’historique !', 'success');
    } catch {
      onNotify('Erreur lors de l’enregistrement du repas.', 'error');
    } finally {
      setSavingMeal(false);
    }
  };

  const handleConfirmClearDraft = () => {
    const nowTime = getCurrentLocalTime();
    clearMealDraft(profileId);
    setRestoredDraftBadge(false);
    setDraftItems([]);
    setQtyInputs({});
    setNote('');
    setLocalDate(getTodayLocalDate());
    setTimeHHmm(nowTime);
    setMealTitle(getDefaultMealTitleForTime(nowTime));
    setTitleDropdownOpen(false);
    setTitleTypedSinceFocus(false);
    setConfirmClearDraftOpen(false);
    onNotify('Brouillon vidé.', 'success');
  };

  const canClearDraft = hasMealDraftContent({
    items: draftItems,
    title: mealTitle,
    note,
    time: timeHHmm,
  });

  const catalogEmpty = foods.length === 0 && recipes.length === 0;
  const trimmedMealTitle = mealTitle.trim();
  const visibleTitleSuggestions =
    !titleTypedSinceFocus &&
    (trimmedMealTitle === '' ||
      (MEAL_TITLE_SUGGESTIONS as readonly string[]).includes(trimmedMealTitle))
      ? [...MEAL_TITLE_SUGGESTIONS]
      : filterMealTitleSuggestions(mealTitle);

  return (
    <div className="space-y-4">
      {/* 1. Date & Heure */}
      <section className="rounded-3xl border border-slate-300/70 bg-gradient-to-br from-white to-slate-50/70 p-3.5 shadow-[0_6px_20px_-6px_rgba(100,116,139,0.18)] dark:border-slate-500/40 dark:from-[#1c1c24] dark:to-slate-800/70 dark:shadow-[0_6px_22px_-6px_rgba(100,116,139,0.28)]">
        <div className="flex items-center gap-2">
          <input
            type="date"
            aria-label="Date du repas"
            value={localDate}
            onChange={(e) => setLocalDate(e.target.value)}
            className="min-w-0 flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-[16px] font-medium text-[var(--text-primary)] outline-none focus:border-[#10b981]"
          />
          <input
            type="time"
            aria-label="Heure du repas"
            value={timeHHmm}
            onChange={(e) => handleTimeChange(e.target.value)}
            className="shrink-0 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2 text-[16px] font-medium text-[var(--text-primary)] outline-none focus:border-[#10b981]"
          />
          <button
            type="button"
            onClick={handleResetNow}
            aria-label="Remettre à maintenant"
            title="Remettre à maintenant"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#10b981] text-black shadow-lg shadow-[#10b981]/25 transition active:scale-95"
          >
            <RotateCw className="h-4 w-4" />
          </button>
        </div>
      </section>

      {/* 2. Mon repas */}
      <section className="rounded-3xl border border-orange-300/70 bg-gradient-to-br from-white to-orange-50/55 p-4 shadow-[0_6px_22px_-6px_rgba(249,115,22,0.20)] dark:border-orange-500/40 dark:from-[#1c1c24] dark:to-orange-900/35 dark:shadow-[0_6px_24px_-6px_rgba(249,115,22,0.28)]">
        <div className="mb-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">Mon repas</h2>
              {restoredDraftBadge && (
                <span
                  role="status"
                  aria-live="polite"
                  className="shrink-0 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-700 dark:border-[#10b981]/40 dark:bg-[#10b981]/15 dark:text-emerald-200"
                >
                  Brouillon restauré
                </span>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <span className="rounded-full border border-[var(--border-subtle)] bg-zinc-100 px-2.5 py-0.5 text-[10px] font-medium text-[var(--text-secondary)] dark:bg-zinc-900">
                {draftItems.length} élément{draftItems.length > 1 ? 's' : ''}
              </span>
              <button
                type="button"
                disabled={!canClearDraft}
                onClick={() => setConfirmClearDraftOpen(true)}
                aria-label="Vider le brouillon"
                title="Vider le brouillon"
                className="flex h-7 w-7 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-zinc-100 text-[var(--text-secondary)] transition hover:border-red-300/80 hover:bg-red-500/10 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-[var(--border-subtle)] disabled:hover:bg-zinc-100 disabled:hover:text-[var(--text-secondary)] dark:bg-zinc-900 dark:hover:border-red-500/40 dark:hover:text-red-400 dark:disabled:hover:bg-zinc-900"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={handleCopyMealPrompt}
              className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-2xl border border-sky-300/80 bg-sky-50 px-3 py-2 text-xs font-medium text-sky-800 shadow-[0_4px_14px_-4px_rgba(14,165,233,0.25)] transition hover:bg-sky-100/80 active:scale-[0.99] dark:border-sky-400/50 dark:bg-sky-500/20 dark:text-sky-200 dark:shadow-[0_4px_14px_-4px_rgba(56,189,248,0.25)] dark:hover:bg-sky-500/30"
            >
              <Copy className="h-3.5 w-3.5 shrink-0" />
              Copier pour Gemini
            </button>
            <button
              type="button"
              onClick={handlePasteMealJson}
              className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-2xl border border-violet-300/80 bg-violet-50 px-3 py-2 text-xs font-medium text-violet-800 shadow-[0_4px_14px_-4px_rgba(139,92,246,0.25)] transition hover:bg-violet-100/80 active:scale-[0.99] dark:border-violet-400/50 dark:bg-violet-500/20 dark:text-violet-200 dark:shadow-[0_4px_14px_-4px_rgba(167,139,250,0.25)] dark:hover:bg-violet-500/30"
            >
              <ClipboardPaste className="h-3.5 w-3.5 shrink-0" />
              Coller le repas
            </button>
          </div>
        </div>

        {draftItems.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--border-subtle)] bg-zinc-100/80 dark:bg-zinc-950/50 px-4 py-6 text-center">
            <Utensils className="mb-2 h-6 w-6 text-zinc-400 dark:text-zinc-600" />
            <p className="text-xs text-[var(--text-secondary)]">
              Aucun aliment ajouté pour le moment. Votre repas est vide.
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {draftItems.map((item) => (
              <div
                key={item.clientId}
                className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="min-w-0 flex-1 truncate text-xs font-semibold text-[var(--text-primary)]">
                    {item.name}
                  </span>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <div className="flex items-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2 py-1">
                      <input
                        type="text"
                        inputMode="decimal"
                        value={qtyInputs[item.clientId] ?? String(item.quantity)}
                        onChange={(e) =>
                          handleDraftQtyChange(item.clientId, e.target.value)
                        }
                        onBlur={() => handleDraftQtyBlur(item.clientId)}
                        aria-label={`Quantité pour ${item.name}`}
                        className="w-16 bg-transparent text-right text-[16px] font-semibold tabular-nums text-[var(--text-primary)] outline-none"
                      />
                      <span className="ml-1 text-[10px] text-[var(--text-secondary)]">
                        {item.unit}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setEditingDraftItem(item)}
                      aria-label={`Éditer macros de ${item.name}`}
                      title="Éditer macros"
                      className="rounded-xl p-1.5 text-[var(--text-secondary)] transition hover:bg-zinc-200 hover:text-emerald-700 dark:text-[#10b981] dark:hover:bg-zinc-800"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveDraftItem(item.clientId)}
                      aria-label={`Supprimer ${item.name}`}
                      className="rounded-xl p-1.5 text-[var(--text-muted)] transition hover:bg-red-500/15 hover:text-red-600 dark:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] font-medium leading-tight tabular-nums">
                  <span className="whitespace-nowrap text-red-600 dark:text-[#ef4444]">
                    {formatNumber(item.calories, 0)} kcal
                  </span>
                  <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
                  <span className="whitespace-nowrap text-sky-700 dark:text-[#38bdf8]">
                    {formatNumber(item.protein, 1)}g P
                  </span>
                  <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
                  <span className="whitespace-nowrap text-cyan-700 dark:text-cyan-400">
                    {formatNumber(item.carbs, 1)}g G
                  </span>
                  <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
                  <span className="whitespace-nowrap text-yellow-700 dark:text-yellow-400">
                    {formatNumber(item.fat, 1)}g L
                  </span>
                  {item.saturated_fat > 0 && (
                    <>
                      <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
                      <span className="whitespace-nowrap text-orange-600 dark:text-[#f97316]">
                        {formatNumber(item.saturated_fat, 1)}g Sat.
                      </span>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 3. Ajouter 1 aliment : Sélecteur de source & Précision */}
      <section className="space-y-3 rounded-3xl border border-teal-300/70 bg-gradient-to-br from-white to-teal-50/50 p-4 shadow-[0_6px_22px_-6px_rgba(20,184,166,0.18)] dark:border-teal-500/40 dark:from-[#1c1c24] dark:to-teal-900/30 dark:shadow-[0_6px_24px_-6px_rgba(20,184,166,0.26)]">
        <h2 className="text-sm font-semibold text-[var(--text-primary)]">Ajouter 1 aliment</h2>
        <div className="grid grid-cols-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1">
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
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {mode.label}
            </button>
          ))}
        </div>

        {/* Mode CATALOGUE */}
        {sourceMode === 'catalog' && (
          <div className="space-y-3">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                type="text"
                value={catalogSearch}
                onChange={(e) => {
                  setCatalogSearch(e.target.value);
                  if (selectedFoodId || selectedRecipeId) {
                    handleClearCatalogSelection();
                  }
                }}
                placeholder="Rechercher un aliment ou une recette..."
                className="w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-2.5 pl-9 pr-9 text-[16px] text-[var(--text-primary)] placeholder-zinc-400 dark:placeholder-zinc-500 outline-none focus:border-[#10b981]"
              />
              {catalogSearch.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setCatalogSearch('');
                    if (selectedFoodId || selectedRecipeId) {
                      handleClearCatalogSelection();
                    }
                  }}
                  aria-label="Effacer la recherche"
                  className="absolute right-2.5 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-[var(--text-muted)] transition hover:bg-zinc-200 hover:text-[var(--text-primary)] dark:hover:bg-zinc-800"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {selectedFood || selectedRecipe ? (
              <div className="space-y-2.5 rounded-2xl border border-[#10b981]/40 bg-[#10b981]/5 p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-start gap-2">
                    <button
                      type="button"
                      onClick={handleClearCatalogSelection}
                      aria-label="Annuler la sélection"
                      className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-[var(--text-muted)] transition hover:bg-zinc-200 hover:text-[var(--text-primary)] dark:hover:bg-zinc-800"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                    <div className="flex min-w-0 flex-wrap items-baseline gap-x-1.5 gap-y-0.5 break-words">
                      <span className="break-words text-xs font-semibold text-[var(--text-primary)]">
                        {selectedFood?.name ?? selectedRecipe?.name}
                      </span>
                      {selectedFood && (() => {
                        const defaultBadge = formatFoodDefaultBadge(selectedFood);
                        if (!defaultBadge) return null;
                        return (
                          <span className="text-[11px] font-medium tabular-nums text-[var(--text-secondary)]">
                            {defaultBadge}
                          </span>
                        );
                      })()}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <input
                      ref={catalogQtyInputRef}
                      type="text"
                      inputMode="decimal"
                      value={catalogQty}
                      onChange={(e) => setCatalogQty(e.target.value)}
                      className="w-20 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-right text-[16px] font-semibold tabular-nums text-[var(--text-primary)] outline-none focus:border-[#10b981]"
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
                        className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1.5 text-xs text-[var(--text-primary)] outline-none"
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
                      <span className="text-xs text-[var(--text-secondary)]">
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
                  <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-[11px] text-zinc-700 dark:text-zinc-300">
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
            ) : (
              <>
                {catalogEmpty ? (
                  <div className="rounded-2xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 text-center">
                    <p className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                      Le catalogue partagé est vide pour l&apos;instant.
                    </p>
                    <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                      Ajoutez votre premier aliment en mode Manuel ou créez une
                      recette partagée.
                    </p>
                    <div className="mt-3 flex flex-wrap justify-center gap-2">
                      <button
                        type="button"
                        onClick={onOpenFoodsTab}
                        className="rounded-xl bg-[#10b981]/15 px-3 py-1.5 text-[11px] font-semibold text-emerald-700 dark:text-[#10b981]"
                      >
                        Ouvrir Aliments
                      </button>
                      <button
                        type="button"
                        onClick={() => setSourceMode('manual')}
                        className="rounded-xl border border-[var(--border-subtle)] bg-zinc-100 dark:bg-zinc-900 px-3 py-1.5 text-[11px] font-semibold text-zinc-800 dark:text-zinc-200"
                      >
                        Aller à Manuel
                      </button>
                      <button
                        type="button"
                        onClick={onOpenRecipesTab}
                        className="rounded-xl border border-[var(--border-subtle)] bg-zinc-100 dark:bg-zinc-900 px-3 py-1.5 text-[11px] font-semibold text-zinc-800 dark:text-zinc-200"
                      >
                        Ouvrir Recettes
                      </button>
                    </div>
                  </div>
                ) : catalogResults.items.length === 0 ? (
                  <p className="py-4 text-center text-xs text-[var(--text-muted)]">
                    Aucun résultat pour cette recherche.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {catalogResults.items.map((entry) => {
                      if (entry.kind === 'recipe') {
                        const { recipe } = entry;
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
                                : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex min-w-0 items-start gap-2">
                                <BookOpen className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                                <div className="flex min-w-0 flex-wrap items-baseline gap-x-1.5 gap-y-0.5 break-words">
                                  <span className="break-words text-xs font-semibold text-[var(--text-primary)]">
                                    {recipe.name}
                                  </span>
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      }

                      const { food } = entry;
                      const isSelected = selectedFoodId === food.id;
                      const defaultBadge = formatFoodDefaultBadge(food);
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
                              : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex min-w-0 items-start gap-2">
                              <Apple className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                              <div className="flex min-w-0 flex-wrap items-baseline gap-x-1.5 gap-y-0.5 break-words">
                                <span className="break-words text-xs font-semibold text-[var(--text-primary)]">
                                  {food.name}
                                </span>
                                {defaultBadge && (
                                  <span className="text-[11px] font-medium tabular-nums text-[var(--text-secondary)]">
                                    {defaultBadge}
                                  </span>
                                )}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setEditingFood(food);
                              }}
                              aria-label={`Modifier ${food.name}`}
                              className="shrink-0 rounded-lg p-1 text-[var(--text-muted)] hover:bg-zinc-200 hover:text-[var(--text-primary)] dark:hover:bg-zinc-800"
                            >
                              <Pencil className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                      );
                    })}

                    {catalogResults.isSearching &&
                      catalogResults.totalMatches > CATALOG_MAX_VISIBLE && (
                        <p className="pt-1 text-center text-[11px] text-[var(--text-muted)]">
                          {CATALOG_MAX_VISIBLE} sur {catalogResults.totalMatches} résultats — affine ta recherche
                        </p>
                      )}
                  </div>
                )}

                {catalogAddedConfirmation && (
                  <div
                    role="status"
                    aria-live="polite"
                    className="flex items-start gap-1.5 rounded-2xl border border-emerald-500/35 bg-emerald-500/10 px-3 py-2.5 text-xs font-medium text-emerald-800 dark:border-[#10b981]/40 dark:bg-[#10b981]/15 dark:text-emerald-200"
                  >
                    <span
                      aria-hidden="true"
                      className="shrink-0 font-bold text-emerald-700 dark:text-[#10b981]"
                    >
                      ✓
                    </span>
                    <span className="break-words">{catalogAddedConfirmation}</span>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* Mode MANUEL */}
        {sourceMode === 'manual' && (
          <div className="space-y-3">
            {/* 1. Boutons IA 50/50 */}
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={handleCopyManualFoodPrompt}
                className="flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border border-amber-300/80 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800 shadow-[0_4px_14px_-4px_rgba(245,158,11,0.22)] transition hover:bg-amber-100/80 active:scale-[0.99] dark:border-amber-400/45 dark:bg-amber-500/20 dark:text-amber-200 dark:shadow-[0_4px_14px_-4px_rgba(251,191,36,0.20)] dark:hover:bg-amber-500/30"
              >
                <Copy className="h-4 w-4 shrink-0" />
                Copier pour Gemini
              </button>
              <button
                type="button"
                onClick={handlePasteManualFoodJson}
                className="flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border border-indigo-300/80 bg-indigo-50 px-3 py-2 text-xs font-medium text-indigo-800 shadow-[0_4px_14px_-4px_rgba(99,102,241,0.22)] transition hover:bg-indigo-100/80 active:scale-[0.99] dark:border-indigo-400/45 dark:bg-indigo-500/20 dark:text-indigo-200 dark:shadow-[0_4px_14px_-4px_rgba(129,140,248,0.20)] dark:hover:bg-indigo-500/30"
              >
                <ClipboardPaste className="h-4 w-4 shrink-0" />
                Coller l&apos;aliment
              </button>
            </div>

            {/* 2. Champs essentiels toujours visibles */}
            <input
              type="text"
              value={manualName}
              onChange={(e) => setManualName(e.target.value)}
              placeholder="Nom de l'aliment"
              className="w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-[16px] text-[var(--text-primary)] placeholder-zinc-400 outline-none focus:border-[#10b981] dark:placeholder-zinc-500"
            />

            <div className="flex items-center gap-2">
              <label
                htmlFor="manual-qty-input"
                className="shrink-0 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]"
              >
                Quantité consommée
              </label>
              <div className="flex min-w-0 flex-1 items-center gap-1.5">
                <input
                  id="manual-qty-input"
                  type="text"
                  inputMode="decimal"
                  value={manualQty}
                  onChange={(e) => setManualQty(e.target.value)}
                  className="min-w-0 flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-right text-[16px] font-semibold tabular-nums text-[var(--text-primary)] outline-none focus:border-[#10b981]"
                />
                <select
                  aria-label="Unité"
                  value={manualUnit}
                  onChange={(e) => setManualUnit(e.target.value as ItemUnit)}
                  className="shrink-0 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2 text-[16px] text-[var(--text-primary)] outline-none"
                >
                  {ITEM_UNITS.filter((u) => u !== 'portion').map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <SugarSourceSelector
              value={manualSugarSource}
              onChange={setManualSugarSource}
              inline
            />

            {/* 3. Accordéon repliable fermé par défaut : détails & macros manuels */}
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
              <button
                type="button"
                onClick={() => setShowManualDetails((prev) => !prev)}
                aria-expanded={showManualDetails}
                className="flex w-full flex-col gap-1 p-3 text-left"
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                    <span className="text-xs font-semibold text-[var(--text-primary)]">
                      Détails &amp; macros manuels
                    </span>
                    <span className="shrink-0 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2 py-0.5 text-[10px] font-medium text-[var(--text-secondary)]">
                      {manualFoodType === 'drink' ? 'Liquide' : 'Solide'}
                    </span>
                    {manualJsonFilled && (
                      <span
                        role="status"
                        className="shrink-0 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:border-[#10b981]/50 dark:bg-[#10b981]/20 dark:text-emerald-200"
                      >
                        ✓ Rempli
                      </span>
                    )}
                  </div>
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 text-[var(--text-secondary)] transition-transform duration-200 ${
                      showManualDetails ? 'rotate-180' : ''
                    }`}
                  />
                </div>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-medium tabular-nums">
                  <span className="font-bold text-red-600 dark:text-[#ef4444]">
                    {formatNumber(manualCalculated.calories, 0)} kcal
                  </span>
                  <span className="text-[var(--text-muted)]">·</span>
                  <span className="text-sky-700 dark:text-[#38bdf8]">
                    Prot. {formatNumber(manualCalculated.protein, 1)}g
                  </span>
                  <span className="text-[var(--text-muted)]">·</span>
                  <span className="text-cyan-700 dark:text-cyan-400">
                    Gluc. {formatNumber(manualCalculated.carbs, 1)}g
                  </span>
                  <span className="text-[var(--text-muted)]">·</span>
                  <span className="text-yellow-700 dark:text-yellow-400">
                    Lip. {formatNumber(manualCalculated.fat, 1)}g
                  </span>
                </div>
              </button>

              {showManualDetails && (
                <div className="space-y-3 border-t border-[var(--border-subtle)] px-3 pb-3 pt-3">
                  <div className="grid grid-cols-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-1">
                    <button
                      type="button"
                      onClick={() => {
                        setManualFoodType('solid');
                        if (manualUnit === 'ml') setManualUnit('g');
                      }}
                      className={`rounded-xl py-1.5 text-xs font-medium transition ${
                        manualFoodType === 'solid'
                          ? 'bg-zinc-200 text-[var(--text-primary)] dark:bg-zinc-800'
                          : 'text-[var(--text-secondary)]'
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
                          ? 'bg-zinc-200 text-[var(--text-primary)] dark:bg-zinc-800'
                          : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      Boisson (ml)
                    </button>
                  </div>

                  <div>
                    <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      Base de référence
                    </label>
                    <div className="grid grid-cols-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-0.5">
                      <button
                        type="button"
                        onClick={() => setManualRefBasis('per_100')}
                        className={`rounded-lg py-1.5 text-[10px] font-semibold transition ${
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
                        className={`rounded-lg py-1.5 text-[10px] font-semibold transition ${
                          manualRefBasis === 'per_unit'
                            ? 'bg-[#10b981]/20 text-emerald-700 dark:text-[#10b981]'
                            : 'text-[var(--text-secondary)]'
                        }`}
                      >
                        1 Unité
                      </button>
                    </div>
                  </div>

                  <MacroInputsGrid
                    hideAiButtons
                    values={manualMacros}
                    onChange={handleManualMacroChange}
                    onAiParsed={handleAiParsed}
                    onNotify={onNotify}
                    refLabel={
                      manualRefBasis === 'per_100'
                        ? 'pour 100g / 100ml'
                        : 'par 1 unité'
                    }
                  />

                  {/* Encart orange/brun APPORTS TOTAUX CALCULÉS AU PRO RATA */}
                  <div className="rounded-2xl border border-[#f97316]/40 bg-orange-50 p-3 dark:bg-[#431407]/30">
                    <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-orange-700 dark:text-[#fb923c]">
                      Apports totaux calculés au pro rata ({manualQty || '0'} {manualUnit})
                    </p>
                    <MacroSummaryRow
                      macros={manualCalculated}
                      showAll
                      sugarSource={manualSugarSource}
                    />
                  </div>

                  {/* Option enregistrement catalogue partagé (décochée par défaut) */}
                  <div className="space-y-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3">
                    <label className="flex cursor-pointer items-center gap-2 text-xs text-zinc-800 dark:text-zinc-200">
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
                                    ? 'border-[#10b981] bg-[#10b981]/20 text-emerald-700 dark:text-[#10b981]'
                                    : 'border-[var(--border-subtle)] bg-zinc-100 text-[var(--text-secondary)] dark:bg-zinc-900'
                                }`}
                              >
                                {cat}
                              </button>
                            );
                          })}
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="mb-1 block text-[10px] font-medium text-[var(--text-muted)]">
                              Quantité par défaut
                            </label>
                            <div className="flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 focus-within:border-[#10b981]">
                              <input
                                type="text"
                                inputMode="decimal"
                                value={manualDefaultQty}
                                onChange={(e) => setManualDefaultQty(e.target.value)}
                                placeholder="ex. 250"
                                className="w-full bg-transparent text-[16px] font-semibold tabular-nums text-[var(--text-primary)] placeholder-zinc-400 outline-none dark:placeholder-zinc-600"
                              />
                              <span className="shrink-0 text-[10px] text-[var(--text-secondary)]">
                                {manualRefBasis === 'per_unit'
                                  ? 'unité'
                                  : manualFoodType === 'drink'
                                    ? 'ml'
                                    : 'g'}
                              </span>
                            </div>
                          </div>
                          <div>
                            <label className="mb-1 block text-[10px] font-medium text-[var(--text-muted)]">
                              Mini-label portion
                            </label>
                            <input
                              type="text"
                              maxLength={MAX_FOOD_DEFAULT_LABEL_LENGTH}
                              value={manualDefaultLabel}
                              disabled={!manualDefaultQty.trim()}
                              onChange={(e) => setManualDefaultLabel(e.target.value)}
                              placeholder="ex. 1 canette"
                              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[16px] text-[var(--text-primary)] placeholder-zinc-400 outline-none focus:border-[#10b981] disabled:opacity-40 dark:placeholder-zinc-600"
                            />
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* 4. Bouton principal */}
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
            <div className="grid grid-cols-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1">
              <button
                type="button"
                onClick={() => setHistorySubMode('items')}
                className={`rounded-lg py-1.5 text-[11px] font-semibold transition ${
                  historySubMode === 'items'
                    ? 'bg-zinc-200 dark:bg-zinc-800 text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                Aliments passés
              </button>
              <button
                type="button"
                onClick={() => setHistorySubMode('meals')}
                className={`rounded-lg py-1.5 text-[11px] font-semibold transition ${
                  historySubMode === 'meals'
                    ? 'bg-zinc-200 dark:bg-zinc-800 text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                Repas complets
              </button>
            </div>

            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                type="text"
                value={historyQuery}
                onChange={(e) => setHistoryQuery(e.target.value)}
                placeholder={
                  historySubMode === 'items'
                    ? 'Rechercher une entrée passée (max 50)...'
                    : 'Rechercher un repas passé...'
                }
                className="w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-2.5 pl-9 pr-3 text-xs text-[var(--text-primary)] placeholder-zinc-400 dark:placeholder-zinc-500 outline-none focus:border-[#10b981]"
              />
            </div>

            {historySubMode === 'items' ? (
              loadingHistory ? (
                <p className="py-4 text-center text-xs text-[var(--text-muted)]">
                  Recherche en cours...
                </p>
              ) : filteredPastItems.length === 0 ? (
                <div className="flex flex-col items-center py-6 text-center text-[var(--text-muted)]">
                  <History className="mb-1.5 h-5 w-5" />
                  <p className="text-xs">Aucune entrée passée trouvée.</p>
                </div>
              ) : (
                <div className="max-h-64 space-y-1.5 overflow-y-auto pr-0.5">
                  {filteredPastItems.map((row) => (
                    <div
                      key={row.id}
                      className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-xs font-semibold text-[var(--text-primary)]">
                            {row.name}
                          </span>
                          {!row.is_exact && (
                            <span className="shrink-0 rounded-full bg-purple-500/15 dark:bg-[#9333ea]/20 px-1.5 py-0.5 text-[9px] font-semibold text-purple-700 dark:text-purple-300">
                              Est.
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 text-[10px] text-[var(--text-muted)]">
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
                          className="rounded-xl bg-[#10b981]/15 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-700 dark:text-[#10b981] hover:bg-[#10b981]/25"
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
                          className="rounded-xl border border-[var(--border-subtle)] bg-zinc-100 dark:bg-zinc-900 px-2 py-1 text-[10px] font-medium text-sky-700 dark:text-[#38bdf8] hover:border-[#38bdf8]/50"
                        >
                          Copier en libre
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )
            ) : filteredPastMeals.length === 0 ? (
              <p className="py-6 text-center text-xs text-[var(--text-muted)]">
                Aucun repas passé trouvé.
              </p>
            ) : (
              <div className="max-h-64 space-y-2 overflow-y-auto pr-0.5">
                {filteredPastMeals.map((meal) => {
                  const total = sumMacros(meal.items);
                  return (
                    <div
                      key={meal.id}
                      className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-semibold text-[var(--text-primary)]">
                          {deriveMealTitle(meal.items, meal.title)}
                        </div>
                        <div className="text-[10px] text-[var(--text-muted)]">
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
                        className="shrink-0 rounded-xl bg-[#10b981]/15 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-700 dark:text-[#10b981]"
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

      {/* 4. Accordéon Estimation du repas (fermé par défaut) */}
      <section className="rounded-3xl border border-amber-300/70 bg-gradient-to-br from-white to-amber-50/60 shadow-[0_6px_22px_-6px_rgba(245,158,11,0.18)] dark:border-amber-500/40 dark:from-[#1c1c24] dark:to-amber-900/30 dark:shadow-[0_6px_24px_-6px_rgba(245,158,11,0.26)]">
        <button
          type="button"
          onClick={() => setShowTotalEstimation((prev) => !prev)}
          aria-expanded={showTotalEstimation}
          className="flex w-full items-center justify-between gap-2 p-4 text-left"
        >
          <span className="shrink-0 text-sm font-semibold text-[var(--text-primary)]">
            Estimation du repas
          </span>
          <span className="flex min-w-0 items-center gap-1.5">
            <span className="truncate text-xs font-medium tabular-nums text-zinc-700 dark:text-zinc-300">
              {baselineKcal !== null ? (
                <>
                  {formatNumber(beforeKcal, 0)} →{' '}
                  <span
                    className={
                      isSurplusAfter ? 'font-semibold text-red-600 dark:text-red-400' : 'font-semibold text-[var(--text-primary)]'
                    }
                  >
                    {formatNumber(afterKcal, 0)}
                  </span>{' '}
                  / {formatNumber(baselineKcal, 0)} kcal
                </>
              ) : (
                `${formatNumber(mealKcal, 0)} kcal`
              )}
            </span>
            <ChevronDown
              className={`h-4 w-4 shrink-0 text-[var(--text-secondary)] transition-transform duration-200 ${
                showTotalEstimation ? 'rotate-180' : ''
              }`}
            />
          </span>
        </button>

        {showTotalEstimation && (
          <div className="space-y-3 border-t border-[var(--border-subtle)] px-4 pb-4 pt-3">
            {todayCaloriesSummary && (
              <div className="space-y-1.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 text-xs tabular-nums">
                <div className="flex items-center justify-between text-[var(--text-secondary)]">
                  <span>Avant ce repas</span>
                  <span className="font-medium text-zinc-800 dark:text-zinc-200">
                    {formatNumber(beforeKcal, 0)} kcal
                  </span>
                </div>
                <div className="flex items-center justify-between text-[var(--text-secondary)]">
                  <span>Ce repas</span>
                  <span className="font-medium text-[var(--text-primary)]">
                    +{formatNumber(mealKcal, 0)} kcal
                  </span>
                </div>
                <div className="flex items-center justify-between border-t border-[var(--border-subtle)] pt-1.5">
                  <span className="text-zinc-700 dark:text-zinc-300">Après ce repas</span>
                  <span className="font-semibold text-[var(--text-primary)]">
                    {formatNumber(afterKcal, 0)}
                    {baselineKcal !== null
                      ? ` / ${formatNumber(baselineKcal, 0)} kcal`
                      : ' kcal'}
                  </span>
                </div>
                {remainingAfter !== null && (
                  <div className="flex justify-end pt-0.5">
                    <span
                      className={`font-bold ${
                        isSurplusAfter ? 'text-red-600 dark:text-red-400' : 'text-emerald-700 dark:text-[#10b981]'
                      }`}
                    >
                      {isSurplusAfter
                        ? `+${formatNumber(Math.abs(remainingAfter), 0)} kcal de surplus`
                        : `reste ${formatNumber(remainingAfter, 0)} kcal`}
                    </span>
                  </div>
                )}
              </div>
            )}

            <MacroSummaryRow
              macros={mealTotalMacros}
              showAll
              addedSugars={mealAddedSugars}
            />
          </div>
        )}
      </section>

      {/* 5. Cadre séparé Titre et commentaire */}
      <section className="space-y-3 rounded-3xl border border-indigo-300/70 bg-gradient-to-br from-white to-indigo-50/55 p-4 shadow-[0_6px_22px_-6px_rgba(99,102,241,0.16)] dark:border-indigo-500/40 dark:from-[#1c1c24] dark:to-indigo-900/30 dark:shadow-[0_6px_24px_-6px_rgba(99,102,241,0.26)]">
        <h2 className="text-sm font-semibold text-[var(--text-primary)]">Titre et commentaire</h2>
        <div className="relative">
          <input
            type="text"
            role="combobox"
            aria-expanded={titleDropdownOpen && visibleTitleSuggestions.length > 0}
            aria-autocomplete="list"
            autoComplete="off"
            value={mealTitle}
            onFocus={() => {
              if (titleBlurTimerRef.current) {
                clearTimeout(titleBlurTimerRef.current);
                titleBlurTimerRef.current = null;
              }
              setTitleTypedSinceFocus(false);
              setTitleDropdownOpen(true);
            }}
            onChange={(e) => {
              setMealTitle(e.target.value);
              setTitleTypedSinceFocus(true);
              setTitleDropdownOpen(true);
            }}
            onBlur={() => {
              if (titleBlurTimerRef.current) {
                clearTimeout(titleBlurTimerRef.current);
              }
              titleBlurTimerRef.current = setTimeout(() => {
                setTitleDropdownOpen(false);
                titleBlurTimerRef.current = null;
              }, 150);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setTitleDropdownOpen(false);
              }
            }}
            placeholder="Titre du repas (optionnel, auto-généré si vide)"
            className="w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-[16px] text-[var(--text-primary)] placeholder-zinc-400 outline-none focus:border-[#10b981] dark:placeholder-zinc-500"
          />
          {titleDropdownOpen && visibleTitleSuggestions.length > 0 && (
            <div
              role="listbox"
              aria-label="Suggestions de titre du repas"
              className="absolute left-0 right-0 top-full z-30 mt-1.5 overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-1 shadow-xl"
            >
              {visibleTitleSuggestions.map((suggestion) => {
                const isCurrent = trimmedMealTitle === suggestion;
                return (
                  <button
                    key={suggestion}
                    type="button"
                    role="option"
                    aria-selected={isCurrent}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      if (titleBlurTimerRef.current) {
                        clearTimeout(titleBlurTimerRef.current);
                        titleBlurTimerRef.current = null;
                      }
                      setMealTitle(suggestion);
                      setTitleTypedSinceFocus(false);
                      setTitleDropdownOpen(false);
                    }}
                    onClick={() => {
                      setMealTitle(suggestion);
                      setTitleTypedSinceFocus(false);
                      setTitleDropdownOpen(false);
                    }}
                    className={`flex w-full items-center rounded-xl px-3 py-2 text-left text-sm transition ${
                      isCurrent
                        ? 'bg-[#10b981]/10 font-semibold text-emerald-700 dark:text-[#10b981]'
                        : 'text-[var(--text-primary)] hover:bg-zinc-100 dark:hover:bg-zinc-800'
                    }`}
                  >
                    {suggestion}
                  </button>
                );
              })}
            </div>
          )}
        </div>
        <textarea
          rows={2}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Note / Commentaire (optionnel)"
          className="w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-[16px] text-[var(--text-primary)] placeholder-zinc-400 dark:placeholder-zinc-500 outline-none focus:border-[#10b981]"
        />
      </section>

      {/* 6. Enregistrement */}
      <button
        type="button"
        onClick={handleSaveCurrentMeal}
        disabled={savingMeal || draftItems.length === 0}
        className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#10b981] py-3.5 text-sm font-bold text-black shadow-lg shadow-[#10b981]/20 transition active:scale-[0.99] disabled:opacity-40"
      >
        <Check className="h-4 w-4" />
        {savingMeal ? 'Enregistrement...' : 'Enregistrer le Repas'}
      </button>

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

      {manualPasteModalOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-3 backdrop-blur-sm sm:items-center">
          <div className="w-full max-w-md rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 shadow-2xl">
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Coller le JSON de l&apos;aliment
              </h3>
              <button
                type="button"
                aria-label="Fermer"
                onClick={() => {
                  setManualPasteModalOpen(false);
                  setManualPasteError('');
                }}
                className="rounded-xl p-1.5 text-[var(--text-secondary)] hover:bg-zinc-200 hover:text-[var(--text-primary)] dark:hover:bg-zinc-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <textarea
              rows={7}
              value={rawManualPaste}
              onChange={(e) => {
                setRawManualPaste(e.target.value);
                setManualPasteError('');
              }}
              placeholder='{"name":"...","food_type":"solid","ref_basis":"per_100","categories":[],"protein":20,"calories":150,...}'
              className="w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 font-mono text-[16px] leading-snug text-[var(--text-primary)] placeholder-zinc-400 outline-none focus:border-[#10b981] dark:placeholder-zinc-600"
            />
            {manualPasteError && (
              <p className="mt-2 text-xs text-red-600 dark:text-red-400">
                {manualPasteError}
              </p>
            )}
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setManualPasteModalOpen(false);
                  setManualPasteError('');
                }}
                className="flex-1 rounded-2xl border border-[var(--border-subtle)] bg-zinc-100 py-2.5 text-xs font-semibold text-zinc-700 dark:bg-zinc-900 dark:text-zinc-300"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={() => applyManualFoodJsonText(rawManualPaste)}
                className="flex-1 rounded-2xl bg-[#10b981] py-2.5 text-xs font-semibold text-black"
              >
                Valider &amp; Remplir
              </button>
            </div>
          </div>
        </div>
      )}

      {mealPasteModalOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-3 backdrop-blur-sm sm:items-center">
          <div className="w-full max-w-md rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 shadow-2xl">
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Coller le JSON du repas complet
              </h3>
              <button
                type="button"
                aria-label="Fermer"
                onClick={() => {
                  setMealPasteModalOpen(false);
                  setMealPasteError('');
                }}
                className="rounded-xl p-1.5 text-[var(--text-secondary)] hover:bg-zinc-200 dark:hover:bg-zinc-200 dark:bg-zinc-800 hover:text-[var(--text-primary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {draftItems.length > 0 && (
              <p className="mb-2 text-[11px] text-[var(--text-secondary)]">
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
              className="w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 font-mono text-[16px] leading-snug text-[var(--text-primary)] placeholder-zinc-400 dark:placeholder-zinc-600 outline-none focus:border-[#10b981]"
            />
            {mealPasteError && (
              <p className="mt-2 text-xs text-red-600 dark:text-red-400">{mealPasteError}</p>
            )}
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setMealPasteModalOpen(false);
                  setMealPasteError('');
                }}
                className="flex-1 rounded-2xl border border-[var(--border-subtle)] bg-zinc-100 dark:bg-zinc-900 py-2.5 text-xs font-semibold text-zinc-700 dark:text-zinc-300"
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
      <ConfirmDialog
        open={confirmClearDraftOpen}
        title="Vider le brouillon ?"
        description="Les aliments ajoutés, le titre et la note en cours seront supprimés. Vos repas déjà enregistrés ne seront pas affectés."
        confirmLabel="Vider"
        cancelLabel="Annuler"
        tone="danger"
        onConfirm={handleConfirmClearDraft}
        onCancel={() => setConfirmClearDraftOpen(false)}
      />
    </div>
  );
}
