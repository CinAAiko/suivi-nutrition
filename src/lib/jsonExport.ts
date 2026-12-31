import type {
  FoodType,
  Macros,
  MealItem,
  MealWithItems,
  RefBasis,
  SugarSource,
} from '@/types';
import {
  deriveMealTitle,
  normalizeFoodType,
  normalizeSugarSource,
  roundMacro,
  roundSalt,
} from './nutrition';

export interface MealJsonExportItem extends Macros {
  name: string;
  food_type: FoodType;
  quantity: number;
  unit: 'g' | 'ml' | 'unité';
  ref_basis: RefBasis;
  sugar_source: SugarSource;
  is_exact: boolean;
}

export interface MealJsonExport {
  meal_name: string;
  items: MealJsonExportItem[];
}

export interface FoodJsonExport extends Macros {
  name: string;
  food_type: FoodType;
  ref_basis: RefBasis;
  sugar_source: SugarSource;
  categories: [];
  default_quantity: number | null;
  default_label: null;
}

type ExportableMealItemInput = Pick<
  MealItem,
  'name' | 'food_type' | 'quantity' | 'unit' | 'sugar_source'
> & { is_exact?: boolean } & Macros;

interface NormalizedExportValues {
  food_type: FoodType;
  ref_basis: RefBasis;
  exportUnit: 'g' | 'ml' | 'unité';
  sugar_source: SugarSource;
  hasPositiveQty: boolean;
  rawQty: number;
  macros: Macros;
}

function normalizeItemForJsonExport(
  item: ExportableMealItemInput,
): NormalizedExportValues {
  const exportUnit: 'g' | 'ml' | 'unité' =
    item.unit === 'g' || item.unit === 'ml' ? item.unit : 'unité';
  const isPer100 = exportUnit === 'g' || exportUnit === 'ml';
  const ref_basis: RefBasis = isPer100 ? 'per_100' : 'per_unit';

  const rawQty = Number(item.quantity);
  const hasPositiveQty = Number.isFinite(rawQty) && rawQty > 0;
  const factor = hasPositiveQty ? (isPer100 ? 100 / rawQty : 1 / rawQty) : 1;

  const safeScale = (value: number, decimals = 1): number => {
    const num = Number(value);
    if (!Number.isFinite(num) || num <= 0) return 0;
    return roundMacro(num * factor, decimals);
  };

  const safeSalt = (value: number): number => {
    const num = Number(value);
    if (!Number.isFinite(num) || num <= 0) return 0;
    return roundSalt(num * factor);
  };

  return {
    food_type: normalizeFoodType(item.food_type) ?? 'solid',
    ref_basis,
    exportUnit,
    sugar_source: normalizeSugarSource(item.sugar_source),
    hasPositiveQty,
    rawQty,
    macros: {
      protein: safeScale(item.protein, 1),
      calories: safeScale(item.calories, 1),
      carbs: safeScale(item.carbs, 1),
      sugars: safeScale(item.sugars, 1),
      fat: safeScale(item.fat, 1),
      saturated_fat: safeScale(item.saturated_fat, 1),
      fiber: safeScale(item.fiber, 1),
      salt: safeSalt(item.salt),
    },
  };
}

export function buildMealJsonExport(
  meal: Pick<MealWithItems, 'title' | 'items'>,
): MealJsonExport {
  return {
    meal_name: deriveMealTitle(meal.items, meal.title),
    items: meal.items.map((item) => {
      const normalized = normalizeItemForJsonExport(item);
      const quantity = normalized.hasPositiveQty
        ? roundMacro(normalized.rawQty, 2)
        : normalized.ref_basis === 'per_100'
          ? 100
          : 1;

      return {
        name: item.name.trim() || 'Aliment',
        food_type: normalized.food_type,
        quantity,
        unit: normalized.exportUnit,
        ref_basis: normalized.ref_basis,
        sugar_source: normalized.sugar_source,
        is_exact: Boolean(item.is_exact),
        protein: normalized.macros.protein,
        calories: normalized.macros.calories,
        carbs: normalized.macros.carbs,
        sugars: normalized.macros.sugars,
        fat: normalized.macros.fat,
        saturated_fat: normalized.macros.saturated_fat,
        fiber: normalized.macros.fiber,
        salt: normalized.macros.salt,
      };
    }),
  };
}

export function buildFoodJsonExport(
  item: Pick<MealItem, 'name' | 'food_type' | 'quantity' | 'unit' | 'sugar_source'> &
    Macros,
): FoodJsonExport {
  const normalized = normalizeItemForJsonExport(item);

  return {
    name: item.name.trim(),
    food_type: normalized.food_type,
    ref_basis: normalized.ref_basis,
    sugar_source: normalized.sugar_source,
    categories: [],
    default_quantity: normalized.hasPositiveQty
      ? roundMacro(normalized.rawQty, 2)
      : null,
    default_label: null,
    protein: normalized.macros.protein,
    calories: normalized.macros.calories,
    carbs: normalized.macros.carbs,
    sugars: normalized.macros.sugars,
    fat: normalized.macros.fat,
    saturated_fat: normalized.macros.saturated_fat,
    fiber: normalized.macros.fiber,
    salt: normalized.macros.salt,
  };
}
