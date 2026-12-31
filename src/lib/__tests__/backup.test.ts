import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  BACKUP_CHUNK_SIZE,
  BACKUP_PAGE_SIZE,
  chunkArray,
  exportPortalBackup,
  fetchAllRows,
  getBackupFilename,
  getBackupFreshness,
  getPortalTableCounts,
  insertInChunks,
  parseBackupFile,
  restorePortalBackup,
  upsertInChunks,
  type DvdBackupTables,
  type NutritionBackupTables,
} from '../backup';
import { STORAGE_KEYS } from '../constants';
import {
  exportDvdDataWithWarnings,
  validateDvdBackupPayload,
} from '../dvd/dataStore';
import { DVD_STORAGE_KEYS } from '../dvd/types';
import type { TransferClientLike } from '../supabaseTransfer';

function installLocalStorageMock() {
  const store = new Map<string, string>();
  const mockLocalStorage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, String(value));
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => {
      store.clear();
    },
  };
  Object.defineProperty(globalThis, 'window', {
    value: { localStorage: mockLocalStorage },
    configurable: true,
    writable: true,
  });
  return store;
}

function makeNutritionFixture(suffix = 'a'): NutritionBackupTables {
  const profileId = `prof-${suffix}`;
  const foodId = `food-${suffix}`;
  const recipeId = `rec-${suffix}`;
  const mealId = `meal-${suffix}`;
  return {
    profiles: [
      {
        id: profileId,
        name: `Profil ${suffix.toUpperCase()}`,
        sex: 'male',
        height_cm: 180,
        birth_date: '1990-01-01',
        current_weight_kg: 82,
        activity_factor: 1.2,
        start_weight_kg: 88,
        target_weight_kg: 78,
        start_date: '2026-12-01',
        macro_targets: {},
        created_at: '2026-12-01T08:00:00.000Z',
      },
    ],
    foods: [
      {
        id: foodId,
        name: `Skyr ${suffix}`,
        food_type: 'solid',
        categories: ['Protéiné'],
        ref_basis: 'per_100',
        sugar_source: 'natural',
        default_quantity: 150,
        default_label: '1 pot',
        protein: 11,
        calories: 63,
        carbs: 4,
        sugars: 4,
        fat: 0.2,
        saturated_fat: 0.1,
        fiber: 0,
        salt: 0.1,
        created_at: '2026-12-01T08:00:00.000Z',
      },
    ],
    recipes: [
      {
        id: recipeId,
        name: `Bol ${suffix}`,
        categories: ['Repas'],
        servings: 2,
        total_weight_g: 400,
        is_liquid: false,
        note: null,
        created_at: '2026-12-01T08:00:00.000Z',
        updated_at: '2026-12-01T08:00:00.000Z',
      },
    ],
    recipe_items: [
      {
        id: `ri-${suffix}`,
        recipe_id: recipeId,
        food_id: foodId,
        source_type: 'catalog',
        name: `Skyr ${suffix}`,
        food_type: 'solid',
        quantity: 200,
        unit: 'g',
        is_exact: true,
        sugar_source: 'natural',
        protein: 22,
        calories: 126,
        carbs: 8,
        sugars: 8,
        fat: 0.4,
        saturated_fat: 0.2,
        fiber: 0,
        salt: 0.2,
      },
    ],
    meals: [
      {
        id: mealId,
        profile_id: profileId,
        title: `Petit-déj ${suffix}`,
        consumed_at: '2026-12-20T08:00:00.000Z',
        local_date: '2026-12-20',
        is_exact: true,
        note: null,
        created_at: '2026-12-20T08:00:00.000Z',
      },
    ],
    meal_items: [
      {
        id: `mi-${suffix}`,
        meal_id: mealId,
        food_id: foodId,
        recipe_id: null,
        name: `Skyr ${suffix}`,
        food_type: 'solid',
        quantity: 150,
        unit: 'g',
        is_exact: true,
        sugar_source: 'natural',
        protein: 16.5,
        calories: 94.5,
        carbs: 6,
        sugars: 6,
        fat: 0.3,
        saturated_fat: 0.15,
        fiber: 0,
        salt: 0.15,
      },
    ],
    weight_logs: [
      {
        id: `wl-${suffix}`,
        profile_id: profileId,
        weight_kg: 82,
        local_date: '2026-12-20',
        recorded_at: '2026-12-20T07:30:00.000Z',
      },
    ],
    quest_day_settings: [
      {
        profile_id: profileId,
        local_date: '2026-12-19',
        is_ignored: true,
        reason: `Oubli ${suffix}`,
      },
    ],
  };
}

function makeDvdFixture(suffix = 'a'): DvdBackupTables {
  const memberId = `mem-${suffix}`;
  const roomId = `room-${suffix}`;
  const locId = `loc-${suffix}`;
  const itemId = `item-${suffix}`;
  const seasonId = `season-${suffix}`;
  return {
    dvd_members: [
      {
        id: memberId,
        name: `Membre ${suffix.toUpperCase()}`,
        color: '#f59e0b',
        created_at: '2026-12-01T10:00:00.000Z',
      },
    ],
    dvd_rooms: [
      {
        id: roomId,
        name: `Salon ${suffix}`,
        sort_order: 0,
        created_at: '2026-12-01T10:00:00.000Z',
      },
    ],
    dvd_locations: [
      {
        id: locId,
        room_id: roomId,
        name: `Étagère ${suffix}`,
        shelf_count: 3,
        sort_order: 0,
        created_at: '2026-12-01T10:00:00.000Z',
      },
    ],
    dvd_boxsets: [],
    dvd_items: [
      {
        id: itemId,
        media_type: 'series',
        ownership_type: 'physical',
        source_note: null,
        title_fr: `Série ${suffix}`,
        title_original: null,
        year: 2020,
        director: 'Réalisateur',
        cast_members: ['Acteur 1'],
        genres: ['Drame'],
        duration_min: 50,
        format: 'Blu-ray',
        languages: ['Français'],
        synopsis: 'Synopsis.',
        poster_url: null,
        tmdb_id: null,
        barcode: null,
        location_id: locId,
        shelf_level: 2,
        shelf_order: 1,
        boxset_id: null,
        presence_status: 'on_shelf',
        loaned_to: null,
        loaned_at: null,
        owner_member_ids: [],
        is_exact: true,
        note: null,
        created_at: '2026-12-01T10:00:00.000Z',
        updated_at: '2026-12-01T10:00:00.000Z',
      },
    ],
    dvd_seasons: [
      {
        id: seasonId,
        item_id: itemId,
        season_number: 1,
        episode_count: 10,
        year: 2020,
        poster_url: null,
        ownership_type: null,
        location_id: locId,
        shelf_level: 2,
        presence_status: 'on_shelf',
        loaned_to: null,
        loaned_at: null,
        owner_member_ids: [],
      },
    ],
    dvd_watches: [
      {
        id: `watch-${suffix}`,
        item_id: itemId,
        season_id: seasonId,
        episode_number: 1,
        member_id: memberId,
        watched_date: '2026-12-20',
        rating: 4,
        comment: `Bien ${suffix}`,
        logged_by_member_id: memberId,
        review_prompt_dismissed: false,
        created_at: '2026-12-20T20:00:00.000Z',
      },
    ],
    dvd_random_pool: [
      {
        id: `pool-${suffix}`,
        item_id: itemId,
        member_id: memberId,
        created_at: '2026-12-20T21:00:00.000Z',
      },
    ],
    dvd_temp_lists: [
      {
        id: `tlist-${suffix}`,
        name: `Soirée ${suffix}`,
        owner_member_id: memberId,
        hide_authors: false,
        created_at: '2026-12-20T21:10:00.000Z',
      },
    ],
    dvd_temp_list_members: [
      {
        list_id: `tlist-${suffix}`,
        member_id: memberId,
      },
    ],
    dvd_temp_list_items: [
      {
        id: `titem-${suffix}`,
        list_id: `tlist-${suffix}`,
        item_id: itemId,
        added_by_member_id: memberId,
        created_at: '2026-12-20T21:15:00.000Z',
      },
    ],
    dvd_perm_lists: [
      {
        id: `plist-${suffix}`,
        name: `Favoris ${suffix}`,
        owner_member_id: memberId,
        created_at: '2026-12-20T21:20:00.000Z',
      },
    ],
    dvd_perm_list_items: [
      {
        id: `pitem-${suffix}`,
        list_id: `plist-${suffix}`,
        item_id: itemId,
        added_by_member_id: memberId,
        created_at: '2026-12-20T21:25:00.000Z',
      },
    ],
    dvd_wishlist: [
      {
        id: `wish-${suffix}`,
        title_fr: `Envie ${suffix}`,
        title_original: null,
        media_type: 'movie',
        year: 2024,
        director: null,
        cast_members: [],
        genres: [],
        duration_min: null,
        languages: [],
        poster_url: null,
        synopsis: null,
        format_wanted: 'Blu-ray',
        priority: 'normal',
        added_by_member_id: memberId,
        is_purchased: false,
        purchased_by_member_id: null,
        purchased_at: null,
        note: null,
        created_at: '2026-12-20T21:30:00.000Z',
      },
    ],
  };
}

function createFakeTransferClient(
  dataByTable: Record<string, Record<string, unknown>[]>,
  missingTables: ReadonlySet<string> = new Set(),
) {
  const calls: {
    ranges: Array<{ table: string; orderCols: string[]; from: number; to: number }>;
    deletes: Array<{ table: string; col: string; val: string }>;
    inserts: Array<{ table: string; rows: object[] }>;
    upserts: Array<{ table: string; rows: object[]; onConflict?: string }>;
    counts: string[];
  } = {
    ranges: [],
    deletes: [],
    inserts: [],
    upserts: [],
    counts: [],
  };

  const client: TransferClientLike = {
    from(table: string) {
      return {
        select(_columns?: string, options?: { count?: 'exact'; head?: boolean }) {
          if (options?.count === 'exact' && options?.head) {
            calls.counts.push(table);
            const promise = missingTables.has(table)
              ? Promise.resolve({
                  count: null,
                  error: {
                    code: '42P01',
                    message: `relation "public.${table}" does not exist`,
                  },
                })
              : Promise.resolve({
                  count: (dataByTable[table] ?? []).length,
                  error: null,
                });
            return promise as unknown as ReturnType<
              ReturnType<TransferClientLike['from']>['select']
            >;
          }

          const orderCols: string[] = [];
          const builder = {
            order(col: string) {
              orderCols.push(col);
              return builder;
            },
            async range(from: number, to: number) {
              calls.ranges.push({ table, orderCols: [...orderCols], from, to });
              if (missingTables.has(table)) {
                return {
                  data: null,
                  error: {
                    code: '42P01',
                    message: `relation "public.${table}" does not exist`,
                  },
                };
              }
              const rows = dataByTable[table] ?? [];
              return {
                data: rows.slice(from, to + 1),
                error: null,
              };
            },
          };
          return builder as unknown as ReturnType<
            ReturnType<TransferClientLike['from']>['select']
          >;
        },
        async insert(values: readonly object[]) {
          if (missingTables.has(table)) {
            return {
              error: {
                code: '42P01',
                message: `relation "public.${table}" does not exist`,
              },
            };
          }
          calls.inserts.push({ table, rows: [...values] });
          return { error: null };
        },
        async upsert(values: readonly object[], options?: { onConflict?: string }) {
          if (missingTables.has(table)) {
            return {
              error: {
                code: '42P01',
                message: `relation "public.${table}" does not exist`,
              },
            };
          }
          calls.upserts.push({
            table,
            rows: [...values],
            onConflict: options?.onConflict,
          });
          return { error: null };
        },
        delete() {
          return {
            async neq(col: string, val: string) {
              calls.deletes.push({ table, col, val });
              if (missingTables.has(table)) {
                return {
                  error: {
                    code: '42P01',
                    message: `relation "public.${table}" does not exist`,
                  },
                };
              }
              return { error: null };
            },
          };
        },
      };
    },
  };

  return { client, calls };
}

describe('supabaseTransfer pagination & chunking', () => {
  it('fetches tables smaller than 1,000 rows in a single request', async () => {
    const rows = Array.from({ length: 42 }, (_, i) => ({ id: `row-${i}` }));
    const { client, calls } = createFakeTransferClient({ foods: rows });

    const fetched = await fetchAllRows('foods', ['id'], { client });

    assert.equal(fetched.length, 42);
    assert.equal(calls.ranges.length, 1);
    assert.deepEqual(calls.ranges[0], {
      table: 'foods',
      orderCols: ['id'],
      from: 0,
      to: BACKUP_PAGE_SIZE - 1,
    });
  });

  it('paginates across multiple blocks for tables exceeding 1,000 rows', async () => {
    const rows = Array.from({ length: 2350 }, (_, i) => ({
      id: `mi-${String(i).padStart(4, '0')}`,
    }));
    const { client, calls } = createFakeTransferClient({ meal_items: rows });

    const fetched = await fetchAllRows('meal_items', ['id'], { client });

    assert.equal(fetched.length, 2350);
    assert.equal(calls.ranges.length, 3);
    assert.deepEqual(calls.ranges[0], {
      table: 'meal_items',
      orderCols: ['id'],
      from: 0,
      to: 999,
    });
    assert.deepEqual(calls.ranges[1], {
      table: 'meal_items',
      orderCols: ['id'],
      from: 1000,
      to: 1999,
    });
    assert.deepEqual(calls.ranges[2], {
      table: 'meal_items',
      orderCols: ['id'],
      from: 2000,
      to: 2999,
    });
  });

  it('handles exact multiples of pageSize and composite ordering keys', async () => {
    const rows = Array.from({ length: 2000 }, (_, i) => ({
      profile_id: 'p1',
      local_date: `2026-01-${String((i % 28) + 1).padStart(2, '0')}`,
    }));
    const { client, calls } = createFakeTransferClient({
      quest_day_settings: rows,
    });

    const fetched = await fetchAllRows(
      'quest_day_settings',
      ['profile_id', 'local_date'],
      { client },
    );

    assert.equal(fetched.length, 2000);
    assert.equal(calls.ranges.length, 3);
    assert.deepEqual(calls.ranges[0].orderCols, ['profile_id', 'local_date']);
    assert.equal(calls.ranges[2].from, 2000);
  });

  it('splits arrays into chunks of 300 by default', () => {
    const items = Array.from({ length: 650 }, (_, i) => i);
    const chunks = chunkArray(items);
    assert.equal(BACKUP_CHUNK_SIZE, 300);
    assert.equal(chunks.length, 3);
    assert.equal(chunks[0].length, 300);
    assert.equal(chunks[1].length, 300);
    assert.equal(chunks[2].length, 50);
    assert.deepEqual(chunkArray([]), []);
  });

  it('inserts rows in bounded chunks', async () => {
    const rows = Array.from({ length: 620 }, (_, i) => ({ id: `r-${i}` }));
    const { client, calls } = createFakeTransferClient({});
    const progress: Array<[number, number]> = [];

    const count = await insertInChunks('meal_items', rows, 300, {
      client,
      onChunkProgress: (done, total) => progress.push([done, total]),
    });

    assert.equal(count, 620);
    assert.equal(calls.inserts.length, 3);
    assert.deepEqual(
      calls.inserts.map((c) => c.rows.length),
      [300, 300, 20],
    );
    assert.deepEqual(progress, [
      [300, 620],
      [600, 620],
      [620, 620],
    ]);
  });

  it('upserts in chunks with conflict target and intra-batch deduplication', async () => {
    const rows = [
      { profile_id: 'p1', local_date: '2026-12-01', is_ignored: false },
      { profile_id: 'p1', local_date: '2026-12-01', is_ignored: true },
      { profile_id: 'p1', local_date: '2026-12-02', is_ignored: false },
    ];
    const { client, calls } = createFakeTransferClient({});

    const count = await upsertInChunks(
      'quest_day_settings',
      rows,
      'profile_id,local_date',
      2,
      { client },
    );

    assert.equal(count, 2);
    assert.equal(calls.upserts.length, 1);
    assert.equal(calls.upserts[0].onConflict, 'profile_id,local_date');
    assert.equal(calls.upserts[0].rows.length, 2);
    assert.equal(
      (calls.upserts[0].rows[0] as { is_ignored: boolean }).is_ignored,
      true,
    );
  });
});

describe('getBackupFilename & getBackupFreshness', () => {
  it('builds the expected filename for unified and separated exports', () => {
    assert.equal(
      getBackupFilename({ nutrition: true, dvd: true }, '2026-12-26'),
      'portail-famille-backup-2026-12-26.json',
    );
    assert.equal(
      getBackupFilename({ nutrition: true, dvd: false }, '2026-12-26'),
      'nutrition-backup-2026-12-26.json',
    );
    assert.equal(
      getBackupFilename({ nutrition: false, dvd: true }, '2026-12-26'),
      'dvd-backup-2026-12-26.json',
    );
    assert.throws(() =>
      getBackupFilename({ nutrition: false, dvd: false }, '2026-12-26'),
    );
  });

  it('classifies backup freshness as never, fresh (<7d) or stale (>=7d)', () => {
    const now = new Date('2026-12-26T12:00:00.000Z');
    assert.equal(getBackupFreshness(null, now).status, 'never');
    assert.equal(getBackupFreshness('not-a-date', now).status, 'never');
    assert.equal(
      getBackupFreshness('2026-12-22T12:00:00.000Z', now).status,
      'fresh',
    );
    assert.equal(
      getBackupFreshness('2026-12-19T12:00:00.000Z', now).status,
      'stale',
    );
  });
});

describe('parseBackupFile', () => {
  it('detects unified portal backup and verifies meta.counts', () => {
    const nutrition = makeNutritionFixture('a');
    const dvd = makeDvdFixture('a');
    const raw = JSON.stringify({
      backup_version: 1,
      app: 'portail-famille',
      exported_at: '2026-12-26T22:00:00.000Z',
      storage_mode: 'supabase',
      meta: {
        counts: {
          nutrition: { profiles: 1, foods: 1, meals: 1 },
          dvd: { dvd_members: 1, dvd_items: 1 },
        },
      },
      nutrition,
      dvd,
    });

    const parsed = parseBackupFile(raw);
    assert.equal(parsed.format, 'portal_unified');
    assert.equal(parsed.hasNutrition, true);
    assert.equal(parsed.hasDvd, true);
    assert.equal(parsed.countMismatches.length, 0);
    assert.equal(parsed.actualCounts.nutrition?.meals, 1);
    assert.equal(parsed.actualCounts.dvd?.dvd_items, 1);
  });

  it('detects separated portal exports and flags meta.counts mismatches', () => {
    const nutritionOnly = parseBackupFile({
      backup_version: 1,
      app: 'portail-famille',
      exported_at: '2026-12-26T22:00:00.000Z',
      storage_mode: 'local',
      meta: { counts: { nutrition: { foods: 99 } } },
      nutrition: makeNutritionFixture('a'),
    });
    assert.equal(nutritionOnly.format, 'portal_nutrition');
    assert.equal(nutritionOnly.hasNutrition, true);
    assert.equal(nutritionOnly.hasDvd, false);
    assert.equal(nutritionOnly.countMismatches.length, 1);

    const dvdOnly = parseBackupFile({
      backup_version: 1,
      app: 'portail-famille',
      exported_at: '2026-12-26T22:00:00.000Z',
      storage_mode: 'local',
      meta: { counts: { dvd: { dvd_items: 1 } } },
      dvd: makeDvdFixture('a'),
    });
    assert.equal(dvdOnly.format, 'portal_dvd');
    assert.equal(dvdOnly.hasNutrition, false);
    assert.equal(dvdOnly.hasDvd, true);
    assert.equal(dvdOnly.countMismatches.length, 0);
  });

  it('remains backward-compatible with legacy Nutrition and DVD exports', () => {
    const legacyNutrition = parseBackupFile({
      version: 1,
      exported_at: '2026-12-20T10:00:00.000Z',
      ...makeNutritionFixture('leg'),
    });
    assert.equal(legacyNutrition.format, 'legacy_nutrition');
    assert.equal(legacyNutrition.hasNutrition, true);
    assert.equal(legacyNutrition.hasDvd, false);

    const dvd = makeDvdFixture('leg');
    const legacyDvd = parseBackupFile({
      version: 1,
      exported_at: '2026-12-20T10:00:00.000Z',
      dvd_members: dvd.dvd_members,
      dvd_locations: dvd.dvd_locations.map((l) => ({ ...l, room_id: null })),
      dvd_items: dvd.dvd_items,
      dvd_seasons: dvd.dvd_seasons,
      dvd_watches: dvd.dvd_watches,
      // Intentionally omit dvd_rooms and dvd_random_pool (older export)
    });
    assert.equal(legacyDvd.format, 'legacy_dvd');
    assert.equal(legacyDvd.hasDvd, true);

    // Rejects invalid dvd_seasons.ownership_type
    const invalidSeasonOwnership = {
      ...dvd,
      dvd_seasons: dvd.dvd_seasons.map((s, idx) =>
        idx === 0 ? { ...s, ownership_type: 'invalid' } : s,
      ),
    };
    assert.throws(
      () =>
        parseBackupFile(
          JSON.stringify({
            backup_version: 1,
            app: 'portail-famille',
            exported_at: '2026-12-31T10:00:00.000Z',
            storage_mode: 'local',
            meta: { counts: {} },
            dvd: invalidSeasonOwnership,
          }),
        ),
      /ownership_type/,
    );
    assert.deepEqual(legacyDvd.dvd?.dvd_rooms, []);
    assert.deepEqual(legacyDvd.dvd?.dvd_random_pool, []);
    assert.deepEqual(legacyDvd.dvd?.dvd_temp_lists, []);
    assert.deepEqual(legacyDvd.dvd?.dvd_temp_list_members, []);
    assert.deepEqual(legacyDvd.dvd?.dvd_temp_list_items, []);
    assert.deepEqual(legacyDvd.dvd?.dvd_perm_lists, []);
    assert.deepEqual(legacyDvd.dvd?.dvd_perm_list_items, []);
    assert.deepEqual(legacyDvd.dvd?.dvd_wishlist, []);
  });

  it('rejects malformed files, unknown schemas, and broken foreign keys', () => {
    assert.throws(() => parseBackupFile(''), /vide/i);
    assert.throws(() => parseBackupFile('{bad json'), /syntaxe/i);
    assert.throws(() => parseBackupFile({ hello: 'world' }), /non reconnu/i);
    assert.throws(
      () =>
        parseBackupFile({
          backup_version: 99,
          app: 'portail-famille',
          nutrition: makeNutritionFixture('a'),
        }),
      /version/i,
    );

    const badNutrition = makeNutritionFixture('x');
    badNutrition.meals[0].profile_id = 'ghost-profile';
    assert.throws(
      () =>
        parseBackupFile({
          backup_version: 1,
          app: 'portail-famille',
          nutrition: badNutrition,
        }),
      /Référence introuvable/,
    );

    const badDvd = makeDvdFixture('x');
    badDvd.dvd_watches[0].member_id = 'ghost-member';
    assert.throws(
      () =>
        parseBackupFile({
          backup_version: 1,
          app: 'portail-famille',
          dvd: badDvd,
        }),
      /Référence introuvable/,
    );
  });
});

describe('restorePortalBackup (localStorage & mock Supabase)', () => {
  beforeEach(() => {
    installLocalStorageMock();
  });

  it('exports unified and separated backups from localStorage', async () => {
    window.localStorage.setItem(
      STORAGE_KEYS.localDb,
      JSON.stringify(makeNutritionFixture('a')),
    );
    window.localStorage.setItem(
      DVD_STORAGE_KEYS.localDb,
      JSON.stringify(makeDvdFixture('a')),
    );

    const unified = await exportPortalBackup({ nutrition: true, dvd: true });
    assert.equal(unified.payload.app, 'portail-famille');
    assert.equal(unified.payload.backup_version, 1);
    assert.ok(unified.payload.nutrition);
    assert.ok(unified.payload.dvd);
    assert.equal(unified.payload.meta.counts.nutrition?.foods, 1);
    assert.equal(unified.payload.meta.counts.dvd?.dvd_items, 1);

    const onlyNut = await exportPortalBackup({ nutrition: true, dvd: false });
    assert.ok(onlyNut.payload.nutrition);
    assert.equal(onlyNut.payload.dvd, undefined);
    assert.equal(onlyNut.payload.meta.counts.dvd, undefined);
  });

  it('replaces selected section without touching the unselected app in localStorage', async () => {
    const initialNut = makeNutritionFixture('old');
    const initialDvd = makeDvdFixture('keep');
    window.localStorage.setItem(STORAGE_KEYS.localDb, JSON.stringify(initialNut));
    window.localStorage.setItem(DVD_STORAGE_KEYS.localDb, JSON.stringify(initialDvd));

    const incomingNut = makeNutritionFixture('new');
    const parsed = parseBackupFile({
      backup_version: 1,
      app: 'portail-famille',
      nutrition: incomingNut,
    });

    await restorePortalBackup(parsed, {
      sections: { nutrition: true, dvd: false },
      mode: 'replace',
    });

    const savedNut = JSON.parse(
      window.localStorage.getItem(STORAGE_KEYS.localDb) ?? '{}',
    ) as NutritionBackupTables;
    const savedDvd = JSON.parse(
      window.localStorage.getItem(DVD_STORAGE_KEYS.localDb) ?? '{}',
    ) as DvdBackupTables;

    assert.deepEqual(
      savedNut.profiles.map((p) => p.id),
      ['prof-new'],
    );
    assert.deepEqual(
      savedDvd.dvd_members.map((m) => m.id),
      ['mem-keep'],
    );
  });

  it('merges by primary and composite unique keys in localStorage without deleting existing data', async () => {
    const existingNut = makeNutritionFixture('a');
    const existingDvd = makeDvdFixture('a');
    window.localStorage.setItem(STORAGE_KEYS.localDb, JSON.stringify(existingNut));
    window.localStorage.setItem(DVD_STORAGE_KEYS.localDb, JSON.stringify(existingDvd));

    const incomingNut = makeNutritionFixture('b');
    // Also add an update on the same composite key (profile_id, local_date) for prof-a
    incomingNut.profiles.push({ ...existingNut.profiles[0], name: 'Profil A MAJ' });
    incomingNut.quest_day_settings.push({
      profile_id: 'prof-a',
      local_date: '2026-12-19',
      is_ignored: false,
      reason: 'Corrigé',
    });

    const incomingDvd = makeDvdFixture('b');
    // Same unique (item_id, season_number) with updated episode_count and different id
    incomingDvd.dvd_members.push({ ...existingDvd.dvd_members[0] });
    incomingDvd.dvd_items.push({ ...existingDvd.dvd_items[0] });
    incomingDvd.dvd_rooms.push({ ...existingDvd.dvd_rooms[0] });
    incomingDvd.dvd_locations.push({ ...existingDvd.dvd_locations[0] });
    incomingDvd.dvd_seasons.push({
      ...existingDvd.dvd_seasons[0],
      id: 'season-a-new-id',
      episode_count: 12,
    });
    incomingDvd.dvd_random_pool.push({
      id: 'pool-a-new-id',
      item_id: 'item-a',
      member_id: 'mem-a',
      created_at: '2026-12-25T10:00:00.000Z',
    });

    const parsed = parseBackupFile({
      backup_version: 1,
      app: 'portail-famille',
      nutrition: incomingNut,
      dvd: incomingDvd,
    });

    await restorePortalBackup(parsed, {
      sections: { nutrition: true, dvd: true },
      mode: 'merge',
    });

    const savedNut = JSON.parse(
      window.localStorage.getItem(STORAGE_KEYS.localDb) ?? '{}',
    ) as NutritionBackupTables;
    assert.equal(savedNut.profiles.length, 2);
    assert.equal(
      savedNut.profiles.find((p) => p.id === 'prof-a')?.name,
      'Profil A MAJ',
    );
    assert.equal(savedNut.quest_day_settings.length, 2);
    assert.equal(
      savedNut.quest_day_settings.find(
        (s) => s.profile_id === 'prof-a' && s.local_date === '2026-12-19',
      )?.is_ignored,
      false,
    );

    const savedDvd = JSON.parse(
      window.localStorage.getItem(DVD_STORAGE_KEYS.localDb) ?? '{}',
    ) as DvdBackupTables;
    assert.equal(savedDvd.dvd_items.length, 2);
    assert.equal(savedDvd.dvd_seasons.length, 2);
    assert.equal(
      savedDvd.dvd_seasons.find(
        (s) => s.item_id === 'item-a' && s.season_number === 1,
      )?.episode_count,
      12,
    );
    assert.equal(savedDvd.dvd_random_pool.length, 2);
  });

  it('uses child->parent delete & chunked insert in Supabase replace, and exact onConflict in merge', async () => {
    const parsed = parseBackupFile({
      backup_version: 1,
      app: 'portail-famille',
      nutrition: makeNutritionFixture('a'),
      dvd: makeDvdFixture('a'),
    });

    // Replace mode with optional dvd_rooms missing
    const replaceMock = createFakeTransferClient({}, new Set(['dvd_rooms']));
    const replaceSummary = await restorePortalBackup(parsed, {
      sections: { nutrition: true, dvd: true },
      mode: 'replace',
      client: replaceMock.client,
    });
    const deleteOrder = replaceMock.calls.deletes.map((d) => d.table);
    assert.ok(deleteOrder.indexOf('meal_items') < deleteOrder.indexOf('meals'));
    assert.ok(deleteOrder.indexOf('meals') < deleteOrder.indexOf('profiles'));
    assert.ok(deleteOrder.indexOf('recipe_items') < deleteOrder.indexOf('recipes'));
    assert.ok(deleteOrder.indexOf('weight_logs') < deleteOrder.indexOf('profiles'));
    assert.ok(
      deleteOrder.indexOf('quest_day_settings') < deleteOrder.indexOf('profiles'),
    );
    assert.equal(deleteOrder[7], 'profiles');
    assert.equal(deleteOrder[8], 'dvd_wishlist');
    assert.equal(deleteOrder[9], 'dvd_perm_list_items');
    assert.equal(deleteOrder[10], 'dvd_perm_lists');
    assert.equal(deleteOrder[11], 'dvd_temp_list_items');
    assert.equal(deleteOrder[12], 'dvd_temp_list_members');
    assert.equal(deleteOrder[13], 'dvd_temp_lists');
    assert.equal(deleteOrder[14], 'dvd_random_pool');
    assert.equal(deleteOrder[21], 'dvd_members');
    assert.ok(deleteOrder.indexOf('dvd_watches') < deleteOrder.indexOf('dvd_seasons'));
    assert.ok(deleteOrder.indexOf('dvd_seasons') < deleteOrder.indexOf('dvd_items'));
    assert.ok(deleteOrder.indexOf('dvd_items') < deleteOrder.indexOf('dvd_boxsets'));
    assert.ok(
      deleteOrder.indexOf('dvd_boxsets') < deleteOrder.indexOf('dvd_locations'),
    );
    assert.ok(
      deleteOrder.indexOf('dvd_locations') < deleteOrder.indexOf('dvd_rooms'),
    );
    assert.equal(replaceMock.calls.inserts[0].table, 'profiles');
    assert.ok(replaceSummary.warnings.some((w) => w.includes('dvd_rooms')));

    // Merge mode: zero deletes, specific conflict targets
    const mergeMock = createFakeTransferClient({}, new Set(['dvd_random_pool']));
    const mergeSummary = await restorePortalBackup(parsed, {
      sections: { nutrition: true, dvd: true },
      mode: 'merge',
      client: mergeMock.client,
    });
    assert.equal(mergeMock.calls.deletes.length, 0);
    const conflictByTable = Object.fromEntries(
      mergeMock.calls.upserts.map((u) => [u.table, u.onConflict]),
    );
    assert.equal(conflictByTable.profiles, 'id');
    assert.equal(conflictByTable.quest_day_settings, 'profile_id,local_date');
    assert.equal(conflictByTable.dvd_seasons, 'item_id,season_number');
    assert.equal(conflictByTable.dvd_temp_list_members, 'list_id,member_id');
    assert.equal(
      conflictByTable.dvd_temp_list_items,
      'list_id,item_id,added_by_member_id',
    );
    assert.equal(conflictByTable.dvd_perm_list_items, 'list_id,item_id');
    assert.ok(mergeSummary.warnings.some((w) => w.includes('dvd_random_pool')));
  });

  it('counts Supabase tables and tolerates missing optional DVD tables', async () => {
    const { client } = createFakeTransferClient(
      {
        profiles: [{ id: '1' }, { id: '2' }],
        dvd_items: [{ id: 'd1' }],
      },
      new Set(['dvd_random_pool']),
    );
    const result = await getPortalTableCounts(client);
    assert.equal(result.storageMode, 'supabase');
    assert.equal(result.nutrition.profiles, 2);
    assert.equal(result.dvd.dvd_items, 1);
    assert.equal(result.dvd.dvd_random_pool, 0);
    assert.deepEqual(result.missingTables, ['dvd_random_pool']);
    assert.equal(result.warnings.length, 1);
  });

  it('preserves dvd_seasons.ownership_type (null, physical, streaming_only) end-to-end across export, validation, merge, and replace', async () => {
    const buildMultiSeasonDvd = (): DvdBackupTables => {
      const base = makeDvdFixture('s');
      const sBase = base.dvd_seasons[0];
      return {
        ...base,
        dvd_seasons: [
          { ...sBase, id: sBase.id, season_number: 1, ownership_type: null },
          {
            ...sBase,
            id: 'season-phys',
            season_number: 2,
            ownership_type: 'physical',
          },
          {
            ...sBase,
            id: 'season-stream',
            season_number: 3,
            ownership_type: 'streaming_only',
          },
        ],
      };
    };

    const dvdMulti = buildMultiSeasonDvd();

    // 1a. Export in localStorage preserves exact values (and normalizes omitted field to null)
    const legacyStored = {
      ...dvdMulti,
      dvd_seasons: dvdMulti.dvd_seasons.map((s) => {
        if (s.season_number === 1) {
          const copy: Record<string, unknown> = { ...s };
          delete copy.ownership_type;
          return copy;
        }
        return s;
      }),
    };
    window.localStorage.setItem(
      DVD_STORAGE_KEYS.localDb,
      JSON.stringify(legacyStored),
    );
    const localExport = await exportPortalBackup({
      nutrition: false,
      dvd: true,
    });
    assert.deepEqual(
      localExport.payload.dvd?.dvd_seasons.map((s) => [
        s.season_number,
        s.ownership_type,
      ]),
      [
        [1, null],
        [2, 'physical'],
        [3, 'streaming_only'],
      ],
    );

    // 1b. Export via mock Supabase (fetchAllRows('dvd_seasons', ...)) preserves exact values
    const supabaseExportClient = createFakeTransferClient(
      dvdMulti as unknown as Record<string, Record<string, unknown>[]>,
    );
    const supabaseExport = await exportDvdDataWithWarnings({
      client: supabaseExportClient.client,
    });
    assert.deepEqual(
      supabaseExport.payload.dvd_seasons.map((s) => [
        s.season_number,
        s.ownership_type,
      ]),
      [
        [1, null],
        [2, 'physical'],
        [3, 'streaming_only'],
      ],
    );

    // 2. Parsing & validation: accepts valid values, defaults legacy missing field to null, rejects invalid values
    const parsedLegacyPortal = parseBackupFile({
      backup_version: 1,
      app: 'portail-famille',
      dvd: {
        ...dvdMulti,
        dvd_seasons: dvdMulti.dvd_seasons.map((s) => {
          const copy: Record<string, unknown> = { ...s };
          delete copy.ownership_type;
          return copy;
        }),
      },
    });
    assert.deepEqual(
      parsedLegacyPortal.dvd?.dvd_seasons.map((s) => s.ownership_type),
      [null, null, null],
    );

    const parsedLegacyDvd = parseBackupFile({
      version: 1,
      exported_at: '2026-12-31T00:00:00.000Z',
      dvd_members: dvdMulti.dvd_members,
      dvd_locations: dvdMulti.dvd_locations.map((l) => ({ ...l, room_id: null })),
      dvd_items: dvdMulti.dvd_items,
      dvd_seasons: dvdMulti.dvd_seasons.map((s) => {
        const copy: Record<string, unknown> = { ...s };
        delete copy.ownership_type;
        return copy;
      }),
      dvd_watches: dvdMulti.dvd_watches,
    });
    assert.deepEqual(
      parsedLegacyDvd.dvd?.dvd_seasons.map((s) => s.ownership_type),
      [null, null, null],
    );

    for (const badValue of ['invalid', '', 42]) {
      const badDvdPayload = {
        ...dvdMulti,
        dvd_seasons: dvdMulti.dvd_seasons.map((s, idx) =>
          idx === 0 ? { ...s, ownership_type: badValue } : s,
        ),
      };
      assert.throws(
        () =>
          parseBackupFile({
            backup_version: 1,
            app: 'portail-famille',
            dvd: badDvdPayload,
          }),
        /ownership_type/,
      );
      assert.throws(
        () => validateDvdBackupPayload(badDvdPayload),
        /ownership_type/,
      );
    }

    // 3a. Restore in localStorage: replace preserves exact values
    const parsedInitial = parseBackupFile({
      backup_version: 1,
      app: 'portail-famille',
      dvd: dvdMulti,
    });
    await restorePortalBackup(parsedInitial, {
      sections: { nutrition: false, dvd: true },
      mode: 'replace',
    });
    let storedAfter = JSON.parse(
      window.localStorage.getItem(DVD_STORAGE_KEYS.localDb) ?? '{}',
    ) as DvdBackupTables;
    assert.deepEqual(
      storedAfter.dvd_seasons.map((s) => [s.season_number, s.ownership_type]),
      [
        [1, null],
        [2, 'physical'],
        [3, 'streaming_only'],
      ],
    );

    // 3b. Restore in localStorage: merge transitions streaming_only -> physical, physical -> streaming_only, null -> physical
    const updatedMulti: DvdBackupTables = {
      ...dvdMulti,
      dvd_seasons: [
        {
          ...dvdMulti.dvd_seasons[0],
          id: 'season-null-alt',
          ownership_type: 'physical',
        },
        {
          ...dvdMulti.dvd_seasons[1],
          id: 'season-phys-alt',
          ownership_type: 'streaming_only',
        },
        {
          ...dvdMulti.dvd_seasons[2],
          id: 'season-stream-alt',
          ownership_type: 'physical',
        },
      ],
      dvd_watches: dvdMulti.dvd_watches.map((w) => ({
        ...w,
        season_id: 'season-null-alt',
      })),
    };
    const parsedUpdated = parseBackupFile({
      backup_version: 1,
      app: 'portail-famille',
      dvd: updatedMulti,
    });
    await restorePortalBackup(parsedUpdated, {
      sections: { nutrition: false, dvd: true },
      mode: 'merge',
    });
    storedAfter = JSON.parse(
      window.localStorage.getItem(DVD_STORAGE_KEYS.localDb) ?? '{}',
    ) as DvdBackupTables;
    assert.equal(storedAfter.dvd_seasons.length, 3);
    assert.deepEqual(
      storedAfter.dvd_seasons
        .sort((a, b) => a.season_number - b.season_number)
        .map((s) => [s.season_number, s.ownership_type]),
      [
        [1, 'physical'],
        [2, 'streaming_only'],
        [3, 'physical'],
      ],
    );

    // 4a. Restore in mock Supabase: replace inserts exact ownership_type values
    const replaceMock = createFakeTransferClient({});
    await restorePortalBackup(parsedInitial, {
      sections: { nutrition: false, dvd: true },
      mode: 'replace',
      client: replaceMock.client,
    });
    const insertedSeasons = replaceMock.calls.inserts.find(
      (c) => c.table === 'dvd_seasons',
    )?.rows as Array<{ season_number: number; ownership_type: string | null }>;
    assert.deepEqual(
      insertedSeasons.map((s) => [s.season_number, s.ownership_type]),
      [
        [1, null],
        [2, 'physical'],
        [3, 'streaming_only'],
      ],
    );

    // 4b. Restore in mock Supabase: merge upserts on item_id,season_number preserving updated ownership_type
    const mergeMock = createFakeTransferClient({});
    await restorePortalBackup(parsedUpdated, {
      sections: { nutrition: false, dvd: true },
      mode: 'merge',
      client: mergeMock.client,
    });
    const upsertCall = mergeMock.calls.upserts.find(
      (c) => c.table === 'dvd_seasons',
    );
    assert.equal(upsertCall?.onConflict, 'item_id,season_number');
    assert.deepEqual(
      (
        upsertCall?.rows as Array<{
          season_number: number;
          ownership_type: string | null;
        }>
      ).map((s) => [s.season_number, s.ownership_type]),
      [
        [1, 'physical'],
        [2, 'streaming_only'],
        [3, 'physical'],
      ],
    );
  });

  it('round-trips dvd_boxsets and dvd_items.boxset_id across export, validation, localStorage and Supabase restore', async () => {
    const base = makeDvdFixture('box');
    const boxsetId = 'boxset-1';
    const movie1 = {
      ...base.dvd_items[0],
      id: 'movie-1',
      media_type: 'movie' as const,
      title_fr: 'Film Coffret 1',
      boxset_id: boxsetId,
    };
    const movie2 = {
      ...base.dvd_items[0],
      id: 'movie-2',
      media_type: 'movie' as const,
      title_fr: 'Film Coffret 2',
      boxset_id: boxsetId,
    };
    const dvdWithBoxset: DvdBackupTables = {
      ...base,
      dvd_boxsets: [
        {
          id: boxsetId,
          name: 'Coffret Test',
          format: 'Blu-ray',
          barcode: '3334445556667',
          location_id: base.dvd_locations[0].id,
          shelf_level: 2,
          owner_member_ids: [base.dvd_members[0].id],
          note: null,
          created_at: '2026-12-31T08:00:00.000Z',
        },
      ],
      dvd_items: [movie1, movie2],
      dvd_seasons: [],
      dvd_watches: [],
      dvd_random_pool: [],
      dvd_temp_list_items: [],
      dvd_perm_list_items: [],
    };

    // 1. Parse & validate portal backup containing dvd_boxsets
    const parsed = parseBackupFile({
      backup_version: 1,
      app: 'portail-famille',
      dvd: dvdWithBoxset,
    });
    assert.equal(parsed.dvd?.dvd_boxsets.length, 1);
    assert.equal(parsed.dvd?.dvd_boxsets[0].name, 'Coffret Test');
    assert.deepEqual(
      parsed.dvd?.dvd_items.map((it) => it.boxset_id),
      [boxsetId, boxsetId],
    );

    // 2. Legacy export without dvd_boxsets parses cleanly
    const legacyDvd: Record<string, unknown> = {
      ...base,
      dvd_items: base.dvd_items.map((it) => {
        const copy: Record<string, unknown> = { ...it };
        delete copy.boxset_id;
        return copy;
      }),
    };
    delete legacyDvd.dvd_boxsets;
    const parsedLegacy = parseBackupFile({
      backup_version: 1,
      app: 'portail-famille',
      dvd: legacyDvd,
    });
    assert.deepEqual(parsedLegacy.dvd?.dvd_boxsets, []);
    assert.equal(parsedLegacy.dvd?.dvd_items[0].boxset_id, null);

    // 3. Invalid boxset_id FK rejected by parseBackupFile and validateDvdBackupPayload
    const badFkPayload = {
      ...dvdWithBoxset,
      dvd_items: [{ ...movie1, boxset_id: 'unknown-boxset' }, movie2],
    };
    assert.throws(
      () =>
        parseBackupFile({
          backup_version: 1,
          app: 'portail-famille',
          dvd: badFkPayload,
        }),
      /boxset_id/,
    );
    assert.throws(
      () => validateDvdBackupPayload(badFkPayload),
      /boxset_id/,
    );

    // 4. Restore in localStorage (replace & merge)
    await restorePortalBackup(parsed, {
      sections: { nutrition: false, dvd: true },
      mode: 'replace',
    });
    const exportedLocal = await exportDvdDataWithWarnings();
    assert.equal(exportedLocal.payload.dvd_boxsets.length, 1);
    assert.equal(exportedLocal.payload.dvd_boxsets[0].id, boxsetId);
    assert.deepEqual(
      exportedLocal.payload.dvd_items.map((it) => it.boxset_id),
      [boxsetId, boxsetId],
    );

    const renamedParsed = parseBackupFile({
      backup_version: 1,
      app: 'portail-famille',
      dvd: {
        ...dvdWithBoxset,
        dvd_boxsets: [{ ...dvdWithBoxset.dvd_boxsets[0], name: 'Coffret Renommé' }],
      },
    });
    await restorePortalBackup(renamedParsed, {
      sections: { nutrition: false, dvd: true },
      mode: 'merge',
    });
    const storedAfterMerge = JSON.parse(
      window.localStorage.getItem(DVD_STORAGE_KEYS.localDb) ?? '{}',
    ) as DvdBackupTables;
    assert.equal(storedAfterMerge.dvd_boxsets[0].name, 'Coffret Renommé');

    // 5. Restore in mock Supabase: dvd_boxsets inserted/upserted before dvd_items and deleted after dvd_items
    const replaceMock = createFakeTransferClient({});
    await restorePortalBackup(parsed, {
      sections: { nutrition: false, dvd: true },
      mode: 'replace',
      client: replaceMock.client,
    });
    const deleteOrder = replaceMock.calls.deletes.map((d) => d.table);
    const insertOrder = replaceMock.calls.inserts.map((i) => i.table);
    assert.ok(deleteOrder.indexOf('dvd_items') < deleteOrder.indexOf('dvd_boxsets'));
    assert.ok(insertOrder.indexOf('dvd_boxsets') < insertOrder.indexOf('dvd_items'));

    const mergeMock = createFakeTransferClient({});
    await restorePortalBackup(renamedParsed, {
      sections: { nutrition: false, dvd: true },
      mode: 'merge',
      client: mergeMock.client,
    });
    const upsertOrder = mergeMock.calls.upserts.map((u) => u.table);
    const boxsetUpsert = mergeMock.calls.upserts.find(
      (u) => u.table === 'dvd_boxsets',
    );
    assert.equal(boxsetUpsert?.onConflict, 'id');
    assert.ok(upsertOrder.indexOf('dvd_boxsets') < upsertOrder.indexOf('dvd_items'));
  });
});
