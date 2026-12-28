import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Food } from '@/types';
import { filterAndSortFoods } from '@/lib/nutrition';
import {
  getSearchRelevanceScore,
  matchesAllTokens,
  normalizeSearchText,
  stemSimplePlural,
  tokenizeQuery,
} from '@/lib/nutritionSearch';

describe('nutritionSearch', () => {
  it('handles ligatures (œ/Œ, æ/Æ) before Unicode decomposition', () => {
    assert.equal(normalizeSearchText('Bœuf'), 'boeuf');
    assert.equal(normalizeSearchText('Œuf'), 'oeuf');
    assert.equal(normalizeSearchText('Lætitia'), 'laetitia');
    assert.equal(normalizeSearchText('Æther'), 'aether');

    assert.equal(matchesAllTokens('Bœuf', 'boeuf'), true);
    assert.equal(matchesAllTokens('Œuf', 'oeuf'), true);
    assert.equal(matchesAllTokens('Lætitia', 'laetitia'), true);
    assert.equal(matchesAllTokens('Bœuf haché', 'hache boeuf'), true);
  });

  it('ignores accents, separators, punctuation, and word order', () => {
    assert.equal(normalizeSearchText('Crème fraîche'), 'creme fraiche');
    assert.equal(
      normalizeSearchText("Yogourt_mangue - (Migros), 100g/pot. d'été’"),
      'yogourt mangue migros 100g pot d ete',
    );
    assert.equal(matchesAllTokens('Crème fraîche', 'creme fraiche'), true);
    assert.equal(matchesAllTokens('Yogourt mangue - Migros', 'yogourt migros'), true);
    assert.equal(matchesAllTokens('Yogourt mangue - Migros', 'migros yogourt'), true);
    assert.equal(matchesAllTokens("Pâte d'amande (bio)", 'amande pate'), true);
    assert.equal(matchesAllTokens('Poulet/curry_riz', 'riz curry'), true);
    assert.equal(matchesAllTokens('Banane', ''), true);
    assert.equal(matchesAllTokens('Banane', '   '), true);
  });

  it('stems simple trailing plural "s" while preserving tokens of length <= 2', () => {
    assert.equal(stemSimplePlural('pommes'), 'pomme');
    assert.equal(stemSimplePlural('tomates'), 'tomate');
    assert.equal(stemSimplePlural('os'), 'os');
    assert.equal(stemSimplePlural('s'), 's');
    assert.equal(stemSimplePlural('a'), 'a');

    assert.deepEqual(tokenizeQuery('Pommes & Tomates'), ['pomme', '&', 'tomate']);
    assert.equal(matchesAllTokens('Pomme', 'pommes'), true);
    assert.equal(matchesAllTokens('Pommes', 'pomme'), true);
    assert.equal(matchesAllTokens('Tomate', 'tomates'), true);
    assert.equal(matchesAllTokens('Tomates', 'tomate'), true);
    assert.equal(matchesAllTokens('Os à moelle', 'os'), true);
    assert.equal(matchesAllTokens('Bœuf', 'os'), false);
  });

  it('computes relevance scores in strict order 100 > 80 > 60 > 40 > 0', () => {
    assert.equal(getSearchRelevanceScore('Pomme', 'pommes'), 100);
    assert.equal(getSearchRelevanceScore('Bœuf', 'boeuf'), 100);
    assert.equal(getSearchRelevanceScore('Pommes bio', 'pomme'), 80);
    assert.equal(getSearchRelevanceScore('Pomme bio', 'pommes'), 80);
    assert.equal(getSearchRelevanceScore('Yogourt mangue - Migros', 'yogourt migros'), 60);
    assert.equal(getSearchRelevanceScore('Tarte aux pommes', 'pomme tarte'), 60);
    assert.equal(getSearchRelevanceScore('Lasagnespates', 'pates'), 40);
    assert.equal(getSearchRelevanceScore('Compote de pommes', 'pote pomme'), 40);
    assert.equal(getSearchRelevanceScore('Banane', 'pomme'), 0);
    assert.equal(getSearchRelevanceScore('Pomme', ''), 0);
  });

  it('filters foods with matchesAllTokens while preserving user-selected sort order', () => {
    const foods: Food[] = [
      {
        id: '1',
        name: 'Yogourt mangue - Migros',
        food_type: 'solid',
        categories: [],
        ref_basis: 'per_100',
        sugar_source: 'mixed',
        default_quantity: null,
        default_label: null,
        protein: 4,
        calories: 95,
        carbs: 14,
        sugars: 12,
        fat: 2,
        saturated_fat: 1,
        fiber: 0,
        salt: 0.1,
        created_at: '2026-01-02T00:00:00Z',
      },
      {
        id: '2',
        name: 'Bœuf & yogourt Migros',
        food_type: 'solid',
        categories: [],
        ref_basis: 'per_100',
        sugar_source: 'natural',
        default_quantity: null,
        default_label: null,
        protein: 22,
        calories: 180,
        carbs: 4,
        sugars: 3,
        fat: 8,
        saturated_fat: 3,
        fiber: 0,
        salt: 0.2,
        created_at: '2026-01-03T00:00:00Z',
      },
      {
        id: '3',
        name: 'Alpro yogourts Migros',
        food_type: 'solid',
        categories: [],
        ref_basis: 'per_100',
        sugar_source: 'added',
        default_quantity: null,
        default_label: null,
        protein: 5,
        calories: 60,
        carbs: 6,
        sugars: 5,
        fat: 1.5,
        saturated_fat: 0.3,
        fiber: 1,
        salt: 0.1,
        created_at: '2026-01-01T00:00:00Z',
      },
      {
        id: '4',
        name: 'Banane',
        food_type: 'solid',
        categories: [],
        ref_basis: 'per_100',
        sugar_source: 'natural',
        default_quantity: null,
        default_label: null,
        protein: 1,
        calories: 89,
        carbs: 23,
        sugars: 12,
        fat: 0.3,
        saturated_fat: 0.1,
        fiber: 2.6,
        salt: 0,
        created_at: '2026-01-04T00:00:00Z',
      },
    ];

    const byAz = filterAndSortFoods(foods, {
      query: 'migros yogourt',
      category: 'Tous',
      foodType: 'all',
      sort: 'az',
    });
    assert.deepEqual(byAz.map((f) => f.id), ['3', '2', '1']);

    const byRecent = filterAndSortFoods(foods, {
      query: 'migros yogourt',
      category: 'Tous',
      foodType: 'all',
      sort: 'recent',
    });
    assert.deepEqual(byRecent.map((f) => f.id), ['2', '1', '3']);

    const byKcalAsc = filterAndSortFoods(foods, {
      query: 'migros yogourt',
      category: 'Tous',
      foodType: 'all',
      sort: 'kcal_asc',
    });
    assert.deepEqual(byKcalAsc.map((f) => f.id), ['3', '1', '2']);

    const byKcalDesc = filterAndSortFoods(foods, {
      query: 'migros yogourt',
      category: 'Tous',
      foodType: 'all',
      sort: 'kcal_desc',
    });
    assert.deepEqual(byKcalDesc.map((f) => f.id), ['2', '1', '3']);

    const byProteinDesc = filterAndSortFoods(foods, {
      query: 'migros yogourt',
      category: 'Tous',
      foodType: 'all',
      sort: 'protein_desc',
    });
    assert.deepEqual(byProteinDesc.map((f) => f.id), ['2', '3', '1']);
  });
});
