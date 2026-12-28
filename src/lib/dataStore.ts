import type {
  BackupPayload,
  DailyCalorieRow,
  DailyMacroRow,
  Food,
  FoodCascadeResult,
  FoodType,
  FoodUpdateOptions,
  ItemUnit,
  MacroKey,
  Macros,
  MacroTargetOverride,
  MacroTargetsConfig,
  Meal,
  MealItem,
  MealWithItems,
  PastMealItemRow,
  Profile,
  QuestDaySetting,
  Recipe,
  RecipeItem,
  RecipeSourceType,
  RecipeWithItems,
  RefBasis,
  SugarSource,
  WeightLog,
} from '@/types';
import { DEFAULT_ACTIVITY_FACTOR, STORAGE_KEYS } from './constants';
import { getTodayLocalDate } from './dates';
import {
  computeAddedSugars,
  computeFoodCascadeMacros,
  extractMacros,
  generateClientId,
  normalizeFoodDefaults,
  normalizeSugarSource,
  roundMacro,
  roundSalt,
} from './nutrition';
import { matchesAllTokens } from './nutritionSearch';
import { getSupabaseClient, isSupabaseConfigured } from './supabase';
import { fetchAllRows, insertInChunks } from './supabaseTransfer';

// =============================================================================
// Input Types
// =============================================================================

export interface FoodInput extends Macros {
  name: string;
  food_type: FoodType;
  categories: string[];
  ref_basis: RefBasis;
  sugar_source?: SugarSource;
  default_quantity?: number | null;
  default_label?: string | null;
}

export interface RecipeInput {
  name: string;
  categories: string[];
  servings: number;
  total_weight_g: number | null;
  is_liquid: boolean;
  note: string | null;
}

export interface RecipeItemInput extends Macros {
  food_id: string | null;
  source_type: RecipeSourceType;
  name: string;
  food_type: FoodType;
  quantity: number;
  unit: string;
  is_exact: boolean;
  sugar_source?: SugarSource;
}

export interface MealInput {
  title: string | null;
  consumed_at: string;
  local_date: string;
  is_exact: boolean;
  note: string | null;
}

export interface MealItemInput extends Macros {
  food_id: string | null;
  recipe_id: string | null;
  name: string;
  food_type: FoodType;
  quantity: number;
  unit: ItemUnit;
  is_exact: boolean;
  sugar_source?: SugarSource;
}

// =============================================================================
// LocalStorage Fallback Database (Strict: 2 generic profiles, 0 foods, 0 recipes)
// =============================================================================

interface LocalDatabase {
  profiles: Profile[];
  foods: Food[];
  recipes: Recipe[];
  recipe_items: RecipeItem[];
  meals: Meal[];
  meal_items: MealItem[];
  weight_logs: WeightLog[];
  quest_day_settings: QuestDaySetting[];
}

function createInitialLocalDb(): LocalDatabase {
  const now = new Date().toISOString();
  const today = getTodayLocalDate();
  return {
    profiles: [
      {
        id: '00000000-0000-4000-8000-000000000001',
        name: 'Profil 1',
        sex: null,
        height_cm: null,
        birth_date: null,
        current_weight_kg: null,
        activity_factor: DEFAULT_ACTIVITY_FACTOR,
        start_weight_kg: null,
        target_weight_kg: null,
        start_date: today,
        macro_targets: {},
        created_at: now,
      },
      {
        id: '00000000-0000-4000-8000-000000000002',
        name: 'Profil 2',
        sex: null,
        height_cm: null,
        birth_date: null,
        current_weight_kg: null,
        activity_factor: DEFAULT_ACTIVITY_FACTOR,
        start_weight_kg: null,
        target_weight_kg: null,
        start_date: today,
        macro_targets: {},
        created_at: now,
      },
    ],
    foods: [],
    recipes: [],
    recipe_items: [],
    meals: [],
    meal_items: [],
    weight_logs: [],
    quest_day_settings: [],
  };
}

function hasBrowserStorage(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.localStorage?.getItem === 'function' &&
    typeof window.localStorage?.setItem === 'function'
  );
}

function readLocalDb(): LocalDatabase {
  if (!hasBrowserStorage()) {
    return createInitialLocalDb();
  }
  const raw = window.localStorage.getItem(STORAGE_KEYS.localDb);
  if (!raw) {
    const initial = createInitialLocalDb();
    window.localStorage.setItem(STORAGE_KEYS.localDb, JSON.stringify(initial));
    return initial;
  }
  try {
    const parsed = JSON.parse(raw) as Partial<LocalDatabase>;
    const initial = createInitialLocalDb();
    return {
      profiles:
        Array.isArray(parsed.profiles) && parsed.profiles.length > 0
          ? parsed.profiles.map((p) =>
              normalizeProfile(p as unknown as Record<string, unknown>),
            )
          : initial.profiles,
      foods: Array.isArray(parsed.foods)
        ? parsed.foods.map((f) => normalizeFood(f as unknown as Record<string, unknown>))
        : [],
      recipes: Array.isArray(parsed.recipes) ? parsed.recipes : [],
      recipe_items: Array.isArray(parsed.recipe_items)
        ? parsed.recipe_items.map((it) =>
            normalizeRecipeItem(it as unknown as Record<string, unknown>),
          )
        : [],
      meals: Array.isArray(parsed.meals) ? parsed.meals : [],
      meal_items: Array.isArray(parsed.meal_items)
        ? parsed.meal_items.map((it) =>
            normalizeMealItem(it as unknown as Record<string, unknown>),
          )
        : [],
      weight_logs: Array.isArray(parsed.weight_logs) ? parsed.weight_logs : [],
      quest_day_settings: Array.isArray(parsed.quest_day_settings)
        ? parsed.quest_day_settings
        : [],
    };
  } catch {
    const initial = createInitialLocalDb();
    window.localStorage.setItem(STORAGE_KEYS.localDb, JSON.stringify(initial));
    return initial;
  }
}

function writeLocalDb(db: LocalDatabase): void {
  if (!hasBrowserStorage()) return;
  window.localStorage.setItem(STORAGE_KEYS.localDb, JSON.stringify(db));
}

const VALID_MACRO_KEYS: ReadonlySet<MacroKey> = new Set<MacroKey>([
  'calories',
  'protein',
  'carbs',
  'sugars',
  'fat',
  'saturated_fat',
  'fiber',
  'salt',
]);

function normalizeMacroBound(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const num = Number(value);
  return Number.isFinite(num) && num >= 0 ? num : null;
}

export function normalizeMacroTargets(raw: unknown): MacroTargetsConfig {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }
  const source = raw as Record<string, unknown>;
  const result: MacroTargetsConfig = {};
  for (const key of VALID_MACRO_KEYS) {
    const entry = source[key];
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const obj = entry as Record<string, unknown>;
    const normalized: MacroTargetOverride = {
      isAuto: obj.isAuto !== false,
      min: normalizeMacroBound(obj.min),
      max: normalizeMacroBound(obj.max),
    };
    result[key] = normalized;
  }
  return result;
}

function normalizeProfile(row: Record<string, unknown>): Profile {
  return {
    id: String(row.id),
    name: String(row.name ?? 'Profil'),
    sex: row.sex === 'male' || row.sex === 'female' ? row.sex : null,
    height_cm: row.height_cm !== null && row.height_cm !== undefined ? Number(row.height_cm) : null,
    birth_date: row.birth_date ? String(row.birth_date) : null,
    current_weight_kg:
      row.current_weight_kg !== null && row.current_weight_kg !== undefined
        ? Number(row.current_weight_kg)
        : null,
    activity_factor: Number(row.activity_factor) || DEFAULT_ACTIVITY_FACTOR,
    start_weight_kg:
      row.start_weight_kg !== null && row.start_weight_kg !== undefined
        ? Number(row.start_weight_kg)
        : null,
    target_weight_kg:
      row.target_weight_kg !== null && row.target_weight_kg !== undefined
        ? Number(row.target_weight_kg)
        : null,
    start_date: row.start_date ? String(row.start_date) : getTodayLocalDate(),
    macro_targets: normalizeMacroTargets(row.macro_targets),
    created_at: row.created_at ? String(row.created_at) : new Date().toISOString(),
  };
}

function normalizeFood(row: Record<string, unknown>): Food {
  const defaults = normalizeFoodDefaults(row.default_quantity, row.default_label);
  return {
    id: String(row.id),
    name: String(row.name ?? ''),
    food_type: row.food_type === 'drink' ? 'drink' : 'solid',
    categories: Array.isArray(row.categories) ? row.categories.map(String) : [],
    ref_basis: row.ref_basis === 'per_unit' ? 'per_unit' : 'per_100',
    sugar_source: normalizeSugarSource(row.sugar_source),
    default_quantity: defaults.default_quantity,
    default_label: defaults.default_label,
    ...extractMacros(row as Partial<Macros>),
    created_at: row.created_at ? String(row.created_at) : new Date().toISOString(),
  };
}

function normalizeRecipeItem(row: Record<string, unknown>): RecipeItem {
  return {
    id: String(row.id),
    recipe_id: String(row.recipe_id),
    food_id: row.food_id ? String(row.food_id) : null,
    source_type:
      row.source_type === 'catalog' || row.source_type === 'history'
        ? row.source_type
        : 'manual',
    name: String(row.name ?? ''),
    food_type: row.food_type === 'drink' ? 'drink' : 'solid',
    quantity: Number(row.quantity) || 0,
    unit: String(row.unit ?? 'g'),
    is_exact: row.is_exact !== false,
    sugar_source: normalizeSugarSource(row.sugar_source),
    ...extractMacros(row as Partial<Macros>),
  };
}

function normalizeRecipe(row: Record<string, unknown>): RecipeWithItems {
  const rawItems = Array.isArray(row.recipe_items) ? row.recipe_items : [];
  return {
    id: String(row.id),
    name: String(row.name ?? ''),
    categories: Array.isArray(row.categories) ? row.categories.map(String) : [],
    servings: Number(row.servings) > 0 ? Number(row.servings) : 1,
    total_weight_g:
      row.total_weight_g !== null && row.total_weight_g !== undefined
        ? Number(row.total_weight_g)
        : null,
    is_liquid: Boolean(row.is_liquid),
    note: row.note ? String(row.note) : null,
    created_at: row.created_at ? String(row.created_at) : new Date().toISOString(),
    updated_at: row.updated_at ? String(row.updated_at) : new Date().toISOString(),
    items: rawItems.map((it) => normalizeRecipeItem(it as Record<string, unknown>)),
  };
}

function normalizeMealItem(row: Record<string, unknown>): MealItem {
  const unitRaw = String(row.unit ?? 'g');
  const unit: ItemUnit =
    unitRaw === 'ml' || unitRaw === 'unité' || unitRaw === 'portion' ? unitRaw : 'g';
  return {
    id: String(row.id),
    meal_id: String(row.meal_id),
    food_id: row.food_id ? String(row.food_id) : null,
    recipe_id: row.recipe_id ? String(row.recipe_id) : null,
    name: String(row.name ?? ''),
    food_type: row.food_type === 'drink' ? 'drink' : 'solid',
    quantity: Number(row.quantity) || 0,
    unit,
    is_exact: row.is_exact !== false,
    sugar_source: normalizeSugarSource(row.sugar_source),
    ...extractMacros(row as Partial<Macros>),
  };
}

function normalizeMeal(row: Record<string, unknown>): MealWithItems {
  const rawItems = Array.isArray(row.meal_items) ? row.meal_items : [];
  return {
    id: String(row.id),
    profile_id: String(row.profile_id),
    title: row.title ? String(row.title) : null,
    consumed_at: row.consumed_at ? String(row.consumed_at) : new Date().toISOString(),
    local_date: row.local_date ? String(row.local_date) : getTodayLocalDate(),
    is_exact: row.is_exact !== false,
    note: row.note ? String(row.note) : null,
    created_at: row.created_at ? String(row.created_at) : new Date().toISOString(),
    items: rawItems.map((it) => normalizeMealItem(it as Record<string, unknown>)),
  };
}

// =============================================================================
// Public Storage Mode Info
// =============================================================================

export const storageMode: 'supabase' | 'local' = isSupabaseConfigured ? 'supabase' : 'local';

// =============================================================================
// Profiles
// =============================================================================

export async function getProfiles(): Promise<Profile[]> {
  const sb = getSupabaseClient();
  if (!sb) {
    return readLocalDb().profiles;
  }
  const { data, error } = await sb
    .from('profiles')
    .select('*')
    .order('created_at', { ascending: true });
  if (error) throw error;
  return (data ?? []).map((row) => normalizeProfile(row as Record<string, unknown>));
}

export async function updateProfile(
  id: string,
  patch: Partial<Omit<Profile, 'id' | 'created_at'>>,
): Promise<Profile> {
  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    const idx = db.profiles.findIndex((p) => p.id === id);
    if (idx === -1) throw new Error('Profil introuvable.');
    db.profiles[idx] = { ...db.profiles[idx], ...patch };
    writeLocalDb(db);
    return db.profiles[idx];
  }
  const { data, error } = await sb
    .from('profiles')
    .update(patch)
    .eq('id', id)
    .select('*')
    .single();
  if (error) throw error;
  return normalizeProfile(data as Record<string, unknown>);
}

export async function updateProfileMacroTargets(
  profileId: string,
  config: MacroTargetsConfig,
): Promise<Profile> {
  const sanitized = normalizeMacroTargets(config);
  return updateProfile(profileId, { macro_targets: sanitized });
}

// =============================================================================
// Shared Foods
// =============================================================================

export async function getFoods(): Promise<Food[]> {
  const sb = getSupabaseClient();
  if (!sb) {
    return [...readLocalDb().foods].sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  }
  const { data, error } = await sb
    .from('foods')
    .select('*')
    .order('name', { ascending: true });
  if (error) throw error;
  return (data ?? []).map((row) => normalizeFood(row as Record<string, unknown>));
}

export async function createFood(input: FoodInput): Promise<Food> {
  const defaults = normalizeFoodDefaults(input.default_quantity, input.default_label);
  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    const newFood: Food = {
      id: generateClientId(),
      name: input.name.trim(),
      food_type: input.food_type,
      categories: input.categories,
      ref_basis: input.ref_basis,
      sugar_source: normalizeSugarSource(input.sugar_source),
      default_quantity: defaults.default_quantity,
      default_label: defaults.default_label,
      ...extractMacros(input),
      created_at: new Date().toISOString(),
    };
    db.foods.push(newFood);
    writeLocalDb(db);
    return newFood;
  }
  const { data, error } = await sb
    .from('foods')
    .insert({
      name: input.name.trim(),
      food_type: input.food_type,
      categories: input.categories,
      ref_basis: input.ref_basis,
      sugar_source: normalizeSugarSource(input.sugar_source),
      default_quantity: defaults.default_quantity,
      default_label: defaults.default_label,
      ...extractMacros(input),
    })
    .select('*')
    .single();
  if (error) throw error;
  return normalizeFood(data as Record<string, unknown>);
}

export async function updateFood(id: string, patch: Partial<FoodInput>): Promise<Food> {
  const normalizedPatch: Partial<FoodInput> = { ...patch };
  if ('default_quantity' in patch || 'default_label' in patch) {
    const defaults = normalizeFoodDefaults(patch.default_quantity, patch.default_label);
    normalizedPatch.default_quantity = defaults.default_quantity;
    normalizedPatch.default_label = defaults.default_label;
  }
  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    const idx = db.foods.findIndex((f) => f.id === id);
    if (idx === -1) throw new Error('Aliment introuvable.');
    db.foods[idx] = { ...db.foods[idx], ...normalizedPatch };
    writeLocalDb(db);
    return db.foods[idx];
  }
  const { data, error } = await sb
    .from('foods')
    .update(normalizedPatch)
    .eq('id', id)
    .select('*')
    .single();
  if (error) throw error;
  return normalizeFood(data as Record<string, unknown>);
}

export async function getFoodLinkedCounts(
  foodId: string,
  profileId: string,
): Promise<{ mealItemsCount: number; recipeItemsCount: number }> {
  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    const profileMealIds = new Set(
      db.meals.filter((m) => m.profile_id === profileId).map((m) => m.id),
    );
    const mealItemsCount = db.meal_items.filter(
      (it) => it.food_id === foodId && profileMealIds.has(it.meal_id),
    ).length;
    const recipeItemsCount = db.recipe_items.filter(
      (it) => it.food_id === foodId,
    ).length;
    return { mealItemsCount, recipeItemsCount };
  }

  const [{ count: mealItemsCount, error: mErr }, { count: recipeItemsCount, error: rErr }] =
    await Promise.all([
      sb
        .from('meal_items')
        .select('id, meals!inner(profile_id)', { count: 'exact', head: true })
        .eq('food_id', foodId)
        .eq('meals.profile_id', profileId),
      sb
        .from('recipe_items')
        .select('id', { count: 'exact', head: true })
        .eq('food_id', foodId),
    ]);
  if (mErr) throw mErr;
  if (rErr) throw rErr;
  return {
    mealItemsCount: mealItemsCount ?? 0,
    recipeItemsCount: recipeItemsCount ?? 0,
  };
}

export async function updateFoodWithOptions(
  id: string,
  patch: FoodInput,
  options?: FoodUpdateOptions,
): Promise<FoodCascadeResult> {
  const updatedFood = await updateFood(id, {
    ...patch,
    name: patch.name.trim(),
  });

  let updatedCount = 0;
  let skippedCount = 0;

  const doMealItems = Boolean(options?.updateProfileMealItems && options?.profileId);
  const doRecipeItems = Boolean(options?.updateRecipeItems);

  if (!doMealItems && !doRecipeItems) {
    return { food: updatedFood, updatedCount: 0, skippedCount: 0 };
  }

  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    if (doMealItems && options?.profileId) {
      const profileMealIds = new Set(
        db.meals.filter((m) => m.profile_id === options.profileId).map((m) => m.id),
      );
      db.meal_items = db.meal_items.map((it) => {
        if (it.food_id !== id || !profileMealIds.has(it.meal_id)) return it;
        const result = computeFoodCascadeMacros(updatedFood, it.quantity, it.unit);
        if (!result.compatible) {
          skippedCount += 1;
          return it;
        }
        updatedCount += 1;
        return {
          ...it,
          sugar_source: updatedFood.sugar_source,
          ...result.macros,
        };
      });
    }

    if (doRecipeItems) {
      db.recipe_items = db.recipe_items.map((it) => {
        if (it.food_id !== id) return it;
        const result = computeFoodCascadeMacros(updatedFood, it.quantity, it.unit);
        if (!result.compatible) {
          skippedCount += 1;
          return it;
        }
        updatedCount += 1;
        return {
          ...it,
          sugar_source: updatedFood.sugar_source,
          ...result.macros,
        };
      });
    }

    writeLocalDb(db);
    return { food: updatedFood, updatedCount, skippedCount };
  }

  // Supabase mode
  if (doMealItems && options?.profileId) {
    const { data: linkedMealItems, error: mErr } = await sb
      .from('meal_items')
      .select('id, quantity, unit, meals!inner(profile_id)')
      .eq('food_id', id)
      .eq('meals.profile_id', options.profileId);
    if (mErr) throw mErr;

    for (const row of linkedMealItems ?? []) {
      const r = row as Record<string, unknown>;
      const result = computeFoodCascadeMacros(
        updatedFood,
        Number(r.quantity) || 0,
        String(r.unit ?? ''),
      );
      if (!result.compatible) {
        skippedCount += 1;
        continue;
      }
      const { error: uErr } = await sb
        .from('meal_items')
        .update({
          sugar_source: updatedFood.sugar_source,
          ...result.macros,
        })
        .eq('id', String(r.id));
      if (uErr) throw uErr;
      updatedCount += 1;
    }
  }

  if (doRecipeItems) {
    const { data: linkedRecipeItems, error: rErr } = await sb
      .from('recipe_items')
      .select('id, quantity, unit')
      .eq('food_id', id);
    if (rErr) throw rErr;

    for (const row of linkedRecipeItems ?? []) {
      const r = row as Record<string, unknown>;
      const result = computeFoodCascadeMacros(
        updatedFood,
        Number(r.quantity) || 0,
        String(r.unit ?? ''),
      );
      if (!result.compatible) {
        skippedCount += 1;
        continue;
      }
      const { error: uErr } = await sb
        .from('recipe_items')
        .update({
          sugar_source: updatedFood.sugar_source,
          ...result.macros,
        })
        .eq('id', String(r.id));
      if (uErr) throw uErr;
      updatedCount += 1;
    }
  }

  return { food: updatedFood, updatedCount, skippedCount };
}

export async function deleteFood(id: string): Promise<void> {
  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    db.foods = db.foods.filter((f) => f.id !== id);
    // Keep historical meal_items & recipe_items frozen (just null out food_id)
    db.meal_items = db.meal_items.map((it) =>
      it.food_id === id ? { ...it, food_id: null } : it,
    );
    db.recipe_items = db.recipe_items.map((it) =>
      it.food_id === id ? { ...it, food_id: null } : it,
    );
    writeLocalDb(db);
    return;
  }
  const { error } = await sb.from('foods').delete().eq('id', id);
  if (error) throw error;
}

// =============================================================================
// Shared Recipes
// =============================================================================

export async function getRecipes(): Promise<RecipeWithItems[]> {
  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    return [...db.recipes]
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
      .map((recipe) => ({
        ...recipe,
        items: db.recipe_items.filter((it) => it.recipe_id === recipe.id),
      }));
  }
  const { data, error } = await sb
    .from('recipes')
    .select('*, recipe_items(*)')
    .order('updated_at', { ascending: false });
  if (error) throw error;
  return (data ?? []).map((row) => normalizeRecipe(row as Record<string, unknown>));
}

export async function createRecipe(
  recipe: RecipeInput,
  items: RecipeItemInput[],
): Promise<RecipeWithItems> {
  const sb = getSupabaseClient();
  const now = new Date().toISOString();
  if (!sb) {
    const db = readLocalDb();
    const newRecipe: Recipe = {
      id: generateClientId(),
      name: recipe.name.trim(),
      categories: recipe.categories,
      servings: recipe.servings > 0 ? recipe.servings : 1,
      total_weight_g:
        recipe.total_weight_g && recipe.total_weight_g > 0 ? recipe.total_weight_g : null,
      is_liquid: recipe.is_liquid,
      note: recipe.note?.trim() || null,
      created_at: now,
      updated_at: now,
    };
    const newItems: RecipeItem[] = items.map((it) => ({
      id: generateClientId(),
      recipe_id: newRecipe.id,
      food_id: it.food_id,
      source_type: it.source_type,
      name: it.name.trim(),
      food_type: it.food_type,
      quantity: it.quantity,
      unit: it.unit,
      is_exact: it.is_exact,
      sugar_source: normalizeSugarSource(it.sugar_source),
      ...extractMacros(it),
    }));
    db.recipes.push(newRecipe);
    db.recipe_items.push(...newItems);
    writeLocalDb(db);
    return { ...newRecipe, items: newItems };
  }

  const { data: created, error: rErr } = await sb
    .from('recipes')
    .insert({
      name: recipe.name.trim(),
      categories: recipe.categories,
      servings: recipe.servings > 0 ? recipe.servings : 1,
      total_weight_g:
        recipe.total_weight_g && recipe.total_weight_g > 0 ? recipe.total_weight_g : null,
      is_liquid: recipe.is_liquid,
      note: recipe.note?.trim() || null,
      updated_at: now,
    })
    .select('*')
    .single();
  if (rErr) throw rErr;

  const recipeId = String((created as Record<string, unknown>).id);
  let insertedItems: RecipeItem[] = [];
  if (items.length > 0) {
    const { data: itemRows, error: iErr } = await sb
      .from('recipe_items')
      .insert(
        items.map((it) => ({
          recipe_id: recipeId,
          food_id: it.food_id,
          source_type: it.source_type,
          name: it.name.trim(),
          food_type: it.food_type,
          quantity: it.quantity,
          unit: it.unit,
          is_exact: it.is_exact,
          sugar_source: normalizeSugarSource(it.sugar_source),
          ...extractMacros(it),
        })),
      )
      .select('*');
    if (iErr) throw iErr;
    insertedItems = (itemRows ?? []).map((row) =>
      normalizeRecipeItem(row as Record<string, unknown>),
    );
  }

  return {
    ...normalizeRecipe({ ...(created as Record<string, unknown>), recipe_items: [] }),
    items: insertedItems,
  };
}

export async function updateRecipe(
  recipeId: string,
  recipe: RecipeInput,
  items: RecipeItemInput[],
): Promise<RecipeWithItems> {
  const sb = getSupabaseClient();
  const now = new Date().toISOString();
  if (!sb) {
    const db = readLocalDb();
    const idx = db.recipes.findIndex((r) => r.id === recipeId);
    if (idx === -1) throw new Error('Recette introuvable.');
    db.recipes[idx] = {
      ...db.recipes[idx],
      name: recipe.name.trim(),
      categories: recipe.categories,
      servings: recipe.servings > 0 ? recipe.servings : 1,
      total_weight_g:
        recipe.total_weight_g && recipe.total_weight_g > 0 ? recipe.total_weight_g : null,
      is_liquid: recipe.is_liquid,
      note: recipe.note?.trim() || null,
      updated_at: now,
    };
    db.recipe_items = db.recipe_items.filter((it) => it.recipe_id !== recipeId);
    const newItems: RecipeItem[] = items.map((it) => ({
      id: generateClientId(),
      recipe_id: recipeId,
      food_id: it.food_id,
      source_type: it.source_type,
      name: it.name.trim(),
      food_type: it.food_type,
      quantity: it.quantity,
      unit: it.unit,
      is_exact: it.is_exact,
      sugar_source: normalizeSugarSource(it.sugar_source),
      ...extractMacros(it),
    }));
    db.recipe_items.push(...newItems);
    writeLocalDb(db);
    return { ...db.recipes[idx], items: newItems };
  }

  const { data: updated, error: rErr } = await sb
    .from('recipes')
    .update({
      name: recipe.name.trim(),
      categories: recipe.categories,
      servings: recipe.servings > 0 ? recipe.servings : 1,
      total_weight_g:
        recipe.total_weight_g && recipe.total_weight_g > 0 ? recipe.total_weight_g : null,
      is_liquid: recipe.is_liquid,
      note: recipe.note?.trim() || null,
      updated_at: now,
    })
    .eq('id', recipeId)
    .select('*')
    .single();
  if (rErr) throw rErr;

  const { error: dErr } = await sb.from('recipe_items').delete().eq('recipe_id', recipeId);
  if (dErr) throw dErr;

  let insertedItems: RecipeItem[] = [];
  if (items.length > 0) {
    const { data: itemRows, error: iErr } = await sb
      .from('recipe_items')
      .insert(
        items.map((it) => ({
          recipe_id: recipeId,
          food_id: it.food_id,
          source_type: it.source_type,
          name: it.name.trim(),
          food_type: it.food_type,
          quantity: it.quantity,
          unit: it.unit,
          is_exact: it.is_exact,
          sugar_source: normalizeSugarSource(it.sugar_source),
          ...extractMacros(it),
        })),
      )
      .select('*');
    if (iErr) throw iErr;
    insertedItems = (itemRows ?? []).map((row) =>
      normalizeRecipeItem(row as Record<string, unknown>),
    );
  }

  return {
    ...normalizeRecipe({ ...(updated as Record<string, unknown>), recipe_items: [] }),
    items: insertedItems,
  };
}

export async function duplicateRecipe(source: RecipeWithItems): Promise<RecipeWithItems> {
  return createRecipe(
    {
      name: `${source.name} (copie)`,
      categories: [...source.categories],
      servings: source.servings,
      total_weight_g: source.total_weight_g,
      is_liquid: source.is_liquid,
      note: source.note,
    },
    source.items.map((it) => ({
      food_id: it.food_id,
      source_type: it.source_type,
      name: it.name,
      food_type: it.food_type,
      quantity: it.quantity,
      unit: it.unit,
      is_exact: it.is_exact,
      sugar_source: normalizeSugarSource(it.sugar_source),
      ...extractMacros(it),
    })),
  );
}

export async function deleteRecipe(recipeId: string): Promise<void> {
  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    db.recipes = db.recipes.filter((r) => r.id !== recipeId);
    db.recipe_items = db.recipe_items.filter((it) => it.recipe_id !== recipeId);
    // Keep historical meal_items frozen (just null out recipe_id)
    db.meal_items = db.meal_items.map((it) =>
      it.recipe_id === recipeId ? { ...it, recipe_id: null } : it,
    );
    writeLocalDb(db);
    return;
  }
  const { error } = await sb.from('recipes').delete().eq('id', recipeId);
  if (error) throw error;
}

// =============================================================================
// Profile Meals
// =============================================================================

export async function getMeals(profileId: string): Promise<MealWithItems[]> {
  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    return db.meals
      .filter((m) => m.profile_id === profileId)
      .sort((a, b) => b.consumed_at.localeCompare(a.consumed_at))
      .map((meal) => ({
        ...meal,
        items: db.meal_items.filter((it) => it.meal_id === meal.id),
      }));
  }
  const { data, error } = await sb
    .from('meals')
    .select('*, meal_items(*)')
    .eq('profile_id', profileId)
    .order('consumed_at', { ascending: false });
  if (error) throw error;
  return (data ?? []).map((row) => normalizeMeal(row as Record<string, unknown>));
}

export async function getMealsForDate(
  profileId: string,
  localDate: string,
): Promise<MealWithItems[]> {
  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    return db.meals
      .filter((m) => m.profile_id === profileId && m.local_date === localDate)
      .sort((a, b) => a.consumed_at.localeCompare(b.consumed_at))
      .map((meal) => ({
        ...meal,
        items: db.meal_items.filter((it) => it.meal_id === meal.id),
      }));
  }
  const { data, error } = await sb
    .from('meals')
    .select('*, meal_items(*)')
    .eq('profile_id', profileId)
    .eq('local_date', localDate)
    .order('consumed_at', { ascending: true });
  if (error) throw error;
  return (data ?? []).map((row) => normalizeMeal(row as Record<string, unknown>));
}

/**
 * Returns non-empty meals (at least 1 meal_item) for a profile on a given local_date,
 * ordered chronologically by consumed_at ASC.
 */
export async function getMealsByDate(
  profileId: string,
  localDate: string,
): Promise<MealWithItems[]> {
  const meals = await getMealsForDate(profileId, localDate);
  return meals.filter((meal) => meal.items.length > 0);
}

export async function createMeal(
  profileId: string,
  meal: MealInput,
  items: MealItemInput[],
): Promise<MealWithItems> {
  const sb = getSupabaseClient();
  const now = new Date().toISOString();
  if (!sb) {
    const db = readLocalDb();
    const newMeal: Meal = {
      id: generateClientId(),
      profile_id: profileId,
      title: meal.title?.trim() || null,
      consumed_at: meal.consumed_at,
      local_date: meal.local_date,
      is_exact: meal.is_exact,
      note: meal.note?.trim() || null,
      created_at: now,
    };
    const newItems: MealItem[] = items.map((it) => ({
      id: generateClientId(),
      meal_id: newMeal.id,
      food_id: it.food_id,
      recipe_id: it.recipe_id,
      name: it.name.trim(),
      food_type: it.food_type,
      quantity: it.quantity,
      unit: it.unit,
      is_exact: it.is_exact,
      sugar_source: normalizeSugarSource(it.sugar_source),
      ...extractMacros(it),
    }));
    db.meals.push(newMeal);
    db.meal_items.push(...newItems);
    writeLocalDb(db);
    return { ...newMeal, items: newItems };
  }

  const { data: created, error: mErr } = await sb
    .from('meals')
    .insert({
      profile_id: profileId,
      title: meal.title?.trim() || null,
      consumed_at: meal.consumed_at,
      local_date: meal.local_date,
      is_exact: meal.is_exact,
      note: meal.note?.trim() || null,
    })
    .select('*')
    .single();
  if (mErr) throw mErr;

  const mealId = String((created as Record<string, unknown>).id);
  let insertedItems: MealItem[] = [];
  if (items.length > 0) {
    const { data: itemRows, error: iErr } = await sb
      .from('meal_items')
      .insert(
        items.map((it) => ({
          meal_id: mealId,
          food_id: it.food_id,
          recipe_id: it.recipe_id,
          name: it.name.trim(),
          food_type: it.food_type,
          quantity: it.quantity,
          unit: it.unit,
          is_exact: it.is_exact,
          sugar_source: normalizeSugarSource(it.sugar_source),
          ...extractMacros(it),
        })),
      )
      .select('*');
    if (iErr) throw iErr;
    insertedItems = (itemRows ?? []).map((row) =>
      normalizeMealItem(row as Record<string, unknown>),
    );
  }

  return {
    ...normalizeMeal({ ...(created as Record<string, unknown>), meal_items: [] }),
    items: insertedItems,
  };
}

export async function updateMeal(
  mealId: string,
  meal: MealInput,
  items: MealItemInput[],
): Promise<MealWithItems> {
  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    const idx = db.meals.findIndex((m) => m.id === mealId);
    if (idx === -1) throw new Error('Repas introuvable.');
    db.meals[idx] = {
      ...db.meals[idx],
      title: meal.title?.trim() || null,
      consumed_at: meal.consumed_at,
      local_date: meal.local_date,
      is_exact: meal.is_exact,
      note: meal.note?.trim() || null,
    };
    db.meal_items = db.meal_items.filter((it) => it.meal_id !== mealId);
    const newItems: MealItem[] = items.map((it) => ({
      id: generateClientId(),
      meal_id: mealId,
      food_id: it.food_id,
      recipe_id: it.recipe_id,
      name: it.name.trim(),
      food_type: it.food_type,
      quantity: it.quantity,
      unit: it.unit,
      is_exact: it.is_exact,
      sugar_source: normalizeSugarSource(it.sugar_source),
      ...extractMacros(it),
    }));
    db.meal_items.push(...newItems);
    writeLocalDb(db);
    return { ...db.meals[idx], items: newItems };
  }

  const { data: updated, error: mErr } = await sb
    .from('meals')
    .update({
      title: meal.title?.trim() || null,
      consumed_at: meal.consumed_at,
      local_date: meal.local_date,
      is_exact: meal.is_exact,
      note: meal.note?.trim() || null,
    })
    .eq('id', mealId)
    .select('*')
    .single();
  if (mErr) throw mErr;

  const { error: dErr } = await sb.from('meal_items').delete().eq('meal_id', mealId);
  if (dErr) throw dErr;

  let insertedItems: MealItem[] = [];
  if (items.length > 0) {
    const { data: itemRows, error: iErr } = await sb
      .from('meal_items')
      .insert(
        items.map((it) => ({
          meal_id: mealId,
          food_id: it.food_id,
          recipe_id: it.recipe_id,
          name: it.name.trim(),
          food_type: it.food_type,
          quantity: it.quantity,
          unit: it.unit,
          is_exact: it.is_exact,
          sugar_source: normalizeSugarSource(it.sugar_source),
          ...extractMacros(it),
        })),
      )
      .select('*');
    if (iErr) throw iErr;
    insertedItems = (itemRows ?? []).map((row) =>
      normalizeMealItem(row as Record<string, unknown>),
    );
  }

  return {
    ...normalizeMeal({ ...(updated as Record<string, unknown>), meal_items: [] }),
    items: insertedItems,
  };
}

export async function deleteMeal(mealId: string): Promise<void> {
  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    db.meals = db.meals.filter((m) => m.id !== mealId);
    db.meal_items = db.meal_items.filter((it) => it.meal_id !== mealId);
    writeLocalDb(db);
    return;
  }
  const { error } = await sb.from('meals').delete().eq('id', mealId);
  if (error) throw error;
}

export async function copyMeal(
  profileId: string,
  sourceMeal: MealWithItems,
  localDate: string,
  consumedAt: string,
): Promise<MealWithItems> {
  return createMeal(
    profileId,
    {
      title: sourceMeal.title,
      consumed_at: consumedAt,
      local_date: localDate,
      is_exact: sourceMeal.is_exact,
      note: sourceMeal.note,
    },
    sourceMeal.items.map((it) => ({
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
}

// =============================================================================
// RPC 2: Search Past Meal Items (capped at 50 by default)
// =============================================================================

export async function searchPastMealItems(
  profileId: string,
  query = '',
  limit = 50,
): Promise<PastMealItemRow[]> {
  const safeLimit = Math.min(Math.max(limit, 1), 100);
  const trimmedQuery = query.trim();
  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    const mealsById = new Map<string, Meal>();
    for (const m of db.meals) {
      if (m.profile_id === profileId) {
        mealsById.set(m.id, m);
      }
    }
    const rows: PastMealItemRow[] = [];
    for (const it of db.meal_items) {
      const meal = mealsById.get(it.meal_id);
      if (!meal) continue;
      if (trimmedQuery && !matchesAllTokens(it.name, trimmedQuery)) continue;
      rows.push({
        id: it.id,
        meal_id: it.meal_id,
        meal_title: meal.title,
        local_date: meal.local_date,
        consumed_at: meal.consumed_at,
        food_id: it.food_id,
        recipe_id: it.recipe_id,
        name: it.name,
        food_type: it.food_type,
        quantity: it.quantity,
        unit: it.unit,
        is_exact: it.is_exact,
        sugar_source: normalizeSugarSource(it.sugar_source),
        ...extractMacros(it),
      });
    }
    rows.sort((a, b) => b.consumed_at.localeCompare(a.consumed_at));
    // Deduplicate by (LOWER(TRIM(name)), unit, ROUND(calories, 1), ROUND(protein, 1))
    // keeping the most recent entry (already sorted DESC by consumed_at).
    const seen = new Set<string>();
    const deduped: PastMealItemRow[] = [];
    for (const row of rows) {
      const key = `${row.name.trim().toLowerCase()}|${row.unit}|${roundMacro(row.calories, 1)}|${roundMacro(row.protein, 1)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      deduped.push(row);
      if (deduped.length >= safeLimit) break;
    }
    return deduped;
  }

  // Fetch up to 100 rows without SQL ILIKE when searching so accent-, ligature-,
  // separator-, word-order-, and plural-insensitive matching runs client-side.
  const { data, error } = await sb.rpc('search_past_meal_items', {
    p_profile_id: profileId,
    p_query: '',
    p_limit: trimmedQuery ? 100 : safeLimit,
  });
  if (error) throw error;
  const mapped = (data ?? []).map((row: Record<string, unknown>) => {
    const unitRaw = String(row.unit ?? 'g');
    const unit: ItemUnit =
      unitRaw === 'ml' || unitRaw === 'unité' || unitRaw === 'portion' ? unitRaw : 'g';
    return {
      id: String(row.id),
      meal_id: String(row.meal_id),
      meal_title: row.meal_title ? String(row.meal_title) : null,
      local_date: String(row.local_date),
      consumed_at: String(row.consumed_at),
      food_id: row.food_id ? String(row.food_id) : null,
      recipe_id: row.recipe_id ? String(row.recipe_id) : null,
      name: String(row.name ?? ''),
      food_type: (row.food_type === 'drink' ? 'drink' : 'solid') as FoodType,
      quantity: Number(row.quantity) || 0,
      unit,
      is_exact: row.is_exact !== false,
      sugar_source: normalizeSugarSource(row.sugar_source),
      ...extractMacros(row as Partial<Macros>),
    };
  });
  if (!trimmedQuery) return mapped;
  return mapped
    .filter((row: PastMealItemRow) => matchesAllTokens(row.name, trimmedQuery))
    .slice(0, safeLimit);
}

// =============================================================================
// Quest Data (RPC 1 + day settings + weight logs)
// =============================================================================

export async function getDailyCalories(
  profileId: string,
  startDate: string,
  endDate: string,
): Promise<DailyCalorieRow[]> {
  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    const map = new Map<
      string,
      { calories: number; mealIds: Set<string>; hasEstimation: boolean }
    >();
    const mealsById = new Map<string, Meal>();
    for (const m of db.meals) {
      if (
        m.profile_id === profileId &&
        m.local_date >= startDate &&
        m.local_date <= endDate
      ) {
        mealsById.set(m.id, m);
      }
    }
    // Only meals with at least 1 meal_item are counted (matches SQL INNER JOIN + HAVING)
    for (const it of db.meal_items) {
      const meal = mealsById.get(it.meal_id);
      if (!meal) continue;
      const entry = map.get(meal.local_date) ?? {
        calories: 0,
        mealIds: new Set<string>(),
        hasEstimation: false,
      };
      entry.calories += Number(it.calories) || 0;
      entry.mealIds.add(meal.id);
      if (!meal.is_exact || !it.is_exact) {
        entry.hasEstimation = true;
      }
      map.set(meal.local_date, entry);
    }
    return [...map.entries()]
      .filter(([, v]) => v.mealIds.size > 0)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([local_date, v]) => ({
        local_date,
        total_calories: v.calories,
        meal_count: v.mealIds.size,
        has_estimation: v.hasEstimation,
      }));
  }

  const { data, error } = await sb.rpc('get_daily_calories', {
    p_profile_id: profileId,
    p_start_date: startDate,
    p_end_date: endDate,
  });
  if (error) throw error;
  return (data ?? []).map((row: Record<string, unknown>) => ({
    local_date: String(row.local_date),
    total_calories: Number(row.total_calories) || 0,
    meal_count: Number(row.meal_count) || 0,
    has_estimation: Boolean(row.has_estimation),
  }));
}

// =============================================================================
// Trends Data (RPC 3: get_daily_macros with full localStorage parity)
// =============================================================================

export async function getDailyMacros(
  profileId: string,
  startDate: string,
  endDate: string,
): Promise<DailyMacroRow[]> {
  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    const map = new Map<
      string,
      {
        mealIds: Set<string>;
        hasEstimation: boolean;
        addedSugars: number;
        macros: Macros;
      }
    >();
    const mealsById = new Map<string, Meal>();
    for (const m of db.meals) {
      if (
        m.profile_id === profileId &&
        m.local_date >= startDate &&
        m.local_date <= endDate
      ) {
        mealsById.set(m.id, m);
      }
    }
    // Exclude empty meals without any meal_items (matches SQL INNER JOIN + HAVING)
    for (const it of db.meal_items) {
      const meal = mealsById.get(it.meal_id);
      if (!meal) continue;
      const entry = map.get(meal.local_date) ?? {
        mealIds: new Set<string>(),
        hasEstimation: false,
        addedSugars: 0,
        macros: {
          protein: 0,
          calories: 0,
          carbs: 0,
          sugars: 0,
          fat: 0,
          saturated_fat: 0,
          fiber: 0,
          salt: 0,
        },
      };
      entry.mealIds.add(meal.id);
      if (!meal.is_exact || !it.is_exact) {
        entry.hasEstimation = true;
      }
      const itemSugars = Number(it.sugars) || 0;
      const itemSource = normalizeSugarSource(it.sugar_source);
      entry.macros.calories += Number(it.calories) || 0;
      entry.macros.protein += Number(it.protein) || 0;
      entry.macros.carbs += Number(it.carbs) || 0;
      entry.macros.sugars += itemSugars;
      entry.addedSugars += computeAddedSugars(itemSugars, itemSource);
      entry.macros.fat += Number(it.fat) || 0;
      entry.macros.saturated_fat += Number(it.saturated_fat) || 0;
      entry.macros.fiber += Number(it.fiber) || 0;
      entry.macros.salt += Number(it.salt) || 0;
      map.set(meal.local_date, entry);
    }
    return [...map.entries()]
      .filter(([, v]) => v.mealIds.size > 0)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([local_date, v]) => ({
        local_date,
        meal_count: v.mealIds.size,
        has_estimation: v.hasEstimation,
        calories: roundMacro(v.macros.calories, 0),
        protein: roundMacro(v.macros.protein, 1),
        carbs: roundMacro(v.macros.carbs, 1),
        sugars: roundMacro(v.macros.sugars, 1),
        added_sugars: roundMacro(v.addedSugars, 1),
        fat: roundMacro(v.macros.fat, 1),
        saturated_fat: roundMacro(v.macros.saturated_fat, 1),
        fiber: roundMacro(v.macros.fiber, 1),
        salt: roundSalt(v.macros.salt),
      }));
  }

  const { data, error } = await sb.rpc('get_daily_macros', {
    p_profile_id: profileId,
    p_start_date: startDate,
    p_end_date: endDate,
  });
  if (error) throw error;
  return (data ?? []).map((row: Record<string, unknown>) => ({
    local_date: String(row.local_date),
    meal_count: Number(row.meal_count) || 0,
    has_estimation: Boolean(row.has_estimation),
    calories: roundMacro(Number(row.calories) || 0, 0),
    protein: roundMacro(Number(row.protein) || 0, 1),
    carbs: roundMacro(Number(row.carbs) || 0, 1),
    sugars: roundMacro(Number(row.sugars) || 0, 1),
    added_sugars: roundMacro(
      row.added_sugars !== undefined && row.added_sugars !== null
        ? Number(row.added_sugars) || 0
        : Number(row.sugars) || 0,
      1,
    ),
    fat: roundMacro(Number(row.fat) || 0, 1),
    saturated_fat: roundMacro(Number(row.saturated_fat) || 0, 1),
    fiber: roundMacro(Number(row.fiber) || 0, 1),
    salt: roundSalt(Number(row.salt) || 0),
  }));
}

export async function getQuestDaySettings(
  profileId: string,
): Promise<QuestDaySetting[]> {
  const sb = getSupabaseClient();
  if (!sb) {
    return readLocalDb().quest_day_settings.filter((s) => s.profile_id === profileId);
  }
  const { data, error } = await sb
    .from('quest_day_settings')
    .select('*')
    .eq('profile_id', profileId);
  if (error) throw error;
  return (data ?? []).map((row) => ({
    profile_id: String((row as Record<string, unknown>).profile_id),
    local_date: String((row as Record<string, unknown>).local_date),
    is_ignored: Boolean((row as Record<string, unknown>).is_ignored),
    reason: (row as Record<string, unknown>).reason
      ? String((row as Record<string, unknown>).reason)
      : null,
  }));
}

export async function setQuestDayIgnored(
  profileId: string,
  localDate: string,
  isIgnored: boolean,
  reason: string | null = null,
): Promise<QuestDaySetting> {
  const sb = getSupabaseClient();
  const payload: QuestDaySetting = {
    profile_id: profileId,
    local_date: localDate,
    is_ignored: isIgnored,
    reason: reason?.trim() || null,
  };
  if (!sb) {
    const db = readLocalDb();
    const idx = db.quest_day_settings.findIndex(
      (s) => s.profile_id === profileId && s.local_date === localDate,
    );
    if (idx === -1) {
      db.quest_day_settings.push(payload);
    } else {
      db.quest_day_settings[idx] = payload;
    }
    writeLocalDb(db);
    return payload;
  }

  const { data, error } = await sb
    .from('quest_day_settings')
    .upsert(payload, { onConflict: 'profile_id,local_date' })
    .select('*')
    .single();
  if (error) throw error;
  const row = data as Record<string, unknown>;
  return {
    profile_id: String(row.profile_id),
    local_date: String(row.local_date),
    is_ignored: Boolean(row.is_ignored),
    reason: row.reason ? String(row.reason) : null,
  };
}

export async function getWeightLogs(profileId: string): Promise<WeightLog[]> {
  const sb = getSupabaseClient();
  if (!sb) {
    return readLocalDb()
      .weight_logs.filter((w) => w.profile_id === profileId)
      .sort((a, b) => b.recorded_at.localeCompare(a.recorded_at));
  }
  const { data, error } = await sb
    .from('weight_logs')
    .select('*')
    .eq('profile_id', profileId)
    .order('recorded_at', { ascending: false });
  if (error) throw error;
  return (data ?? []).map((row) => {
    const r = row as Record<string, unknown>;
    return {
      id: String(r.id),
      profile_id: String(r.profile_id),
      weight_kg: Number(r.weight_kg),
      local_date: String(r.local_date),
      recorded_at: String(r.recorded_at),
    };
  });
}

export async function addWeightLog(
  profileId: string,
  weightKg: number,
  localDate?: string,
): Promise<{ log: WeightLog; profile: Profile }> {
  const date = localDate ?? getTodayLocalDate();
  const recordedAt = new Date().toISOString();
  const sb = getSupabaseClient();

  if (!sb) {
    const db = readLocalDb();
    const log: WeightLog = {
      id: generateClientId(),
      profile_id: profileId,
      weight_kg: weightKg,
      local_date: date,
      recorded_at: recordedAt,
    };
    db.weight_logs.push(log);
    const pIdx = db.profiles.findIndex((p) => p.id === profileId);
    if (pIdx === -1) throw new Error('Profil introuvable.');
    db.profiles[pIdx] = { ...db.profiles[pIdx], current_weight_kg: weightKg };
    writeLocalDb(db);
    return { log, profile: db.profiles[pIdx] };
  }

  const { data: insertedLog, error: logErr } = await sb
    .from('weight_logs')
    .insert({
      profile_id: profileId,
      weight_kg: weightKg,
      local_date: date,
      recorded_at: recordedAt,
    })
    .select('*')
    .single();
  if (logErr) throw logErr;

  const updatedProfile = await updateProfile(profileId, { current_weight_kg: weightKg });
  const r = insertedLog as Record<string, unknown>;
  return {
    log: {
      id: String(r.id),
      profile_id: String(r.profile_id),
      weight_kg: Number(r.weight_kg),
      local_date: String(r.local_date),
      recorded_at: String(r.recorded_at),
    },
    profile: updatedProfile,
  };
}

// =============================================================================
// Full JSON Backup Export / Import (Supabase + localStorage)
// =============================================================================

export async function exportAllData(): Promise<BackupPayload> {
  const sb = getSupabaseClient();
  const exported_at = new Date().toISOString();
  if (!sb) {
    const db = readLocalDb();
    return {
      version: 1,
      exported_at,
      profiles: db.profiles,
      foods: db.foods,
      recipes: db.recipes,
      recipe_items: db.recipe_items,
      meals: db.meals,
      meal_items: db.meal_items,
      weight_logs: db.weight_logs,
      quest_day_settings: db.quest_day_settings,
    };
  }

  const [
    profilesRows,
    foodsRows,
    recipesRows,
    recipeItemsRows,
    mealsRows,
    mealItemsRows,
    weightLogsRows,
    daySettingsRows,
  ] = await Promise.all([
    fetchAllRows<Record<string, unknown>>('profiles', ['id'], { client: sb }),
    fetchAllRows<Record<string, unknown>>('foods', ['id'], { client: sb }),
    fetchAllRows<Record<string, unknown>>('recipes', ['id'], { client: sb }),
    fetchAllRows<Record<string, unknown>>('recipe_items', ['id'], { client: sb }),
    fetchAllRows<Record<string, unknown>>('meals', ['id'], { client: sb }),
    fetchAllRows<Record<string, unknown>>('meal_items', ['id'], { client: sb }),
    fetchAllRows<Record<string, unknown>>('weight_logs', ['id'], { client: sb }),
    fetchAllRows<Record<string, unknown>>(
      'quest_day_settings',
      ['profile_id', 'local_date'],
      { client: sb },
    ),
  ]);

  return {
    version: 1,
    exported_at,
    profiles: profilesRows.map((r) => normalizeProfile(r)),
    foods: foodsRows.map((r) => normalizeFood(r)),
    recipes: recipesRows.map((r) => {
      const rec = normalizeRecipe({
        ...r,
        recipe_items: [],
      });
      const { items: _items, ...rest } = rec;
      void _items;
      return rest;
    }),
    recipe_items: recipeItemsRows.map((r) => normalizeRecipeItem(r)),
    meals: mealsRows.map((r) => {
      const m = normalizeMeal({
        ...r,
        meal_items: [],
      });
      const { items: _items, ...rest } = m;
      void _items;
      return rest;
    }),
    meal_items: mealItemsRows.map((r) => normalizeMealItem(r)),
    weight_logs: weightLogsRows.map((row) => ({
      id: String(row.id),
      profile_id: String(row.profile_id),
      weight_kg: Number(row.weight_kg),
      local_date: String(row.local_date),
      recorded_at: String(row.recorded_at),
    })),
    quest_day_settings: daySettingsRows.map((row) => ({
      profile_id: String(row.profile_id),
      local_date: String(row.local_date),
      is_ignored: Boolean(row.is_ignored),
      reason: row.reason ? String(row.reason) : null,
    })),
  };
}

export function validateBackupPayload(raw: unknown): BackupPayload {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Fichier JSON invalide.');
  }
  const obj = raw as Record<string, unknown>;
  const requiredArrays = [
    'profiles',
    'foods',
    'recipes',
    'recipe_items',
    'meals',
    'meal_items',
    'weight_logs',
    'quest_day_settings',
  ] as const;

  for (const key of requiredArrays) {
    if (!Array.isArray(obj[key])) {
      throw new Error(`Section manquante ou invalide : "${key}".`);
    }
  }
  if ((obj.profiles as unknown[]).length === 0) {
    throw new Error('La sauvegarde doit contenir au moins un profil.');
  }

  return {
    version: 1,
    exported_at:
      typeof obj.exported_at === 'string'
        ? obj.exported_at
        : new Date().toISOString(),
    profiles: (obj.profiles as Record<string, unknown>[]).map((p) =>
      normalizeProfile(p),
    ),
    foods: (obj.foods as Record<string, unknown>[]).map((f) => normalizeFood(f)),
    recipes: obj.recipes as Recipe[],
    recipe_items: (obj.recipe_items as Record<string, unknown>[]).map((it) =>
      normalizeRecipeItem(it),
    ),
    meals: obj.meals as Meal[],
    meal_items: (obj.meal_items as Record<string, unknown>[]).map((it) =>
      normalizeMealItem(it),
    ),
    weight_logs: obj.weight_logs as WeightLog[],
    quest_day_settings: obj.quest_day_settings as QuestDaySetting[],
  };
}

export async function importAllData(rawPayload: BackupPayload): Promise<void> {
  const payload = validateBackupPayload(rawPayload);
  const sb = getSupabaseClient();
  if (!sb) {
    writeLocalDb({
      profiles: payload.profiles,
      foods: payload.foods,
      recipes: payload.recipes,
      recipe_items: payload.recipe_items,
      meals: payload.meals,
      meal_items: payload.meal_items,
      weight_logs: payload.weight_logs,
      quest_day_settings: payload.quest_day_settings,
    });
    return;
  }

  // Delete child -> parent
  const nilUuid = '00000000-0000-0000-0000-000000000000';
  const deletions = [
    sb.from('meal_items').delete().neq('id', nilUuid),
    sb.from('meals').delete().neq('id', nilUuid),
    sb.from('recipe_items').delete().neq('id', nilUuid),
    sb.from('recipes').delete().neq('id', nilUuid),
    sb.from('weight_logs').delete().neq('id', nilUuid),
    sb.from('quest_day_settings').delete().neq('profile_id', nilUuid),
    sb.from('foods').delete().neq('id', nilUuid),
    sb.from('profiles').delete().neq('id', nilUuid),
  ];
  for (const req of deletions) {
    const { error } = await req;
    if (error) throw error;
  }

  // Insert parent -> child in bounded chunks
  const insertions: Array<{ table: string; rows: object[] }> = [
    { table: 'profiles', rows: payload.profiles },
    { table: 'foods', rows: payload.foods },
    { table: 'recipes', rows: payload.recipes },
    { table: 'recipe_items', rows: payload.recipe_items },
    { table: 'meals', rows: payload.meals },
    { table: 'meal_items', rows: payload.meal_items },
    { table: 'weight_logs', rows: payload.weight_logs },
    { table: 'quest_day_settings', rows: payload.quest_day_settings },
  ];
  for (const step of insertions) {
    if (step.rows.length === 0) continue;
    await insertInChunks(step.table, step.rows, undefined, { client: sb });
  }
}
