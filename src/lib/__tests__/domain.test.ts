import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  addDaysLocalDate,
  calculateAgeFromBirthDate,
  enumerateLocalDates,
  formatFrenchLongDate,
  formatFrenchSummaryDate,
} from '../dates';
import {
  applyManualMacroEdit,
  buildMealItemsFromRecipe,
  calculateProRataMacros,
  computeAddedSugars,
  computeFoodCascadeMacros,
  computeRecipeStats,
  filterAndSortFoods,
  normalizePastItemToManualDraft,
  parseDecimalInput,
  rescaleItemMacros,
  sumAddedSugars,
} from '../nutrition';
import { AI_FOOD_JSON_PROMPT, parseAiFoodJson } from '../aiJson';
import {
  calculateBMR,
  calculateDailyBaseline,
  computeQuestState,
} from '../quest';
import {
  computeEnergyDistribution,
  evaluateMacroGauge,
  resolveMacroTargetsForDate,
} from '../macroTargets';
import {
  buildMacroChartSeries,
  buildTrendsSeries,
  computeDeficitKpis,
  getIsoWeekKey,
  normalizeMacroValue,
} from '../stats';
import type { DailyMacroRow, Food, Profile, RecipeWithItems } from '@/types';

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
          sugar_source: 'natural',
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
          sugar_source: 'added',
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
        sugar_source: 'natural',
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
        sugar_source: 'natural',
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
        sugar_source: 'added',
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
  it('prompt strictly targets only 8 macronutrients plus sugar_source', () => {
    assert.match(AI_FOOD_JSON_PROMPT, /protein/);
    assert.match(AI_FOOD_JSON_PROMPT, /saturated_fat/);
    assert.match(AI_FOOD_JSON_PROMPT, /salt/);
    assert.match(AI_FOOD_JSON_PROMPT, /sugar_source/);
    assert.doesNotMatch(AI_FOOD_JSON_PROMPT, /vitamin|iron|calcium|magnesium|zinc/i);
  });

  it('parses valid JSON inside markdown fences with and without sugar_source', () => {
    const withSource = '```json\n{"name":"Pomme","food_type":"solid","ref_basis":"per_100","sugar_source":"natural","categories":["Plaisir Solide"],"protein":0.3,"calories":52,"carbs":14,"sugars":10,"fat":0.2,"saturated_fat":0,"fiber":2.4,"salt":0}\n```';
    const res1 = parseAiFoodJson(withSource);
    assert.equal(res1.ok, true);
    if (res1.ok) {
      assert.equal(res1.data.sugar_source, 'natural');
      assert.equal(res1.data.sugars, 10);
    }

    // Legacy 12-key JSON without sugar_source -> defaults to 'added'
    const raw = '```json\n{"name":"Skyr","food_type":"solid","ref_basis":"per_100","categories":["Protéiné"],"protein":11,"calories":63,"carbs":4,"sugars":4,"fat":0.2,"saturated_fat":0.1,"fiber":0,"salt":0.1}\n```';
    const result = parseAiFoodJson(raw);
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.data.name, 'Skyr');
      assert.equal(result.data.protein, 11);
      assert.equal(result.data.calories, 63);
      assert.equal(result.data.sugar_source, 'added');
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

describe('macroTargets', () => {
  const fullProfile: Profile = {
    id: 'p1',
    name: 'Profil 1',
    sex: 'male',
    height_cm: 180,
    birth_date: '1990-01-01', // 36 ans le 2026-12-22
    current_weight_kg: 90,
    activity_factor: 1.2,
    start_weight_kg: 100,
    target_weight_kg: 85,
    start_date: '2026-12-01',
    macro_targets: {},
    created_at: '2026-12-01T00:00:00Z',
  };

  it('computes automatic OMS/profile thresholds using historical weight(D) and Socle(D)', () => {
    const res = resolveMacroTargetsForDate(
      fullProfile,
      [
        {
          id: 'w1',
          profile_id: 'p1',
          weight_kg: 90,
          local_date: '2026-12-20',
          recorded_at: '2026-12-20T08:00:00Z',
        },
      ],
      '2026-12-19', // avant la pesée à 90 kg -> poids historique 100 kg
    );

    // 100 kg, 180 cm, 36 ans, homme => BMR 1950 => Socle = 2340
    assert.equal(res.weightKg, 100);
    assert.equal(res.socleKcal, 2340);
    assert.equal(res.hasIncompleteAutoProfile, false);
    assert.deepEqual(res.targets.calories, { key: 'calories', min: null, max: 2340, isAuto: true });
    assert.deepEqual(res.targets.protein, { key: 'protein', min: 80, max: null, isAuto: true }); // 0.8 * 100
    assert.deepEqual(res.targets.carbs, { key: 'carbs', min: 234, max: 322, isAuto: true }); // 40-55% / 4
    assert.deepEqual(res.targets.sugars, { key: 'sugars', min: null, max: 59, isAuto: true }); // 10% / 4 = 58.5 -> 59
    assert.deepEqual(res.targets.fat, { key: 'fat', min: 52, max: 91, isAuto: true }); // 20-35% / 9
    assert.deepEqual(res.targets.saturated_fat, { key: 'saturated_fat', min: null, max: 26, isAuto: true }); // 10% / 9
    assert.deepEqual(res.targets.fiber, { key: 'fiber', min: 25, max: null, isAuto: true });
    assert.deepEqual(res.targets.salt, { key: 'salt', min: null, max: 5, isAuto: true });

    // Le 2026-12-20 : poids 90 kg => BMR 1850 => Socle = 2220
    const resAfterWeigh = resolveMacroTargetsForDate(
      fullProfile,
      [
        {
          id: 'w1',
          profile_id: 'p1',
          weight_kg: 90,
          local_date: '2026-12-20',
          recorded_at: '2026-12-20T08:00:00Z',
        },
      ],
      '2026-12-20',
    );
    assert.equal(resAfterWeigh.weightKg, 90);
    assert.equal(resAfterWeigh.socleKcal, 2220);
    assert.equal(resAfterWeigh.targets.protein.min, 72); // 0.8 * 90
  });

  it('handles incomplete profile safely without NaN or Infinity', () => {
    const incomplete: Profile = {
      ...fullProfile,
      sex: null,
      height_cm: null,
      birth_date: null,
      start_weight_kg: null,
      current_weight_kg: null,
    };
    const res = resolveMacroTargetsForDate(incomplete, [], '2026-12-22');
    assert.equal(res.weightKg, null);
    assert.equal(res.socleKcal, null);
    assert.equal(res.hasIncompleteAutoProfile, true);
    assert.equal(res.targets.calories.max, null);
    assert.equal(res.targets.protein.min, null);
    assert.equal(res.targets.carbs.min, null);
    assert.equal(res.targets.carbs.max, null);
    assert.equal(res.targets.sugars.max, null);
    assert.equal(res.targets.fat.min, null);
    assert.equal(res.targets.fat.max, null);
    assert.equal(res.targets.saturated_fat.max, null);
    assert.equal(res.targets.fiber.min, 25);
    assert.equal(res.targets.salt.max, 5);
  });

  it('prioritizes custom overrides (min only, max only, both, none) and ignores them when isAuto is true', () => {
    const profileWithOverrides: Profile = {
      ...fullProfile,
      macro_targets: {
        protein: { isAuto: false, min: 140, max: null },
        sugars: { isAuto: false, min: null, max: 30 },
        carbs: { isAuto: false, min: 150, max: 220 },
        salt: { isAuto: false, min: null, max: null },
        calories: { isAuto: true, min: 1200, max: 1800 }, // ignored because isAuto === true
      },
    };
    const res = resolveMacroTargetsForDate(profileWithOverrides, [], '2026-12-22');
    assert.deepEqual(res.targets.protein, { key: 'protein', min: 140, max: null, isAuto: false });
    assert.deepEqual(res.targets.sugars, { key: 'sugars', min: null, max: 30, isAuto: false });
    assert.deepEqual(res.targets.carbs, { key: 'carbs', min: 150, max: 220, isAuto: false });
    assert.deepEqual(res.targets.salt, { key: 'salt', min: null, max: null, isAuto: false });
    assert.deepEqual(res.targets.calories, { key: 'calories', min: null, max: 2340, isAuto: true });
  });

  it('evaluates gauges across both, max_only, min_only, none, and edge cases', () => {
    // both
    const low = evaluateMacroGauge(50, 100, 200);
    assert.equal(low.mode, 'both');
    assert.equal(low.status, 'low');
    assert.ok(low.cursorPercent < low.greenStartPercent);

    const ok = evaluateMacroGauge(150, 100, 200);
    assert.equal(ok.status, 'ok');
    assert.ok(ok.cursorPercent >= ok.greenStartPercent && ok.cursorPercent <= ok.greenEndPercent);

    const high = evaluateMacroGauge(400, 100, 200);
    assert.equal(high.status, 'high');
    assert.equal(high.cursorPercent, 100); // clamped

    const bothZero = evaluateMacroGauge(0, 0, 0);
    assert.equal(bothZero.status, 'ok');
    assert.equal(bothZero.cursorPercent, 0);

    // max_only
    assert.equal(evaluateMacroGauge(4, null, 5).status, 'ok');
    assert.equal(evaluateMacroGauge(5, null, 5).status, 'ok');
    assert.equal(evaluateMacroGauge(6, null, 5).status, 'high');
    assert.equal(evaluateMacroGauge(6, null, 5).cursorPercent, 100);
    assert.equal(evaluateMacroGauge(1, null, 0).status, 'high');

    // min_only
    assert.equal(evaluateMacroGauge(0, 25, null).status, 'low');
    assert.equal(evaluateMacroGauge(10, 25, null).status, 'low');
    assert.equal(evaluateMacroGauge(25, 25, null).status, 'ok');
    assert.equal(evaluateMacroGauge(40, 25, null).status, 'ok');
    assert.equal(evaluateMacroGauge(40, 25, null).cursorPercent, 100);
    assert.equal(evaluateMacroGauge(0, 0, null).status, 'ok');

    // none & invalid values
    const none = evaluateMacroGauge(100, null, null);
    assert.equal(none.mode, 'none');
    assert.equal(none.status, 'neutral');
    const nanSafe = evaluateMacroGauge(Number.NaN, 10, 20);
    assert.equal(nanSafe.status, 'low');
    assert.equal(nanSafe.cursorPercent, 0);
  });

  it('computes energy distribution P/G/L summing to 100% and handles 0 kcal safely', () => {
    const zero = computeEnergyDistribution({ protein: 0, carbs: 0, fat: 0 });
    assert.equal(zero.hasEnergy, false);
    assert.equal(zero.proteinPercent, 0);
    assert.equal(zero.carbsPercent, 0);
    assert.equal(zero.fatPercent, 0);

    // P=100g (400 kcal), G=100g (400 kcal), L=22.22g (~200 kcal) => 40/40/20
    const dist = computeEnergyDistribution({ protein: 100, carbs: 100, fat: 22.222 });
    assert.equal(dist.hasEnergy, true);
    assert.equal(dist.proteinPercent + dist.carbsPercent + dist.fatPercent, 100);
    assert.equal(dist.proteinPercent, 40);
    assert.equal(dist.carbsPercent, 40);
    assert.equal(dist.fatPercent, 20);
  });

  it('formats French summary dates cleanly for today, yesterday, and older dates', () => {
    assert.match(formatFrenchSummaryDate('2026-12-22', '2026-12-22'), /^Aujourd'hui · /);
    assert.match(formatFrenchSummaryDate('2026-12-21', '2026-12-22'), /^Hier · /);
    assert.match(formatFrenchSummaryDate('2026-12-20', '2026-12-22'), /2026$/);
  });
});

describe('stats (Module 3 Tendances)', () => {
  const profile: Profile = {
    id: 'p1',
    name: 'Profil 1',
    sex: 'male',
    height_cm: 180,
    birth_date: '1990-01-01', // 36 ans en déc 2026 -> 100kg => BMR 1950 => Socle 2340
    current_weight_kg: 100,
    activity_factor: 1.2,
    start_weight_kg: 100,
    target_weight_kg: 90,
    start_date: '2026-11-01',
    macro_targets: {},
    created_at: '2026-11-01T00:00:00Z',
  };

  const makeRow = (
    local_date: string,
    calories: number,
    protein: number,
    meal_count = 2,
    has_estimation = false,
    sugars = 30,
    added_sugars = 15,
  ): DailyMacroRow => ({
    local_date,
    meal_count,
    has_estimation,
    calories,
    protein,
    carbs: 200,
    sugars,
    added_sugars,
    fat: 60,
    saturated_fat: 15,
    fiber: 25,
    salt: 4,
  });

  it('strictly excludes empty days (meal_count = 0) and is_ignored = true days', () => {
    const series = buildTrendsSeries({
      profile,
      dailyMacros: [
        makeRow('2026-12-14', 1840, 120, 2, false), // valid: deficit +500
        makeRow('2026-12-15', 0, 0, 0, false),      // empty: excluded
        makeRow('2026-12-16', 3200, 180, 3, true),  // ignored: excluded
        makeRow('2026-12-17', 2540, 100, 2, true),  // valid: surplus -200
      ],
      daySettings: [
        { profile_id: 'p1', local_date: '2026-12-16', is_ignored: true, reason: 'Resto' },
      ],
      weightLogs: [],
      startDate: '2026-12-14',
      endDate: '2026-12-17',
      scale: 'S',
    });

    assert.equal(series.length, 4);
    assert.equal(series[0].countedDays, 1);
    assert.equal(series[0].deficitTotal, 500);
    assert.equal(series[0].macros.protein, 120);

    // Empty day
    assert.equal(series[1].countedDays, 0);
    assert.equal(series[1].deficitTotal, null);
    assert.equal(series[1].macros.calories, null);

    // Ignored day
    assert.equal(series[2].countedDays, 0);
    assert.equal(series[2].deficitTotal, null);
    assert.equal(series[2].macros.protein, null);

    // Valid surplus day
    assert.equal(series[3].countedDays, 1);
    assert.equal(series[3].deficitTotal, -200);
    assert.equal(series[3].hasEstimation, true);

    const kpis = computeDeficitKpis({
      profile,
      dailyMacros: [
        makeRow('2026-12-14', 1840, 120, 2, false),
        makeRow('2026-12-15', 0, 0, 0, false),
        makeRow('2026-12-16', 3200, 180, 3, true),
        makeRow('2026-12-17', 2540, 100, 2, true),
      ],
      daySettings: [
        { profile_id: 'p1', local_date: '2026-12-16', is_ignored: true, reason: null },
      ],
      weightLogs: [],
      startDate: '2026-12-14',
      endDate: '2026-12-17',
      scale: 'S',
    });
    assert.equal(kpis.countedDays, 2);
    assert.equal(kpis.totalDays, 4);
    assert.equal(kpis.totalDeficitKcal, 300); // +500 + (-200)
    assert.equal(kpis.avgDeficitPerCountedDay, 150);
  });

  it('aggregates by ISO week (6M) and month (A) with Total/Avg deficit, avg macros, and last known weight', () => {
    // 2026-12-14 is Monday, 2026-12-20 is Sunday (same ISO week)
    assert.equal(getIsoWeekKey('2026-12-14'), getIsoWeekKey('2026-12-20'));
    assert.notEqual(getIsoWeekKey('2026-12-20'), getIsoWeekKey('2026-12-21'));

    const rows: DailyMacroRow[] = [
      makeRow('2026-11-28', 1940, 110, 2), // Nov: deficit +400
      makeRow('2026-12-14', 1840, 100, 2), // Dec W1: deficit +500
      makeRow('2026-12-16', 2040, 140, 2, true), // Dec W1: deficit +300
    ];
    const weights = [
      { id: 'w1', profile_id: 'p1', weight_kg: 99.5, local_date: '2026-12-14', recorded_at: '2026-12-14T08:00:00Z' },
      { id: 'w2', profile_id: 'p1', weight_kg: 98.2, local_date: '2026-12-16', recorded_at: '2026-12-16T08:00:00Z' },
    ];

    const weekly = buildTrendsSeries({
      profile,
      dailyMacros: rows,
      daySettings: [],
      weightLogs: weights,
      startDate: '2026-12-14',
      endDate: '2026-12-20',
      scale: '6M',
    });
    assert.equal(weekly.length, 1);
    assert.equal(weekly[0].countedDays, 2);
    assert.equal(weekly[0].totalDays, 7);
    assert.equal(weekly[0].hasEstimation, true);
    // 14th weight 99.5 -> BMR 1945 -> Socle 2334 -> deficit = 494
    // 16th weight 98.2 -> BMR 1932 -> Socle 2318 -> deficit = 278
    assert.equal(weekly[0].deficitTotal, 772);
    assert.equal(weekly[0].deficitAvg, 386);
    assert.equal(weekly[0].macros.protein, 120); // average (100+140)/2
    assert.equal(weekly[0].weightKg, 98.2);     // last weight in week

    const monthly = buildTrendsSeries({
      profile,
      dailyMacros: rows,
      daySettings: [],
      weightLogs: weights,
      startDate: '2026-11-28',
      endDate: '2026-12-20',
      scale: 'A',
    });
    assert.equal(monthly.length, 2);
    assert.equal(monthly[0].key, '2026-11');
    assert.equal(monthly[0].countedDays, 1);
    assert.equal(monthly[0].deficitTotal, 400);
    assert.equal(monthly[0].weightKg, null); // never replaced by 0
    assert.equal(monthly[1].key, '2026-12');
    assert.equal(monthly[1].countedDays, 2);
    assert.equal(monthly[1].macros.protein, 120);
    assert.equal(monthly[1].weightKg, 98.2);
  });

  it('normalizes multi-macros to index 100 across min+max, max only, min only, none, and divide-by-zero', () => {
    // min + max: min=80, center=100, max=120, 0=0
    assert.equal(normalizeMacroValue(100, { min: 100, max: 200 }, null), 80);
    assert.equal(normalizeMacroValue(150, { min: 100, max: 200 }, null), 100);
    assert.equal(normalizeMacroValue(200, { min: 100, max: 200 }, null), 120);
    assert.equal(normalizeMacroValue(0, { min: 100, max: 200 }, null), 0);
    assert.equal(normalizeMacroValue(250, { min: 100, max: 200 }, null), 140);

    // max only
    assert.equal(normalizeMacroValue(50, { min: null, max: 100 }, null), 50);
    assert.equal(normalizeMacroValue(100, { min: null, max: 100 }, null), 100);
    assert.equal(normalizeMacroValue(120, { min: null, max: 100 }, null), 120);
    assert.equal(normalizeMacroValue(0, { min: null, max: 0 }, null), 0);

    // min only
    assert.equal(normalizeMacroValue(40, { min: 80, max: null }, null), 50);
    assert.equal(normalizeMacroValue(80, { min: 80, max: null }, null), 100);
    assert.equal(normalizeMacroValue(120, { min: 80, max: null }, null), 150);
    assert.equal(normalizeMacroValue(10, { min: 0, max: null }, null), 100);

    // none -> fallback to period average
    assert.equal(normalizeMacroValue(150, { min: null, max: null }, 100), 150);
    assert.equal(normalizeMacroValue(100, { min: null, max: null }, 0), 0);
    assert.equal(normalizeMacroValue(null, { min: 100, max: 200 }, 150), null);

    // buildMacroChartSeries switches cleanly between raw and normalized
    const buckets = buildTrendsSeries({
      profile,
      dailyMacros: [makeRow('2026-12-20', 2000, 120)],
      daySettings: [],
      weightLogs: [],
      startDate: '2026-12-20',
      endDate: '2026-12-20',
      scale: 'S',
    });
    const targets = {
      calories: { min: null, max: 2340 },
      protein: { min: 80, max: null },
      carbs: { min: 200, max: 300 },
      sugars: { min: null, max: null },
      added_sugars: { min: null, max: 50 },
      fat: { min: 50, max: 90 },
      saturated_fat: { min: null, max: 25 },
      fiber: { min: 25, max: null },
      salt: { min: null, max: 5 },
    };
    const rawRes = buildMacroChartSeries(buckets, ['calories'], targets);
    assert.equal(rawRes.mode, 'raw');
    assert.equal(rawRes.data[0].plotted.calories, 2000);
    assert.equal(rawRes.referenceLine?.y, 2340);

    const addedSugarRes = buildMacroChartSeries(buckets, ['added_sugars'], targets);
    assert.equal(addedSugarRes.mode, 'raw');
    assert.equal(addedSugarRes.data[0].raw.sugars, 30);
    assert.equal(addedSugarRes.data[0].raw.added_sugars, 15);
    assert.equal(addedSugarRes.referenceLine?.y, 50);

    const normRes = buildMacroChartSeries(buckets, ['calories', 'carbs'], targets);
    assert.equal(normRes.mode, 'normalized');
    assert.deepEqual(normRes.referenceBand, { y1: 80, y2: 120 });
    assert.equal(normRes.data[0].raw.calories, 2000); // true value preserved for tooltip
    assert.equal(normRes.data[0].plotted.carbs, 80);  // 200 === min -> 80
  });
});

describe('sugar_source & computeAddedSugars', () => {
  it('applies natural = 0%, mixed = 50%, added = 100%, and safe fallback', () => {
    assert.equal(computeAddedSugars(12, 'natural'), 0);
    assert.equal(computeAddedSugars(12, 'mixed'), 6);
    assert.equal(computeAddedSugars(12, 'added'), 12);
    assert.equal(computeAddedSugars(10, null), 10);
    assert.equal(computeAddedSugars(10, undefined), 10);
    assert.equal(computeAddedSugars(-5, 'added'), 0);
    assert.equal(computeAddedSugars(Number.NaN, 'mixed'), 0);
  });

  it('sums estimated added sugars accurately across mixed sources', () => {
    const total = sumAddedSugars([
      { sugars: 15, sugar_source: 'natural' }, // 0
      { sugars: 12, sugar_source: 'mixed' },   // 6
      { sugars: 10, sugar_source: 'added' },   // 10
    ]);
    assert.equal(total, 16);
  });
});
