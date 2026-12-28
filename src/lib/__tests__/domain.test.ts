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
  areUnitsCompatibleForProRata,
  buildAnchorFromQuantityAndMacros,
  buildDraftMealItemFromFood,
  buildLastConsumedMaps,
  buildMealItemsFromRecipe,
  calculateProRataMacros,
  computeAddedSugars,
  computeFoodCascadeMacros,
  computeRecipeStats,
  filterAndSortFoods,
  filterMealTitleSuggestions,
  formatFoodDefaultBadge,
  getDefaultMealTitleForTime,
  getDefaultQuantityForFood,
  getRankedCatalogEntries,
  isAutoMealTitle,
  normalizeCatalogSearchText,
  normalizeFoodDefaults,
  normalizeFoodType,
  normalizePastItemToManualDraft,
  parseDecimalInput,
  rescaleItemMacros,
  resolveItemMacroAnchor,
  scoreCatalogMatch,
  sumAddedSugars,
  updateDraftItemQuantity,
} from '../nutrition';
import { validateBackupPayload } from '../dataStore';
import {
  AI_FOOD_JSON_PROMPT,
  AI_ITEM_UPDATE_JSON_PROMPT,
  AI_MEAL_JSON_PROMPT,
  applyItemUpdateJsonToModalState,
  buildDraftMealItemsFromMealJson,
  formatMealImportToast,
  mergeMealJsonImportIntoDraft,
  parseAiFoodJson,
  parseItemUpdateJsonImport,
  parseMealJsonImport,
} from '../aiJson';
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
        default_quantity: null,
        default_label: null,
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
        default_quantity: null,
        default_label: null,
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
        default_quantity: null,
        default_label: null,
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

describe('aiJson - meal import', () => {
  const sampleOilItem = {
    name: 'Huile de cuisson (olive estimée)',
    food_type: 'solid',
    ref_basis: 'per_100',
    quantity: 15,
    unit: 'g',
    is_exact: false,
    sugar_source: 'natural',
    protein: 0,
    calories: 884,
    carbs: 0,
    sugars: 0,
    fat: 100,
    saturated_fat: 14,
    fiber: 0,
    salt: 0,
  };

  const sampleChickenItem = {
    name: 'Blanc de poulet cuit',
    food_type: 'solid',
    ref_basis: 'per_100',
    quantity: 180,
    unit: 'g',
    is_exact: false,
    sugar_source: 'natural',
    protein: 31,
    calories: 165,
    carbs: 0,
    sugars: 0,
    fat: 3.6,
    saturated_fat: 1,
    fiber: 0,
    salt: 0.1,
  };

  it('parses valid meal JSON with meal_name, without meal_name, inside markdown fences, and defaults missing optional keys', () => {
    const fenced = [
      '```json',
      JSON.stringify({
        meal_name: 'Poulet poêlé et huile',
        items: [
          { ...sampleChickenItem, categories: ['Protéiné'] },
          sampleOilItem,
        ],
      }),
      '```',
    ].join('\n');

    const res1 = parseMealJsonImport(fenced);
    assert.equal(res1.ok, true);
    if (res1.ok) {
      assert.equal(res1.data.mealName, 'Poulet poêlé et huile');
      assert.equal(res1.data.items.length, 2);
      assert.equal(res1.data.items[0].name, 'Blanc de poulet cuit');
      assert.equal(res1.data.items[1].quantity, 15);
    }

    // Without meal_name, without sugar_source (-> 'added'), without is_exact (-> false)
    const minimalItem = {
      name: 'Tartine confiture',
      food_type: 'solid',
      ref_basis: 'per_unit',
      quantity: 2,
      unit: 'unité',
      protein: 2,
      calories: 110,
      carbs: 22,
      sugars: 12,
      fat: 1,
      saturated_fat: 0.2,
      fiber: 1,
      salt: 0.3,
    };
    const res2 = parseMealJsonImport(JSON.stringify({ items: [minimalItem] }));
    assert.equal(res2.ok, true);
    if (res2.ok) {
      assert.equal(res2.data.mealName, null);
      assert.equal(res2.data.items.length, 1);
      assert.equal(res2.data.items[0].sugar_source, 'added');
      assert.equal(res2.data.items[0].is_exact, false);
      assert.equal(res2.data.items[0].ref_basis, 'per_unit');
      assert.equal(res2.data.items[0].unit, 'unité');
    }
  });

  it('strictly rejects invalid payloads, mismatches, and single-food JSON with an explicit message', () => {
    assert.equal(parseMealJsonImport('').ok, false);
    assert.equal(parseMealJsonImport('not json').ok, false);
    assert.equal(parseMealJsonImport('[]').ok, false);
    assert.equal(parseMealJsonImport(JSON.stringify({ items: [] })).ok, false);

    // Explicit single-food JSON rejection
    const singleFood = parseMealJsonImport(
      JSON.stringify({ name: 'Pomme', calories: 52, protein: 0.3 }),
    );
    assert.equal(singleFood.ok, false);
    if (!singleFood.ok) {
      assert.equal(
        singleFood.error,
        "Ce JSON décrit un seul aliment. Utilise l'onglet Manuel ou un JSON de repas avec { meal_name, items }.",
      );
    }

    // quantity <= 0
    assert.equal(
      parseMealJsonImport(
        JSON.stringify({ items: [{ ...sampleChickenItem, quantity: 0 }] }),
      ).ok,
      false,
    );
    assert.equal(
      parseMealJsonImport(
        JSON.stringify({ items: [{ ...sampleChickenItem, quantity: -10 }] }),
      ).ok,
      false,
    );

    // Negative or non-numeric macro
    assert.equal(
      parseMealJsonImport(
        JSON.stringify({ items: [{ ...sampleChickenItem, fat: -1 }] }),
      ).ok,
      false,
    );
    assert.equal(
      parseMealJsonImport(
        JSON.stringify({ items: [{ ...sampleChickenItem, protein: '31' }] }),
      ).ok,
      false,
    );

    // 'liquid' is silently normalized to 'drink' across parsers
    const liquidInMeal = parseMealJsonImport(
      JSON.stringify({
        items: [
          {
            ...sampleChickenItem,
            food_type: 'liquid',
            unit: 'ml',
          },
        ],
      }),
    );
    assert.equal(liquidInMeal.ok, true);
    if (liquidInMeal.ok) {
      assert.equal(liquidInMeal.data.items[0].food_type, 'drink');
    }

    // Invalid enums
    assert.equal(
      parseMealJsonImport(
        JSON.stringify({ items: [{ ...sampleChickenItem, food_type: 'gel' }] }),
      ).ok,
      false,
    );
    assert.equal(
      parseMealJsonImport(
        JSON.stringify({ items: [{ ...sampleChickenItem, ref_basis: 'per_serving' }] }),
      ).ok,
      false,
    );
    assert.equal(
      parseMealJsonImport(
        JSON.stringify({ items: [{ ...sampleChickenItem, unit: 'portion' }] }),
      ).ok,
      false,
    );
    assert.equal(
      parseMealJsonImport(
        JSON.stringify({ items: [{ ...sampleChickenItem, sugar_source: 'unknown' }] }),
      ).ok,
      false,
    );

    // Coherence between ref_basis and unit
    assert.equal(
      parseMealJsonImport(
        JSON.stringify({
          items: [{ ...sampleChickenItem, ref_basis: 'per_unit', unit: 'g' }],
        }),
      ).ok,
      false,
    );
    assert.equal(
      parseMealJsonImport(
        JSON.stringify({
          items: [{ ...sampleChickenItem, ref_basis: 'per_100', unit: 'unité' }],
        }),
      ).ok,
      false,
    );
  });

  it('appends imported items to an existing draft without replacing items, title, or estimation flag', () => {
    const exactParsed = parseMealJsonImport(
      JSON.stringify({
        meal_name: 'Déjeuner importé',
        items: [{ ...sampleChickenItem, is_exact: true }],
      }),
    );
    assert.equal(exactParsed.ok, true);
    if (!exactParsed.ok) return;

    // 1. Empty draft with all-exact import -> fills title, isExact = true
    const emptyMerge = mergeMealJsonImportIntoDraft({
      existingItems: [],
      existingTitle: '',
      existingIsExact: false,
      imported: exactParsed.data,
    });
    assert.equal(emptyMerge.wasEmptyDraft, true);
    assert.equal(emptyMerge.items.length, 1);
    assert.equal(emptyMerge.mealTitle, 'Déjeuner importé');
    assert.equal(emptyMerge.isExact, true);
    assert.equal(emptyMerge.items[0].food_id, null);
    assert.equal(emptyMerge.items[0].recipe_id, null);
    assert.equal(formatMealImportToast(emptyMerge), 'Repas importé : 1 aliment');

    // 1b. Empty draft WITH existing title -> keeps existing title untouched
    const emptyDraftWithTitle = mergeMealJsonImportIntoDraft({
      existingItems: [],
      existingTitle: 'Petit-déjeuner perso',
      existingIsExact: true,
      imported: exactParsed.data,
    });
    assert.equal(emptyDraftWithTitle.mealTitle, 'Petit-déjeuner perso');

    // 2. Existing draft with title & already exact + estimated import -> appends, keeps title, switches isExact to false
    const estParsed = parseMealJsonImport(
      JSON.stringify({
        meal_name: 'Autre titre ignoré',
        items: [sampleChickenItem, sampleOilItem],
      }),
    );
    assert.equal(estParsed.ok, true);
    if (!estParsed.ok) return;

    const appendMerge = mergeMealJsonImportIntoDraft({
      existingItems: emptyMerge.items,
      existingTitle: 'Mon titre existant',
      existingIsExact: true,
      imported: estParsed.data,
    });
    assert.equal(appendMerge.wasEmptyDraft, false);
    assert.equal(appendMerge.items.length, 3);
    assert.equal(appendMerge.items[0].clientId, emptyMerge.items[0].clientId);
    assert.equal(appendMerge.mealTitle, 'Mon titre existant');
    assert.equal(appendMerge.isExact, false);
    assert.equal(
      formatMealImportToast(appendMerge),
      '2 aliments ajoutés à la suite du repas (dont estimation)',
    );

    // 3. Double paste of same JSON yields distinct clientIds
    const secondPaste = mergeMealJsonImportIntoDraft({
      existingItems: appendMerge.items,
      existingTitle: '',
      existingIsExact: false,
      imported: exactParsed.data,
    });
    const ids = secondPaste.items.map((it) => it.clientId);
    assert.equal(new Set(ids).size, ids.length);
    assert.equal(secondPaste.isExact, false); // keeps existing false even when new import is exact
    assert.equal(secondPaste.mealTitle, 'Déjeuner importé'); // fills empty title
  });

  it('computes exact pro rata macros and preserves baseQuantity/baseMacros for later rescaling', () => {
    const parsed = parseMealJsonImport(
      JSON.stringify({
        meal_name: 'Huile et oeufs',
        items: [
          sampleOilItem,
          {
            name: 'Oeuf dur',
            food_type: 'solid',
            ref_basis: 'per_unit',
            quantity: 2,
            unit: 'unité',
            is_exact: true,
            sugar_source: 'natural',
            protein: 6.3,
            calories: 77,
            carbs: 0.6,
            sugars: 0.5,
            fat: 5.3,
            saturated_fat: 1.6,
            fiber: 0,
            salt: 0.12,
          },
        ],
      }),
    );
    assert.equal(parsed.ok, true);
    if (!parsed.ok) return;

    const draftItems = buildDraftMealItemsFromMealJson(parsed.data);
    const oil = draftItems[0];
    // scaleMacros rounds calories to 0 decimals: 884 * 0.15 = 132.6 -> 133 kcal
    assert.equal(oil.baseQuantity, 100);
    assert.equal(oil.baseMacros.calories, 884);
    assert.equal(oil.baseMacros.fat, 100);
    assert.equal(oil.baseMacros.saturated_fat, 14);
    assert.equal(oil.calories, 133);
    assert.equal(oil.fat, 15);
    assert.equal(oil.saturated_fat, 2.1);

    // Rescaling oil to 0 then 30g stays exact using stored baseQuantity/baseMacros
    assert.equal(rescaleItemMacros(oil.baseQuantity, oil.baseMacros, 0).fat, 0);
    const oil30 = rescaleItemMacros(oil.baseQuantity, oil.baseMacros, 30);
    assert.equal(oil30.fat, 30);
    assert.equal(oil30.saturated_fat, 4.2);

    const eggs = draftItems[1];
    assert.equal(eggs.baseQuantity, 1);
    assert.equal(eggs.baseMacros.calories, 77);
    assert.equal(eggs.calories, 154);
    assert.equal(eggs.protein, 12.6);
    assert.equal(eggs.salt, 0.24);
    assert.equal(rescaleItemMacros(eggs.baseQuantity, eggs.baseMacros, 3).calories, 231);
  });

  it('includes all strict rules in AI_MEAL_JSON_PROMPT and forbids micronutrients', () => {
    assert.match(AI_MEAL_JSON_PROMPT, /meal_name/);
    assert.match(AI_MEAL_JSON_PROMPT, /"items"/);
    assert.match(AI_MEAL_JSON_PROMPT, /"food_type"/);
    assert.match(AI_MEAL_JSON_PROMPT, /"solid"/);
    assert.match(AI_MEAL_JSON_PROMPT, /"drink"/);
    assert.match(AI_MEAL_JSON_PROMPT, /jamais "liquid"/i);
    assert.match(AI_MEAL_JSON_PROMPT, /per_100/);
    assert.match(AI_MEAL_JSON_PROMPT, /per_unit/);
    assert.match(AI_MEAL_JSON_PROMPT, /fourchette haute/i);
    assert.match(AI_MEAL_JSON_PROMPT, /protein/);
    assert.match(AI_MEAL_JSON_PROMPT, /fiber/);
    assert.match(AI_MEAL_JSON_PROMPT, /saturated_fat/);
    assert.match(AI_MEAL_JSON_PROMPT, /Huile de cuisson \(olive estimée\)/);
    assert.match(AI_MEAL_JSON_PROMPT, /"quantity": 15/);
    assert.match(AI_MEAL_JSON_PROMPT, /"calories": 884/);
    assert.match(AI_MEAL_JSON_PROMPT, /4 × protein \+ 4 × carbs \+ 9 × fat ≈ calories/);
    assert.doesNotMatch(
      AI_MEAL_JSON_PROMPT,
      /vitamin|iron|calcium|magnesium|zinc/i,
    );
  });
});

describe('item edit: normalizeFoodType, pro rata anchor, JSON update & undo', () => {
  const sampleUpdatePayload = {
    food_type: 'solid',
    ref_basis: 'per_100',
    sugar_source: 'natural',
    protein: 20,
    calories: 160,
    carbs: 10,
    sugars: 2,
    fat: 4,
    saturated_fat: 1,
    fiber: 3,
    salt: 0.5,
  };

  it('normalizes food_type silently ("liquid" -> "drink") and rejects invalid values', () => {
    assert.equal(normalizeFoodType('solid'), 'solid');
    assert.equal(normalizeFoodType('drink'), 'drink');
    assert.equal(normalizeFoodType('liquid'), 'drink');
    assert.equal(normalizeFoodType(' Liquid '), 'drink');
    assert.equal(normalizeFoodType('SOLID'), 'solid');
    assert.equal(normalizeFoodType('gel'), null);
    assert.equal(normalizeFoodType(123), null);
    assert.equal(normalizeFoodType(null), null);
    assert.equal(normalizeFoodType(undefined), null);

    // Also verifies existing single-food parser uses normalizeFoodType
    const manualLiquid = parseAiFoodJson(
      JSON.stringify({
        name: 'Jus orange',
        food_type: 'liquid',
        ref_basis: 'per_100',
        calories: 45,
      }),
    );
    assert.equal(manualLiquid.ok, true);
    if (manualLiquid.ok) {
      assert.equal(manualLiquid.data.food_type, 'drink');
    }
  });

  it('parses targeted item update JSON (11 keys, fences, liquid->drink, defaults, ignores extras, rejects meal/invalid)', () => {
    // Minimal 11 keys inside markdown fences with 'liquid'
    const fenced = [
      '```json',
      JSON.stringify({
        ...sampleUpdatePayload,
        food_type: ' Liquid ',
      }),
      '```',
    ].join('\n');
    const res1 = parseItemUpdateJsonImport(fenced);
    assert.equal(res1.ok, true);
    if (res1.ok) {
      assert.equal(res1.data.food_type, 'drink');
      assert.equal(res1.data.ref_basis, 'per_100');
      assert.equal(res1.data.sugar_source, 'natural');
      assert.equal(res1.data.calories, 160);
    }

    // Without sugar_source (-> 'added') and without ref_basis (-> null), with extra keys ignored
    const legacy = parseItemUpdateJsonImport(
      JSON.stringify({
        name: 'Ignoré',
        categories: ['Repas'],
        quantity: 999,
        unit: 'g',
        is_exact: true,
        food_type: 'solid',
        protein: 10,
        calories: 100,
        carbs: 10,
        sugars: 5,
        fat: 2,
        saturated_fat: 0.5,
        fiber: 1,
        salt: 0.2,
      }),
    );
    assert.equal(legacy.ok, true);
    if (legacy.ok) {
      assert.equal(legacy.data.sugar_source, 'added');
      assert.equal(legacy.data.ref_basis, null);
      assert.equal('name' in legacy.data, false);
      assert.equal('quantity' in legacy.data, false);
    }

    // Rejects full meal JSON with items array
    const mealPayload = parseItemUpdateJsonImport(
      JSON.stringify({ meal_name: 'Repas', items: [sampleUpdatePayload] }),
    );
    assert.equal(mealPayload.ok, false);
    if (!mealPayload.ok) {
      assert.match(mealPayload.error, /repas complet/i);
    }

    // Rejects negative / NaN / string macros
    assert.equal(
      parseItemUpdateJsonImport(
        JSON.stringify({ ...sampleUpdatePayload, fat: -0.1 }),
      ).ok,
      false,
    );
    assert.equal(
      parseItemUpdateJsonImport(
        JSON.stringify({ ...sampleUpdatePayload, protein: '20' }),
      ).ok,
      false,
    );
    assert.equal(
      parseItemUpdateJsonImport(
        JSON.stringify({ ...sampleUpdatePayload, food_type: 'gel' }),
      ).ok,
      false,
    );
  });

  it('enforces ref_basis compatibility vs current modal unit', () => {
    const baseState = {
      foodType: 'solid' as const,
      sugarSource: 'added' as const,
      macros: {
        protein: '10',
        calories: '100',
        carbs: '10',
        sugars: '2',
        fat: '2',
        saturated_fat: '0.5',
        fiber: '1',
        salt: '0.1',
      },
      anchorQuantity: 100,
      anchorMacros: {
        protein: 10,
        calories: 100,
        carbs: 10,
        sugars: 2,
        fat: 2,
        saturated_fat: 0.5,
        fiber: 1,
        salt: 0.1,
      },
      recalculateProRata: true,
    };

    const per100 = parseItemUpdateJsonImport(JSON.stringify(sampleUpdatePayload));
    assert.equal(per100.ok, true);
    if (!per100.ok) return;

    // Compatible: per_100 on 180 g
    const okGrams = applyItemUpdateJsonToModalState({
      currentState: baseState,
      currentQuantity: 180,
      currentUnit: 'g',
      imported: per100.data,
    });
    assert.equal(okGrams.ok, true);
    if (okGrams.ok) {
      assert.equal(okGrams.nextState.anchorQuantity, 100);
      assert.equal(okGrams.nextState.macros.calories, '288'); // 160 * 1.8
      assert.equal(okGrams.nextState.macros.protein, '36'); // 20 * 1.8
    }

    // Incompatible: per_100 on 2 unités
    const badUnits = applyItemUpdateJsonToModalState({
      currentState: baseState,
      currentQuantity: 2,
      currentUnit: 'unité',
      imported: per100.data,
    });
    assert.equal(badUnits.ok, false);
    if (!badUnits.ok) {
      assert.match(badUnits.error, /Base incompatible.*100 g\/ml/i);
    }

    const perUnit = parseItemUpdateJsonImport(
      JSON.stringify({ ...sampleUpdatePayload, ref_basis: 'per_unit', calories: 75 }),
    );
    assert.equal(perUnit.ok, true);
    if (!perUnit.ok) return;

    // Compatible: per_unit on 2 unités
    const okUnits = applyItemUpdateJsonToModalState({
      currentState: baseState,
      currentQuantity: 2,
      currentUnit: 'unité',
      imported: perUnit.data,
    });
    assert.equal(okUnits.ok, true);
    if (okUnits.ok) {
      assert.equal(okUnits.nextState.anchorQuantity, 1);
      assert.equal(okUnits.nextState.macros.calories, '150'); // 75 * 2
    }

    // Incompatible: per_unit on 180 g
    const badGrams = applyItemUpdateJsonToModalState({
      currentState: baseState,
      currentQuantity: 180,
      currentUnit: 'g',
      imported: perUnit.data,
    });
    assert.equal(badGrams.ok, false);
    if (!badGrams.ok) {
      assert.match(badGrams.error, /Base incompatible.*1 unité/i);
    }
  });

  it('rescales losslessly across 0, hydrates missing anchors, updates anchor on manual edit, and preserves anchor after modal save', () => {
    // 1. Unit compatibility check
    assert.equal(areUnitsCompatibleForProRata('g', 'ml'), true);
    assert.equal(areUnitsCompatibleForProRata('unité', 'portion'), true);
    assert.equal(areUnitsCompatibleForProRata('g', 'unité'), false);
    assert.equal(areUnitsCompatibleForProRata('ml', 'portion'), false);

    // 2. Hydrates missing/invalid baseQuantity before rescaling
    const unhydrated = {
      name: 'Riz cuit',
      food_type: 'solid' as const,
      quantity: 200,
      unit: 'g',
      is_exact: true,
      sugar_source: 'natural' as const,
      protein: 6,
      calories: 260,
      carbs: 56,
      sugars: 0,
      fat: 0.6,
      saturated_fat: 0.2,
      fiber: 1,
      salt: 0,
      baseQuantity: 0, // missing / invalid guardrail
      baseMacros: {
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
    const atZero = updateDraftItemQuantity(unhydrated, 0);
    assert.equal(atZero.calories, 0);
    assert.equal(atZero.baseQuantity, 100);
    assert.equal(atZero.baseMacros.calories, 130); // hydrated per 100 g

    const at250 = updateDraftItemQuantity(atZero, 250);
    assert.equal(at250.calories, 325);
    assert.equal(at250.protein, 7.5);
    assert.equal(at250.baseQuantity, 100);

    // 3. Manual macro edit updates anchor (e.g. 200 g -> 400 kcal => 200 kcal / 100 g)
    const editedAnchor = buildAnchorFromQuantityAndMacros(
      200,
      'g',
      {
        protein: 40,
        calories: 400,
        carbs: 20,
        sugars: 2,
        fat: 10,
        saturated_fat: 2,
        fiber: 4,
        salt: 1,
      },
    );
    assert.equal(editedAnchor.anchorQuantity, 100);
    assert.equal(editedAnchor.anchorMacros.calories, 200);

    // 4. applyManualMacroEdit preserves explicit anchor from EditItemMacrosModal -> inline quick qty edit
    const savedFromModal = applyManualMacroEdit(at250, {
      name: 'Riz enrichi',
      food_type: 'solid',
      quantity: 200,
      unit: 'g',
      is_exact: false,
      sugar_source: 'mixed',
      protein: 40,
      calories: 400,
      carbs: 20,
      sugars: 2,
      fat: 10,
      saturated_fat: 2,
      fiber: 4,
      salt: 1,
      baseQuantity: editedAnchor.anchorQuantity,
      baseMacros: editedAnchor.anchorMacros,
    });
    assert.equal(savedFromModal.baseQuantity, 100);
    assert.equal(savedFromModal.baseMacros.calories, 200);
    const afterQuickEdit = updateDraftItemQuantity(savedFromModal, 150);
    assert.equal(afterQuickEdit.calories, 300);
    assert.equal(afterQuickEdit.protein, 30);

    // 5. resolveItemMacroAnchor normalizes existing g item cleanly
    const resolved = resolveItemMacroAnchor({
      quantity: 150,
      unit: 'g',
      protein: 30,
      calories: 240,
      carbs: 0,
      sugars: 0,
      fat: 6,
      saturated_fat: 1.5,
      fiber: 0,
      salt: 0.3,
    });
    assert.equal(resolved.anchorQuantity, 100);
    assert.equal(resolved.anchorMacros.calories, 160);
    assert.equal(resolved.anchorMacros.protein, 20);
  });

  it('captures an immutable snapshot allowing exact undo after JSON import', () => {
    const initialState = {
      foodType: 'solid' as const,
      sugarSource: 'natural' as const,
      macros: {
        protein: '30',
        calories: '165',
        carbs: '0',
        sugars: '0',
        fat: '3.6',
        saturated_fat: '1',
        fiber: '0',
        salt: '0.1',
      },
      anchorQuantity: 100,
      anchorMacros: {
        protein: 30,
        calories: 165,
        carbs: 0,
        sugars: 0,
        fat: 3.6,
        saturated_fat: 1,
        fiber: 0,
        salt: 0.1,
      },
      recalculateProRata: true,
    };

    const parsed = parseItemUpdateJsonImport(
      JSON.stringify({
        ...sampleUpdatePayload,
        food_type: 'liquid',
        sugar_source: 'added',
        calories: 250,
      }),
    );
    assert.equal(parsed.ok, true);
    if (!parsed.ok) return;

    const applied = applyItemUpdateJsonToModalState({
      currentState: initialState,
      currentQuantity: 100,
      currentUnit: 'ml',
      imported: parsed.data,
    });
    assert.equal(applied.ok, true);
    if (!applied.ok) return;

    assert.equal(applied.nextState.foodType, 'drink');
    assert.equal(applied.nextState.sugarSource, 'added');
    assert.equal(applied.nextState.macros.calories, '250');

    // Snapshot preserves exact pre-import state even after mutating nextState
    applied.nextState.macros.calories = '999';
    applied.nextState.anchorMacros.calories = 999;
    assert.deepEqual(applied.snapshot, initialState);
  });

  it('verifies AI_ITEM_UPDATE_JSON_PROMPT rules (solid/drink, no liquid, per_100, high est, no oil, no injected values)', () => {
    assert.match(AI_ITEM_UPDATE_JSON_PROMPT, /"food_type"/);
    assert.match(AI_ITEM_UPDATE_JSON_PROMPT, /"solid"/);
    assert.match(AI_ITEM_UPDATE_JSON_PROMPT, /"drink"/);
    assert.match(AI_ITEM_UPDATE_JSON_PROMPT, /jamais "liquid"/i);
    assert.match(AI_ITEM_UPDATE_JSON_PROMPT, /per_100/);
    assert.match(AI_ITEM_UPDATE_JSON_PROMPT, /fourchette haute/i);
    assert.match(AI_ITEM_UPDATE_JSON_PROMPT, /4 × protein \+ 4 × carbs \+ 9 × fat ≈ calories/);
    assert.match(AI_ITEM_UPDATE_JSON_PROMPT, /Aliment à analyser :\s*$/);
    assert.doesNotMatch(AI_ITEM_UPDATE_JSON_PROMPT, /huile de cuisson/i);
    assert.doesNotMatch(
      AI_ITEM_UPDATE_JSON_PROMPT,
      /vitamin|iron|calcium|magnesium|zinc/i,
    );
    assert.doesNotMatch(AI_ITEM_UPDATE_JSON_PROMPT, /poulet|brocoli|riz basmati/i);
  });
});

describe('food default_quantity & default_label', () => {
  it('formats default portion badges cleanly and returns null when quantity is absent', () => {
    assert.equal(
      formatFoodDefaultBadge({
        default_quantity: 250,
        default_label: null,
        food_type: 'drink',
        ref_basis: 'per_100',
      }),
      '[250ml]',
    );
    assert.equal(
      formatFoodDefaultBadge({
        default_quantity: 250,
        default_label: '1 canette',
        food_type: 'drink',
        ref_basis: 'per_100',
      }),
      '[250ml · 1 canette]',
    );
    assert.equal(
      formatFoodDefaultBadge({
        default_quantity: 30,
        default_label: null,
        food_type: 'solid',
        ref_basis: 'per_100',
      }),
      '[30g]',
    );
    assert.equal(
      formatFoodDefaultBadge({
        default_quantity: 12.5,
        default_label: null,
        food_type: 'solid',
        ref_basis: 'per_100',
      }),
      '[12,5g]',
    );
    assert.equal(
      formatFoodDefaultBadge({
        default_quantity: 1,
        default_label: '1 barre',
        food_type: 'solid',
        ref_basis: 'per_unit',
      }),
      '[1 unité · 1 barre]',
    );
    assert.equal(
      formatFoodDefaultBadge({
        default_quantity: 2,
        default_label: null,
        food_type: 'solid',
        ref_basis: 'per_unit',
      }),
      '[2 unités]',
    );
    assert.equal(
      formatFoodDefaultBadge({
        default_quantity: null,
        default_label: '1 canette',
        food_type: 'drink',
        ref_basis: 'per_100',
      }),
      null,
    );
  });

  it('resolves getDefaultQuantityForFood with fallback to 100 or 1', () => {
    assert.equal(
      getDefaultQuantityForFood({ default_quantity: 250, ref_basis: 'per_100' }),
      250,
    );
    assert.equal(
      getDefaultQuantityForFood({ default_quantity: null, ref_basis: 'per_100' }),
      100,
    );
    assert.equal(
      getDefaultQuantityForFood({ default_quantity: null, ref_basis: 'per_unit' }),
      1,
    );
    assert.deepEqual(normalizeFoodDefaults(null, '1 pot'), {
      default_quantity: null,
      default_label: null,
    });
    assert.deepEqual(normalizeFoodDefaults('12,5', '  1 tranche  '), {
      default_quantity: 12.5,
      default_label: '1 tranche',
    });
  });

  it('parses 15-key AI food JSON, keeps 12/13-key backwards compatibility, and rejects invalid default_quantity', () => {
    const full15 = parseAiFoodJson(
      JSON.stringify({
        name: 'Red Bull',
        food_type: 'liquid',
        ref_basis: 'per_100',
        sugar_source: 'added',
        categories: ['Plaisir Boisson'],
        default_quantity: 250,
        default_label: '1 canette',
        protein: 0,
        calories: 45,
        carbs: 11,
        sugars: 11,
        fat: 0,
        saturated_fat: 0,
        fiber: 0,
        salt: 0.1,
      }),
    );
    assert.equal(full15.ok, true);
    if (full15.ok) {
      assert.equal(full15.data.food_type, 'drink'); // silent liquid -> drink
      assert.equal(full15.data.default_quantity, 250);
      assert.equal(full15.data.default_label, '1 canette');
    }

    // Legacy 12-key JSON without default_quantity/default_label/sugar_source
    const legacy = parseAiFoodJson(
      JSON.stringify({
        name: 'Skyr',
        food_type: 'solid',
        ref_basis: 'per_100',
        categories: ['Protéiné'],
        protein: 11,
        calories: 63,
        carbs: 4,
        sugars: 4,
        fat: 0.2,
        saturated_fat: 0.1,
        fiber: 0,
        salt: 0.1,
      }),
    );
    assert.equal(legacy.ok, true);
    if (legacy.ok) {
      assert.equal(legacy.data.default_quantity, null);
      assert.equal(legacy.data.default_label, null);
      assert.equal(legacy.data.sugar_source, 'added');
    }

    // default_quantity: null forces default_label: null
    const nullQtyWithLabel = parseAiFoodJson(
      JSON.stringify({
        name: 'Riz',
        food_type: 'solid',
        ref_basis: 'per_100',
        default_quantity: null,
        default_label: '1 bol',
        calories: 130,
      }),
    );
    assert.equal(nullQtyWithLabel.ok, true);
    if (nullQtyWithLabel.ok) {
      assert.equal(nullQtyWithLabel.data.default_quantity, null);
      assert.equal(nullQtyWithLabel.data.default_label, null);
    }

    // Rejects 0 or negative default_quantity
    assert.equal(
      parseAiFoodJson(
        JSON.stringify({ name: 'X', default_quantity: 0, calories: 100 }),
      ).ok,
      false,
    );
    assert.equal(
      parseAiFoodJson(
        JSON.stringify({ name: 'X', default_quantity: -50, calories: 100 }),
      ).ok,
      false,
    );
  });

  it('scales pro rata accurately from default_quantity=250 while preserving baseQuantity=100', () => {
    const redBull: Food = {
      id: 'rb-1',
      name: 'Red Bull',
      food_type: 'drink',
      categories: ['Plaisir Boisson'],
      ref_basis: 'per_100',
      sugar_source: 'added',
      default_quantity: 250,
      default_label: '1 canette',
      protein: 0,
      calories: 45,
      carbs: 11,
      sugars: 11,
      fat: 0,
      saturated_fat: 0,
      fiber: 0,
      salt: 0.1,
      created_at: '2026-12-23T00:00:00Z',
    };
    const defaultQty = getDefaultQuantityForFood(redBull);
    const item = buildDraftMealItemFromFood(redBull, defaultQty, true);
    assert.equal(item.quantity, 250);
    assert.equal(item.baseQuantity, 100);
    assert.equal(item.baseMacros.calories, 45);
    assert.equal(item.calories, 113); // round(45 * 2.5 = 112.5, 0) via scaleMacros
    assert.equal(item.carbs, 27.5);
    assert.equal(item.sugars, 27.5);

    const at330 = updateDraftItemQuantity(item, 330);
    assert.equal(at330.quantity, 330);
    assert.equal(at330.baseQuantity, 100);
    assert.equal(at330.calories, 149); // round(45 * 3.3 = 148.5, 0)
    assert.equal(at330.carbs, 36.3);
  });

  it('normalizes legacy backup payloads missing default_quantity and default_label to null', () => {
    const backup = validateBackupPayload({
      version: 1,
      exported_at: '2026-12-20T10:00:00Z',
      profiles: [{ id: 'p1', name: 'Profil 1' }],
      foods: [
        {
          id: 'f1',
          name: 'Ancien aliment',
          food_type: 'solid',
          categories: [],
          ref_basis: 'per_100',
          protein: 10,
          calories: 100,
          carbs: 10,
          sugars: 2,
          fat: 2,
          saturated_fat: 0.5,
          fiber: 1,
          salt: 0.1,
        },
      ],
      recipes: [],
      recipe_items: [],
      meals: [],
      meal_items: [],
      weight_logs: [],
      quest_day_settings: [],
    });

    assert.equal(backup.foods.length, 1);
    assert.equal(backup.foods[0].default_quantity, null);
    assert.equal(backup.foods[0].default_label, null);
  });

  it('verifies AI_FOOD_JSON_PROMPT documents default_quantity, default_label, solid/drink, and ref_basis', () => {
    assert.match(AI_FOOD_JSON_PROMPT, /"default_quantity"/);
    assert.match(AI_FOOD_JSON_PROMPT, /"default_label"/);
    assert.match(AI_FOOD_JSON_PROMPT, /"solid"/);
    assert.match(AI_FOOD_JSON_PROMPT, /"drink"/);
    assert.match(AI_FOOD_JSON_PROMPT, /jamais "liquid"/i);
    assert.match(AI_FOOD_JSON_PROMPT, /per_100/);
    assert.match(AI_FOOD_JSON_PROMPT, /per_unit/);
    assert.doesNotMatch(
      AI_FOOD_JSON_PROMPT,
      /vitamin|iron|calcium|magnesium|zinc/i,
    );
  });
});

describe('catalog top 7 recent & relevance search', () => {
  const makeFood = (id: string, name: string, created_at: string): Food => ({
    id,
    name,
    food_type: 'solid',
    categories: [],
    ref_basis: 'per_100',
    sugar_source: 'added',
    default_quantity: null,
    default_label: null,
    protein: 0,
    calories: 100,
    carbs: 10,
    sugars: 0,
    fat: 0,
    saturated_fat: 0,
    fiber: 0,
    salt: 0,
    created_at,
  });

  const makeRecipe = (
    id: string,
    name: string,
    created_at: string,
    updated_at: string,
  ): RecipeWithItems => ({
    id,
    name,
    categories: [],
    servings: 1,
    total_weight_g: null,
    is_liquid: false,
    note: null,
    created_at,
    updated_at,
    items: [],
  });

  it('normalizes accents, case, and whitespace', () => {
    assert.equal(normalizeCatalogSearchText('  Écrasé   de  Pâtes '), 'ecrase de pates');
    assert.equal(normalizeCatalogSearchText('Crème brûlée'), 'creme brulee');
  });

  it('keeps the most recent consumed_at per food_id and recipe_id', () => {
    const maps = buildLastConsumedMaps([
      { food_id: 'f1', recipe_id: null, consumed_at: '2026-12-20T12:00:00Z' },
      { food_id: 'f1', recipe_id: null, consumed_at: '2026-12-25T18:00:00Z' },
      { food_id: 'f1', recipe_id: null, consumed_at: '2026-12-22T08:00:00Z' },
      { food_id: null, recipe_id: 'r1', consumed_at: '2026-12-24T19:00:00Z' },
    ]);
    assert.equal(maps.foodLastConsumed.get('f1'), '2026-12-25T18:00:00Z');
    assert.equal(maps.recipeLastConsumed.get('r1'), '2026-12-24T19:00:00Z');
  });

  it('caps default list to 7: recently consumed first, then newest catalog entries', () => {
    const foods = [
      makeFood('f1', 'Pomme', '2026-01-01T00:00:00Z'),
      makeFood('f2', 'Banane', '2026-01-02T00:00:00Z'),
      makeFood('f3', 'Skyr', '2026-01-03T00:00:00Z'),
      makeFood('f4', 'Riz', '2026-01-04T00:00:00Z'),
      makeFood('f5', 'Poulet', '2026-01-05T00:00:00Z'),
      makeFood('f6', 'Avoine', '2026-01-06T00:00:00Z'),
      makeFood('f7', 'Noix', '2026-01-07T00:00:00Z'),
      makeFood('f8', 'Oeuf', '2026-01-08T00:00:00Z'),
    ];
    const recipes = [
      makeRecipe('r1', 'Bol protéiné', '2026-01-01T00:00:00Z', '2026-01-10T00:00:00Z'),
    ];
    const lastConsumed = buildLastConsumedMaps([
      { food_id: 'f1', recipe_id: null, consumed_at: '2026-12-27T12:00:00Z' },
      { food_id: null, recipe_id: 'r1', consumed_at: '2026-12-26T12:00:00Z' },
      { food_id: 'f2', recipe_id: null, consumed_at: '2026-12-25T12:00:00Z' },
    ]);

    const res = getRankedCatalogEntries({ foods, recipes, query: '', lastConsumed });
    assert.equal(res.isSearching, false);
    assert.equal(res.items.length, 7);
    assert.equal(res.totalMatches, 9);
    const ids = res.items.map((e) => (e.kind === 'food' ? e.food.id : e.recipe.id));
    assert.deepEqual(ids, ['f1', 'r1', 'f2', 'f8', 'f7', 'f6', 'f5']);
  });

  it('scores matches (100 > 80 > 60 > 40), supports accent-insensitive multi-word out-of-order, and breaks ties', () => {
    assert.equal(scoreCatalogMatch('Crème', 'creme', ['creme']), 100);
    assert.equal(scoreCatalogMatch('Crème fraîche', 'creme', ['creme']), 80);
    assert.equal(scoreCatalogMatch('Yaourt crème', 'creme', ['creme']), 60);
    assert.equal(scoreCatalogMatch('Tarte aux pommes', 'pomme tarte', ['pomme', 'tarte']), 60);
    assert.equal(scoreCatalogMatch('Lasagnespates', 'pates', ['pates']), 40);
    assert.equal(scoreCatalogMatch('Banane', 'pomme', ['pomme']), null);

    const foods = [
      makeFood('exact', 'Pâtes', '2026-01-01T00:00:00Z'),
      makeFood('prefix', 'Pâtes complètes', '2026-01-02T00:00:00Z'),
      makeFood('word', 'Salade de pâtes', '2026-01-03T00:00:00Z'),
      makeFood('multi', 'Gratin tomate pates fromage', '2026-01-04T00:00:00Z'),
      makeFood('contains', 'Lasagnespates', '2026-01-05T00:00:00Z'),
    ];
    const lastConsumed = buildLastConsumedMaps([]);

    const single = getRankedCatalogEntries({
      foods,
      recipes: [],
      query: 'pates',
      lastConsumed,
    });
    assert.equal(single.isSearching, true);
    assert.deepEqual(
      single.items.map((e) => (e.kind === 'food' ? e.food.id : e.recipe.id)),
      ['exact', 'prefix', 'multi', 'word', 'contains'],
    );

    const multi = getRankedCatalogEntries({
      foods,
      recipes: [],
      query: 'fromage pâtes',
      lastConsumed,
    });
    assert.deepEqual(
      multi.items.map((e) => (e.kind === 'food' ? e.food.id : e.recipe.id)),
      ['multi'],
    );
  });

  it('breaks equal relevance ties by last_consumed_at, then catalog date, then fr alphabetical', () => {
    const foods = [
      makeFood('old', 'Pomme bio', '2026-01-01T00:00:00Z'),
      makeFood('consumed', 'Pomme gala', '2026-01-01T00:00:00Z'),
      makeFood('newer', 'Pomme verte', '2026-02-01T00:00:00Z'),
      makeFood('alpha_b', 'Pomme B', '2026-01-01T00:00:00Z'),
      makeFood('alpha_a', 'Pomme A', '2026-01-01T00:00:00Z'),
    ];
    const lastConsumed = buildLastConsumedMaps([
      { food_id: 'consumed', recipe_id: null, consumed_at: '2026-12-27T10:00:00Z' },
    ]);
    const res = getRankedCatalogEntries({
      foods,
      recipes: [],
      query: 'pomme',
      lastConsumed,
    });
    assert.deepEqual(
      res.items.map((e) => (e.kind === 'food' ? e.food.id : e.recipe.id)),
      ['consumed', 'newer', 'alpha_a', 'alpha_b', 'old'],
    );
  });
});

describe('meal title time defaults & suggestions', () => {
  it('returns the exact default title for all time boundaries', () => {
    assert.equal(getDefaultMealTitleForTime('00:00'), 'Dîner');
    assert.equal(getDefaultMealTitleForTime('02:59'), 'Dîner');
    assert.equal(getDefaultMealTitleForTime('03:00'), 'Petit-déjeuner');
    assert.equal(getDefaultMealTitleForTime('11:29'), 'Petit-déjeuner');
    assert.equal(getDefaultMealTitleForTime('11:30'), 'Déjeuner');
    assert.equal(getDefaultMealTitleForTime('16:59'), 'Déjeuner');
    assert.equal(getDefaultMealTitleForTime('17:00'), 'Dîner');
    assert.equal(getDefaultMealTitleForTime('23:59'), 'Dîner');
  });

  it('distinguishes automatic meal titles from custom titles', () => {
    assert.equal(isAutoMealTitle(''), true);
    assert.equal(isAutoMealTitle('   '), true);
    assert.equal(isAutoMealTitle('Petit-déjeuner'), true);
    assert.equal(isAutoMealTitle('Déjeuner'), true);
    assert.equal(isAutoMealTitle('Dîner'), true);
    assert.equal(isAutoMealTitle('Collation'), false);
    assert.equal(isAutoMealTitle('Goûter'), false);
    assert.equal(isAutoMealTitle('Resto italien'), false);
  });

  it('filters meal title suggestions ignoring case, accents, and hyphens', () => {
    assert.deepEqual(filterMealTitleSuggestions(''), [
      'Petit-déjeuner',
      'Déjeuner',
      'Dîner',
      'Collation',
      'Goûter',
    ]);
    assert.deepEqual(filterMealTitleSuggestions('diner'), ['Dîner']);
    assert.deepEqual(filterMealTitleSuggestions('GOUTER'), ['Goûter']);
    assert.deepEqual(filterMealTitleSuggestions('petit dejeuner'), [
      'Petit-déjeuner',
    ]);
    assert.deepEqual(filterMealTitleSuggestions('Resto italien'), []);
  });
});
