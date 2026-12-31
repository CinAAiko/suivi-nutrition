import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  Food,
  Meal,
  MealItem,
  Profile,
  QuestDaySetting,
  Recipe,
  RecipeItem,
  WeightLog,
} from '@/types';
import { STORAGE_KEYS } from './constants';
import {
  exportAllData,
  storageMode as nutritionStorageMode,
  validateBackupPayload,
} from './dataStore';
import { getTodayLocalDate } from './dates';
import {
  exportDvdDataWithWarnings,
  formatSupabaseError,
  isMissingTableError,
  validateDvdBackupPayload,
} from './dvd/dataStore';
import {
  DVD_STORAGE_KEYS,
  type DvdBoxset,
  type DvdItem,
  type DvdLocation,
  type DvdMember,
  type DvdPermList,
  type DvdPermListItem,
  type DvdRandomPoolEntry,
  type DvdRoom,
  type DvdSeason,
  type DvdTempList,
  type DvdTempListItem,
  type DvdTempListMember,
  type DvdWatch,
  type DvdWishlistItem,
} from './dvd/types';
import { getSupabaseClient, isSupabaseConfigured } from './supabase';
import {
  BACKUP_CHUNK_SIZE,
  BACKUP_PAGE_SIZE,
  chunkArray,
  fetchAllRows,
  insertInChunks,
  upsertInChunks,
  type TransferClientLike,
} from './supabaseTransfer';

export {
  BACKUP_CHUNK_SIZE,
  BACKUP_PAGE_SIZE,
  chunkArray,
  fetchAllRows,
  insertInChunks,
  upsertInChunks,
};

export const PORTAL_LAST_BACKUP_STORAGE_KEY = 'portal_last_backup_at';
export const BACKUP_STALE_DAYS = 7;
const NIL_UUID = '00000000-0000-0000-0000-000000000000';
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// =============================================================================
// Types & Table Metadata
// =============================================================================

export interface NutritionBackupTables {
  profiles: Profile[];
  foods: Food[];
  recipes: Recipe[];
  recipe_items: RecipeItem[];
  meals: Meal[];
  meal_items: MealItem[];
  weight_logs: WeightLog[];
  quest_day_settings: QuestDaySetting[];
}

export interface DvdBackupTables {
  dvd_members: DvdMember[];
  dvd_rooms: DvdRoom[];
  dvd_locations: DvdLocation[];
  dvd_boxsets: DvdBoxset[];
  dvd_items: DvdItem[];
  dvd_seasons: DvdSeason[];
  dvd_watches: DvdWatch[];
  dvd_random_pool: DvdRandomPoolEntry[];
  dvd_temp_lists: DvdTempList[];
  dvd_temp_list_members: DvdTempListMember[];
  dvd_temp_list_items: DvdTempListItem[];
  dvd_perm_lists: DvdPermList[];
  dvd_perm_list_items: DvdPermListItem[];
  dvd_wishlist: DvdWishlistItem[];
}

export type NutritionTableKey = keyof NutritionBackupTables;
export type DvdTableKey = keyof DvdBackupTables;

export type NutritionTableCounts = Record<NutritionTableKey, number>;
export type DvdTableCounts = Record<DvdTableKey, number>;

export interface TableDescriptor<K extends string> {
  key: K;
  label: string;
  orderColumns: readonly string[];
  onConflict: string;
  deleteColumn: string;
  optional?: boolean;
}

/** Parent -> child insertion/upsert order for Nutrition (8 tables). */
export const NUTRITION_TABLE_DESCRIPTORS: readonly TableDescriptor<NutritionTableKey>[] = [
  {
    key: 'profiles',
    label: 'Profils',
    orderColumns: ['id'],
    onConflict: 'id',
    deleteColumn: 'id',
  },
  {
    key: 'foods',
    label: 'Aliments catalogue',
    orderColumns: ['id'],
    onConflict: 'id',
    deleteColumn: 'id',
  },
  {
    key: 'recipes',
    label: 'Recettes',
    orderColumns: ['id'],
    onConflict: 'id',
    deleteColumn: 'id',
  },
  {
    key: 'recipe_items',
    label: 'Ingrédients recettes',
    orderColumns: ['id'],
    onConflict: 'id',
    deleteColumn: 'id',
  },
  {
    key: 'meals',
    label: 'Repas',
    orderColumns: ['id'],
    onConflict: 'id',
    deleteColumn: 'id',
  },
  {
    key: 'meal_items',
    label: 'Aliments des repas',
    orderColumns: ['id'],
    onConflict: 'id',
    deleteColumn: 'id',
  },
  {
    key: 'weight_logs',
    label: 'Pesées',
    orderColumns: ['id'],
    onConflict: 'id',
    deleteColumn: 'id',
  },
  {
    key: 'quest_day_settings',
    label: 'Jours ignorés Quête',
    orderColumns: ['profile_id', 'local_date'],
    onConflict: 'profile_id,local_date',
    deleteColumn: 'profile_id',
  },
] as const;

/** Parent -> child insertion/upsert order for DVDthèque (14 tables). */
export const DVD_TABLE_DESCRIPTORS: readonly TableDescriptor<DvdTableKey>[] = [
  {
    key: 'dvd_members',
    label: 'Membres famille',
    orderColumns: ['id'],
    onConflict: 'id',
    deleteColumn: 'id',
  },
  {
    key: 'dvd_rooms',
    label: 'Pièces',
    orderColumns: ['id'],
    onConflict: 'id',
    deleteColumn: 'id',
    optional: true,
  },
  {
    key: 'dvd_locations',
    label: 'Étagères',
    orderColumns: ['id'],
    onConflict: 'id',
    deleteColumn: 'id',
  },
  {
    key: 'dvd_boxsets',
    label: 'Coffrets',
    orderColumns: ['id'],
    onConflict: 'id',
    deleteColumn: 'id',
    optional: true,
  },
  {
    key: 'dvd_items',
    label: 'Films & séries',
    orderColumns: ['id'],
    onConflict: 'id',
    deleteColumn: 'id',
  },
  {
    key: 'dvd_seasons',
    label: 'Saisons',
    orderColumns: ['id'],
    onConflict: 'item_id,season_number',
    deleteColumn: 'id',
  },
  {
    key: 'dvd_watches',
    label: 'Visionnages',
    orderColumns: ['id'],
    onConflict: 'id',
    deleteColumn: 'id',
  },
  {
    key: 'dvd_random_pool',
    label: 'Sélection tirage famille',
    orderColumns: ['id'],
    onConflict: 'item_id,member_id',
    deleteColumn: 'id',
    optional: true,
  },
  {
    key: 'dvd_temp_lists',
    label: 'Listes temporaires',
    orderColumns: ['id'],
    onConflict: 'id',
    deleteColumn: 'id',
    optional: true,
  },
  {
    key: 'dvd_temp_list_members',
    label: 'Membres listes temp.',
    orderColumns: ['list_id', 'member_id'],
    onConflict: 'list_id,member_id',
    deleteColumn: 'list_id',
    optional: true,
  },
  {
    key: 'dvd_temp_list_items',
    label: 'Titres listes temp.',
    orderColumns: ['id'],
    onConflict: 'list_id,item_id,added_by_member_id',
    deleteColumn: 'id',
    optional: true,
  },
  {
    key: 'dvd_perm_lists',
    label: 'Listes permanentes',
    orderColumns: ['id'],
    onConflict: 'id',
    deleteColumn: 'id',
    optional: true,
  },
  {
    key: 'dvd_perm_list_items',
    label: 'Titres listes perm.',
    orderColumns: ['id'],
    onConflict: 'list_id,item_id',
    deleteColumn: 'id',
    optional: true,
  },
  {
    key: 'dvd_wishlist',
    label: 'Wishlist famille',
    orderColumns: ['id'],
    onConflict: 'id',
    deleteColumn: 'id',
    optional: true,
  },
] as const;

export const NUTRITION_TABLE_KEYS: readonly NutritionTableKey[] =
  NUTRITION_TABLE_DESCRIPTORS.map((d) => d.key);

export const DVD_TABLE_KEYS: readonly DvdTableKey[] =
  DVD_TABLE_DESCRIPTORS.map((d) => d.key);

export interface PortalBackupEnvelope {
  backup_version: 1;
  app: 'portail-famille';
  exported_at: string;
  storage_mode: 'supabase' | 'local';
  meta: {
    counts: {
      nutrition?: NutritionTableCounts;
      dvd?: DvdTableCounts;
    };
  };
  nutrition?: NutritionBackupTables;
  dvd?: DvdBackupTables;
}

export interface BackupSectionSelection {
  nutrition: boolean;
  dvd: boolean;
}

export type RestoreMode = 'merge' | 'replace';

export type BackupDetectedFormat =
  | 'portal_unified'
  | 'portal_nutrition'
  | 'portal_dvd'
  | 'legacy_nutrition'
  | 'legacy_dvd';

export interface ParsedBackupFile {
  format: BackupDetectedFormat;
  formatLabel: string;
  exportedAt: string | null;
  storageMode: 'supabase' | 'local' | null;
  hasNutrition: boolean;
  hasDvd: boolean;
  nutrition: NutritionBackupTables | null;
  dvd: DvdBackupTables | null;
  actualCounts: {
    nutrition?: NutritionTableCounts;
    dvd?: DvdTableCounts;
  };
  metaCounts: {
    nutrition?: Partial<NutritionTableCounts>;
    dvd?: Partial<DvdTableCounts>;
  } | null;
  countMismatches: string[];
}

export interface PortalTableCountsResult {
  nutrition: NutritionTableCounts;
  dvd: DvdTableCounts;
  missingTables: string[];
  warnings: string[];
  storageMode: 'supabase' | 'local';
}

export interface ExportPortalBackupResult {
  payload: PortalBackupEnvelope;
  filename: string;
  warnings: string[];
}

export interface RestoreProgressEvent {
  step: string;
  completedSteps: number;
  totalSteps: number;
}

export interface RestoreSummaryResult {
  mode: RestoreMode;
  restoredNutrition: NutritionTableCounts | null;
  restoredDvd: DvdTableCounts | null;
  warnings: string[];
}

export interface BackupFreshness {
  status: 'fresh' | 'stale' | 'never';
  label: string;
  ageDays: number | null;
}

// =============================================================================
// Storage & Freshness Helpers
// =============================================================================

function hasBrowserStorage(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.localStorage?.getItem === 'function' &&
    typeof window.localStorage?.setItem === 'function'
  );
}

export const backupStorageMode: 'supabase' | 'local' = isSupabaseConfigured
  ? 'supabase'
  : 'local';

export function getLastBackupAt(): string | null {
  if (!hasBrowserStorage()) return null;
  const raw = window.localStorage.getItem(PORTAL_LAST_BACKUP_STORAGE_KEY);
  if (!raw || Number.isNaN(new Date(raw).getTime())) return null;
  return raw;
}

export function setLastBackupAt(iso: string = new Date().toISOString()): string {
  if (hasBrowserStorage()) {
    window.localStorage.setItem(PORTAL_LAST_BACKUP_STORAGE_KEY, iso);
  }
  return iso;
}

export function getBackupFreshness(
  iso: string | null,
  now: Date = new Date(),
): BackupFreshness {
  if (!iso) {
    return {
      status: 'never',
      label: 'Jamais sauvegardé',
      ageDays: null,
    };
  }
  const timestamp = new Date(iso);
  if (Number.isNaN(timestamp.getTime())) {
    return {
      status: 'never',
      label: 'Jamais sauvegardé',
      ageDays: null,
    };
  }
  const diffMs = Math.max(0, now.getTime() - timestamp.getTime());
  const ageDays = Math.floor(diffMs / 86_400_000);
  const formatted = new Intl.DateTimeFormat('fr-FR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(timestamp);

  if (ageDays < BACKUP_STALE_DAYS) {
    return {
      status: 'fresh',
      label: `Dernière sauvegarde : ${formatted}`,
      ageDays,
    };
  }
  return {
    status: 'stale',
    label: `Dernière sauvegarde : ${formatted} (${ageDays} j)`,
    ageDays,
  };
}

export function getBackupFilename(
  selection: BackupSectionSelection,
  localDate: string = getTodayLocalDate(),
): string {
  if (selection.nutrition && selection.dvd) {
    return `portail-famille-backup-${localDate}.json`;
  }
  if (selection.nutrition) {
    return `nutrition-backup-${localDate}.json`;
  }
  if (selection.dvd) {
    return `dvd-backup-${localDate}.json`;
  }
  throw new Error('Sélectionnez au moins une application à exporter.');
}

// =============================================================================
// Counting Helpers
// =============================================================================

export function computeNutritionCounts(
  tables: NutritionBackupTables,
): NutritionTableCounts {
  return {
    profiles: tables.profiles.length,
    foods: tables.foods.length,
    recipes: tables.recipes.length,
    recipe_items: tables.recipe_items.length,
    meals: tables.meals.length,
    meal_items: tables.meal_items.length,
    weight_logs: tables.weight_logs.length,
    quest_day_settings: tables.quest_day_settings.length,
  };
}

export function computeDvdCounts(tables: DvdBackupTables): DvdTableCounts {
  return {
    dvd_members: tables.dvd_members.length,
    dvd_rooms: tables.dvd_rooms.length,
    dvd_locations: tables.dvd_locations.length,
    dvd_boxsets: tables.dvd_boxsets.length,
    dvd_items: tables.dvd_items.length,
    dvd_seasons: tables.dvd_seasons.length,
    dvd_watches: tables.dvd_watches.length,
    dvd_random_pool: tables.dvd_random_pool.length,
    dvd_temp_lists: tables.dvd_temp_lists.length,
    dvd_temp_list_members: tables.dvd_temp_list_members.length,
    dvd_temp_list_items: tables.dvd_temp_list_items.length,
    dvd_perm_lists: tables.dvd_perm_lists.length,
    dvd_perm_list_items: tables.dvd_perm_list_items.length,
    dvd_wishlist: tables.dvd_wishlist.length,
  };
}

export async function getPortalTableCounts(
  clientOverride?: SupabaseClient | TransferClientLike,
): Promise<PortalTableCountsResult> {
  const sb =
    (clientOverride as unknown as TransferClientLike | undefined) ??
    (getSupabaseClient() as unknown as TransferClientLike | null);

  if (!sb) {
    const [nutritionRaw, dvdRes] = await Promise.all([
      exportAllData(),
      exportDvdDataWithWarnings(),
    ]);
    const nutritionTables: NutritionBackupTables = {
      profiles: nutritionRaw.profiles,
      foods: nutritionRaw.foods,
      recipes: nutritionRaw.recipes,
      recipe_items: nutritionRaw.recipe_items,
      meals: nutritionRaw.meals,
      meal_items: nutritionRaw.meal_items,
      weight_logs: nutritionRaw.weight_logs,
      quest_day_settings: nutritionRaw.quest_day_settings,
    };
    const dvdTables: DvdBackupTables = {
      dvd_members: dvdRes.payload.dvd_members,
      dvd_rooms: dvdRes.payload.dvd_rooms,
      dvd_locations: dvdRes.payload.dvd_locations,
      dvd_boxsets: dvdRes.payload.dvd_boxsets,
      dvd_items: dvdRes.payload.dvd_items,
      dvd_seasons: dvdRes.payload.dvd_seasons,
      dvd_watches: dvdRes.payload.dvd_watches,
      dvd_random_pool: dvdRes.payload.dvd_random_pool,
      dvd_temp_lists: dvdRes.payload.dvd_temp_lists,
      dvd_temp_list_members: dvdRes.payload.dvd_temp_list_members,
      dvd_temp_list_items: dvdRes.payload.dvd_temp_list_items,
      dvd_perm_lists: dvdRes.payload.dvd_perm_lists,
      dvd_perm_list_items: dvdRes.payload.dvd_perm_list_items,
      dvd_wishlist: dvdRes.payload.dvd_wishlist,
    };
    return {
      nutrition: computeNutritionCounts(nutritionTables),
      dvd: computeDvdCounts(dvdTables),
      missingTables: [],
      warnings: dvdRes.warnings,
      storageMode: 'local',
    };
  }

  const missingTables: string[] = [];
  const warnings: string[] = [];

  const countTable = async (table: string, optional = false): Promise<number> => {
    const { count, error } = await sb
      .from(table)
      .select('*', { count: 'exact', head: true });
    if (error) {
      if (optional && isMissingTableError(error, table)) {
        missingTables.push(table);
        warnings.push(
          `Table optionnelle "${table}" absente sur Supabase (compteur affiché à 0).`,
        );
        return 0;
      }
      throw formatSupabaseError(table, error);
    }
    return typeof count === 'number' && Number.isFinite(count) ? count : 0;
  };

  const nutritionEntries = await Promise.all(
    NUTRITION_TABLE_DESCRIPTORS.map(
      async (desc) => [desc.key, await countTable(desc.key, desc.optional)] as const,
    ),
  );
  const dvdEntries = await Promise.all(
    DVD_TABLE_DESCRIPTORS.map(
      async (desc) => [desc.key, await countTable(desc.key, desc.optional)] as const,
    ),
  );

  return {
    nutrition: Object.fromEntries(nutritionEntries) as NutritionTableCounts,
    dvd: Object.fromEntries(dvdEntries) as DvdTableCounts,
    missingTables,
    warnings,
    storageMode: 'supabase',
  };
}

// =============================================================================
// Export
// =============================================================================

export async function exportPortalBackup(
  selection: BackupSectionSelection,
): Promise<ExportPortalBackupResult> {
  if (!selection.nutrition && !selection.dvd) {
    throw new Error('Sélectionnez au moins une application à exporter.');
  }

  const exported_at = new Date().toISOString();
  const warnings: string[] = [];
  const counts: PortalBackupEnvelope['meta']['counts'] = {};
  const payload: PortalBackupEnvelope = {
    backup_version: 1,
    app: 'portail-famille',
    exported_at,
    storage_mode: nutritionStorageMode,
    meta: { counts },
  };

  const [nutritionResult, dvdResult] = await Promise.all([
    selection.nutrition ? exportAllData() : Promise.resolve(null),
    selection.dvd ? exportDvdDataWithWarnings() : Promise.resolve(null),
  ]);

  if (nutritionResult) {
    const nutritionTables: NutritionBackupTables = {
      profiles: nutritionResult.profiles,
      foods: nutritionResult.foods,
      recipes: nutritionResult.recipes,
      recipe_items: nutritionResult.recipe_items,
      meals: nutritionResult.meals,
      meal_items: nutritionResult.meal_items,
      weight_logs: nutritionResult.weight_logs,
      quest_day_settings: nutritionResult.quest_day_settings,
    };
    payload.nutrition = nutritionTables;
    counts.nutrition = computeNutritionCounts(nutritionTables);
  }

  if (dvdResult) {
    warnings.push(...dvdResult.warnings);
    const dvdTables: DvdBackupTables = {
      dvd_members: dvdResult.payload.dvd_members,
      dvd_rooms: dvdResult.payload.dvd_rooms,
      dvd_locations: dvdResult.payload.dvd_locations,
      dvd_boxsets: dvdResult.payload.dvd_boxsets,
      dvd_items: dvdResult.payload.dvd_items,
      dvd_seasons: dvdResult.payload.dvd_seasons,
      dvd_watches: dvdResult.payload.dvd_watches,
      dvd_random_pool: dvdResult.payload.dvd_random_pool,
      dvd_temp_lists: dvdResult.payload.dvd_temp_lists,
      dvd_temp_list_members: dvdResult.payload.dvd_temp_list_members,
      dvd_temp_list_items: dvdResult.payload.dvd_temp_list_items,
      dvd_perm_lists: dvdResult.payload.dvd_perm_lists,
      dvd_perm_list_items: dvdResult.payload.dvd_perm_list_items,
      dvd_wishlist: dvdResult.payload.dvd_wishlist,
    };
    payload.dvd = dvdTables;
    counts.dvd = computeDvdCounts(dvdTables);
  }

  return {
    payload,
    filename: getBackupFilename(selection),
    warnings,
  };
}

// =============================================================================
// Strict In-Memory Validation & Parsing
// =============================================================================

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function assertNonEmptyString(
  row: Record<string, unknown>,
  field: string,
  table: string,
  index: number,
): string {
  const val = row[field];
  if (typeof val !== 'string' || val.trim().length === 0) {
    throw new Error(
      `Donnée invalide dans "${table}" (ligne ${index + 1}) : champ "${field}" manquant ou invalide.`,
    );
  }
  return val;
}

function assertOptionalString(
  row: Record<string, unknown>,
  field: string,
  table: string,
  index: number,
): string | null {
  const val = row[field];
  if (val === null || val === undefined || val === '') return null;
  if (typeof val !== 'string') {
    throw new Error(
      `Donnée invalide dans "${table}" (ligne ${index + 1}) : champ "${field}" doit être une chaîne ou null.`,
    );
  }
  return val;
}

function assertFiniteNumber(
  value: unknown,
  field: string,
  table: string,
  index: number,
  options?: { min?: number; positive?: boolean },
): number {
  const num = Number(value);
  if (!Number.isFinite(num)) {
    throw new Error(
      `Donnée invalide dans "${table}" (ligne ${index + 1}) : champ "${field}" doit être un nombre valide.`,
    );
  }
  if (options?.positive && num <= 0) {
    throw new Error(
      `Donnée invalide dans "${table}" (ligne ${index + 1}) : champ "${field}" doit être strictement positif.`,
    );
  }
  if (options?.min !== undefined && num < options.min) {
    throw new Error(
      `Donnée invalide dans "${table}" (ligne ${index + 1}) : champ "${field}" doit être >= ${options.min}.`,
    );
  }
  return num;
}

function assertRowObjects(
  rows: unknown,
  table: string,
): Record<string, unknown>[] {
  if (!Array.isArray(rows)) {
    throw new Error(`Section manquante ou invalide : "${table}".`);
  }
  return rows.map((row, idx) => {
    if (!isPlainObject(row)) {
      throw new Error(
        `Donnée invalide dans "${table}" (ligne ${idx + 1}) : un objet JSON était attendu.`,
      );
    }
    return row;
  });
}

function assertFk(
  targetSet: ReadonlySet<string>,
  value: string | null,
  table: string,
  field: string,
  targetTable: string,
  index: number,
  required: boolean,
): void {
  if (value === null) {
    if (required) {
      throw new Error(
        `Clé étrangère manquante dans "${table}" (ligne ${index + 1}) : "${field}" requis.`,
      );
    }
    return;
  }
  if (!targetSet.has(value)) {
    throw new Error(
      `Référence introuvable dans "${table}" (ligne ${index + 1}) : "${field}" (${value}) absent de "${targetTable}".`,
    );
  }
}

const MACRO_KEYS = [
  'protein',
  'calories',
  'carbs',
  'sugars',
  'fat',
  'saturated_fat',
  'fiber',
  'salt',
] as const;

export function validateAndNormalizeNutritionSection(
  raw: unknown,
): NutritionBackupTables {
  if (!isPlainObject(raw)) {
    throw new Error('Section "nutrition" invalide : un objet JSON était attendu.');
  }

  // Structural & per-row checks before normalization
  const profilesRaw = assertRowObjects(raw.profiles, 'profiles');
  if (profilesRaw.length === 0) {
    throw new Error('La section Nutrition doit contenir au moins un profil.');
  }
  const foodsRaw = assertRowObjects(raw.foods, 'foods');
  const recipesRaw = assertRowObjects(raw.recipes, 'recipes');
  const recipeItemsRaw = assertRowObjects(raw.recipe_items, 'recipe_items');
  const mealsRaw = assertRowObjects(raw.meals, 'meals');
  const mealItemsRaw = assertRowObjects(raw.meal_items, 'meal_items');
  const weightLogsRaw = assertRowObjects(raw.weight_logs, 'weight_logs');
  const daySettingsRaw = assertRowObjects(raw.quest_day_settings, 'quest_day_settings');

  const profileIds = new Set<string>();
  profilesRaw.forEach((row, i) => {
    const id = assertNonEmptyString(row, 'id', 'profiles', i);
    assertNonEmptyString(row, 'name', 'profiles', i);
    profileIds.add(id);
  });

  const foodIds = new Set<string>();
  foodsRaw.forEach((row, i) => {
    const id = assertNonEmptyString(row, 'id', 'foods', i);
    assertNonEmptyString(row, 'name', 'foods', i);
    for (const mk of MACRO_KEYS) {
      if (row[mk] !== undefined && row[mk] !== null) {
        assertFiniteNumber(row[mk], mk, 'foods', i, { min: 0 });
      }
    }
    foodIds.add(id);
  });

  const recipeIds = new Set<string>();
  recipesRaw.forEach((row, i) => {
    const id = assertNonEmptyString(row, 'id', 'recipes', i);
    assertNonEmptyString(row, 'name', 'recipes', i);
    if (row.servings !== undefined && row.servings !== null) {
      assertFiniteNumber(row.servings, 'servings', 'recipes', i, { positive: true });
    }
    recipeIds.add(id);
  });

  recipeItemsRaw.forEach((row, i) => {
    assertNonEmptyString(row, 'id', 'recipe_items', i);
    const recipeId = assertNonEmptyString(row, 'recipe_id', 'recipe_items', i);
    assertFk(recipeIds, recipeId, 'recipe_items', 'recipe_id', 'recipes', i, true);
    const foodId = assertOptionalString(row, 'food_id', 'recipe_items', i);
    assertFk(foodIds, foodId, 'recipe_items', 'food_id', 'foods', i, false);
    for (const mk of MACRO_KEYS) {
      if (row[mk] !== undefined && row[mk] !== null) {
        assertFiniteNumber(row[mk], mk, 'recipe_items', i, { min: 0 });
      }
    }
  });

  const mealIds = new Set<string>();
  mealsRaw.forEach((row, i) => {
    const id = assertNonEmptyString(row, 'id', 'meals', i);
    const profileId = assertNonEmptyString(row, 'profile_id', 'meals', i);
    assertFk(profileIds, profileId, 'meals', 'profile_id', 'profiles', i, true);
    const localDate = assertNonEmptyString(row, 'local_date', 'meals', i);
    if (!DATE_RE.test(localDate)) {
      throw new Error(
        `Donnée invalide dans "meals" (ligne ${i + 1}) : "local_date" (${localDate}) doit être au format YYYY-MM-DD.`,
      );
    }
    mealIds.add(id);
  });

  mealItemsRaw.forEach((row, i) => {
    assertNonEmptyString(row, 'id', 'meal_items', i);
    const mealId = assertNonEmptyString(row, 'meal_id', 'meal_items', i);
    assertFk(mealIds, mealId, 'meal_items', 'meal_id', 'meals', i, true);
    const foodId = assertOptionalString(row, 'food_id', 'meal_items', i);
    assertFk(foodIds, foodId, 'meal_items', 'food_id', 'foods', i, false);
    const recipeId = assertOptionalString(row, 'recipe_id', 'meal_items', i);
    assertFk(recipeIds, recipeId, 'meal_items', 'recipe_id', 'recipes', i, false);
    for (const mk of MACRO_KEYS) {
      if (row[mk] !== undefined && row[mk] !== null) {
        assertFiniteNumber(row[mk], mk, 'meal_items', i, { min: 0 });
      }
    }
  });

  weightLogsRaw.forEach((row, i) => {
    assertNonEmptyString(row, 'id', 'weight_logs', i);
    const profileId = assertNonEmptyString(row, 'profile_id', 'weight_logs', i);
    assertFk(profileIds, profileId, 'weight_logs', 'profile_id', 'profiles', i, true);
    assertFiniteNumber(row.weight_kg, 'weight_kg', 'weight_logs', i, { positive: true });
    const localDate = assertNonEmptyString(row, 'local_date', 'weight_logs', i);
    if (!DATE_RE.test(localDate)) {
      throw new Error(
        `Donnée invalide dans "weight_logs" (ligne ${i + 1}) : "local_date" (${localDate}) doit être au format YYYY-MM-DD.`,
      );
    }
  });

  daySettingsRaw.forEach((row, i) => {
    const profileId = assertNonEmptyString(row, 'profile_id', 'quest_day_settings', i);
    assertFk(
      profileIds,
      profileId,
      'quest_day_settings',
      'profile_id',
      'profiles',
      i,
      true,
    );
    const localDate = assertNonEmptyString(row, 'local_date', 'quest_day_settings', i);
    if (!DATE_RE.test(localDate)) {
      throw new Error(
        `Donnée invalide dans "quest_day_settings" (ligne ${i + 1}) : "local_date" (${localDate}) doit être au format YYYY-MM-DD.`,
      );
    }
  });

  // Reuse domain normalizer for Nutrition fields, then clean row shapes strictly
  const validated = validateBackupPayload(raw);

  return {
    profiles: validated.profiles,
    foods: validated.foods,
    recipes: validated.recipes.map((r) => {
      const rec = r as unknown as Record<string, unknown>;
      return {
        id: String(rec.id),
        name: String(rec.name ?? ''),
        categories: Array.isArray(rec.categories) ? rec.categories.map(String) : [],
        servings: Number(rec.servings) > 0 ? Number(rec.servings) : 1,
        total_weight_g:
          rec.total_weight_g !== null && rec.total_weight_g !== undefined
            ? Number(rec.total_weight_g)
            : null,
        is_liquid: Boolean(rec.is_liquid),
        note: rec.note ? String(rec.note) : null,
        created_at: rec.created_at ? String(rec.created_at) : new Date().toISOString(),
        updated_at: rec.updated_at ? String(rec.updated_at) : new Date().toISOString(),
      };
    }),
    recipe_items: validated.recipe_items,
    meals: validated.meals.map((m) => {
      const rec = m as unknown as Record<string, unknown>;
      return {
        id: String(rec.id),
        profile_id: String(rec.profile_id),
        title: rec.title ? String(rec.title) : null,
        consumed_at: rec.consumed_at
          ? String(rec.consumed_at)
          : new Date().toISOString(),
        local_date: String(rec.local_date),
        is_exact: rec.is_exact !== false,
        note: rec.note ? String(rec.note) : null,
        created_at: rec.created_at ? String(rec.created_at) : new Date().toISOString(),
      };
    }),
    meal_items: validated.meal_items,
    weight_logs: validated.weight_logs.map((w) => {
      const rec = w as unknown as Record<string, unknown>;
      return {
        id: String(rec.id),
        profile_id: String(rec.profile_id),
        weight_kg: Number(rec.weight_kg),
        local_date: String(rec.local_date),
        recorded_at: rec.recorded_at
          ? String(rec.recorded_at)
          : new Date().toISOString(),
      };
    }),
    quest_day_settings: validated.quest_day_settings.map((s) => {
      const rec = s as unknown as Record<string, unknown>;
      return {
        profile_id: String(rec.profile_id),
        local_date: String(rec.local_date),
        is_ignored: Boolean(rec.is_ignored),
        reason: rec.reason ? String(rec.reason) : null,
      };
    }),
  };
}

export function validateAndNormalizeDvdSection(raw: unknown): DvdBackupTables {
  if (!isPlainObject(raw)) {
    throw new Error('Section "dvd" invalide : un objet JSON était attendu.');
  }

  const membersRaw = assertRowObjects(raw.dvd_members, 'dvd_members');
  if (membersRaw.length === 0) {
    throw new Error('La section DVDthèque doit contenir au moins un membre.');
  }
  const roomsRaw =
    raw.dvd_rooms === undefined ? [] : assertRowObjects(raw.dvd_rooms, 'dvd_rooms');
  const locationsRaw = assertRowObjects(raw.dvd_locations, 'dvd_locations');
  const boxsetsRaw =
    raw.dvd_boxsets === undefined
      ? []
      : assertRowObjects(raw.dvd_boxsets, 'dvd_boxsets');
  const itemsRaw = assertRowObjects(raw.dvd_items, 'dvd_items');
  const seasonsRaw = assertRowObjects(raw.dvd_seasons, 'dvd_seasons');
  const watchesRaw = assertRowObjects(raw.dvd_watches, 'dvd_watches');
  const poolRaw =
    raw.dvd_random_pool === undefined
      ? []
      : assertRowObjects(raw.dvd_random_pool, 'dvd_random_pool');
  const tempListsRaw =
    raw.dvd_temp_lists === undefined
      ? []
      : assertRowObjects(raw.dvd_temp_lists, 'dvd_temp_lists');
  const tempListMembersRaw =
    raw.dvd_temp_list_members === undefined
      ? []
      : assertRowObjects(raw.dvd_temp_list_members, 'dvd_temp_list_members');
  const tempListItemsRaw =
    raw.dvd_temp_list_items === undefined
      ? []
      : assertRowObjects(raw.dvd_temp_list_items, 'dvd_temp_list_items');
  const permListsRaw =
    raw.dvd_perm_lists === undefined
      ? []
      : assertRowObjects(raw.dvd_perm_lists, 'dvd_perm_lists');
  const permListItemsRaw =
    raw.dvd_perm_list_items === undefined
      ? []
      : assertRowObjects(raw.dvd_perm_list_items, 'dvd_perm_list_items');
  const wishlistRaw =
    raw.dvd_wishlist === undefined
      ? []
      : assertRowObjects(raw.dvd_wishlist, 'dvd_wishlist');

  const memberIds = new Set<string>();
  membersRaw.forEach((row, i) => {
    const id = assertNonEmptyString(row, 'id', 'dvd_members', i);
    assertNonEmptyString(row, 'name', 'dvd_members', i);
    memberIds.add(id);
  });

  const roomIds = new Set<string>();
  roomsRaw.forEach((row, i) => {
    const id = assertNonEmptyString(row, 'id', 'dvd_rooms', i);
    assertNonEmptyString(row, 'name', 'dvd_rooms', i);
    roomIds.add(id);
  });

  const locationIds = new Set<string>();
  locationsRaw.forEach((row, i) => {
    const id = assertNonEmptyString(row, 'id', 'dvd_locations', i);
    assertNonEmptyString(row, 'name', 'dvd_locations', i);
    const roomId = assertOptionalString(row, 'room_id', 'dvd_locations', i);
    assertFk(roomIds, roomId, 'dvd_locations', 'room_id', 'dvd_rooms', i, false);
    locationIds.add(id);
  });

  const boxsetIds = new Set<string>();
  boxsetsRaw.forEach((row, i) => {
    const id = assertNonEmptyString(row, 'id', 'dvd_boxsets', i);
    const locationId = assertOptionalString(row, 'location_id', 'dvd_boxsets', i);
    assertFk(
      locationIds,
      locationId,
      'dvd_boxsets',
      'location_id',
      'dvd_locations',
      i,
      false,
    );
    if (row.owner_member_ids !== undefined) {
      if (!Array.isArray(row.owner_member_ids)) {
        throw new Error(
          `Champ invalide : dvd_boxsets[${i}].owner_member_ids doit être un tableau.`,
        );
      }
      for (const entry of row.owner_member_ids) {
        if (typeof entry !== 'string' || !entry.trim()) {
          throw new Error(
            `Champ invalide : dvd_boxsets[${i}].owner_member_ids contient une valeur invalide.`,
          );
        }
        assertFk(
          memberIds,
          entry.trim(),
          'dvd_boxsets',
          'owner_member_ids',
          'dvd_members',
          i,
          true,
        );
      }
    }
    boxsetIds.add(id);
  });

  const itemIds = new Set<string>();
  itemsRaw.forEach((row, i) => {
    const id = assertNonEmptyString(row, 'id', 'dvd_items', i);
    assertNonEmptyString(row, 'title_fr', 'dvd_items', i);
    const boxsetId = assertOptionalString(row, 'boxset_id', 'dvd_items', i);
    assertFk(
      boxsetIds,
      boxsetId,
      'dvd_items',
      'boxset_id',
      'dvd_boxsets',
      i,
      false,
    );
    const locationId = assertOptionalString(row, 'location_id', 'dvd_items', i);
    assertFk(
      locationIds,
      locationId,
      'dvd_items',
      'location_id',
      'dvd_locations',
      i,
      false,
    );
    if (row.owner_member_ids !== undefined) {
      if (!Array.isArray(row.owner_member_ids)) {
        throw new Error(
          `Champ invalide : dvd_items[${i}].owner_member_ids doit être un tableau.`,
        );
      }
      for (const entry of row.owner_member_ids) {
        if (typeof entry !== 'string' || !entry.trim()) {
          throw new Error(
            `Champ invalide : dvd_items[${i}].owner_member_ids contient une valeur invalide.`,
          );
        }
        assertFk(
          memberIds,
          entry.trim(),
          'dvd_items',
          'owner_member_ids',
          'dvd_members',
          i,
          true,
        );
      }
    } else if (row.owner_member_id !== undefined) {
      const ownerMemberId = assertOptionalString(
        row,
        'owner_member_id',
        'dvd_items',
        i,
      );
      assertFk(
        memberIds,
        ownerMemberId,
        'dvd_items',
        'owner_member_id',
        'dvd_members',
        i,
        false,
      );
    }
    itemIds.add(id);
  });

  const seasonIds = new Set<string>();
  seasonsRaw.forEach((row, i) => {
    const id = assertNonEmptyString(row, 'id', 'dvd_seasons', i);
    const itemId = assertNonEmptyString(row, 'item_id', 'dvd_seasons', i);
    assertFk(itemIds, itemId, 'dvd_seasons', 'item_id', 'dvd_items', i, true);
    assertFiniteNumber(row.season_number, 'season_number', 'dvd_seasons', i, {
      positive: true,
    });
    if (
      row.ownership_type !== undefined &&
      row.ownership_type !== null &&
      row.ownership_type !== 'physical' &&
      row.ownership_type !== 'streaming_only'
    ) {
      throw new Error(
        `Champ invalide : dvd_seasons[${i}].ownership_type doit valoir "physical", "streaming_only" ou null.`,
      );
    }
    const locationId = assertOptionalString(row, 'location_id', 'dvd_seasons', i);
    assertFk(
      locationIds,
      locationId,
      'dvd_seasons',
      'location_id',
      'dvd_locations',
      i,
      false,
    );
    if (row.owner_member_ids !== undefined) {
      if (!Array.isArray(row.owner_member_ids)) {
        throw new Error(
          `Champ invalide : dvd_seasons[${i}].owner_member_ids doit être un tableau.`,
        );
      }
      for (const entry of row.owner_member_ids) {
        if (typeof entry !== 'string' || !entry.trim()) {
          throw new Error(
            `Champ invalide : dvd_seasons[${i}].owner_member_ids contient une valeur invalide.`,
          );
        }
        assertFk(
          memberIds,
          entry.trim(),
          'dvd_seasons',
          'owner_member_ids',
          'dvd_members',
          i,
          true,
        );
      }
    } else if (row.owner_member_id !== undefined) {
      const ownerMemberId = assertOptionalString(
        row,
        'owner_member_id',
        'dvd_seasons',
        i,
      );
      assertFk(
        memberIds,
        ownerMemberId,
        'dvd_seasons',
        'owner_member_id',
        'dvd_members',
        i,
        false,
      );
    }
    seasonIds.add(id);
  });

  watchesRaw.forEach((row, i) => {
    assertNonEmptyString(row, 'id', 'dvd_watches', i);
    const itemId = assertNonEmptyString(row, 'item_id', 'dvd_watches', i);
    assertFk(itemIds, itemId, 'dvd_watches', 'item_id', 'dvd_items', i, true);
    const memberId = assertNonEmptyString(row, 'member_id', 'dvd_watches', i);
    assertFk(memberIds, memberId, 'dvd_watches', 'member_id', 'dvd_members', i, true);
    const seasonId = assertOptionalString(row, 'season_id', 'dvd_watches', i);
    assertFk(seasonIds, seasonId, 'dvd_watches', 'season_id', 'dvd_seasons', i, false);
    const loggedBy = assertOptionalString(
      row,
      'logged_by_member_id',
      'dvd_watches',
      i,
    );
    assertFk(
      memberIds,
      loggedBy,
      'dvd_watches',
      'logged_by_member_id',
      'dvd_members',
      i,
      false,
    );
    if (row.rating !== undefined && row.rating !== null && row.rating !== '') {
      const rating = assertFiniteNumber(row.rating, 'rating', 'dvd_watches', i);
      if (rating < 1 || rating > 5) {
        throw new Error(
          `Donnée invalide dans "dvd_watches" (ligne ${i + 1}) : "rating" doit être compris entre 1 et 5.`,
        );
      }
    }
  });

  poolRaw.forEach((row, i) => {
    assertNonEmptyString(row, 'id', 'dvd_random_pool', i);
    const itemId = assertNonEmptyString(row, 'item_id', 'dvd_random_pool', i);
    assertFk(itemIds, itemId, 'dvd_random_pool', 'item_id', 'dvd_items', i, true);
    const memberId = assertNonEmptyString(row, 'member_id', 'dvd_random_pool', i);
    assertFk(
      memberIds,
      memberId,
      'dvd_random_pool',
      'member_id',
      'dvd_members',
      i,
      true,
    );
  });

  const tempListIds = new Set<string>();
  tempListsRaw.forEach((row, i) => {
    const id = assertNonEmptyString(row, 'id', 'dvd_temp_lists', i);
    assertNonEmptyString(row, 'name', 'dvd_temp_lists', i);
    const ownerId = assertOptionalString(row, 'owner_member_id', 'dvd_temp_lists', i);
    assertFk(
      memberIds,
      ownerId,
      'dvd_temp_lists',
      'owner_member_id',
      'dvd_members',
      i,
      false,
    );
    tempListIds.add(id);
  });

  tempListMembersRaw.forEach((row, i) => {
    const listId = assertNonEmptyString(row, 'list_id', 'dvd_temp_list_members', i);
    assertFk(
      tempListIds,
      listId,
      'dvd_temp_list_members',
      'list_id',
      'dvd_temp_lists',
      i,
      true,
    );
    const memberId = assertNonEmptyString(row, 'member_id', 'dvd_temp_list_members', i);
    assertFk(
      memberIds,
      memberId,
      'dvd_temp_list_members',
      'member_id',
      'dvd_members',
      i,
      true,
    );
  });

  tempListItemsRaw.forEach((row, i) => {
    assertNonEmptyString(row, 'id', 'dvd_temp_list_items', i);
    const listId = assertNonEmptyString(row, 'list_id', 'dvd_temp_list_items', i);
    assertFk(
      tempListIds,
      listId,
      'dvd_temp_list_items',
      'list_id',
      'dvd_temp_lists',
      i,
      true,
    );
    const itemId = assertNonEmptyString(row, 'item_id', 'dvd_temp_list_items', i);
    assertFk(itemIds, itemId, 'dvd_temp_list_items', 'item_id', 'dvd_items', i, true);
    const addedBy = assertOptionalString(
      row,
      'added_by_member_id',
      'dvd_temp_list_items',
      i,
    );
    assertFk(
      memberIds,
      addedBy,
      'dvd_temp_list_items',
      'added_by_member_id',
      'dvd_members',
      i,
      false,
    );
  });

  const permListIds = new Set<string>();
  permListsRaw.forEach((row, i) => {
    const id = assertNonEmptyString(row, 'id', 'dvd_perm_lists', i);
    assertNonEmptyString(row, 'name', 'dvd_perm_lists', i);
    const ownerId = assertOptionalString(row, 'owner_member_id', 'dvd_perm_lists', i);
    assertFk(
      memberIds,
      ownerId,
      'dvd_perm_lists',
      'owner_member_id',
      'dvd_members',
      i,
      false,
    );
    permListIds.add(id);
  });

  permListItemsRaw.forEach((row, i) => {
    assertNonEmptyString(row, 'id', 'dvd_perm_list_items', i);
    const listId = assertNonEmptyString(row, 'list_id', 'dvd_perm_list_items', i);
    assertFk(
      permListIds,
      listId,
      'dvd_perm_list_items',
      'list_id',
      'dvd_perm_lists',
      i,
      true,
    );
    const itemId = assertNonEmptyString(row, 'item_id', 'dvd_perm_list_items', i);
    assertFk(itemIds, itemId, 'dvd_perm_list_items', 'item_id', 'dvd_items', i, true);
    const addedBy = assertOptionalString(
      row,
      'added_by_member_id',
      'dvd_perm_list_items',
      i,
    );
    assertFk(
      memberIds,
      addedBy,
      'dvd_perm_list_items',
      'added_by_member_id',
      'dvd_members',
      i,
      false,
    );
  });

  wishlistRaw.forEach((row, i) => {
    assertNonEmptyString(row, 'id', 'dvd_wishlist', i);
    assertNonEmptyString(row, 'title_fr', 'dvd_wishlist', i);
    const addedBy = assertOptionalString(
      row,
      'added_by_member_id',
      'dvd_wishlist',
      i,
    );
    assertFk(
      memberIds,
      addedBy,
      'dvd_wishlist',
      'added_by_member_id',
      'dvd_members',
      i,
      false,
    );
    const purchasedBy = assertOptionalString(
      row,
      'purchased_by_member_id',
      'dvd_wishlist',
      i,
    );
    assertFk(
      memberIds,
      purchasedBy,
      'dvd_wishlist',
      'purchased_by_member_id',
      'dvd_members',
      i,
      false,
    );
  });

  const validated = validateDvdBackupPayload(raw);

  return {
    dvd_members: validated.dvd_members,
    dvd_rooms: validated.dvd_rooms,
    dvd_locations: validated.dvd_locations,
    dvd_boxsets: validated.dvd_boxsets,
    dvd_items: validated.dvd_items,
    dvd_seasons: validated.dvd_seasons,
    dvd_watches: validated.dvd_watches,
    dvd_random_pool: validated.dvd_random_pool,
    dvd_temp_lists: validated.dvd_temp_lists,
    dvd_temp_list_members: validated.dvd_temp_list_members,
    dvd_temp_list_items: validated.dvd_temp_list_items,
    dvd_perm_lists: validated.dvd_perm_lists,
    dvd_perm_list_items: validated.dvd_perm_list_items,
    dvd_wishlist: validated.dvd_wishlist,
  };
}

function extractMetaCounts(raw: unknown): ParsedBackupFile['metaCounts'] {
  if (!isPlainObject(raw)) return null;
  const counts = raw.counts;
  if (!isPlainObject(counts)) return null;

  const result: NonNullable<ParsedBackupFile['metaCounts']> = {};
  if (isPlainObject(counts.nutrition)) {
    const map: Partial<NutritionTableCounts> = {};
    for (const key of NUTRITION_TABLE_KEYS) {
      const val = counts.nutrition[key];
      if (typeof val === 'number' && Number.isFinite(val)) {
        map[key] = val;
      }
    }
    result.nutrition = map;
  }
  if (isPlainObject(counts.dvd)) {
    const map: Partial<DvdTableCounts> = {};
    for (const key of DVD_TABLE_KEYS) {
      const val = counts.dvd[key];
      if (typeof val === 'number' && Number.isFinite(val)) {
        map[key] = val;
      }
    }
    result.dvd = map;
  }
  return result.nutrition || result.dvd ? result : null;
}

function detectCountMismatches(
  actual: ParsedBackupFile['actualCounts'],
  meta: ParsedBackupFile['metaCounts'],
): string[] {
  if (!meta) return [];
  const mismatches: string[] = [];

  if (actual.nutrition && meta.nutrition) {
    for (const key of NUTRITION_TABLE_KEYS) {
      const expected = meta.nutrition[key];
      if (expected !== undefined && expected !== actual.nutrition[key]) {
        mismatches.push(
          `${key} : ${actual.nutrition[key]} ligne(s) réelle(s) vs ${expected} annoncée(s)`,
        );
      }
    }
  }

  if (actual.dvd && meta.dvd) {
    for (const key of DVD_TABLE_KEYS) {
      const expected = meta.dvd[key];
      if (expected !== undefined && expected !== actual.dvd[key]) {
        mismatches.push(
          `${key} : ${actual.dvd[key]} ligne(s) réelle(s) vs ${expected} annoncée(s)`,
        );
      }
    }
  }

  return mismatches;
}

const FORMAT_LABELS: Record<BackupDetectedFormat, string> = {
  portal_unified: 'Export unifié Portail Famille',
  portal_nutrition: 'Export séparé Nutrition',
  portal_dvd: 'Export séparé DVDthèque',
  legacy_nutrition: 'Ancien export Nutrition (Réglages Quête)',
  legacy_dvd: 'Ancien export DVDthèque (Réglages)',
};

export function parseBackupFile(input: string | unknown): ParsedBackupFile {
  let raw: unknown = input;
  if (typeof input === 'string') {
    const trimmed = input.trim();
    if (!trimmed) {
      throw new Error('Le fichier sélectionné est vide.');
    }
    try {
      raw = JSON.parse(trimmed);
    } catch {
      throw new Error('Fichier JSON illisible : syntaxe JSON invalide.');
    }
  }

  if (!isPlainObject(raw)) {
    throw new Error('Format de sauvegarde invalide : un objet JSON était attendu.');
  }

  const isPortalEnvelope =
    'backup_version' in raw ||
    raw.app === 'portail-famille' ||
    'nutrition' in raw ||
    'dvd' in raw;

  if (isPortalEnvelope) {
    if (raw.backup_version !== undefined && raw.backup_version !== 1) {
      throw new Error(
        `Version de sauvegarde non prise en charge (${String(raw.backup_version)}). Seule la version 1 est supportée.`,
      );
    }

    const hasNutrition = raw.nutrition !== undefined && raw.nutrition !== null;
    const hasDvd = raw.dvd !== undefined && raw.dvd !== null;
    if (!hasNutrition && !hasDvd) {
      throw new Error(
        'Cette sauvegarde Portail ne contient ni données Nutrition ni données DVDthèque.',
      );
    }

    const nutrition = hasNutrition
      ? validateAndNormalizeNutritionSection(raw.nutrition)
      : null;
    const dvd = hasDvd ? validateAndNormalizeDvdSection(raw.dvd) : null;

    const format: BackupDetectedFormat =
      hasNutrition && hasDvd
        ? 'portal_unified'
        : hasNutrition
          ? 'portal_nutrition'
          : 'portal_dvd';

    const actualCounts: ParsedBackupFile['actualCounts'] = {};
    if (nutrition) actualCounts.nutrition = computeNutritionCounts(nutrition);
    if (dvd) actualCounts.dvd = computeDvdCounts(dvd);

    const metaCounts = extractMetaCounts(raw.meta);

    return {
      format,
      formatLabel: FORMAT_LABELS[format],
      exportedAt: typeof raw.exported_at === 'string' ? raw.exported_at : null,
      storageMode:
        raw.storage_mode === 'supabase' || raw.storage_mode === 'local'
          ? raw.storage_mode
          : null,
      hasNutrition,
      hasDvd,
      nutrition,
      dvd,
      actualCounts,
      metaCounts,
      countMismatches: detectCountMismatches(actualCounts, metaCounts),
    };
  }

  // Legacy individual export from Nutrition -> Quête -> Réglages
  if ('profiles' in raw && ('meals' in raw || 'foods' in raw)) {
    const nutrition = validateAndNormalizeNutritionSection(raw);
    const actualCounts = { nutrition: computeNutritionCounts(nutrition) };
    return {
      format: 'legacy_nutrition',
      formatLabel: FORMAT_LABELS.legacy_nutrition,
      exportedAt: typeof raw.exported_at === 'string' ? raw.exported_at : null,
      storageMode: null,
      hasNutrition: true,
      hasDvd: false,
      nutrition,
      dvd: null,
      actualCounts,
      metaCounts: null,
      countMismatches: [],
    };
  }

  // Legacy individual export from DVDthèque -> Réglages
  if ('dvd_members' in raw && 'dvd_items' in raw) {
    const dvd = validateAndNormalizeDvdSection(raw);
    const actualCounts = { dvd: computeDvdCounts(dvd) };
    return {
      format: 'legacy_dvd',
      formatLabel: FORMAT_LABELS.legacy_dvd,
      exportedAt: typeof raw.exported_at === 'string' ? raw.exported_at : null,
      storageMode: null,
      hasNutrition: false,
      hasDvd: true,
      nutrition: null,
      dvd,
      actualCounts,
      metaCounts: null,
      countMismatches: [],
    };
  }

  throw new Error(
    'Format de fichier non reconnu. Utilisez un export JSON issu du Portail Famille, de Suivi Nutrition & Quête ou de DVDthèque Famille.',
  );
}

// =============================================================================
// LocalStorage Merge Helpers (full parity with Supabase onConflict upsert)
// =============================================================================

function mergeRowsByKey<T extends object>(
  existing: readonly T[],
  incoming: readonly T[],
  keyFn: (row: T) => string,
  secondaryUniqueFn?: (row: T) => string,
): T[] {
  const result: T[] = existing.map((row) => ({ ...row }));

  for (const row of incoming) {
    const primaryKey = keyFn(row);
    const secondaryKey = secondaryUniqueFn ? secondaryUniqueFn(row) : null;

    // Remove any existing rows matching either the primary key or the secondary unique key
    const matchIndices: number[] = [];
    for (let i = 0; i < result.length; i += 1) {
      const candidate = result[i];
      if (
        keyFn(candidate) === primaryKey ||
        (secondaryKey !== null &&
          secondaryUniqueFn &&
          secondaryUniqueFn(candidate) === secondaryKey)
      ) {
        matchIndices.push(i);
      }
    }

    if (matchIndices.length === 0) {
      result.push({ ...row });
    } else {
      const keepIdx = matchIndices[0];
      result[keepIdx] = { ...row };
      // Drop any additional duplicate match from the tail
      for (let j = matchIndices.length - 1; j >= 1; j -= 1) {
        result.splice(matchIndices[j], 1);
      }
    }
  }

  return result;
}

function readJsonLocalStorage<T>(key: string): T | null {
  if (!hasBrowserStorage()) return null;
  const raw = window.localStorage.getItem(key);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function writeJsonLocalStorage(key: string, value: unknown): void {
  if (!hasBrowserStorage()) {
    throw new Error('localStorage indisponible dans cet environnement.');
  }
  window.localStorage.setItem(key, JSON.stringify(value));
}

function mergeNutritionTables(
  existing: NutritionBackupTables,
  incoming: NutritionBackupTables,
): NutritionBackupTables {
  return {
    profiles: mergeRowsByKey(existing.profiles, incoming.profiles, (r) => r.id),
    foods: mergeRowsByKey(existing.foods, incoming.foods, (r) => r.id),
    recipes: mergeRowsByKey(existing.recipes, incoming.recipes, (r) => r.id),
    recipe_items: mergeRowsByKey(
      existing.recipe_items,
      incoming.recipe_items,
      (r) => r.id,
    ),
    meals: mergeRowsByKey(existing.meals, incoming.meals, (r) => r.id),
    meal_items: mergeRowsByKey(
      existing.meal_items,
      incoming.meal_items,
      (r) => r.id,
    ),
    weight_logs: mergeRowsByKey(
      existing.weight_logs,
      incoming.weight_logs,
      (r) => r.id,
    ),
    quest_day_settings: mergeRowsByKey(
      existing.quest_day_settings,
      incoming.quest_day_settings,
      (r) => `${r.profile_id}::${r.local_date}`,
    ),
  };
}

function mergeDvdTables(
  existing: DvdBackupTables,
  incoming: DvdBackupTables,
): DvdBackupTables {
  return {
    dvd_members: mergeRowsByKey(
      existing.dvd_members,
      incoming.dvd_members,
      (r) => r.id,
    ),
    dvd_rooms: mergeRowsByKey(
      existing.dvd_rooms,
      incoming.dvd_rooms,
      (r) => r.id,
    ),
    dvd_locations: mergeRowsByKey(
      existing.dvd_locations,
      incoming.dvd_locations,
      (r) => r.id,
    ),
    dvd_boxsets: mergeRowsByKey(
      existing.dvd_boxsets,
      incoming.dvd_boxsets,
      (r) => r.id,
    ),
    dvd_items: mergeRowsByKey(
      existing.dvd_items,
      incoming.dvd_items,
      (r) => r.id,
    ),
    dvd_seasons: mergeRowsByKey(
      existing.dvd_seasons,
      incoming.dvd_seasons,
      (r) => `${r.item_id}::${r.season_number}`,
      (r) => r.id,
    ),
    dvd_watches: mergeRowsByKey(
      existing.dvd_watches,
      incoming.dvd_watches,
      (r) => r.id,
    ),
    dvd_random_pool: mergeRowsByKey(
      existing.dvd_random_pool,
      incoming.dvd_random_pool,
      (r) => `${r.item_id}::${r.member_id}`,
      (r) => r.id,
    ),
    dvd_temp_lists: mergeRowsByKey(
      existing.dvd_temp_lists,
      incoming.dvd_temp_lists,
      (r) => r.id,
    ),
    dvd_temp_list_members: mergeRowsByKey(
      existing.dvd_temp_list_members,
      incoming.dvd_temp_list_members,
      (r) => `${r.list_id}::${r.member_id}`,
    ),
    dvd_temp_list_items: mergeRowsByKey(
      existing.dvd_temp_list_items,
      incoming.dvd_temp_list_items,
      (r) => `${r.list_id}::${r.item_id}::${r.added_by_member_id ?? ''}`,
      (r) => r.id,
    ),
    dvd_perm_lists: mergeRowsByKey(
      existing.dvd_perm_lists,
      incoming.dvd_perm_lists,
      (r) => r.id,
    ),
    dvd_perm_list_items: mergeRowsByKey(
      existing.dvd_perm_list_items,
      incoming.dvd_perm_list_items,
      (r) => `${r.list_id}::${r.item_id}`,
      (r) => r.id,
    ),
    dvd_wishlist: mergeRowsByKey(
      existing.dvd_wishlist,
      incoming.dvd_wishlist,
      (r) => r.id,
    ),
  };
}

// =============================================================================
// Restore (replace or merge on Supabase + localStorage)
// =============================================================================

export interface RestorePortalBackupOptions {
  sections: BackupSectionSelection;
  mode: RestoreMode;
  onProgress?: (event: RestoreProgressEvent) => void;
  client?: SupabaseClient | TransferClientLike;
}

export async function restorePortalBackup(
  parsed: ParsedBackupFile,
  options: RestorePortalBackupOptions,
): Promise<RestoreSummaryResult> {
  const { sections, mode, onProgress } = options;

  if (!sections.nutrition && !sections.dvd) {
    throw new Error('Sélectionnez au moins une section à restaurer.');
  }
  if (sections.nutrition && !parsed.nutrition) {
    throw new Error('Ce fichier ne contient aucune donnée Nutrition à restaurer.');
  }
  if (sections.dvd && !parsed.dvd) {
    throw new Error('Ce fichier ne contient aucune donnée DVDthèque à restaurer.');
  }

  // Mandatory in-memory validation BEFORE any write or deletion
  const nutritionData =
    sections.nutrition && parsed.nutrition
      ? validateAndNormalizeNutritionSection(parsed.nutrition)
      : null;
  const dvdData =
    sections.dvd && parsed.dvd
      ? validateAndNormalizeDvdSection(parsed.dvd)
      : null;

  const warnings: string[] = [];
  const sb =
    (options.client as unknown as TransferClientLike | undefined) ??
    (getSupabaseClient() as unknown as TransferClientLike | null);

  // ---------------------------------------------------------------------------
  // localStorage mode
  // ---------------------------------------------------------------------------
  if (!sb) {
    const totalSteps = (nutritionData ? 1 : 0) + (dvdData ? 1 : 0);
    let completedSteps = 0;

    if (nutritionData) {
      onProgress?.({
        step:
          mode === 'replace'
            ? 'Remplacement des données Nutrition (localStorage)...'
            : 'Fusion des données Nutrition (localStorage)...',
        completedSteps,
        totalSteps,
      });

      if (mode === 'replace') {
        writeJsonLocalStorage(STORAGE_KEYS.localDb, nutritionData);
      } else {
        const existingRaw = readJsonLocalStorage<unknown>(STORAGE_KEYS.localDb);
        let existing: NutritionBackupTables;
        try {
          existing = existingRaw
            ? validateAndNormalizeNutritionSection(existingRaw)
            : {
                profiles: [],
                foods: [],
                recipes: [],
                recipe_items: [],
                meals: [],
                meal_items: [],
                weight_logs: [],
                quest_day_settings: [],
              };
        } catch {
          existing = {
            profiles: [],
            foods: [],
            recipes: [],
            recipe_items: [],
            meals: [],
            meal_items: [],
            weight_logs: [],
            quest_day_settings: [],
          };
        }
        writeJsonLocalStorage(
          STORAGE_KEYS.localDb,
          mergeNutritionTables(existing, nutritionData),
        );
      }
      completedSteps += 1;
      onProgress?.({
        step: 'Nutrition restauré.',
        completedSteps,
        totalSteps,
      });
    }

    if (dvdData) {
      onProgress?.({
        step:
          mode === 'replace'
            ? 'Remplacement des données DVDthèque (localStorage)...'
            : 'Fusion des données DVDthèque (localStorage)...',
        completedSteps,
        totalSteps,
      });

      if (mode === 'replace') {
        writeJsonLocalStorage(DVD_STORAGE_KEYS.localDb, dvdData);
      } else {
        const existingRaw = readJsonLocalStorage<unknown>(DVD_STORAGE_KEYS.localDb);
        let existing: DvdBackupTables;
        try {
          existing = existingRaw
            ? validateAndNormalizeDvdSection(existingRaw)
            : {
                dvd_members: [],
                dvd_rooms: [],
                dvd_locations: [],
                dvd_boxsets: [],
                dvd_items: [],
                dvd_seasons: [],
                dvd_watches: [],
                dvd_random_pool: [],
                dvd_temp_lists: [],
                dvd_temp_list_members: [],
                dvd_temp_list_items: [],
                dvd_perm_lists: [],
                dvd_perm_list_items: [],
                dvd_wishlist: [],
              };
        } catch {
          existing = {
            dvd_members: [],
            dvd_rooms: [],
            dvd_locations: [],
            dvd_boxsets: [],
            dvd_items: [],
            dvd_seasons: [],
            dvd_watches: [],
            dvd_random_pool: [],
            dvd_temp_lists: [],
            dvd_temp_list_members: [],
            dvd_temp_list_items: [],
            dvd_perm_lists: [],
            dvd_perm_list_items: [],
            dvd_wishlist: [],
          };
        }
        writeJsonLocalStorage(
          DVD_STORAGE_KEYS.localDb,
          mergeDvdTables(existing, dvdData),
        );
      }
      completedSteps += 1;
      onProgress?.({
        step: 'DVDthèque restaurée.',
        completedSteps,
        totalSteps,
      });
    }

    return {
      mode,
      restoredNutrition: nutritionData ? computeNutritionCounts(nutritionData) : null,
      restoredDvd: dvdData ? computeDvdCounts(dvdData) : null,
      warnings,
    };
  }

  // ---------------------------------------------------------------------------
  // Supabase mode
  // ---------------------------------------------------------------------------
  const nutritionSteps = nutritionData ? NUTRITION_TABLE_DESCRIPTORS.length : 0;
  const dvdSteps = dvdData ? DVD_TABLE_DESCRIPTORS.length : 0;
  const deleteSteps = mode === 'replace' ? nutritionSteps + dvdSteps : 0;
  const totalSteps = deleteSteps + nutritionSteps + dvdSteps;
  let completedSteps = 0;

  if (mode === 'replace') {
    // Delete children -> parents
    if (nutritionData) {
      for (const desc of [...NUTRITION_TABLE_DESCRIPTORS].reverse()) {
        onProgress?.({
          step: `Nettoyage de ${desc.label} (${desc.key})...`,
          completedSteps,
          totalSteps,
        });
        const { error } = await sb
          .from(desc.key)
          .delete()
          .neq(desc.deleteColumn, NIL_UUID);
        if (error) throw formatSupabaseError(desc.key, error);
        completedSteps += 1;
      }
    }

    if (dvdData) {
      for (const desc of [...DVD_TABLE_DESCRIPTORS].reverse()) {
        onProgress?.({
          step: `Nettoyage de ${desc.label} (${desc.key})...`,
          completedSteps,
          totalSteps,
        });
        const { error } = await sb
          .from(desc.key)
          .delete()
          .neq(desc.deleteColumn, NIL_UUID);
        if (error) {
          if (desc.optional && isMissingTableError(error, desc.key)) {
            const msg = `Table optionnelle "${desc.key}" absente sur Supabase — ignorée.`;
            console.warn(`[restorePortalBackup] ${msg}`);
            if (!warnings.includes(msg)) warnings.push(msg);
          } else {
            throw formatSupabaseError(desc.key, error);
          }
        }
        completedSteps += 1;
      }
    }
  }

  // Write parents -> children in chunks of 300
  if (nutritionData) {
    for (const desc of NUTRITION_TABLE_DESCRIPTORS) {
      const rows = nutritionData[desc.key] as readonly object[];
      onProgress?.({
        step: `${mode === 'replace' ? 'Insertion' : 'Fusion'} de ${desc.label} (${rows.length})...`,
        completedSteps,
        totalSteps,
      });
      if (rows.length > 0) {
        try {
          if (mode === 'replace') {
            await insertInChunks(desc.key, rows, BACKUP_CHUNK_SIZE, { client: sb });
          } else {
            await upsertInChunks(
              desc.key,
              rows,
              desc.onConflict,
              BACKUP_CHUNK_SIZE,
              { client: sb },
            );
          }
        } catch (err) {
          throw formatSupabaseError(desc.key, err);
        }
      }
      completedSteps += 1;
    }
  }

  if (dvdData) {
    for (const desc of DVD_TABLE_DESCRIPTORS) {
      const rows = dvdData[desc.key] as readonly object[];
      onProgress?.({
        step: `${mode === 'replace' ? 'Insertion' : 'Fusion'} de ${desc.label} (${rows.length})...`,
        completedSteps,
        totalSteps,
      });
      if (rows.length > 0) {
        try {
          if (mode === 'replace') {
            await insertInChunks(desc.key, rows, BACKUP_CHUNK_SIZE, { client: sb });
          } else {
            await upsertInChunks(
              desc.key,
              rows,
              desc.onConflict,
              BACKUP_CHUNK_SIZE,
              { client: sb },
            );
          }
        } catch (err) {
          if (desc.optional && isMissingTableError(err, desc.key)) {
            const msg = `Table optionnelle "${desc.key}" absente sur Supabase — ignorée.`;
            console.warn(`[restorePortalBackup] ${msg}`);
            if (!warnings.includes(msg)) warnings.push(msg);
          } else {
            throw formatSupabaseError(desc.key, err);
          }
        }
      }
      completedSteps += 1;
    }
  }

  onProgress?.({
    step: 'Restauration terminée.',
    completedSteps: totalSteps,
    totalSteps,
  });

  return {
    mode,
    restoredNutrition: nutritionData ? computeNutritionCounts(nutritionData) : null,
    restoredDvd: dvdData ? computeDvdCounts(dvdData) : null,
    warnings,
  };
}
