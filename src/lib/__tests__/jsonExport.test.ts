import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import type { MealItem } from '@/types';
import {
  buildDraftMealItemsFromMealJson,
  parseAiFoodJson,
  parseMealJsonImport,
} from '../aiJson';
import { buildFoodJsonExport, buildMealJsonExport } from '../jsonExport';

function makeMealItem(overrides: Partial<MealItem> = {}): MealItem {
  return {
    id: 'item-1',
    meal_id: 'meal-1',
    food_id: 'food-1',
    recipe_id: null,
    name: 'Blanc de poulet',
    food_type: 'solid',
    quantity: 120,
    unit: 'g',
    is_exact: true,
    sugar_source: 'natural',
    protein: 27.6,
    calories: 198,
    carbs: 0.6,
    sugars: 0,
    fat: 4.3,
    saturated_fat: 1.2,
    fiber: 0,
    salt: 0.18,
    ...overrides,
  };
}

describe('jsonExport round-trip helpers', () => {
  it('exports a meal with g, ml, unité, and portion and round-trips through parseMealJsonImport', () => {
    const meal = {
      title: 'Déjeuner complet',
      items: [
        makeMealItem({ id: '1', name: 'Poulet', unit: 'g', quantity: 120 }),
        makeMealItem({
          id: '2',
          name: 'Lait demi-écrémé',
          food_type: 'drink',
          unit: 'ml',
          quantity: 250,
          sugar_source: 'natural',
          is_exact: false,
          protein: 8.5,
          calories: 115,
          carbs: 12,
          sugars: 12,
          fat: 4,
          saturated_fat: 2.5,
          fiber: 0,
          salt: 0.25,
        }),
        makeMealItem({
          id: '3',
          name: 'Œuf dur',
          unit: 'unité',
          quantity: 2,
          sugar_source: 'natural',
          protein: 13,
          calories: 156,
          carbs: 1.2,
          sugars: 0.4,
          fat: 11,
          saturated_fat: 3.2,
          fiber: 0,
          salt: 0.3,
        }),
        makeMealItem({
          id: '4',
          name: 'Lasagnes maison',
          unit: 'portion',
          quantity: 1.5,
          sugar_source: 'mixed',
          is_exact: false,
          protein: 30,
          calories: 600,
          carbs: 60,
          sugars: 9,
          fat: 27,
          saturated_fat: 12,
          fiber: 4.5,
          salt: 2.25,
        }),
      ],
    };

    const exported = buildMealJsonExport(meal);
    assert.equal(exported.meal_name, 'Déjeuner complet');
    assert.equal(exported.items.length, 4);

    // Verify exact 15 keys per item (7 meta + 8 macros, no micronutrients)
    for (const item of exported.items) {
      assert.equal(Object.keys(item).length, 15);
    }

    // Check normalized per_100 (g)
    assert.equal(exported.items[0].ref_basis, 'per_100');
    assert.equal(exported.items[0].unit, 'g');
    assert.equal(exported.items[0].protein, 23);
    assert.equal(exported.items[0].calories, 165);
    assert.equal(exported.items[0].salt, 0.15);

    // Check normalized per_100 (ml)
    assert.equal(exported.items[1].ref_basis, 'per_100');
    assert.equal(exported.items[1].unit, 'ml');
    assert.equal(exported.items[1].food_type, 'drink');
    assert.equal(exported.items[1].is_exact, false);
    assert.equal(exported.items[1].calories, 46);
    assert.equal(exported.items[1].salt, 0.1);

    // Check normalized per_unit (unité)
    assert.equal(exported.items[2].ref_basis, 'per_unit');
    assert.equal(exported.items[2].unit, 'unité');
    assert.equal(exported.items[2].protein, 6.5);
    assert.equal(exported.items[2].calories, 78);
    assert.equal(exported.items[2].salt, 0.15);

    // Check normalized per_unit (portion mapped to unité)
    assert.equal(exported.items[3].ref_basis, 'per_unit');
    assert.equal(exported.items[3].unit, 'unité');
    assert.equal(exported.items[3].quantity, 1.5);
    assert.equal(exported.items[3].sugar_source, 'mixed');
    assert.equal(exported.items[3].protein, 20);
    assert.equal(exported.items[3].calories, 400);
    assert.equal(exported.items[3].salt, 1.5);

    // Round-trip through parseMealJsonImport
    const parsed = parseMealJsonImport(JSON.stringify(exported, null, 2));
    assert.equal(parsed.ok, true);
    if (parsed.ok) {
      assert.equal(parsed.data.mealName, 'Déjeuner complet');
      const rebuilt = buildDraftMealItemsFromMealJson(parsed.data);
      assert.equal(rebuilt.length, 4);
      assert.equal(rebuilt[0].calories, 198);
      assert.equal(rebuilt[1].calories, 115);
      assert.equal(rebuilt[2].calories, 156);
      assert.equal(rebuilt[3].calories, 600);
    }
  });

  it('handles quantity === 0 safely for meal export round-trip', () => {
    const exported = buildMealJsonExport({
      title: 'Test zéro',
      items: [
        makeMealItem({ unit: 'g', quantity: 0, calories: 50, protein: 5, salt: 0.2 }),
        makeMealItem({ unit: 'portion', quantity: 0, calories: 120, protein: 8, salt: 0.4 }),
      ],
    });

    assert.equal(exported.items[0].quantity, 100);
    assert.equal(exported.items[0].ref_basis, 'per_100');
    assert.equal(exported.items[0].calories, 50);
    assert.equal(exported.items[1].quantity, 1);
    assert.equal(exported.items[1].ref_basis, 'per_unit');
    assert.equal(exported.items[1].unit, 'unité');
    assert.equal(exported.items[1].calories, 120);

    const parsed = parseMealJsonImport(JSON.stringify(exported));
    assert.equal(parsed.ok, true);
  });

  it('exports a single food in exact 15-key format and round-trips through parseAiFoodJson', () => {
    const gItem = makeMealItem({ unit: 'g', quantity: 150, calories: 300, protein: 15, salt: 0.75 });
    const gExport = buildFoodJsonExport(gItem);
    assert.equal(Object.keys(gExport).length, 15);
    assert.deepEqual(gExport.categories, []);
    assert.equal(gExport.default_quantity, 150);
    assert.equal(gExport.default_label, null);
    assert.equal(gExport.ref_basis, 'per_100');
    assert.equal(gExport.calories, 200);
    assert.equal(gExport.protein, 10);
    assert.equal(gExport.salt, 0.5);

    const gParsed = parseAiFoodJson(JSON.stringify(gExport, null, 2));
    assert.equal(gParsed.ok, true);
    if (gParsed.ok) {
      assert.equal(gParsed.data.name, 'Blanc de poulet');
      assert.equal(gParsed.data.ref_basis, 'per_100');
      assert.equal(gParsed.data.default_quantity, 150);
      assert.equal(gParsed.data.calories, 200);
    }

    const mlItem = makeMealItem({
      name: 'Jus d’orange',
      food_type: 'drink',
      unit: 'ml',
      quantity: 200,
      sugar_source: 'natural',
      calories: 90,
      protein: 1.4,
      carbs: 20,
      sugars: 18,
      fat: 0,
      saturated_fat: 0,
      fiber: 0.4,
      salt: 0.02,
    });
    const mlExport = buildFoodJsonExport(mlItem);
    assert.equal(mlExport.food_type, 'drink');
    assert.equal(mlExport.ref_basis, 'per_100');
    assert.equal(mlExport.default_quantity, 200);
    assert.equal(mlExport.calories, 45);
    assert.equal(mlExport.sugars, 9);
    assert.equal(mlExport.salt, 0.01);
    assert.equal(parseAiFoodJson(JSON.stringify(mlExport)).ok, true);

    const portionItem = makeMealItem({
      name: 'Part de tarte',
      unit: 'portion',
      quantity: 2,
      sugar_source: 'added',
      calories: 500,
      protein: 8,
      salt: 0.8,
    });
    const portionExport = buildFoodJsonExport(portionItem);
    assert.equal(portionExport.ref_basis, 'per_unit');
    assert.equal(portionExport.default_quantity, 2);
    assert.equal(portionExport.calories, 250);
    assert.equal(portionExport.protein, 4);
    assert.equal(portionExport.salt, 0.4);
    assert.equal(parseAiFoodJson(JSON.stringify(portionExport)).ok, true);
  });

  it('sets default_quantity to null when quantity === 0 and stays valid in parseAiFoodJson', () => {
    const exported = buildFoodJsonExport(
      makeMealItem({ unit: 'unité', quantity: 0, calories: 80, protein: 6, salt: 0.1 }),
    );
    assert.equal(exported.ref_basis, 'per_unit');
    assert.equal(exported.default_quantity, null);
    assert.equal(exported.default_label, null);
    assert.equal(exported.calories, 80);
    assert.equal(Number.isFinite(exported.protein), true);

    const parsed = parseAiFoodJson(JSON.stringify(exported));
    assert.equal(parsed.ok, true);
    if (parsed.ok) {
      assert.equal(parsed.data.default_quantity, null);
      assert.equal(parsed.data.calories, 80);
    }
  });
});
