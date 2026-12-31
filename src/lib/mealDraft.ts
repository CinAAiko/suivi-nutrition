import type { DraftMealItem, FoodType, ItemUnit, MacroKey, Macros } from '@/types';
import { getDefaultMealTitleForTime, normalizeSugarSource } from './nutrition';

export const MEAL_DRAFT_STORAGE_PREFIX = 'suivi_meal_draft_v1_';
export const MEAL_DRAFT_TTL_MS = 12 * 60 * 60 * 1000; // 12 heures

export interface PersistedMealDraft {
  items: DraftMealItem[];
  title: string;
  note: string;
  local_date: string;
  time: string;
  updatedAt: number;
}

export type ParsedMealDraftResult =
  | { status: 'valid'; draft: PersistedMealDraft }
  | { status: 'expired' | 'invalid' | 'empty' };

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

const VALID_FOOD_TYPES: ReadonlySet<FoodType> = new Set(['solid', 'drink']);
const VALID_UNITS: ReadonlySet<ItemUnit> = new Set([
  'g',
  'ml',
  'unité',
  'portion',
]);

const LOCAL_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const LOCAL_TIME_REGEX = /^\d{2}:\d{2}$/;

export function hasBrowserStorage(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.localStorage?.getItem === 'function' &&
    typeof window.localStorage?.setItem === 'function' &&
    typeof window.localStorage?.removeItem === 'function'
  );
}

export function getMealDraftStorageKey(profileId: string): string {
  return `${MEAL_DRAFT_STORAGE_PREFIX}${profileId}`;
}

export function hasMealDraftContent(
  draft: Pick<PersistedMealDraft, 'items' | 'title' | 'note' | 'time'>,
): boolean {
  if (draft.items.length > 0) return true;
  if (draft.note.trim().length > 0) return true;
  const trimmedTitle = draft.title.trim();
  if (!trimmedTitle) return false;
  if (
    draft.time &&
    LOCAL_TIME_REGEX.test(draft.time) &&
    trimmedTitle === getDefaultMealTitleForTime(draft.time)
  ) {
    return false;
  }
  return true;
}

function isNonNegativeFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function parseMacrosObject(raw: unknown): Macros | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const result = {} as Macros;
  for (const key of MACRO_KEYS) {
    const val = obj[key];
    if (!isNonNegativeFiniteNumber(val)) return null;
    result[key] = val;
  }
  return result;
}

function parseDraftItem(raw: unknown): DraftMealItem | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;

  if (typeof obj.clientId !== 'string' || !obj.clientId.trim()) return null;
  if (obj.food_id !== null && typeof obj.food_id !== 'string') return null;
  if (obj.recipe_id !== null && typeof obj.recipe_id !== 'string') return null;
  if (typeof obj.name !== 'string') return null;
  if (
    typeof obj.food_type !== 'string' ||
    !VALID_FOOD_TYPES.has(obj.food_type as FoodType)
  ) {
    return null;
  }
  if (!isNonNegativeFiniteNumber(obj.quantity)) return null;
  if (typeof obj.unit !== 'string' || !VALID_UNITS.has(obj.unit as ItemUnit)) {
    return null;
  }
  if (typeof obj.is_exact !== 'boolean') return null;

  const macros = parseMacrosObject(obj);
  if (!macros) return null;

  if (!isNonNegativeFiniteNumber(obj.baseQuantity)) return null;
  const baseMacros = parseMacrosObject(obj.baseMacros);
  if (!baseMacros) return null;

  return {
    clientId: obj.clientId,
    food_id: obj.food_id,
    recipe_id: obj.recipe_id,
    name: obj.name,
    food_type: obj.food_type as FoodType,
    quantity: obj.quantity,
    unit: obj.unit as ItemUnit,
    is_exact: obj.is_exact,
    sugar_source: normalizeSugarSource(obj.sugar_source),
    ...macros,
    baseQuantity: obj.baseQuantity,
    baseMacros,
  };
}

export function parseMealDraftJson(
  raw: string,
  nowMs: number = Date.now(),
): ParsedMealDraftResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { status: 'invalid' };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { status: 'invalid' };
  }

  const obj = parsed as Record<string, unknown>;
  if (typeof obj.updatedAt !== 'number' || !Number.isFinite(obj.updatedAt)) {
    return { status: 'invalid' };
  }

  if (nowMs - obj.updatedAt > MEAL_DRAFT_TTL_MS) {
    return { status: 'expired' };
  }

  if (typeof obj.title !== 'string' || typeof obj.note !== 'string') {
    return { status: 'invalid' };
  }
  if (
    typeof obj.local_date !== 'string' ||
    !LOCAL_DATE_REGEX.test(obj.local_date)
  ) {
    return { status: 'invalid' };
  }
  if (typeof obj.time !== 'string' || !LOCAL_TIME_REGEX.test(obj.time)) {
    return { status: 'invalid' };
  }
  if (!Array.isArray(obj.items)) {
    return { status: 'invalid' };
  }

  const items: DraftMealItem[] = [];
  for (const rawItem of obj.items) {
    const item = parseDraftItem(rawItem);
    if (!item) return { status: 'invalid' };
    items.push(item);
  }

  const draft: PersistedMealDraft = {
    items,
    title: obj.title,
    note: obj.note,
    local_date: obj.local_date,
    time: obj.time,
    updatedAt: obj.updatedAt,
  };

  if (!hasMealDraftContent(draft)) {
    return { status: 'empty' };
  }

  return { status: 'valid', draft };
}

export function loadMealDraft(
  profileId: string,
  nowMs: number = Date.now(),
): PersistedMealDraft | null {
  if (!profileId || !hasBrowserStorage()) return null;
  const key = getMealDraftStorageKey(profileId);
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const result = parseMealDraftJson(raw, nowMs);
    if (result.status === 'valid') {
      return result.draft;
    }
    window.localStorage.removeItem(key);
    return null;
  } catch {
    return null;
  }
}

export function saveMealDraft(
  profileId: string,
  draft: Omit<PersistedMealDraft, 'updatedAt'>,
  nowMs: number = Date.now(),
): void {
  if (!profileId || !hasBrowserStorage()) return;
  if (!hasMealDraftContent(draft)) {
    clearMealDraft(profileId);
    return;
  }
  const key = getMealDraftStorageKey(profileId);
  const payload: PersistedMealDraft = {
    ...draft,
    updatedAt: nowMs,
  };
  try {
    window.localStorage.setItem(key, JSON.stringify(payload));
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

export function clearMealDraft(profileId: string): void {
  if (!profileId || !hasBrowserStorage()) return;
  const key = getMealDraftStorageKey(profileId);
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Ignore storage errors
  }
}
