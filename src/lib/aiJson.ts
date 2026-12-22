import type { FoodCategory, FoodType, Macros, RefBasis, SugarSource } from '@/types';
import { FOOD_CATEGORIES } from './constants';
import { normalizeSugarSource, roundMacro, roundSalt } from './nutrition';

export interface ParsedAiFoodData extends Macros {
  name: string;
  food_type: FoodType;
  ref_basis: RefBasis;
  sugar_source: SugarSource;
  categories: FoodCategory[];
}

export const AI_FOOD_JSON_PROMPT = `Tu es un assistant nutritionnel précis.
Retourne UNIQUEMENT un objet JSON valide (aucun texte avant ou après, pas de commentaires, pas de bloc markdown) avec EXACTEMENT ces 13 clés :

{
  "name": "Nom clair de l'aliment",
  "food_type": "solid",
  "ref_basis": "per_100",
  "sugar_source": "added",
  "categories": ["Protéiné"],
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
- food_type : "solid" (aliment solide) ou "drink" (boisson)
- ref_basis : "per_100" (valeurs pour 100g/100ml) ou "per_unit" (valeurs pour 1 unité)
- sugar_source : origine des sucres parmi :
  - "natural" : 0 % ajouté (fruit entier, légume, lait ou yogourt nature sans sucre ajouté)
  - "mixed" : 50 % ajouté (ex. yogourt aux fruits, muesli, plat préparé contenant sucres naturels et ajoutés)
  - "added" : 100 % ajouté (soda, bonbon, biscuit, confiture, sucre, produit sucré/transformé)
- categories : sous-ensemble de ["Protéiné", "Plaisir Solide", "Plaisir Boisson", "Repas"]
- Tous les nombres sont des nombres décimaux (point décimal), >= 0, en grammes sauf calories (kcal).
- N'ajoute AUCUNE autre clé que celles listées ci-dessus (uniquement ces 8 macronutriments + sugar_source).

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
  const food_type: FoodType = obj.food_type === 'drink' ? 'drink' : 'solid';
  const ref_basis: RefBasis = obj.ref_basis === 'per_unit' ? 'per_unit' : 'per_100';
  // Backwards-compatible with older 12-key JSON without sugar_source (defaults to 'added')
  const sugar_source: SugarSource = normalizeSugarSource(obj.sugar_source);

  const allowedSet = new Set<string>(FOOD_CATEGORIES);
  const categories: FoodCategory[] = Array.isArray(obj.categories)
    ? obj.categories
        .filter((c): c is string => typeof c === 'string' && allowedSet.has(c))
        .map((c) => c as FoodCategory)
    : [];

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
