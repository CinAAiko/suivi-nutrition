import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import type { DraftMealItem } from '@/types';
import {
  MEAL_DRAFT_STORAGE_PREFIX,
  MEAL_DRAFT_TTL_MS,
  clearMealDraft,
  getMealDraftStorageKey,
  hasBrowserStorage,
  hasMealDraftContent,
  loadMealDraft,
  parseMealDraftJson,
  saveMealDraft,
} from '../mealDraft';

function createSampleItem(overrides: Partial<DraftMealItem> = {}): DraftMealItem {
  return {
    clientId: 'item-1',
    food_id: 'food-123',
    recipe_id: null,
    name: 'Yogourt nature',
    food_type: 'solid',
    quantity: 150,
    unit: 'g',
    is_exact: true,
    sugar_source: 'natural',
    protein: 6,
    calories: 90,
    carbs: 7.5,
    sugars: 7.5,
    fat: 4.5,
    saturated_fat: 3,
    fiber: 0,
    salt: 0.15,
    baseQuantity: 100,
    baseMacros: {
      protein: 4,
      calories: 60,
      carbs: 5,
      sugars: 5,
      fat: 3,
      saturated_fat: 2,
      fiber: 0,
      salt: 0.1,
    },
    ...overrides,
  };
}

function createMockLocalStorage() {
  const store = new Map<string, string>();
  return {
    store,
    storage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
      removeItem: (key: string) => {
        store.delete(key);
      },
    },
  };
}

async function withMockWindow(
  storage: {
    getItem: (key: string) => string | null;
    setItem: (key: string, value: string) => void;
    removeItem: (key: string) => void;
  },
  fn: () => void,
) {
  const previousWindow = (globalThis as { window?: unknown }).window;
  (globalThis as { window?: unknown }).window = { localStorage: storage };
  try {
    fn();
  } finally {
    if (previousWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = previousWindow;
    }
  }
}

describe('mealDraft helpers', () => {
  it('is SSR-safe when window/localStorage is unavailable', () => {
    assert.equal(hasBrowserStorage(), false);
    assert.equal(loadMealDraft('profile-1'), null);
    assert.doesNotThrow(() =>
      saveMealDraft('profile-1', {
        items: [createSampleItem()],
        title: 'Déjeuner',
        note: '',
        local_date: '2026-12-31',
        time: '12:30',
      }),
    );
    assert.doesNotThrow(() => clearMealDraft('profile-1'));
  });

  it('builds a profile-scoped storage key', () => {
    assert.equal(MEAL_DRAFT_STORAGE_PREFIX, 'suivi_meal_draft_v1_');
    assert.equal(getMealDraftStorageKey('abc-123'), 'suivi_meal_draft_v1_abc-123');
    assert.equal(MEAL_DRAFT_TTL_MS, 12 * 60 * 60 * 1000);
  });

  it('detects empty vs meaningful draft content', () => {
    assert.equal(
      hasMealDraftContent({ items: [], title: '', note: '', time: '12:30' }),
      false,
    );
    assert.equal(
      hasMealDraftContent({
        items: [],
        title: 'Déjeuner',
        note: '   ',
        time: '12:30',
      }),
      false,
    );
    assert.equal(
      hasMealDraftContent({
        items: [],
        title: 'Petit-déjeuner',
        note: '',
        time: '08:15',
      }),
      false,
    );
    assert.equal(
      hasMealDraftContent({
        items: [],
        title: 'Collation',
        note: '',
        time: '12:30',
      }),
      true,
    );
    assert.equal(
      hasMealDraftContent({
        items: [],
        title: 'Déjeuner',
        note: 'Restaurant avec amis',
        time: '12:30',
      }),
      true,
    );
    assert.equal(
      hasMealDraftContent({
        items: [createSampleItem()],
        title: 'Déjeuner',
        note: '',
        time: '12:30',
      }),
      true,
    );
  });

  it('validates draft payload and preserves lossless item fields', () => {
    const now = 1_700_000_000_000;
    const item = createSampleItem();
    const raw = JSON.stringify({
      items: [item],
      title: 'Brunch',
      note: 'Bon appétit',
      local_date: '2026-12-30',
      time: '10:45',
      updatedAt: now - MEAL_DRAFT_TTL_MS, // exactly 12h old -> still valid
    });

    const result = parseMealDraftJson(raw, now);
    assert.equal(result.status, 'valid');
    if (result.status === 'valid') {
      assert.equal(result.draft.title, 'Brunch');
      assert.equal(result.draft.note, 'Bon appétit');
      assert.equal(result.draft.local_date, '2026-12-30');
      assert.equal(result.draft.time, '10:45');
      assert.deepEqual(result.draft.items[0], item);
    }
  });

  it('rejects expired, corrupted, malformed, and empty JSON drafts', () => {
    const now = 1_700_000_000_000;
    const validBase = {
      items: [createSampleItem()],
      title: 'Dîner',
      note: '',
      local_date: '2026-12-31',
      time: '19:00',
    };

    // Expired by 1 ms
    assert.equal(
      parseMealDraftJson(
        JSON.stringify({ ...validBase, updatedAt: now - MEAL_DRAFT_TTL_MS - 1 }),
        now,
      ).status,
      'expired',
    );

    // Invalid JSON / non-object
    assert.equal(parseMealDraftJson('{broken', now).status, 'invalid');
    assert.equal(parseMealDraftJson('[]', now).status, 'invalid');

    // Invalid date / time
    assert.equal(
      parseMealDraftJson(
        JSON.stringify({ ...validBase, local_date: '31/12/2026', updatedAt: now }),
        now,
      ).status,
      'invalid',
    );
    assert.equal(
      parseMealDraftJson(
        JSON.stringify({ ...validBase, time: '19h00', updatedAt: now }),
        now,
      ).status,
      'invalid',
    );

    // Missing baseMacros on item
    const badItem = { ...createSampleItem() } as Record<string, unknown>;
    delete badItem.baseMacros;
    assert.equal(
      parseMealDraftJson(
        JSON.stringify({ ...validBase, items: [badItem], updatedAt: now }),
        now,
      ).status,
      'invalid',
    );

    // Empty draft (only default auto title)
    assert.equal(
      parseMealDraftJson(
        JSON.stringify({
          items: [],
          title: 'Dîner',
          note: '',
          local_date: '2026-12-31',
          time: '19:00',
          updatedAt: now,
        }),
        now,
      ).status,
      'empty',
    );
  });

  it('persists per profile, cleans empty/expired/corrupted entries, and clears explicitly', async () => {
    const { store, storage } = createMockLocalStorage();
    const now = 1_700_000_000_000;

    await withMockWindow(storage, () => {
      assert.equal(hasBrowserStorage(), true);

      const item1 = createSampleItem({ clientId: 'p1-item', name: 'Pomme' });
      saveMealDraft(
        'profile-1',
        {
          items: [item1],
          title: 'Goûter',
          note: 'Bio',
          local_date: '2026-12-31',
          time: '16:15',
        },
        now,
      );

      // Isolated per profile
      assert.equal(loadMealDraft('profile-2', now), null);
      const restoredP1 = loadMealDraft('profile-1', now + 1000);
      assert.ok(restoredP1);
      assert.equal(restoredP1.items[0]?.name, 'Pomme');
      assert.equal(restoredP1.local_date, '2026-12-31');
      assert.equal(restoredP1.time, '16:15');

      // Expired entry is removed on read
      assert.equal(loadMealDraft('profile-1', now + MEAL_DRAFT_TTL_MS + 1), null);
      assert.equal(store.has(getMealDraftStorageKey('profile-1')), false);

      // Corrupted JSON is removed silently on read
      store.set(getMealDraftStorageKey('profile-2'), 'not-json');
      assert.equal(loadMealDraft('profile-2', now), null);
      assert.equal(store.has(getMealDraftStorageKey('profile-2')), false);

      // Saving an empty draft deletes the key automatically
      saveMealDraft(
        'profile-1',
        {
          items: [item1],
          title: 'Déjeuner',
          note: '',
          local_date: '2026-12-31',
          time: '12:00',
        },
        now,
      );
      assert.equal(store.has(getMealDraftStorageKey('profile-1')), true);
      saveMealDraft(
        'profile-1',
        {
          items: [],
          title: 'Déjeuner',
          note: '',
          local_date: '2026-12-31',
          time: '12:00',
        },
        now,
      );
      assert.equal(store.has(getMealDraftStorageKey('profile-1')), false);

      // Explicit clearMealDraft
      saveMealDraft(
        'profile-1',
        {
          items: [],
          title: 'Collation spéciale',
          note: '',
          local_date: '2026-12-31',
          time: '15:00',
        },
        now,
      );
      assert.equal(store.has(getMealDraftStorageKey('profile-1')), true);
      clearMealDraft('profile-1');
      assert.equal(store.has(getMealDraftStorageKey('profile-1')), false);
    });
  });
});
