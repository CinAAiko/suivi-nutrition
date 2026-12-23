import type {
  DraftMealItem,
  FoodCategory,
  FoodType,
  MacroKey,
  Macros,
  RefBasis,
  SugarSource,
} from '@/types';
import { FOOD_CATEGORIES } from './constants';
import {
  extractMacros,
  generateClientId,
  getUnitBaseQuantity,
  getUnitRefBasis,
  normalizeFoodDefaults,
  normalizeFoodType,
  normalizeSugarSource,
  rescaleItemMacros,
  roundMacro,
  roundSalt,
} from './nutrition';

export { normalizeFoodType };

export interface ParsedAiFoodData extends Macros {
  name: string;
  food_type: FoodType;
  ref_basis: RefBasis;
  sugar_source: SugarSource;
  categories: FoodCategory[];
  default_quantity: number | null;
  default_label: string | null;
}

export const AI_FOOD_JSON_PROMPT = `Tu es un assistant nutritionnel précis.
Retourne UNIQUEMENT un objet JSON valide (aucun texte avant ou après, pas de commentaires, pas de bloc markdown) avec EXACTEMENT ces 15 clés :

{
  "name": "Nom clair de l'aliment",
  "food_type": "solid",
  "ref_basis": "per_100",
  "sugar_source": "added",
  "categories": ["Protéiné"],
  "default_quantity": null,
  "default_label": null,
  "protein": 0,
  "calories": 0,
  "carbs": 0,
  "sugars": 0,
  "fat": 0,
  "saturated_fat": 0,
  "fiber": 0,
  "salt": 0
}

Règles strictes :
- food_type : STRICTEMENT "solid" (aliment solide) ou "drink" (boisson / liquide) — jamais "liquid".
- ref_basis : "per_100" (valeurs pour 100g/100ml) par défaut, ou "per_unit" (valeurs pour 1 unité). Les 8 macronutriments doivent TOUJOURS être exprimés sur cette base (100g, 100ml ou 1 unité), JAMAIS multipliés par default_quantity : l'application calcule au prorata.
- default_quantity : poids/volume (en g si "solid", en ml si "drink") ou nombre d'unités (si "per_unit") UNIQUEMENT lorsqu'il existe un conditionnement ou une portion standard évidente consommée d'un coup (ex. 250 pour une canette de Red Bull 250 ml, 330 pour une canette standard 330 ml, 125 pour un pot de yaourt). Sinon mets null.
- default_label : mini-label court en français (ex. "1 canette", "1 pot", "1 barre", "1 tranche", max 40 caractères), ou null si default_quantity est null ou qu'aucun label pertinent ne s'applique.
- sugar_source : origine des sucres parmi :
  - "natural" : 0 % ajouté (fruit entier, légume, lait ou yogourt nature sans sucre ajouté)
  - "mixed" : 50 % ajouté (ex. yogourt aux fruits, muesli, plat préparé contenant sucres naturels et ajoutés)
  - "added" : 100 % ajouté (soda, bonbon, biscuit, confiture, sucre, produit sucré/transformé)
- categories : sous-ensemble de ["Protéiné", "Plaisir Solide", "Plaisir Boisson", "Repas"]
- Tous les nombres sont des nombres décimaux (point décimal), >= 0, en grammes sauf calories (kcal).
- N'ajoute AUCUNE autre clé que celles listées ci-dessus (uniquement ces 8 macronutriments + sugar_source + default_quantity + default_label).

Aliment à analyser : `;

function toSafeNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
    return value;
  }
  if (typeof value === 'string') {
    const cleaned = value.trim().replace(',', '.');
    const parsed = Number.parseFloat(cleaned);
    if (Number.isFinite(parsed) && parsed >= 0) return parsed;
  }
  return null;
}

export function parseAiFoodJson(
  raw: string,
): { ok: true; data: ParsedAiFoodData } | { ok: false; error: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, error: 'Le presse-papiers est vide.' };
  }

  // Strip optional markdown code fences ```json ... ```
  let jsonCandidate = trimmed;
  const fenceMatch = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  if (fenceMatch) {
    jsonCandidate = fenceMatch[1].trim();
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonCandidate);
  } catch {
    return { ok: false, error: 'JSON invalide. Vérifiez le texte copié.' };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'Le JSON doit être un objet { ... }.' };
  }

  const obj = parsed as Record<string, unknown>;

  const name = typeof obj.name === 'string' ? obj.name.trim() : '';
  // Silently normalizes 'liquid' -> 'drink'; falls back to 'solid' if absent/other
  const food_type: FoodType = normalizeFoodType(obj.food_type) ?? 'solid';
  const ref_basis: RefBasis = obj.ref_basis === 'per_unit' ? 'per_unit' : 'per_100';
  // Backwards-compatible with older 12-key JSON without sugar_source (defaults to 'added')
  const sugar_source: SugarSource = normalizeSugarSource(obj.sugar_source);

  const allowedSet = new Set<string>(FOOD_CATEGORIES);
  const categories: FoodCategory[] = Array.isArray(obj.categories)
    ? obj.categories
        .filter((c): c is string => typeof c === 'string' && allowedSet.has(c))
        .map((c) => c as FoodCategory)
    : [];

  // Optional default_quantity & default_label (backwards-compatible with 12/13-key JSON)
  let rawDefaultQty: number | null = null;
  if (obj.default_quantity !== undefined && obj.default_quantity !== null) {
    const parsedQty = toSafeNumber(obj.default_quantity);
    if (parsedQty === null || parsedQty <= 0) {
      return {
        ok: false,
        error:
          'Valeur invalide pour "default_quantity" : un nombre strictement supérieur à 0 (ou null) est attendu.',
      };
    }
    rawDefaultQty = parsedQty;
  }

  let rawDefaultLabel: string | null = null;
  if (obj.default_label !== undefined && obj.default_label !== null) {
    if (typeof obj.default_label !== 'string') {
      return {
        ok: false,
        error:
          'Valeur invalide pour "default_label" : une chaîne de caractères (ou null) est attendue.',
      };
    }
    rawDefaultLabel = obj.default_label;
  }

  const defaults = normalizeFoodDefaults(rawDefaultQty, rawDefaultLabel);

  const requiredMacroKeys = [
    'protein',
    'calories',
    'carbs',
    'sugars',
    'fat',
    'saturated_fat',
    'fiber',
    'salt',
  ] as const;

  const macroValues: Partial<Macros> = {};
  for (const key of requiredMacroKeys) {
    if (obj[key] === undefined) {
      macroValues[key] = 0;
      continue;
    }
    const num = toSafeNumber(obj[key]);
    if (num === null) {
      return {
        ok: false,
        error: `Valeur invalide pour "${key}". Un nombre >= 0 est attendu.`,
      };
    }
    macroValues[key] =
      key === 'calories'
        ? roundMacro(num, 0)
        : key === 'salt'
          ? roundSalt(num)
          : roundMacro(num, 1);
  }

  return {
    ok: true,
    data: {
      name,
      food_type,
      ref_basis,
      sugar_source,
      categories,
      default_quantity: defaults.default_quantity,
      default_label: defaults.default_label,
      protein: macroValues.protein ?? 0,
      calories: macroValues.calories ?? 0,
      carbs: macroValues.carbs ?? 0,
      sugars: macroValues.sugars ?? 0,
      fat: macroValues.fat ?? 0,
      saturated_fat: macroValues.saturated_fat ?? 0,
      fiber: macroValues.fiber ?? 0,
      salt: macroValues.salt ?? 0,
    },
  };
}

export interface ParsedMealJsonItem extends Macros {
  name: string;
  food_type: FoodType;
  ref_basis: RefBasis;
  quantity: number;
  unit: 'g' | 'ml' | 'unité';
  is_exact: boolean;
  sugar_source: SugarSource;
}

export interface ParsedMealJsonData {
  mealName: string | null;
  items: ParsedMealJsonItem[];
}

export type ParseMealJsonResult =
  | { ok: true; data: ParsedMealJsonData }
  | { ok: false; error: string };

export interface MealDraftMergeInput {
  existingItems: ReadonlyArray<DraftMealItem>;
  existingTitle: string;
  existingIsExact: boolean;
  imported: ParsedMealJsonData;
}

export interface MealDraftMergeResult {
  items: DraftMealItem[];
  importedItems: DraftMealItem[];
  mealTitle: string;
  isExact: boolean;
  wasEmptyDraft: boolean;
  hasEstimatedImported: boolean;
}

export const AI_MEAL_JSON_PROMPT = `Tu es un assistant nutritionnel précis.
Retourne UNIQUEMENT un objet JSON brut valide (aucun texte avant ou après, pas de commentaire, pas de bloc markdown) au format :

{
  "meal_name": "Poulet poêlé et riz basmati",
  "items": [
    {
      "name": "Blanc de poulet cuit",
      "food_type": "solid",
      "ref_basis": "per_100",
      "quantity": 180,
      "unit": "g",
      "is_exact": false,
      "sugar_source": "natural",
      "protein": 31,
      "calories": 165,
      "carbs": 0,
      "sugars": 0,
      "fat": 3.6,
      "saturated_fat": 1,
      "fiber": 0,
      "salt": 0.1
    },
    {
      "name": "Huile de cuisson (olive estimée)",
      "food_type": "solid",
      "ref_basis": "per_100",
      "quantity": 15,
      "unit": "g",
      "is_exact": false,
      "sugar_source": "natural",
      "protein": 0,
      "calories": 884,
      "carbs": 0,
      "sugars": 0,
      "fat": 100,
      "saturated_fat": 14,
      "fiber": 0,
      "salt": 0
    }
  ]
}

Règles strictes :
1. Décompose tout ce que l'utilisateur a mangé en entrées distinctes dans "items" et propose un "meal_name" court et naturel en français.
2. Inclus UNIQUEMENT ces 8 macronutriments dans chaque élément de "items" : "protein", "calories", "carbs", "sugars", "fat", "saturated_fat", "fiber", "salt" — aucune autre clé nutritionnelle. Tous les nombres doivent être des nombres JSON finis >= 0 (point décimal), en grammes sauf calories (kcal).
3. "food_type" : UNIQUEMENT "solid" (aliment solide) ou "drink" (boisson / liquide) — rien d'autre (jamais "liquid", "beverage", etc.).
4. Base de référence : donne systématiquement les valeurs nutritionnelles pour 100 g ou 100 ml ("ref_basis": "per_100", "unit": "g" ou "ml"). Utilise "ref_basis": "per_unit" et "unit": "unité" uniquement si un aliment ne peut raisonnablement pas être exprimé en grammes ou millilitres. Renseigne la quantité consommée dans "quantity" (> 0). Ne pré-multiplie JAMAIS les macros par "quantity" : l'application calcule au prorata.
5. Règle d'estimation haute (anti sous-estimation) :
   - En cas d'incertitude sur les quantités, la préparation, les sauces ou les valeurs nutritionnelles (ex. plat maison, restaurant, cantine, portion floue), choisis toujours la fourchette haute réaliste (sans exagération absurde) pour : "quantity", "calories", "carbs", "sugars", "fat", "saturated_fat" et "salt".
   - Pour "protein" et "fiber", reste sur une estimation réaliste et prudente (sans les gonfler artificiellement), cohérente avec l'aliment et l'équation énergétique (4 × protein + 4 × carbs + 9 × fat ≈ calories).
   - N'applique jamais d'estimation haute si l'utilisateur fournit des poids et valeurs d'étiquette exacts ("is_exact": true).
6. "sugar_source" :
   - "natural" : 0 % ajoutés (fruits entiers, légumes, lait ou yogourt nature sans sucre ajouté)
   - "mixed" : 50 % ajoutés (produits mixtes)
   - "added" : 100 % ajoutés (sucres ajoutés, sodas, confiseries, sauces sucrées)
7. "is_exact" : "true" uniquement si l'utilisateur donne explicitement des valeurs exactes/étiquette, sinon "false".
8. Règle huile de cuisson (15 g conditionnelle) :
   - Uniquement si le repas décrit comporte des aliments cuits susceptibles d'avoir utilisé de la matière grasse de cuisson (poêlée, sauté, wok, grillade, légumes ou viandes rôtis, etc.) ET qu'aucune huile, beurre ou matière grasse de cuisson n'est mentionné par l'utilisateur, ajoute une ligne supplémentaire dans "items" :
     - "name": "Huile de cuisson (olive estimée)"
     - "food_type": "solid" (pour conserver "unit": "g")
     - "ref_basis": "per_100"
     - "quantity": 15, "unit": "g", "is_exact": false, "sugar_source": "natural"
     - "protein": 0, "calories": 884, "carbs": 0, "sugars": 0, "fat": 100, "saturated_fat": 14, "fiber": 0, "salt": 0
   - Ne l'ajoute PAS pour des aliments froids/crus, bouillis/vapeur sans gras indiqué, boissons ou desserts, ni lorsqu'une matière grasse de cuisson est déjà mentionnée par l'utilisateur (utilise celle mentionnée à la place).

Repas à analyser : `;

export function getAiMealJsonPrompt(): string {
  return AI_MEAL_JSON_PROMPT;
}

const MEAL_MACRO_KEYS = [
  'protein',
  'calories',
  'carbs',
  'sugars',
  'fat',
  'saturated_fat',
  'fiber',
  'salt',
] as const;

const VALID_REF_BASES = new Set<string>(['per_100', 'per_unit']);
const VALID_MEAL_JSON_UNITS = new Set<string>(['g', 'ml', 'unité']);
const VALID_SUGAR_SOURCES = new Set<string>(['natural', 'mixed', 'added']);

export function parseMealJsonImport(raw: string): ParseMealJsonResult {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, error: 'Le presse-papiers est vide.' };
  }

  // Strip optional markdown code fences ```json ... ```
  let jsonCandidate = trimmed;
  const fenceMatch = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  if (fenceMatch) {
    jsonCandidate = fenceMatch[1].trim();
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonCandidate);
  } catch {
    return { ok: false, error: 'JSON invalide. Vérifiez le texte copié.' };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'Le JSON doit être un objet { meal_name, items }.' };
  }

  const obj = parsed as Record<string, unknown>;

  // Explicit detection of a single-food JSON object (no `items` array)
  if (obj.items === undefined && ('calories' in obj || 'name' in obj)) {
    return {
      ok: false,
      error:
        "Ce JSON décrit un seul aliment. Utilise l'onglet Manuel ou un JSON de repas avec { meal_name, items }.",
    };
  }

  let mealName: string | null = null;
  if (obj.meal_name !== undefined && obj.meal_name !== null) {
    if (typeof obj.meal_name !== 'string') {
      return {
        ok: false,
        error: 'Le champ "meal_name" doit être une chaîne de caractères.',
      };
    }
    const cleanName = obj.meal_name.trim();
    mealName = cleanName.length > 0 ? cleanName : null;
  }

  if (!Array.isArray(obj.items) || obj.items.length === 0) {
    return {
      ok: false,
      error: 'Le champ "items" doit être un tableau non vide d\'aliments.',
    };
  }

  const items: ParsedMealJsonItem[] = [];
  for (let i = 0; i < obj.items.length; i += 1) {
    const rawItem = obj.items[i];
    const baseLabel = `Aliment #${i + 1}`;
    if (!rawItem || typeof rawItem !== 'object' || Array.isArray(rawItem)) {
      return { ok: false, error: `${baseLabel} : objet aliment invalide.` };
    }

    const item = rawItem as Record<string, unknown>;
    if (typeof item.name !== 'string' || item.name.trim().length === 0) {
      return {
        ok: false,
        error: `${baseLabel} : le champ "name" doit être une chaîne non vide.`,
      };
    }
    const name = item.name.trim();
    const label = `${baseLabel} (« ${name} »)`;

    const food_type = normalizeFoodType(item.food_type);
    if (!food_type) {
      return {
        ok: false,
        error: `${label} : "food_type" doit être "solid" ou "drink".`,
      };
    }

    if (typeof item.ref_basis !== 'string' || !VALID_REF_BASES.has(item.ref_basis)) {
      return {
        ok: false,
        error: `${label} : "ref_basis" doit être "per_100" ou "per_unit".`,
      };
    }
    const ref_basis = item.ref_basis as RefBasis;

    if (
      typeof item.quantity !== 'number' ||
      !Number.isFinite(item.quantity) ||
      item.quantity <= 0
    ) {
      return {
        ok: false,
        error: `${label} : "quantity" doit être un nombre fini strictement supérieur à 0.`,
      };
    }
    const quantity = item.quantity;

    if (typeof item.unit !== 'string' || !VALID_MEAL_JSON_UNITS.has(item.unit)) {
      return {
        ok: false,
        error: `${label} : "unit" doit être "g", "ml" ou "unité".`,
      };
    }
    const unit = item.unit as 'g' | 'ml' | 'unité';

    if (ref_basis === 'per_unit' && unit !== 'unité') {
      return {
        ok: false,
        error: `${label} : incohérence entre "ref_basis": "per_unit" et "unit": "${unit}" ("unité" attendu).`,
      };
    }
    if (ref_basis === 'per_100' && unit !== 'g' && unit !== 'ml') {
      return {
        ok: false,
        error: `${label} : incohérence entre "ref_basis": "per_100" et "unit": "${unit}" ("g" ou "ml" attendu).`,
      };
    }

    let is_exact = false;
    if (item.is_exact !== undefined) {
      if (typeof item.is_exact !== 'boolean') {
        return {
          ok: false,
          error: `${label} : "is_exact" doit être un booléen (true ou false).`,
        };
      }
      is_exact = item.is_exact;
    }

    let sugar_source: SugarSource = 'added';
    if (item.sugar_source !== undefined) {
      if (
        typeof item.sugar_source !== 'string' ||
        !VALID_SUGAR_SOURCES.has(item.sugar_source)
      ) {
        return {
          ok: false,
          error: `${label} : "sugar_source" doit être "natural", "mixed" ou "added".`,
        };
      }
      sugar_source = item.sugar_source as SugarSource;
    }

    const macros: Partial<Macros> = {};
    for (const key of MEAL_MACRO_KEYS) {
      const value = item[key];
      if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
        return {
          ok: false,
          error: `${label} : "${key}" doit être un nombre fini >= 0.`,
        };
      }
      macros[key] = value;
    }

    // Intentionally ignore `categories` if present
    items.push({
      name,
      food_type,
      ref_basis,
      quantity,
      unit,
      is_exact,
      sugar_source,
      protein: macros.protein ?? 0,
      calories: macros.calories ?? 0,
      carbs: macros.carbs ?? 0,
      sugars: macros.sugars ?? 0,
      fat: macros.fat ?? 0,
      saturated_fat: macros.saturated_fat ?? 0,
      fiber: macros.fiber ?? 0,
      salt: macros.salt ?? 0,
    });
  }

  return {
    ok: true,
    data: {
      mealName,
      items,
    },
  };
}

export function buildDraftMealItemsFromMealJson(
  parsed: ParsedMealJsonData,
): DraftMealItem[] {
  return parsed.items.map((item) => {
    const baseQuantity = item.ref_basis === 'per_100' ? 100 : 1;
    const baseMacros: Macros = {
      protein: item.protein,
      calories: item.calories,
      carbs: item.carbs,
      sugars: item.sugars,
      fat: item.fat,
      saturated_fat: item.saturated_fat,
      fiber: item.fiber,
      salt: item.salt,
    };
    const scaled = rescaleItemMacros(baseQuantity, baseMacros, item.quantity);

    return {
      clientId: generateClientId(),
      food_id: null,
      recipe_id: null,
      name: item.name,
      food_type: item.food_type,
      quantity: item.quantity,
      unit: item.unit,
      is_exact: item.is_exact,
      sugar_source: item.sugar_source,
      ...scaled,
      baseQuantity,
      baseMacros,
    };
  });
}

export function mergeMealJsonImportIntoDraft(
  input: MealDraftMergeInput,
): MealDraftMergeResult {
  const importedItems = buildDraftMealItemsFromMealJson(input.imported);
  const wasEmptyDraft = input.existingItems.length === 0;
  const hasEstimatedImported = importedItems.some((it) => !it.is_exact);
  const items = [...input.existingItems, ...importedItems];
  const mealTitle =
    input.existingTitle.trim() === ''
      ? (input.imported.mealName ?? input.existingTitle)
      : input.existingTitle;
  const isExact = wasEmptyDraft
    ? !hasEstimatedImported
    : input.existingIsExact && !hasEstimatedImported;

  return {
    items,
    importedItems,
    mealTitle,
    isExact,
    wasEmptyDraft,
    hasEstimatedImported,
  };
}

export function formatMealImportToast(result: MealDraftMergeResult): string {
  const count = result.importedItems.length;
  const word = count > 1 ? 'aliments' : 'aliment';
  const estSuffix = result.hasEstimatedImported ? ' (dont estimation)' : '';
  if (result.wasEmptyDraft) {
    return `Repas importé : ${count} ${word}${estSuffix}`;
  }
  const verb = count > 1 ? 'ajoutés' : 'ajouté';
  return `${count} ${word} ${verb} à la suite du repas${estSuffix}`;
}

// ============================================================================
// Single-item JSON update prompt, parser, and snapshot-safe modal applier
// ============================================================================

export const AI_ITEM_UPDATE_JSON_PROMPT = `Tu es un assistant nutritionnel précis.
Retourne UNIQUEMENT un objet JSON brut valide (aucun texte avant ou après, pas de commentaire, pas de bloc markdown) avec EXACTEMENT ces 11 clés :

{
  "food_type": "solid",
  "ref_basis": "per_100",
  "sugar_source": "added",
  "protein": 0,
  "calories": 0,
  "carbs": 0,
  "sugars": 0,
  "fat": 0,
  "saturated_fat": 0,
  "fiber": 0,
  "salt": 0
}

Règles strictes :
1. Inclus UNIQUEMENT ces 8 macronutriments : "protein", "calories", "carbs", "sugars", "fat", "saturated_fat", "fiber", "salt" — aucune autre clé nutritionnelle. Tous les nombres doivent être des nombres JSON finis >= 0 (point décimal), en grammes sauf calories (kcal).
2. "food_type" : STRICTEMENT "solid" (aliment solide) ou "drink" (boisson / liquide) — jamais "liquid" ni aucune autre valeur.
3. "ref_basis" : utilise "per_100" (valeurs pour 100 g ou 100 ml) par défaut, ou "per_unit" uniquement si l'aliment ne peut raisonnablement être exprimé qu'en unité. Ne pré-multiplie JAMAIS les valeurs par la quantité consommée : l'application calcule au prorata.
4. Règle d'estimation haute (anti sous-estimation) :
   - En cas d'incertitude sur la préparation, la recette ou les valeurs nutritionnelles, prends toujours la fourchette haute réaliste (sans exagération absurde) pour : "calories", "carbs", "sugars", "fat", "saturated_fat" et "salt".
   - Pour "protein" et "fiber", reste sur une estimation réaliste et prudente (sans les gonfler artificiellement), cohérente avec l'équation énergétique (4 × protein + 4 × carbs + 9 × fat ≈ calories).
   - N'applique pas d'estimation haute si l'utilisateur donne explicitement des valeurs exactes d'étiquette.
5. "sugar_source" :
   - "natural" : 0 % ajoutés (fruits entiers, légumes, lait nature, produits sans sucre ajouté)
   - "mixed" : 50 % ajoutés
   - "added" : 100 % ajoutés (sodas, confiseries, sauces sucrées, desserts sucrés)

Aliment à analyser : `;

export function getAiItemUpdateJsonPrompt(): string {
  return AI_ITEM_UPDATE_JSON_PROMPT;
}

export interface ParsedItemUpdateJsonData extends Macros {
  food_type: FoodType;
  ref_basis: RefBasis | null;
  sugar_source: SugarSource;
}

export type ParseItemUpdateJsonResult =
  | { ok: true; data: ParsedItemUpdateJsonData }
  | { ok: false; error: string };

export function parseItemUpdateJsonImport(raw: string): ParseItemUpdateJsonResult {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, error: 'Le presse-papiers est vide.' };
  }

  let jsonCandidate = trimmed;
  const fenceMatch = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  if (fenceMatch) {
    jsonCandidate = fenceMatch[1].trim();
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonCandidate);
  } catch {
    return { ok: false, error: 'JSON invalide. Vérifiez le texte copié.' };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'Le JSON doit être un objet { ... }.' };
  }

  const obj = parsed as Record<string, unknown>;

  if (Array.isArray(obj.items)) {
    return {
      ok: false,
      error:
        "Ce JSON décrit un repas complet (avec items). Utilise l'import JSON d'un seul aliment.",
    };
  }

  const food_type = normalizeFoodType(obj.food_type);
  if (!food_type) {
    return {
      ok: false,
      error: 'Valeur invalide pour "food_type" : "solid" ou "drink" attendu.',
    };
  }

  let ref_basis: RefBasis | null = null;
  if (obj.ref_basis !== undefined && obj.ref_basis !== null) {
    if (typeof obj.ref_basis !== 'string' || !VALID_REF_BASES.has(obj.ref_basis)) {
      return {
        ok: false,
        error: 'Valeur invalide pour "ref_basis" : "per_100" ou "per_unit" attendu.',
      };
    }
    ref_basis = obj.ref_basis as RefBasis;
  }

  let sugar_source: SugarSource = 'added';
  if (obj.sugar_source !== undefined && obj.sugar_source !== null) {
    if (
      typeof obj.sugar_source !== 'string' ||
      !VALID_SUGAR_SOURCES.has(obj.sugar_source)
    ) {
      return {
        ok: false,
        error:
          'Valeur invalide pour "sugar_source" : "natural", "mixed" ou "added" attendu.',
      };
    }
    sugar_source = obj.sugar_source as SugarSource;
  }

  const macros: Partial<Macros> = {};
  for (const key of MEAL_MACRO_KEYS) {
    const value = obj[key];
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
      return {
        ok: false,
        error: `Valeur invalide pour "${key}" : un nombre fini >= 0 est attendu.`,
      };
    }
    macros[key] = value;
  }

  // Silently ignores extra keys (name, categories, quantity, unit, is_exact, etc.)
  return {
    ok: true,
    data: {
      food_type,
      ref_basis,
      sugar_source,
      protein: macros.protein ?? 0,
      calories: macros.calories ?? 0,
      carbs: macros.carbs ?? 0,
      sugars: macros.sugars ?? 0,
      fat: macros.fat ?? 0,
      saturated_fat: macros.saturated_fat ?? 0,
      fiber: macros.fiber ?? 0,
      salt: macros.salt ?? 0,
    },
  };
}

export interface ItemEditImportSnapshot {
  foodType: FoodType;
  sugarSource: SugarSource;
  macros: Record<MacroKey, string>;
  anchorQuantity: number;
  anchorMacros: Macros;
  recalculateProRata: boolean;
}

export interface ApplyItemUpdateJsonInput {
  currentState: ItemEditImportSnapshot;
  currentQuantity: number;
  currentUnit: string;
  imported: ParsedItemUpdateJsonData;
}

export type ApplyItemUpdateJsonResult =
  | {
      ok: true;
      snapshot: ItemEditImportSnapshot;
      nextState: ItemEditImportSnapshot;
    }
  | { ok: false; error: string };

export function macrosToInputStrings(macros: Macros): Record<MacroKey, string> {
  return {
    protein: String(macros.protein),
    calories: String(macros.calories),
    carbs: String(macros.carbs),
    sugars: String(macros.sugars),
    fat: String(macros.fat),
    saturated_fat: String(macros.saturated_fat),
    fiber: String(macros.fiber),
    salt: String(macros.salt),
  };
}

export function applyItemUpdateJsonToModalState({
  currentState,
  currentQuantity,
  currentUnit,
  imported,
}: ApplyItemUpdateJsonInput): ApplyItemUpdateJsonResult {
  const unitBasis = getUnitRefBasis(currentUnit);

  if (imported.ref_basis && imported.ref_basis !== unitBasis) {
    const jsonLabel = imported.ref_basis === 'per_unit' ? '1 unité' : '100 g/ml';
    return {
      ok: false,
      error: `Base incompatible : le JSON est pour ${jsonLabel} alors que cet aliment est en ${currentUnit}.`,
    };
  }

  const snapshot: ItemEditImportSnapshot = {
    foodType: currentState.foodType,
    sugarSource: currentState.sugarSource,
    macros: { ...currentState.macros },
    anchorQuantity: currentState.anchorQuantity,
    anchorMacros: extractMacros(currentState.anchorMacros),
    recalculateProRata: currentState.recalculateProRata,
  };

  const anchorQuantity = getUnitBaseQuantity(currentUnit);
  const anchorMacros = extractMacros(imported);
  const scaledMacros = rescaleItemMacros(
    anchorQuantity,
    anchorMacros,
    currentQuantity,
  );

  return {
    ok: true,
    snapshot,
    nextState: {
      foodType: imported.food_type,
      sugarSource: imported.sugar_source,
      macros: macrosToInputStrings(scaledMacros),
      anchorQuantity,
      anchorMacros,
      recalculateProRata: currentState.recalculateProRata,
    },
  };
}
