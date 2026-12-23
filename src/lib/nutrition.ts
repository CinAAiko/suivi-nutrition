import type {
  DraftMealItem,
  Food,
  FoodSortOption,
  FoodType,
  ItemUnit,
  MacroKey,
  Macros,
  MealItem,
  NormalizedManualDraft,
  RecipeWithItems,
  RefBasis,
  SugarSource,
} from '@/types';

export const MAX_FOOD_DEFAULT_LABEL_LENGTH = 40;

export function normalizeFoodDefaults(
  defaultQuantity: unknown,
  defaultLabel: unknown,
): { default_quantity: number | null; default_label: string | null } {
  if (
    defaultQuantity === null ||
    defaultQuantity === undefined ||
    defaultQuantity === ''
  ) {
    return { default_quantity: null, default_label: null };
  }

  let parsedQty = Number.NaN;
  if (typeof defaultQuantity === 'number') {
    parsedQty = defaultQuantity;
  } else if (typeof defaultQuantity === 'string') {
    const cleaned = defaultQuantity.trim().replace(/\s+/g, '').replace(',', '.');
    if (!cleaned) {
      return { default_quantity: null, default_label: null };
    }
    parsedQty = Number(cleaned);
  }

  if (!Number.isFinite(parsedQty) || parsedQty <= 0) {
    return { default_quantity: null, default_label: null };
  }

  let cleanLabel: string | null = null;
  if (typeof defaultLabel === 'string') {
    const trimmed = defaultLabel.trim().slice(0, MAX_FOOD_DEFAULT_LABEL_LENGTH);
    cleanLabel = trimmed.length > 0 ? trimmed : null;
  }

  return {
    default_quantity: parsedQty,
    default_label: cleanLabel,
  };
}

export function formatFoodDefaultBadge(
  food: Pick<Food, 'default_quantity' | 'default_label' | 'food_type' | 'ref_basis'>,
): string | null {
  if (
    food.default_quantity == null ||
    !Number.isFinite(food.default_quantity) ||
    food.default_quantity <= 0
  ) {
    return null;
  }

  const qtyStr = String(roundMacro(food.default_quantity, 2)).replace('.', ',');
  const suffix =
    food.ref_basis === 'per_unit'
      ? food.default_quantity === 1
        ? ' unité'
        : ' unités'
      : food.food_type === 'drink'
        ? 'ml'
        : 'g';
  const cleanLabel =
    typeof food.default_label === 'string' ? food.default_label.trim() : '';

  if (cleanLabel.length > 0) {
    return `[${qtyStr}${suffix} · ${cleanLabel}]`;
  }
  return `[${qtyStr}${suffix}]`;
}

export function getDefaultQuantityForFood(
  food: Pick<Food, 'default_quantity' | 'ref_basis'>,
): number {
  if (
    food.default_quantity != null &&
    Number.isFinite(food.default_quantity) &&
    food.default_quantity > 0
  ) {
    return food.default_quantity;
  }
  return food.ref_basis === 'per_unit' ? 1 : 100;
}

export function normalizeFoodType(value: unknown): FoodType | null {
  if (typeof value !== 'string') return null;
  const cleaned = value.trim().toLowerCase();
  if (cleaned === 'solid') return 'solid';
  if (cleaned === 'drink' || cleaned === 'liquid') return 'drink';
  return null;
}

export function normalizeSugarSource(value: unknown): SugarSource {
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (normalized === 'natural' || normalized === 'mixed' || normalized === 'added') {
      return normalized;
    }
  }
  return 'added';
}

export function computeAddedSugars(
  sugars: number,
  source?: SugarSource | null,
): number {
  const safeSugars = Number.isFinite(sugars) && sugars > 0 ? sugars : 0;
  const factor = source === 'natural' ? 0 : source === 'mixed' ? 0.5 : 1;
  return roundMacro(safeSugars * factor, 1);
}

export function sumAddedSugars(
  items: ReadonlyArray<{ sugars?: number; sugar_source?: SugarSource | null }>,
): number {
  let total = 0;
  for (const item of items) {
    const sugars = Number(item.sugars) || 0;
    if (sugars <= 0) continue;
    const factor =
      item.sugar_source === 'natural'
        ? 0
        : item.sugar_source === 'mixed'
          ? 0.5
          : 1;
    total += sugars * factor;
  }
  return roundMacro(total, 1);
}

export function deriveSugarSourceFromRatio(
  sugars: number,
  addedSugars: number,
): SugarSource {
  if (!Number.isFinite(sugars) || sugars <= 0) return 'natural';
  const ratio = Math.max(0, addedSugars) / sugars;
  if (ratio <= 0.25) return 'natural';
  if (ratio <= 0.75) return 'mixed';
  return 'added';
}

export const ZERO_MACROS: Macros = {
  protein: 0,
  calories: 0,
  carbs: 0,
  sugars: 0,
  fat: 0,
  saturated_fat: 0,
  fiber: 0,
  salt: 0,
};

const MACRO_KEYS: readonly MacroKey[] = [
  'protein',
  'calories',
  'carbs',
  'sugars',
  'fat',
  'saturated_fat',
  'fiber',
  'salt',
];

export function generateClientId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `id_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export function roundMacro(value: number, decimals = 1): number {
  if (!Number.isFinite(value)) return 0;
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

export function roundSalt(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

/**
 * Parses numeric input accepting both French comma ',' and dot '.'.
 */
export function parseDecimalInput(raw: string): number {
  if (!raw) return 0;
  const normalized = raw.replace(/\s+/g, '').replace(',', '.');
  const parsed = Number.parseFloat(normalized);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
}

export function formatNumber(value: number, maxDecimals = 1): string {
  if (!Number.isFinite(value)) return '0';
  return new Intl.NumberFormat('fr-FR', {
    maximumFractionDigits: maxDecimals,
    minimumFractionDigits: 0,
  }).format(value);
}

export function extractMacros(source: Partial<Macros>): Macros {
  return {
    protein: Number(source.protein) || 0,
    calories: Number(source.calories) || 0,
    carbs: Number(source.carbs) || 0,
    sugars: Number(source.sugars) || 0,
    fat: Number(source.fat) || 0,
    saturated_fat: Number(source.saturated_fat) || 0,
    fiber: Number(source.fiber) || 0,
    salt: Number(source.salt) || 0,
  };
}

export function sumMacros(items: ReadonlyArray<Partial<Macros>>): Macros {
  const total: Macros = { ...ZERO_MACROS };
  for (const item of items) {
    for (const key of MACRO_KEYS) {
      total[key] += Number(item[key]) || 0;
    }
  }
  return {
    protein: roundMacro(total.protein),
    calories: roundMacro(total.calories, 0),
    carbs: roundMacro(total.carbs),
    sugars: roundMacro(total.sugars),
    fat: roundMacro(total.fat),
    saturated_fat: roundMacro(total.saturated_fat),
    fiber: roundMacro(total.fiber),
    salt: roundSalt(total.salt),
  };
}

export function scaleMacros(macros: Macros, factor: number): Macros {
  const safeFactor = Number.isFinite(factor) && factor >= 0 ? factor : 0;
  return {
    protein: roundMacro(macros.protein * safeFactor),
    calories: roundMacro(macros.calories * safeFactor, 0),
    carbs: roundMacro(macros.carbs * safeFactor),
    sugars: roundMacro(macros.sugars * safeFactor),
    fat: roundMacro(macros.fat * safeFactor),
    saturated_fat: roundMacro(macros.saturated_fat * safeFactor),
    fiber: roundMacro(macros.fiber * safeFactor),
    salt: roundSalt(macros.salt * safeFactor),
  };
}

export function calculateProRataMacros(
  refMacros: Macros,
  refBasis: RefBasis,
  quantity: number,
): Macros {
  const safeQty = Number.isFinite(quantity) && quantity >= 0 ? quantity : 0;
  const factor = refBasis === 'per_100' ? safeQty / 100 : safeQty;
  return scaleMacros(refMacros, factor);
}

/**
 * Safely rescales an item's macros using its stored baseQuantity & baseMacros.
 * Even if the user temporarily sets quantity to 0, restoring a positive value
 * recalculates accurate macros without divide-by-zero loss.
 */
export function rescaleItemMacros(
  baseQuantity: number,
  baseMacros: Macros,
  newQuantity: number,
): Macros {
  const safeQty = Number.isFinite(newQuantity) && newQuantity >= 0 ? newQuantity : 0;
  if (!Number.isFinite(baseQuantity) || baseQuantity <= 0) {
    return { ...ZERO_MACROS };
  }
  return scaleMacros(baseMacros, safeQty / baseQuantity);
}

export interface MacroAnchor {
  anchorQuantity: number;
  anchorMacros: Macros;
}

export function getUnitRefBasis(unit: string): RefBasis {
  return unit === 'g' || unit === 'ml' ? 'per_100' : 'per_unit';
}

export function getUnitBaseQuantity(unit: string): number {
  return getUnitRefBasis(unit) === 'per_100' ? 100 : 1;
}

export function areUnitsCompatibleForProRata(
  prevUnit: string,
  nextUnit: string,
): boolean {
  return getUnitRefBasis(prevUnit) === getUnitRefBasis(nextUnit);
}

function scaleMacrosExact(macros: Macros, factor: number): Macros {
  const safeFactor = Number.isFinite(factor) && factor >= 0 ? factor : 0;
  return {
    protein: macros.protein * safeFactor,
    calories: macros.calories * safeFactor,
    carbs: macros.carbs * safeFactor,
    sugars: macros.sugars * safeFactor,
    fat: macros.fat * safeFactor,
    saturated_fat: macros.saturated_fat * safeFactor,
    fiber: macros.fiber * safeFactor,
    salt: macros.salt * safeFactor,
  };
}

/**
 * Resolves a normalized reference anchor (/100 for g/ml, /1 for unité/portion)
 * from baseQuantity/baseMacros when valid, or safely falls back to current
 * quantity and displayed macros without mutating or losing precision.
 */
export function resolveItemMacroAnchor(
  item: {
    quantity: number;
    unit: string;
    baseQuantity?: number | null;
    baseMacros?: Partial<Macros> | null;
  } & Partial<Macros>,
): MacroAnchor {
  const targetBaseQty = getUnitBaseQuantity(item.unit);
  const hasValidBase =
    typeof item.baseQuantity === 'number' &&
    Number.isFinite(item.baseQuantity) &&
    item.baseQuantity > 0 &&
    Boolean(item.baseMacros);

  const sourceQty = hasValidBase ? (item.baseQuantity as number) : Number(item.quantity);
  const sourceMacros = hasValidBase
    ? extractMacros(item.baseMacros as Partial<Macros>)
    : extractMacros(item);

  if (!Number.isFinite(sourceQty) || sourceQty <= 0) {
    return {
      anchorQuantity: targetBaseQty,
      anchorMacros: { ...ZERO_MACROS },
    };
  }

  if (sourceQty === targetBaseQty) {
    return {
      anchorQuantity: targetBaseQty,
      anchorMacros: sourceMacros,
    };
  }

  return {
    anchorQuantity: targetBaseQty,
    anchorMacros: scaleMacrosExact(sourceMacros, targetBaseQty / sourceQty),
  };
}

/**
 * Builds a normalized reference anchor (/100 or /1) from an edited quantity
 * and displayed macros. Preserves fallbackAnchor if quantity is empty or <= 0.
 */
export function buildAnchorFromQuantityAndMacros(
  quantity: number,
  unit: string,
  macros: Macros,
  fallbackAnchor?: MacroAnchor,
): MacroAnchor {
  const targetBaseQty = getUnitBaseQuantity(unit);
  if (!Number.isFinite(quantity) || quantity <= 0) {
    if (
      fallbackAnchor &&
      Number.isFinite(fallbackAnchor.anchorQuantity) &&
      fallbackAnchor.anchorQuantity > 0
    ) {
      return fallbackAnchor;
    }
    return {
      anchorQuantity: targetBaseQty,
      anchorMacros: { ...ZERO_MACROS },
    };
  }
  const cleanMacros = extractMacros(macros);
  if (quantity === targetBaseQty) {
    return { anchorQuantity: targetBaseQty, anchorMacros: cleanMacros };
  }
  return {
    anchorQuantity: targetBaseQty,
    anchorMacros: scaleMacrosExact(cleanMacros, targetBaseQty / quantity),
  };
}

/**
 * Safely updates a draft item's inline quantity and rescales all 8 macros.
 * Hydrates baseQuantity/baseMacros first if missing, and never destroys the
 * anchor when the user temporarily clears the field or enters 0.
 */
export function updateDraftItemQuantity<
  T extends {
    quantity: number;
    unit: string;
    baseQuantity: number;
    baseMacros: Macros;
  } & Macros,
>(item: T, newQuantity: number): T {
  const safeQty = Number.isFinite(newQuantity) && newQuantity >= 0 ? newQuantity : 0;
  const hasValidBase =
    Number.isFinite(item.baseQuantity) &&
    item.baseQuantity > 0 &&
    Boolean(item.baseMacros);

  const anchor: MacroAnchor = hasValidBase
    ? {
        anchorQuantity: item.baseQuantity,
        anchorMacros: extractMacros(item.baseMacros),
      }
    : resolveItemMacroAnchor(item);

  const scaled = rescaleItemMacros(anchor.anchorQuantity, anchor.anchorMacros, safeQty);
  return {
    ...item,
    quantity: safeQty,
    ...scaled,
    baseQuantity: anchor.anchorQuantity,
    baseMacros: anchor.anchorMacros,
  };
}

export interface RecipeStats {
  totalMacros: Macros;
  perServingMacros: Macros;
  per100Macros: Macros | null;
  totalAddedSugars: number;
  perServingAddedSugars: number;
  per100AddedSugars: number | null;
  derivedSugarSource: SugarSource;
  isExact: boolean;
  estimatedCount: number;
  totalIngredientsWeight: number;
}

export function computeRecipeStats(recipe: RecipeWithItems): RecipeStats {
  const totalMacros = sumMacros(recipe.items);
  const totalAddedSugars = sumAddedSugars(recipe.items);
  const servings = recipe.servings > 0 ? recipe.servings : 1;
  const perServingMacros = scaleMacros(totalMacros, 1 / servings);
  const perServingAddedSugars = roundMacro(totalAddedSugars / servings, 1);

  const per100Macros =
    recipe.total_weight_g && recipe.total_weight_g > 0
      ? scaleMacros(totalMacros, 100 / recipe.total_weight_g)
      : null;
  const per100AddedSugars =
    recipe.total_weight_g && recipe.total_weight_g > 0
      ? roundMacro((totalAddedSugars * 100) / recipe.total_weight_g, 1)
      : null;

  const derivedSugarSource = deriveSugarSourceFromRatio(
    totalMacros.sugars,
    totalAddedSugars,
  );

  const estimatedCount = recipe.items.filter((item) => !item.is_exact).length;
  const isExact = recipe.items.length > 0 ? estimatedCount === 0 : true;

  const totalIngredientsWeight = roundMacro(
    recipe.items.reduce((acc, item) => {
      if (item.unit === 'g' || item.unit === 'ml') {
        return acc + (Number(item.quantity) || 0);
      }
      return acc;
    }, 0),
    0,
  );

  return {
    totalMacros,
    perServingMacros,
    per100Macros,
    totalAddedSugars,
    perServingAddedSugars,
    per100AddedSugars,
    derivedSugarSource,
    isExact,
    estimatedCount,
    totalIngredientsWeight,
  };
}

export function buildDraftMealItemFromFood(
  food: Food,
  quantity: number,
  isExact: boolean,
): DraftMealItem {
  const unit: ItemUnit =
    food.ref_basis === 'per_unit'
      ? 'unité'
      : food.food_type === 'drink'
        ? 'ml'
        : 'g';
  const refMacros = extractMacros(food);
  const scaled = calculateProRataMacros(refMacros, food.ref_basis, quantity);
  const baseQuantity = food.ref_basis === 'per_100' ? 100 : 1;

  return {
    clientId: generateClientId(),
    food_id: food.id,
    recipe_id: null,
    name: food.name,
    food_type: food.food_type,
    quantity,
    unit,
    is_exact: isExact,
    sugar_source: normalizeSugarSource(food.sugar_source),
    ...scaled,
    baseQuantity,
    baseMacros: refMacros,
  };
}

export function buildDraftMealItemFromMealItem(item: MealItem): DraftMealItem {
  const macros = extractMacros(item);
  const anchor = resolveItemMacroAnchor({
    quantity: item.quantity,
    unit: item.unit,
    ...macros,
  });
  return {
    clientId: generateClientId(),
    food_id: item.food_id,
    recipe_id: item.recipe_id,
    name: item.name,
    food_type: item.food_type,
    quantity: item.quantity,
    unit: item.unit,
    is_exact: item.is_exact,
    sugar_source: normalizeSugarSource(item.sugar_source),
    ...macros,
    baseQuantity: anchor.anchorQuantity,
    baseMacros: anchor.anchorMacros,
  };
}

function normalizeUnitForMealItem(unit: string, foodType: 'solid' | 'drink'): ItemUnit {
  if (unit === 'g' || unit === 'ml' || unit === 'unité' || unit === 'portion') {
    return unit;
  }
  return foodType === 'drink' ? 'ml' : 'g';
}

export function buildMealItemsFromRecipe(
  recipe: RecipeWithItems,
  quantity: number,
  unit: 'portion' | 'g' | 'ml',
  decompose: boolean,
): DraftMealItem[] {
  const stats = computeRecipeStats(recipe);
  const safeQty = Number.isFinite(quantity) && quantity >= 0 ? quantity : 0;

  let factor = 0;
  let baseQty = 1;
  let baseMacros: Macros = stats.perServingMacros;

  if (unit === 'portion') {
    const servings = recipe.servings > 0 ? recipe.servings : 1;
    factor = safeQty / servings;
    baseQty = servings;
    baseMacros = stats.totalMacros;
  } else if (recipe.total_weight_g && recipe.total_weight_g > 0) {
    factor = safeQty / recipe.total_weight_g;
    baseQty = recipe.total_weight_g;
    baseMacros = stats.totalMacros;
  }

  if (!decompose) {
    const scaled = scaleMacros(stats.totalMacros, factor);
    return [
      {
        clientId: generateClientId(),
        food_id: null,
        recipe_id: recipe.id,
        name: recipe.name,
        food_type: recipe.is_liquid ? 'drink' : 'solid',
        quantity: roundMacro(safeQty, 2),
        unit,
        is_exact: stats.isExact,
        sugar_source: stats.derivedSugarSource,
        ...scaled,
        baseQuantity: baseQty,
        baseMacros,
      },
    ];
  }

  return recipe.items.map((item) => {
    const itemMacros = extractMacros(item);
    const scaledMacros = scaleMacros(itemMacros, factor);
    const scaledQty = roundMacro(item.quantity * factor, 2);
    const normalizedUnit = normalizeUnitForMealItem(item.unit, item.food_type);
    const anchor = resolveItemMacroAnchor({
      quantity: item.quantity,
      unit: normalizedUnit,
      ...itemMacros,
    });

    return {
      clientId: generateClientId(),
      food_id: item.food_id,
      recipe_id: recipe.id,
      name: item.name,
      food_type: item.food_type,
      quantity: scaledQty,
      unit: normalizedUnit,
      is_exact: item.is_exact,
      sugar_source: normalizeSugarSource(item.sugar_source),
      ...scaledMacros,
      baseQuantity: anchor.anchorQuantity,
      baseMacros: anchor.anchorMacros,
    };
  });
}

export function deriveMealTitle(items: ReadonlyArray<{ name: string }>, explicitTitle?: string | null): string {
  const trimmed = explicitTitle?.trim();
  if (trimmed) return trimmed;
  if (items.length === 0) return 'Repas';
  if (items.length === 1) return items[0].name;
  return `${items[0].name} + ${items.length - 1} autre${items.length > 2 ? 's' : ''}`;
}

export interface FilterAndSortFoodsOptions {
  query: string;
  category: string;
  foodType: 'all' | 'solid' | 'drink';
  sort: FoodSortOption;
}

export function filterAndSortFoods(
  foods: ReadonlyArray<Food>,
  { query, category, foodType, sort }: FilterAndSortFoodsOptions,
): Food[] {
  const q = query.trim().toLowerCase();
  const filtered = foods.filter((food) => {
    const matchesQuery = !q || food.name.toLowerCase().includes(q);
    const matchesCategory =
      category === 'Tous' || food.categories.includes(category);
    const matchesType = foodType === 'all' || food.food_type === foodType;
    return matchesQuery && matchesCategory && matchesType;
  });

  const sorted = [...filtered];
  sorted.sort((a, b) => {
    switch (sort) {
      case 'recent':
        return b.created_at.localeCompare(a.created_at);
      case 'kcal_asc':
        return a.calories - b.calories;
      case 'kcal_desc':
        return b.calories - a.calories;
      case 'protein_desc':
        return b.protein - a.protein;
      case 'az':
      default:
        return a.name.localeCompare(b.name, 'fr');
    }
  });
  return sorted;
}

/**
 * Safely computes updated macros for a linked meal_item / recipe_item when
 * cascading a catalog food edit. Returns { compatible: false } for incompatible
 * unit combinations to avoid x100 / /100 corruption.
 */
export function computeFoodCascadeMacros(
  food: Pick<Food, 'ref_basis' | MacroKey>,
  itemQuantity: number,
  itemUnit: string,
): { compatible: true; macros: Macros } | { compatible: false } {
  const safeQty = Number.isFinite(itemQuantity) && itemQuantity >= 0 ? itemQuantity : 0;
  const refMacros = extractMacros(food);

  if (food.ref_basis === 'per_100' && (itemUnit === 'g' || itemUnit === 'ml')) {
    return {
      compatible: true,
      macros: scaleMacros(refMacros, safeQty / 100),
    };
  }
  if (food.ref_basis === 'per_unit' && itemUnit === 'unité') {
    return {
      compatible: true,
      macros: scaleMacros(refMacros, safeQty),
    };
  }
  return { compatible: false };
}

/**
 * Normalizes a past meal_item (or history row) into a pre-filled manual form draft.
 * Includes a strict divide-by-zero guardrail when quantity <= 0.
 */
export function normalizePastItemToManualDraft(
  item: {
    name: string;
    food_type: FoodType;
    quantity: number;
    unit: string;
    is_exact: boolean;
    sugar_source?: SugarSource;
  } & Macros,
): NormalizedManualDraft {
  const rawMacros = extractMacros(item);
  const safeUnit: 'g' | 'ml' | 'unité' =
    item.unit === 'g' || item.unit === 'ml' ? item.unit : 'unité';
  const sugar_source = normalizeSugarSource(item.sugar_source);
  const qty = Number(item.quantity);

  if (!Number.isFinite(qty) || qty <= 0) {
    return {
      name: item.name,
      food_type: item.food_type,
      quantity: 1,
      unit: safeUnit,
      ref_basis: 'per_unit',
      is_exact: item.is_exact,
      sugar_source,
      macros: rawMacros,
    };
  }

  if (item.unit === 'g' || item.unit === 'ml') {
    return {
      name: item.name,
      food_type: item.food_type,
      quantity: qty,
      unit: item.unit,
      ref_basis: 'per_100',
      is_exact: item.is_exact,
      sugar_source,
      macros: scaleMacros(rawMacros, 100 / qty),
    };
  }

  return {
    name: item.name,
    food_type: item.food_type,
    quantity: qty,
    unit: 'unité',
    ref_basis: 'per_unit',
    is_exact: item.is_exact,
    sugar_source,
    macros: scaleMacros(rawMacros, 1 / qty),
  };
}

/**
 * Updates a draft item's name, quantity, unit, exactness, sugar_source, and 8 macros,
 * resetting baseQuantity & baseMacros so subsequent quick quantity edits
 * scale accurately without loss.
 */
export function applyManualMacroEdit<
  T extends {
    name: string;
    food_type?: FoodType;
    quantity: number;
    unit: string;
    is_exact: boolean;
    sugar_source?: SugarSource;
    baseQuantity: number;
    baseMacros: Macros;
  } & Macros,
>(
  item: T,
  edited: {
    name: string;
    food_type?: FoodType;
    quantity: number;
    unit: T['unit'];
    is_exact: boolean;
    sugar_source?: SugarSource;
    baseQuantity?: number;
    baseMacros?: Macros;
  } & Macros,
): T {
  const safeQty = Number.isFinite(edited.quantity) && edited.quantity >= 0 ? edited.quantity : 0;
  const macros = extractMacros(edited);
  const hasExplicitAnchor =
    typeof edited.baseQuantity === 'number' &&
    Number.isFinite(edited.baseQuantity) &&
    edited.baseQuantity > 0 &&
    Boolean(edited.baseMacros);

  return {
    ...item,
    name: edited.name.trim() || item.name,
    ...(edited.food_type ? { food_type: edited.food_type } : {}),
    quantity: safeQty,
    unit: edited.unit,
    is_exact: edited.is_exact,
    sugar_source: normalizeSugarSource(edited.sugar_source ?? item.sugar_source),
    ...macros,
    baseQuantity: hasExplicitAnchor
      ? (edited.baseQuantity as number)
      : safeQty > 0
        ? safeQty
        : 1,
    baseMacros: hasExplicitAnchor
      ? extractMacros(edited.baseMacros as Macros)
      : safeQty > 0
        ? macros
        : { ...ZERO_MACROS },
  };
}
