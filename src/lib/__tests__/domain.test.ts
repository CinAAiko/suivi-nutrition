import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  addDaysLocalDate,
  calculateAgeFromBirthDate,
  enumerateLocalDates,
  formatFrenchLongDate,
} from '../dates';
import {
  applyManualMacroEdit,
  buildMealItemsFromRecipe,
  calculateProRataMacros,
  computeFoodCascadeMacros,
  computeRecipeStats,
  filterAndSortFoods,
  normalizePastItemToManualDraft,
  parseDecimalInput,
  rescaleItemMacros,
} from '../nutrition';
import { AI_FOOD_JSON_PROMPT, parseAiFoodJson } from '../aiJson';
import {
  calculateBMR,
  calculateDailyBaseline,
  computeQuestState,
} from '../quest';
import type { Food, Profile, RecipeWithItems } from '@/types';

describe('dates', () => {
  it('enumerates local dates inclusively without UTC drift', () => {
    const days = enumerateLocalDates('2026-10-24', '2026-10-27');
    assert.deepEqual(days, [
      '2026-10-24',
      '2026-10-25',
      '2026-10-26',
      '2026-10-27',
    ]);
  });

  it('adds negative and positive days accurately', () => {
    assert.equal(addDaysLocalDate('2026-03-01', -1), '2026-02-28');
    assert.equal(addDaysLocalDate('2026-12-31', 1), '2027-01-01');
  });

  it('calculates age correctly before and after birthday', () => {
    assert.equal(calculateAgeFromBirthDate('1990-06-15', '2026-06-14'), 35);
    assert.equal(calculateAgeFromBirthDate('1990-06-15', '2026-06-15'), 36);
    assert.equal(calculateAgeFromBirthDate(null, '2026-06-15'), null);
  });

  it('formats French long date cleanly', () => {
    const formatted = formatFrenchLongDate('2026-12-18');
    assert.match(formatted.toLowerCase(), /vendredi 18 décembre 2026/);
  });
});

describe('nutrition', () => {
  it('parses French decimal commas and ignores invalid text', () => {
    assert.equal(parseDecimalInput('12,5'), 12.5);
    assert.equal(parseDecimalInput('12.5'), 12.5);
    assert.equal(parseDecimalInput(''), 0);
    assert.equal(parseDecimalInput('-5'), 0);
  });

  it('calculates pro rata macros for per_100 and per_unit', () => {
    const ref = {
      protein: 20,
      calories: 150,
      carbs: 10,
      sugars: 2,
      fat: 3,
      saturated_fat: 1,
      fiber: 4,
      salt: 0.5,
    };
    const per100 = calculateProRataMacros(ref, 'per_100', 150);
    assert.equal(per100.protein, 30);
    assert.equal(per100.calories, 225);
    assert.equal(per100.salt, 0.75);

    const perUnit = calculateProRataMacros(ref, 'per_unit', 2);
    assert.equal(perUnit.protein, 40);
    assert.equal(perUnit.calories, 300);
  });

  it('rescales safely across zero using stored baseQuantity & baseMacros', () => {
    const base = {
      protein: 10,
      calories: 100,
      carbs: 10,
      sugars: 1,
      fat: 2,
      saturated_fat: 0.5,
      fiber: 1,
      salt: 0.2,
    };
    const atZero = rescaleItemMacros(100, base, 0);
    assert.equal(atZero.calories, 0);
    const restored = rescaleItemMacros(100, base, 250);
    assert.equal(restored.calories, 250);
    assert.equal(restored.protein, 25);
  });

  it('computes recipe stats and builds compact or decomposed meal items', () => {
    const recipe: RecipeWithItems = {
      id: 'rec-1',
      name: 'Bowl test',
      categories: ['Repas'],
      servings: 2,
      total_weight_g: 500,
      is_liquid: false,
      note: null,
      created_at: '2026-12-01T10:00:00Z',
      updated_at: '2026-12-01T10:00:00Z',
      items: [
        {
          id: 'ri-1',
          recipe_id: 'rec-1',
          food_id: 'f-1',
          source_type: 'catalog',
          name: 'Riz',
          food_type: 'solid',
          quantity: 200,
          unit: 'g',
          is_exact: true,
          protein: 6,
          calories: 260,
          carbs: 56,
          sugars: 0,
          fat: 0.6,
          saturated_fat: 0.1,
          fiber: 1,
          salt: 0,
        },
        {
          id: 'ri-2',
          recipe_id: 'rec-1',
          food_id: null,
          source_type: 'manual',
          name: 'Sauce maison',
          food_type: 'solid',
          quantity: 100,
          unit: 'g',
          is_exact: false,
          protein: 4,
          calories: 140,
          carbs: 10,
          sugars: 4,
          fat: 10,
          saturated_fat: 2,
          fiber: 1,
          salt: 1,
        },
      ],
    };

    const stats = computeRecipeStats(recipe);
    assert.equal(stats.totalMacros.calories, 400);
    assert.equal(stats.perServingMacros.calories, 200);
    assert.equal(stats.per100Macros?.calories, 80);
    assert.equal(stats.isExact, false);
    assert.equal(stats.estimatedCount, 1);

    // Compact 1 portion
    const compact = buildMealItemsFromRecipe(recipe, 1, 'portion', false);
    assert.equal(compact.length, 1);
    assert.equal(compact[0].calories, 200);
    assert.equal(compact[0].is_exact, false);
    assert.equal(compact[0].recipe_id, 'rec-1');

    // Compact by weight (250g = half of 500g)
    const byWeight = buildMealItemsFromRecipe(recipe, 250, 'g', false);
    assert.equal(byWeight.length, 1);
    assert.equal(byWeight[0].calories, 200);
    assert.equal(byWeight[0].unit, 'g');

    // Decomposed 1 portion (2 ingredients, preserving individual is_exact)
    const decomposed = buildMealItemsFromRecipe(recipe, 1, 'portion', true);
    assert.equal(decomposed.length, 2);
    assert.equal(decomposed[0].name, 'Riz');
    assert.equal(decomposed[0].quantity, 100);
    assert.equal(decomposed[0].is_exact, true);
    assert.equal(decomposed[1].name, 'Sauce maison');
    assert.equal(decomposed[1].quantity, 50);
    assert.equal(decomposed[1].is_exact, false);
  });

  it('filters and sorts catalog foods across all modes', () => {
    const sampleFoods: Food[] = [
      {
        id: 'f1',
        name: 'Yaourt',
        food_type: 'solid',
        categories: ['Protéiné'],
        ref_basis: 'per_100',
        protein: 10,
        calories: 60,
        carbs: 4,
        sugars: 4,
        fat: 0,
        saturated_fat: 0,
        fiber: 0,
        salt: 0.1,
        created_at: '2026-12-01T10:00:00Z',
      },
      {
        id: 'f2',
        name: 'Amandes',
        food_type: 'solid',
        categories: ['Plaisir Solide'],
        ref_basis: 'per_100',
        protein: 21,
        calories: 579,
        carbs: 22,
        sugars: 4,
        fat: 50,
        saturated_fat: 4,
        fiber: 12,
        salt: 0,
        created_at: '2026-12-03T10:00:00Z',
      },
      {
        id: 'f3',
        name: 'Café glacé',
        food_type: 'drink',
        categories: ['Plaisir Boisson'],
        ref_basis: 'per_100',
        protein: 2,
        calories: 120,
        carbs: 18,
        sugars: 15,
        fat: 3,
        saturated_fat: 2,
        fiber: 0,
        salt: 0.1,
        created_at: '2026-12-02T10:00:00Z',
      },
    ];

    assert.deepEqual(
      filterAndSortFoods(sampleFoods, {
        query: '',
        category: 'Tous',
        foodType: 'all',
        sort: 'az',
      }).map((f) => f.id),
      ['f2', 'f3', 'f1'],
    );
    assert.deepEqual(
      filterAndSortFoods(sampleFoods, {
        query: '',
        category: 'Tous',
        foodType: 'all',
        sort: 'recent',
      }).map((f) => f.id),
      ['f2', 'f3', 'f1'],
    );
    assert.deepEqual(
      filterAndSortFoods(sampleFoods, {
        query: '',
        category: 'Tous',
        foodType: 'all',
        sort: 'kcal_asc',
      }).map((f) => f.id),
      ['f1', 'f3', 'f2'],
    );
    assert.deepEqual(
      filterAndSortFoods(sampleFoods, {
        query: '',
        category: 'Tous',
        foodType: 'all',
        sort: 'kcal_desc',
      }).map((f) => f.id),
      ['f2', 'f3', 'f1'],
    );
    assert.deepEqual(
      filterAndSortFoods(sampleFoods, {
        query: '',
        category: 'Tous',
        foodType: 'all',
        sort: 'protein_desc',
      }).map((f) => f.id),
      ['f2', 'f1', 'f3'],
    );
    assert.deepEqual(
      filterAndSortFoods(sampleFoods, {
        query: 'café',
        category: 'Tous',
        foodType: 'drink',
        sort: 'az',
      }).map((f) => f.id),
      ['f3'],
    );
    assert.deepEqual(
      filterAndSortFoods(sampleFoods, {
        query: '',
        category: 'Protéiné',
        foodType: 'all',
        sort: 'az',
      }).map((f) => f.id),
      ['f1'],
    );
  });
});

describe('aiJson', () => {
  it('prompt strictly targets only 8 macronutrients', () => {
    assert.match(AI_FOOD_JSON_PROMPT, /protein/);
    assert.match(AI_FOOD_JSON_PROMPT, /saturated_fat/);
    assert.match(AI_FOOD_JSON_PROMPT, /salt/);
    assert.doesNotMatch(AI_FOOD_JSON_PROMPT, /vitamin|iron|calcium|magnesium|zinc/i);
  });

  it('parses valid JSON inside markdown fences', () => {
    const raw = '```json\n{"name":"Skyr","food_type":"solid","ref_basis":"per_100","categories":["Protéiné"],"protein":11,"calories":63,"carbs":4,"sugars":4,"fat":0.2,"saturated_fat":0.1,"fiber":0,"salt":0.1}\n```';
    const result = parseAiFoodJson(raw);
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.data.name, 'Skyr');
      assert.equal(result.data.protein, 11);
      assert.equal(result.data.calories, 63);
    }
  });

  it('rejects invalid JSON and negative numbers', () => {
    assert.equal(parseAiFoodJson('not json').ok, false);
    assert.equal(
      parseAiFoodJson('{"name":"X","calories":-10}').ok,
      false,
    );
  });
});

describe('quest', () => {
  const baseProfile: Profile = {
    id: 'p1',
    name: 'Profil 1',
    sex: 'male',
    height_cm: 180,
    birth_date: '1990-01-01', // 36 years old on 2026-12-20
    current_weight_kg: 100,
    activity_factor: 1.2,
    start_weight_kg: 100,
    target_weight_kg: 97,
    start_date: '2026-12-16',
    created_at: '2026-12-16T00:00:00Z',
  };

  it('calculates Mifflin-St Jeor BMR and sedentary baseline for male and female', () => {
    // Male: 10*100 + 6.25*180 - 5*36 + 5 = 1000 + 1125 - 180 + 5 = 1950
    assert.equal(calculateBMR(baseProfile, '2026-12-20'), 1950);
    assert.equal(calculateDailyBaseline(baseProfile, '2026-12-20'), 2340);

    const femaleProfile = { ...baseProfile, sex: 'female' as const };
    // Female: 10*100 + 6.25*180 - 5*36 - 161 = 1784
    assert.equal(calculateBMR(femaleProfile, '2026-12-20'), 1784);
  });

  it('applies strict day-counting rules (empty & ignored = 0 and excluded from average; surplus counted)', () => {
    const state = computeQuestState({
      profile: baseProfile,
      todayLocalDate: '2026-12-19', // 4 days: 16, 17, 18, 19
      dailyCalories: [
        // 16: counted, deficit = 2340 - 1840 = +500
        { local_date: '2026-12-16', total_calories: 1840, meal_count: 3 },
        // 17: empty (not present) -> 0 kcal, excluded
        // 18: ignored despite meals -> 0 kcal, excluded
        { local_date: '2026-12-18', total_calories: 3000, meal_count: 2 },
        // 19: counted surplus, deficit = 2340 - 2540 = -200
        { local_date: '2026-12-19', total_calories: 2540, meal_count: 2 },
      ],
      daySettings: [
        {
          profile_id: 'p1',
          local_date: '2026-12-18',
          is_ignored: true,
          reason: 'Oubli',
        },
      ],
      weightLogs: [],
    });

    assert.equal(state.isConfigured, true);
    assert.equal(state.totalDays, 4);
    assert.equal(state.countedDays, 2);
    assert.equal(state.emptyDays, 1);
    assert.equal(state.ignoredDays, 1);
    assert.equal(state.cumulativeDeficitKcal, 300); // +500 + (-200)
    assert.equal(state.averageDailyDeficit, 150); // 300 / 2 counted days
    assert.equal(state.initialDeltaKg, 3);
    assert.equal(state.initialDeltaKcal, 23100);
    assert.equal(state.remainingKcal, 22800);
    assert.equal(state.level, 1);
    assert.equal(state.milestones.length, 3);
    assert.equal(state.milestones[0].label, 'Palier #1');
    assert.equal(state.milestones[1].label, 'Palier #2');
    assert.equal(state.milestones[2].label, 'Palier #3');
    assert.equal(state.milestones[0].status, 'current');
    assert.equal(state.milestones[0].validated_kcal, 300);
  });

  it('computes historical Socle(D) using weight_logs <= D and age(D)', () => {
    const state = computeQuestState({
      profile: {
        ...baseProfile,
        birth_date: '1990-12-18', // Turns 36 on 2026-12-18
        start_weight_kg: 100,
        current_weight_kg: 90, // Should NOT affect past days!
        start_date: '2026-12-17',
      },
      todayLocalDate: '2026-12-19',
      dailyCalories: [
        { local_date: '2026-12-17', total_calories: 2000, meal_count: 2 },
        { local_date: '2026-12-18', total_calories: 2000, meal_count: 2 },
        { local_date: '2026-12-19', total_calories: 2000, meal_count: 2, has_estimation: true },
      ],
      daySettings: [],
      weightLogs: [
        {
          id: 'w1',
          profile_id: 'p1',
          weight_kg: 90,
          local_date: '2026-12-19',
          recorded_at: '2026-12-19T08:00:00Z',
        },
      ],
    });

    const day17 = state.days.find((d) => d.local_date === '2026-12-17')!;
    const day18 = state.days.find((d) => d.local_date === '2026-12-18')!;
    const day19 = state.days.find((d) => d.local_date === '2026-12-19')!;

    // Dec 17: age 35, weight 100 -> BMR 1000+1125-175+5 = 1955 -> *1.2 = 2346
    assert.equal(day17.weight_used_kg, 100);
    assert.equal(day17.baseline_calories, 2346);
    assert.equal(day17.has_estimation, false);

    // Dec 18: birthday -> age 36, weight still 100 -> BMR 1950 -> *1.2 = 2340
    assert.equal(day18.weight_used_kg, 100);
    assert.equal(day18.baseline_calories, 2340);

    // Dec 19: age 36, new weigh-in 90 -> BMR 900+1125-180+5 = 1850 -> *1.2 = 2220
    assert.equal(day19.weight_used_kg, 90);
    assert.equal(day19.baseline_calories, 2220);
    assert.equal(day19.has_estimation, true);
  });

  it('shows live deficit for today even with 0 meals while excluding empty days from cumul', () => {
    const state = computeQuestState({
      profile: {
        ...baseProfile,
        start_date: '2026-12-19',
      },
      todayLocalDate: '2026-12-20',
      dailyCalories: [], // 0 meals both yesterday and today
      daySettings: [],
      weightLogs: [],
    });

    assert.equal(state.countedDays, 0);
    assert.equal(state.emptyDays, 2);
    assert.equal(state.cumulativeDeficitKcal, 0);
    assert.equal(state.averageDailyDeficit, 0);
    // Today gauge still displays full live deficit (+2340 kcal)
    assert.equal(state.todayLiveDeficitKcal, 2340);
    assert.equal(state.todayEntry.deficit_kcal, 0);
  });
});

describe('cascade, copy-to-manual, and lossless macro edit', () => {
  it('recalculates compatible units on food cascade and skips incompatible ones', () => {
    const foodPer100 = {
      ref_basis: 'per_100' as const,
      protein: 20,
      calories: 160,
      carbs: 10,
      sugars: 2,
      fat: 4,
      saturated_fat: 1,
      fiber: 3,
      salt: 0.5,
    };

    const okGrams = computeFoodCascadeMacros(foodPer100, 150, 'g');
    assert.equal(okGrams.compatible, true);
    if (okGrams.compatible) {
      assert.equal(okGrams.macros.calories, 240);
      assert.equal(okGrams.macros.protein, 30);
    }

    const skippedUnit = computeFoodCascadeMacros(foodPer100, 2, 'unité');
    assert.equal(skippedUnit.compatible, false);

    const foodPerUnit = { ...foodPer100, ref_basis: 'per_unit' as const };
    const okUnit = computeFoodCascadeMacros(foodPerUnit, 2, 'unité');
    assert.equal(okUnit.compatible, true);
    if (okUnit.compatible) {
      assert.equal(okUnit.macros.calories, 320);
    }
    assert.equal(computeFoodCascadeMacros(foodPerUnit, 100, 'g').compatible, false);
  });

  it('normalizes past items to manual draft with divide-by-zero guardrail', () => {
    const grams = normalizePastItemToManualDraft({
      name: 'Poulet',
      food_type: 'solid',
      quantity: 150,
      unit: 'g',
      is_exact: true,
      protein: 30,
      calories: 225,
      carbs: 0,
      sugars: 0,
      fat: 6,
      saturated_fat: 1.5,
      fiber: 0,
      salt: 0.3,
    });
    assert.equal(grams.ref_basis, 'per_100');
    assert.equal(grams.macros.protein, 20);
    assert.equal(grams.macros.calories, 150);

    const unitItem = normalizePastItemToManualDraft({
      name: 'Oeuf',
      food_type: 'solid',
      quantity: 2,
      unit: 'unité',
      is_exact: true,
      protein: 12,
      calories: 140,
      carbs: 1,
      sugars: 0,
      fat: 10,
      saturated_fat: 3,
      fiber: 0,
      salt: 0.2,
    });
    assert.equal(unitItem.ref_basis, 'per_unit');
    assert.equal(unitItem.macros.calories, 70);

    const zeroQty = normalizePastItemToManualDraft({
      name: 'Café',
      food_type: 'drink',
      quantity: 0,
      unit: 'ml',
      is_exact: false,
      protein: 1,
      calories: 20,
      carbs: 2,
      sugars: 2,
      fat: 0.5,
      saturated_fat: 0.2,
      fiber: 0,
      salt: 0,
    });
    assert.equal(zeroQty.quantity, 1);
    assert.equal(zeroQty.ref_basis, 'per_unit');
    assert.equal(zeroQty.macros.calories, 20);
  });

  it('updates baseQuantity and baseMacros losslessly on manual macro edit', () => {
    const initial = {
      name: 'Bol',
      quantity: 100,
      unit: 'g',
      is_exact: true,
      protein: 10,
      calories: 100,
      carbs: 10,
      sugars: 2,
      fat: 2,
      saturated_fat: 0.5,
      fiber: 1,
      salt: 0.1,
      baseQuantity: 100,
      baseMacros: {
        protein: 10,
        calories: 100,
        carbs: 10,
        sugars: 2,
        fat: 2,
        saturated_fat: 0.5,
        fiber: 1,
        salt: 0.1,
      },
    };

    const edited = applyManualMacroEdit(initial, {
      name: 'Bol enrichi',
      quantity: 200,
      unit: 'g',
      is_exact: false,
      protein: 40,
      calories: 400,
      carbs: 30,
      sugars: 4,
      fat: 10,
      saturated_fat: 2,
      fiber: 4,
      salt: 0.5,
    });

    assert.equal(edited.baseQuantity, 200);
    assert.equal(edited.baseMacros.calories, 400);
    assert.equal(edited.is_exact, false);
    // Subsequent quick quantity change to 50g scales from 200g/400kcal -> 100kcal
    const rescaled = rescaleItemMacros(edited.baseQuantity, edited.baseMacros, 50);
    assert.equal(rescaled.calories, 100);
    assert.equal(rescaled.protein, 10);
  });
});
