export interface Macros {
  protein: number;
  calories: number;
  carbs: number;
  sugars: number;
  fat: number;
  saturated_fat: number;
  fiber: number;
  salt: number;
}

export type MacroKey = keyof Macros;

export type SugarSource = 'natural' | 'mixed' | 'added';

export type TrendSeriesKey = MacroKey | 'added_sugars';

export interface MacroTargetOverride {
  isAuto: boolean;
  min: number | null; // null = pas de limite basse
  max: number | null; // null = pas de limite haute
}

export type MacroTargetsConfig = Partial<Record<MacroKey, MacroTargetOverride>>;

export type FoodType = 'solid' | 'drink';
export type RefBasis = 'per_100' | 'per_unit';
export type ItemUnit = 'g' | 'ml' | 'unité' | 'portion';
export type FoodCategory =
  | 'Protéiné'
  | 'Plaisir Solide'
  | 'Plaisir Boisson'
  | 'Repas';
export type RecipeSourceType = 'catalog' | 'history' | 'manual';

export interface Profile {
  id: string;
  name: string;
  sex: 'male' | 'female' | null;
  height_cm: number | null;
  birth_date: string | null;
  current_weight_kg: number | null;
  activity_factor: number;
  start_weight_kg: number | null;
  target_weight_kg: number | null;
  start_date: string;
  macro_targets?: MacroTargetsConfig;
  created_at: string;
}

export interface Food extends Macros {
  id: string;
  name: string;
  food_type: FoodType;
  categories: string[];
  ref_basis: RefBasis;
  sugar_source: SugarSource;
  default_quantity: number | null;
  default_label: string | null;
  created_at: string;
}

export interface Recipe {
  id: string;
  name: string;
  categories: string[];
  servings: number;
  total_weight_g: number | null;
  is_liquid: boolean;
  note: string | null;
  created_at: string;
  updated_at: string;
}

export interface RecipeItem extends Macros {
  id: string;
  recipe_id: string;
  food_id: string | null;
  source_type: RecipeSourceType;
  name: string;
  food_type: FoodType;
  quantity: number;
  unit: string;
  is_exact: boolean;
  sugar_source: SugarSource;
}

export interface RecipeWithItems extends Recipe {
  items: RecipeItem[];
}

export interface Meal {
  id: string;
  profile_id: string;
  title: string | null;
  consumed_at: string;
  local_date: string;
  is_exact: boolean;
  note: string | null;
  created_at: string;
}

export interface MealItem extends Macros {
  id: string;
  meal_id: string;
  food_id: string | null;
  recipe_id: string | null;
  name: string;
  food_type: FoodType;
  quantity: number;
  unit: ItemUnit;
  is_exact: boolean;
  sugar_source: SugarSource;
}

export interface MealWithItems extends Meal {
  items: MealItem[];
}

export interface WeightLog {
  id: string;
  profile_id: string;
  weight_kg: number;
  local_date: string;
  recorded_at: string;
}

export interface QuestDaySetting {
  profile_id: string;
  local_date: string;
  is_ignored: boolean;
  reason: string | null;
}

export interface DailyCalorieRow {
  local_date: string;
  total_calories: number;
  meal_count: number;
  has_estimation?: boolean;
}

export interface DailyMacroRow extends Macros {
  local_date: string;
  meal_count: number;
  has_estimation: boolean;
  added_sugars: number;
}

export interface PastMealItemRow extends Macros {
  id: string;
  meal_id: string;
  meal_title: string | null;
  local_date: string;
  consumed_at: string;
  food_id: string | null;
  recipe_id: string | null;
  name: string;
  food_type: FoodType;
  quantity: number;
  unit: ItemUnit;
  is_exact: boolean;
  sugar_source: SugarSource;
}

/**
 * Draft item inside meal composer / edit meal modal.
 * Keeps baseQuantity & baseMacros so clearing quantity to 0 and typing a new value
 * never loses the original macro ratio.
 */
export interface DraftMealItem extends Macros {
  clientId: string;
  food_id: string | null;
  recipe_id: string | null;
  name: string;
  food_type: FoodType;
  quantity: number;
  unit: ItemUnit;
  is_exact: boolean;
  sugar_source: SugarSource;
  baseQuantity: number;
  baseMacros: Macros;
}

/**
 * Draft ingredient inside recipe creator/editor.
 */
export interface DraftRecipeItem extends Macros {
  clientId: string;
  food_id: string | null;
  source_type: RecipeSourceType;
  name: string;
  food_type: FoodType;
  quantity: number;
  unit: string;
  is_exact: boolean;
  sugar_source: SugarSource;
  baseQuantity: number;
  baseMacros: Macros;
}

export type ActiveModule = 'nutrition' | 'quest' | 'trends';
export type NutritionTab = 'composer' | 'summary' | 'foods' | 'recipes' | 'history';
export type QuestTab = 'quest' | 'milestones' | 'history' | 'settings';
export type TrendsTab = 'deficit' | 'macros';
export type TrendsScale = 'S' | 'M' | '6M' | 'A';
export type DeficitDisplayMode = 'total' | 'avg';
export type FoodSortOption =
  | 'az'
  | 'recent'
  | 'kcal_asc'
  | 'kcal_desc'
  | 'protein_desc';

export type QuestDayStatus = 'counted' | 'empty' | 'ignored';

export interface QuestDayEntry {
  local_date: string;
  meal_count: number;
  ingested_calories: number;
  baseline_calories: number;
  weight_used_kg: number | null;
  has_estimation: boolean;
  status: QuestDayStatus;
  is_ignored: boolean;
  reason: string | null;
  deficit_kcal: number;
  cumulative_deficit_kcal: number;
  weight_kg: number | null;
}

export interface QuestMilestone {
  index: number; // 1-based: Palier #1, Palier #2, ...
  label: string; // "Palier #1"
  target_weight_kg: number;
  start_kcal: number;
  end_kcal: number;
  validated_kcal: number;
  remaining_kcal: number;
  progress_percent: number;
  status: 'reached' | 'current' | 'upcoming';
}

export interface QuestState {
  isConfigured: boolean;
  missingFields: string[];
  ageYears: number | null;
  bmr: number | null;
  dailyBaseline: number | null;
  activityFactor: number;
  startDate: string;
  startWeightKg: number | null;
  targetWeightKg: number | null;
  currentWeightKg: number | null;
  initialDeltaKg: number;
  initialDeltaKcal: number;
  cumulativeDeficitKcal: number;
  cumulativeFatGrams: number;
  cumulativeFatKg: number;
  remainingKcal: number;
  progressPercent: number;
  estimatedWeightKg: number | null;
  averageDailyDeficit: number;
  level: number;
  countedDays: number;
  emptyDays: number;
  ignoredDays: number;
  totalDays: number;
  todayLiveDeficitKcal: number;
  todayEntry: QuestDayEntry;
  days: QuestDayEntry[];
  milestones: QuestMilestone[];
  currentMilestone: QuestMilestone | null;
}

export interface NormalizedManualDraft {
  name: string;
  food_type: FoodType;
  quantity: number;
  unit: 'g' | 'ml' | 'unité';
  ref_basis: RefBasis;
  is_exact: boolean;
  sugar_source: SugarSource;
  macros: Macros;
}

export interface FoodUpdateOptions {
  profileId?: string;
  updateProfileMealItems?: boolean;
  updateRecipeItems?: boolean;
}

export interface FoodCascadeResult {
  food: Food;
  updatedCount: number;
  skippedCount: number;
}

export interface BackupPayload {
  version: 1;
  exported_at: string;
  profiles: Profile[];
  foods: Food[];
  recipes: Recipe[];
  recipe_items: RecipeItem[];
  meals: Meal[];
  meal_items: MealItem[];
  weight_logs: WeightLog[];
  quest_day_settings: QuestDaySetting[];
}
