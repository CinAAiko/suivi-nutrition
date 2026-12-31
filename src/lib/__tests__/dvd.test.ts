import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  analyzeBoxsetDraftChanges,
  buildConvertedPhysicalInput,
  buildFamilyPoolSummary,
  buildPermListItems,
  buildRoomShelvesView,
  buildSeriesMergeSeasonRows,
  buildShelfLocationView,
  buildWatchHistoryEntries,
  computeMemberCollectionStats,
  createCollectionFiltersFromSearchParams,
  createDefaultCollectionFilters,
  dvdItemToInput,
  evaluateBoxsetMovieLink,
  extractCatalogSuggestions,
  filterAndSortWishlistItems,
  filterDvdItems,
  filterRandomCandidates,
  findDvdItemsByTmdbId,
  findProbableDuplicate,
  formatDvdLocation,
  formatFamilyRating,
  getDvdDuplicateCountMap,
  getEffectiveSeasonLocation,
  getEffectiveSeasonOwnership,
  getEffectiveSeasonPresence,
  getItemFamilyRating,
  getOutEntries,
  getPendingReviewPrompts,
  getSeasonMemberProgress,
  getSeriesMemberProgress,
  getTodayWatchSession,
  getWatchesForItemOrTmdb,
  getWishlistItemVisibility,
  getWishlistSessionKey,
  groupTempListItems,
  hasActiveCollectionFilters,
  hasBoxsetCommonFieldsChanged,
  hasMemberWatchedMovie,
  hasPhysicalDataToResetOnStreamingSwitch,
  isUnwatchedByMember,
  isValidWishlistPin,
  normalizeSearchText,
  pickFromFamilyPool,
  pickRandomItem,
  rankDvdQuality,
  readCollectionSortMode,
  saveCollectionSortMode,
  wishlistItemToDvdPrefill,
} from '../dvd/domain';
import { DVD_GEMINI_PROMPT, parseDvdGeminiJson } from '../dvd/geminiPrompt';
import {
  applyBatchCommonSettings,
  createBatchDraftsFromGemini,
  parsedGeminiToDvdItemInput,
  updateBatchDraftItem,
  type DvdBatchCommonSettings,
} from '../dvd/batchImport';
import {
  canonicalizeDvdItemInput,
  canonicalizeDvdWatchEditValue,
  isDvdItemFormDirty,
  isDvdWatchFormDirty,
} from '../dvd/unsavedChanges';
import {
  LOCATION_PICKER_NONE,
  LOCATION_PICKER_UNASSIGNED,
  readLastDvdLocation,
  resolveInitialPhysicalLocation,
  saveLastDvdLocation,
  selectRoomForLocationPicker,
  selectShelfForLocationPicker,
} from '../dvd/lastLocation';
import {
  addDvdItemToPermList,
  addDvdItemToTempList,
  addMovieToDvdBoxset,
  addRandomPoolItem,
  addWishlistItem,
  clearAllRandomPool,
  clearMemberRandomPool,
  createDvdBoxsetFromExistingMovies,
  createDvdBoxsetWithMovies,
  createDvdItem,
  createDvdItemsBatch,
  createDvdLocation,
  createDvdRoom,
  createPermList,
  createTempList,
  deleteDvdBoxset,
  deleteDvdItem,
  deleteDvdLocation,
  deleteDvdRoom,
  deleteDvdWatches,
  deletePermList,
  deleteTempList,
  deleteWishlistItem,
  detachMovieFromDvdBoxset,
  dismissDvdWatchReviewPrompt,
  exportDvdData,
  formatSupabaseError,
  getDvdSnapshot,
  importDvdData,
  isMissingTableError,
  logDvdWatches,
  markSeasonWatched,
  mergeDvdSeriesSeasons,
  quickLogDvdWatch,
  removeDvdItemFromPermList,
  removeDvdItemFromTempList,
  removeRandomPoolItem,
  reorderDvdRooms,
  syncDvdBoxset,
  toggleMovieWatch,
  toggleRandomPoolItem,
  toggleWishlistPurchased,
  updateDvdItem,
  updateDvdItemOwnership,
  updateDvdLocation,
  updateDvdMember,
  updateDvdRoom,
  updateDvdSeasonOwnership,
  updateDvdSeasonPresence,
  updateDvdWatchReview,
  updateMemberWishlistPin,
  updatePermList,
  updateTempListSettings,
  updateWishlistItem,
  validateDvdBackupPayload,
} from '../dvd/dataStore';
import {
  DVD_OWNER_FILTER_FAMILY,
  DVD_STORAGE_KEYS,
  type DvdItemInput,
  type DvdItemWithDetails,
  type DvdMember,
  type DvdSeason,
} from '../dvd/types';

// Minimal mock window.localStorage for Node test environment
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

function makeMovieInput(overrides: Partial<DvdItemInput> = {}): DvdItemInput {
  return {
    media_type: 'movie',
    ownership_type: 'physical',
    source_note: null,
    title_fr: 'Inception',
    title_original: 'Inception',
    year: 2010,
    director: 'Christopher Nolan',
    cast_members: ['Leonardo DiCaprio', 'Marion Cotillard'],
    genres: ['Science-fiction', 'Thriller'],
    duration_min: 148,
    format: 'Blu-ray',
    languages: ['Français', 'Anglais'],
    synopsis: 'Un voleur infiltre les rêves.',
    poster_url: null,
    tmdb_id: null,
    barcode: null,
    location_id: null,
    shelf_level: null,
    shelf_order: null,
    presence_status: 'on_shelf',
    loaned_to: null,
    loaned_at: null,
    is_exact: true,
    note: null,
    seasons: [],
    ...overrides,
  };
}

describe('DVD Gemini prompt & parser', () => {
  it('forbids asking Gemini for poster URLs and focuses on identification & physical support', () => {
    assert.match(DVD_GEMINI_PROMPT, /items/);
    assert.match(DVD_GEMINI_PROMPT, /poster_url/);
    assert.match(DVD_GEMINI_PROMPT, /INTERDICTION ABSOLUE/i);
    assert.match(DVD_GEMINI_PROMPT, /title_fr/);
    assert.match(DVD_GEMINI_PROMPT, /format/);
    assert.match(DVD_GEMINI_PROMPT, /note/);
  });

  it('strips markdown fences, normalizes formats/seasons, and drops poster_url', () => {
    const raw = `\`\`\`json
    {
      "items": [
        {
          "media_type": "movie",
          "title_fr": "Forrest Gump",
          "title_original": "Forrest Gump",
          "year": 1994,
          "director": "Robert Zemeckis",
          "cast_members": ["Tom Hanks", "tom hanks", "Robin Wright"],
          "genres": ["Drame"],
          "duration_min": 142,
          "format": "blu ray",
          "languages": ["Français"],
          "synopsis": "Une vie extraordinaire.",
          "poster_url": "https://evil.example/ignore.jpg",
          "is_exact": true
        },
        {
          "media_type": "series",
          "title_fr": "Breaking Bad",
          "year": 2008,
          "format": "Coffret",
          "seasons": [
            { "season_number": 2, "episode_count": 13, "year": 2009 },
            { "season_number": 1, "episode_count": 7, "year": 2008 }
          ],
          "is_exact": false
        }
      ]
    }
    \`\`\``;

    const result = parseDvdGeminiJson(raw);
    assert.equal(result.ok, true);
    if (!result.ok) return;

    assert.equal(result.items.length, 2);
    assert.equal(result.items[0].title_fr, 'Forrest Gump');
    assert.equal(result.items[0].format, 'Blu-ray');
    assert.deepEqual(result.items[0].cast_members, ['Tom Hanks', 'Robin Wright']);
    assert.equal('poster_url' in result.items[0], false);

    assert.equal(result.items[1].media_type, 'series');
    assert.deepEqual(
      result.items[1].seasons.map((s) => [s.season_number, s.episode_count]),
      [
        [1, 7],
        [2, 13],
      ],
    );
  });

  it('rejects invalid JSON or missing title_fr', () => {
    assert.equal(parseDvdGeminiJson('not json').ok, false);
    assert.equal(
      parseDvdGeminiJson(JSON.stringify({ items: [{ media_type: 'movie' }] })).ok,
      false,
    );
  });
});

describe('DVD localStorage dataStore (dvd_local_db_v1) & domain logic', () => {
  let rawStore: Map<string, string>;

  beforeEach(() => {
    rawStore = installLocalStorageMock();
  });

  it('seeds 4 editable members and stores data under dvd_local_db_v1', async () => {
    const snap = await getDvdSnapshot();
    assert.equal(snap.members.length, 4);
    assert.deepEqual(
      snap.members.map((m) => m.name),
      ['Membre 1', 'Membre 2', 'Membre 3', 'Membre 4'],
    );
    assert.ok(rawStore.has(DVD_STORAGE_KEYS.localDb));

    await updateDvdMember(snap.members[0].id, { name: 'Nicolas', color: '#f59e0b' });
    const after = await getDvdSnapshot();
    assert.equal(after.members[0].name, 'Nicolas');
  });

  it('clamps shelf_level when shelf_count shrinks and clears location on delete', async () => {
    const salon = await createDvdLocation({ name: 'Salon', shelf_count: 4 });
    const movie = await createDvdItem(
      makeMovieInput({
        location_id: salon.id,
        shelf_level: 4,
      }),
    );

    await updateDvdLocation(salon.id, { shelf_count: 2 });
    let snap = await getDvdSnapshot();
    assert.equal(snap.items.find((i) => i.id === movie.id)?.shelf_level, 2);

    await deleteDvdLocation(salon.id);
    snap = await getDvdSnapshot();
    assert.equal(snap.items.find((i) => i.id === movie.id)?.location_id, null);
    assert.equal(snap.items.find((i) => i.id === movie.id)?.shelf_level, null);
  });

  it('preserves dvd_watches when editing a series (in-place season reconciliation)', async () => {
    const snap0 = await getDvdSnapshot();
    const memberId = snap0.members[0].id;

    const series = await createDvdItem(
      makeMovieInput({
        media_type: 'series',
        title_fr: 'Severance',
        year: 2022,
        seasons: [
          { season_number: 1, episode_count: 9, year: 2022 },
          { season_number: 2, episode_count: 10, year: 2025 },
        ],
      }),
    );
    const s1Id = series.seasons[0].id;

    await markSeasonWatched(series.id, s1Id, 9, memberId, '2026-01-10');

    // Edit title and add Season 3 without deleting Season 1 watches
    const updated = await updateDvdItem(series.id, {
      ...makeMovieInput({
        media_type: 'series',
        title_fr: 'Severance (VF)',
        year: 2022,
        seasons: [
          { id: s1Id, season_number: 1, episode_count: 9, year: 2022 },
          { season_number: 2, episode_count: 10, year: 2025 },
          { season_number: 3, episode_count: 8, year: 2026 },
        ],
      }),
    });

    assert.equal(updated.seasons.length, 3);
    const progress = getSeasonMemberProgress(
      updated.seasons[0],
      updated.watches,
      memberId,
    );
    assert.deepEqual(progress, { watched: 9, total: 9 });
  });

  it('handles season location/presence overrides, out entries, filtering, shelves, and random picker', async () => {
    const snap0 = await getDvdSnapshot();
    const m1 = snap0.members[0].id;
    const m2 = snap0.members[1].id;

    const salon = await createDvdLocation({ name: 'Salon', shelf_count: 3 });
    const bureau = await createDvdLocation({ name: 'Bureau', shelf_count: 2 });

    const moviePhysical = await createDvdItem(
      makeMovieInput({
        title_fr: 'Le Parrain',
        year: 1972,
        director: 'Francis Ford Coppola',
        cast_members: ['Marlon Brando', 'Al Pacino'],
        genres: ['Drame', 'Policier'],
        languages: ['Français', 'Anglais'],
        duration_min: 175,
        location_id: salon.id,
        shelf_level: 3,
      }),
    );

    const movieStreaming = await createDvdItem(
      makeMovieInput({
        title_fr: 'Klaus',
        year: 2019,
        ownership_type: 'streaming_only',
        source_note: 'Netflix',
        format: 'Numérique',
        genres: ['Animation'],
        languages: ['Français'],
        duration_min: 96,
      }),
    );

    const series = await createDvdItem(
      makeMovieInput({
        media_type: 'series',
        title_fr: 'Dark',
        year: 2017,
        genres: ['Science-fiction'],
        languages: ['Allemand', 'Français'],
        duration_min: 55,
        location_id: salon.id,
        shelf_level: 1,
        seasons: [
          { season_number: 1, episode_count: 10, year: 2017 },
          { season_number: 2, episode_count: 8, year: 2019 },
        ],
      }),
    );

    // Override season 2 location & loan status
    await updateDvdSeasonPresence(series.seasons[1].id, {
      location_id: bureau.id,
      shelf_level: 2,
      presence_status: 'loaned',
      loaned_to: 'Paul',
      loaned_at: '2026-12-01',
    });

    await toggleMovieWatch(moviePhysical.id, m1, '2026-12-10');

    const snap = await getDvdSnapshot();
    const dark = snap.items.find((i) => i.id === series.id)!;
    assert.deepEqual(getEffectiveSeasonLocation(dark, dark.seasons[0]), {
      location_id: salon.id,
      shelf_level: 1,
      isOverride: false,
    });
    assert.deepEqual(getEffectiveSeasonPresence(dark, dark.seasons[1]), {
      presence_status: 'loaned',
      loaned_to: 'Paul',
      loaned_at: '2026-12-01',
      isOverride: true,
    });

    // Out entries
    const outEntries = getOutEntries(snap.items);
    assert.equal(outEntries.length, 1);
    assert.equal(outEntries[0].loaned_to, 'Paul');
    assert.equal(outEntries[0].season?.season_number, 2);

    // Filter by actor (accent-insensitive) & unwatched
    const actorHits = filterDvdItems(
      snap.items,
      {
        ...createDefaultCollectionFilters(),
        focusFilter: { type: 'actor', value: 'al pacino' },
      },
      m1,
    );
    assert.deepEqual(
      actorHits.map((i) => i.title_fr),
      ['Le Parrain'],
    );

    const unwatchedByM1 = filterDvdItems(
      snap.items,
      {
        ...createDefaultCollectionFilters(),
        ownershipType: 'all',
        unwatchedByActiveMember: true,
      },
      m1,
    );
    assert.equal(
      unwatchedByM1.some((i) => i.id === moviePhysical.id),
      false,
    );
    assert.equal(
      unwatchedByM1.some((i) => i.id === movieStreaming.id),
      true,
    );

    // Missing / loaned filter
    const outFiltered = filterDvdItems(
      snap.items,
      { ...createDefaultCollectionFilters(), missingOrLoanedOnly: true },
      m1,
    );
    assert.deepEqual(
      outFiltered.map((i) => i.title_fr),
      ['Dark'],
    );

    // Shelves view ordered from highest floor to floor 1
    const shelves = buildShelfLocationView(snap.locations, snap.items);
    assert.deepEqual(
      shelves.locationViews[0].levels.map((l) => l.level),
      [3, 2, 1],
    );
    assert.equal(shelves.locationViews[0].levels[0].placements[0].item.title_fr, 'Le Parrain');
    assert.equal(
      shelves.locationViews[1].levels[0].placements[0].season?.season_number,
      2,
    );

    // Random criteria
    const candidates = filterRandomCandidates(snap.items, {
      mediaType: 'movie',
      genres: [],
      languages: [],
      format: '',
      maxDurationMin: 120,
      includeStreaming: true,
      unwatchedByMemberIds: [m1, m2],
    });
    assert.deepEqual(
      candidates.map((c) => c.title_fr),
      ['Klaus'],
    );
    assert.equal(pickRandomItem(candidates, null, () => 0)?.title_fr, 'Klaus');

    // Duplicate detection & suggestions
    assert.equal(
      findProbableDuplicate({ title_fr: 'le parrain', year: 1972 }, snap.items)?.id,
      moviePhysical.id,
    );
    assert.equal(
      findProbableDuplicate({ title_fr: 'le parrain', year: 2020 }, snap.items),
      null,
    );
    const suggestions = extractCatalogSuggestions(snap.items);
    assert.ok(suggestions.actors.includes('Al Pacino'));
    assert.ok(suggestions.borrowers.includes('Paul'));

    // Backup export / validate / import roundtrip
    const backup = await exportDvdData();
    assert.equal(backup.dvd_members.length, 4);
    assert.equal(backup.dvd_items.length, 3);
    assert.equal(backup.dvd_seasons.length, 2);
    assert.equal(backup.dvd_watches.length, 1);
    assert.deepEqual(backup.dvd_random_pool, []);

    const validated = validateDvdBackupPayload(JSON.parse(JSON.stringify(backup)));
    await importDvdData(validated);
    const afterImport = await getDvdSnapshot();
    assert.equal(afterImport.items.length, 3);
    assert.equal(afterImport.locations.length, 2);
  });

  it('manages collaborative family random pool with fair/weighted draws, cascade delete, and legacy backup compatibility', async () => {
    const snap0 = await getDvdSnapshot();
    const m1 = snap0.members[0].id;
    const m2 = snap0.members[1].id;
    const m3 = snap0.members[2].id;

    const a = await createDvdItem(makeMovieInput({ title_fr: 'Alpha' }));
    const b = await createDvdItem(makeMovieInput({ title_fr: 'Beta' }));
    const c = await createDvdItem(makeMovieInput({ title_fr: 'Gamma' }));

    // Unique (item_id, member_id)
    await addRandomPoolItem(a.id, m1);
    await addRandomPoolItem(a.id, m1); // duplicate ignored
    await addRandomPoolItem(a.id, m2);
    await addRandomPoolItem(a.id, m3); // weight 3 for Alpha
    await addRandomPoolItem(b.id, m1); // weight 1 for Beta

    let snap = await getDvdSnapshot();
    assert.equal(snap.randomPool.length, 4);

    const summary = buildFamilyPoolSummary(snap.randomPool, snap.items, snap.members);
    assert.equal(summary.totalVotes, 4);
    assert.equal(summary.entries[0].item.title_fr, 'Alpha');
    assert.equal(summary.entries[0].weight, 3);
    assert.equal(summary.entries[1].item.title_fr, 'Beta');
    assert.equal(summary.entries[1].weight, 1);
    assert.equal(summary.memberCounts[0].count, 2); // m1
    assert.equal(summary.memberCounts[1].count, 1); // m2
    assert.equal(summary.memberCounts[2].count, 1); // m3
    assert.equal(summary.memberCounts[3].count, 0); // m4

    // Fair draw: [Alpha, Beta], rng=0.6 -> Beta
    assert.equal(
      pickFromFamilyPool(summary.entries, 'fair', null, () => 0.6)?.title_fr,
      'Beta',
    );
    // Weighted draw: total=4 (Alpha=3, Beta=1), rng=0.6 -> 2.4 -> Alpha; rng=0.9 -> 3.6 -> Beta
    assert.equal(
      pickFromFamilyPool(summary.entries, 'weighted', null, () => 0.6)?.title_fr,
      'Alpha',
    );
    assert.equal(
      pickFromFamilyPool(summary.entries, 'weighted', null, () => 0.9)?.title_fr,
      'Beta',
    );

    // Toggle & remove
    const t1 = await toggleRandomPoolItem(c.id, m2);
    assert.equal(t1.inPool, true);
    const t2 = await toggleRandomPoolItem(c.id, m2);
    assert.equal(t2.inPool, false);

    await removeRandomPoolItem(a.id, m3);
    await clearMemberRandomPool(m1);
    snap = await getDvdSnapshot();
    assert.equal(snap.randomPool.length, 1);
    assert.equal(snap.randomPool[0].member_id, m2);

    // Backup roundtrip preserving dvd_random_pool
    const backupWithPool = await exportDvdData();
    assert.equal(backupWithPool.dvd_random_pool.length, 1);

    // Cascade delete removes pool rows for deleted item
    await deleteDvdItem(a.id);
    snap = await getDvdSnapshot();
    assert.equal(snap.randomPool.length, 0);

    // Re-import restores pool
    await importDvdData(backupWithPool);
    snap = await getDvdSnapshot();
    assert.equal(snap.randomPool.length, 1);

    // Clear all
    await clearAllRandomPool();
    snap = await getDvdSnapshot();
    assert.equal(snap.randomPool.length, 0);

    // Legacy backup missing dvd_random_pool validates cleanly to []
    const legacy: Record<string, unknown> = { ...backupWithPool };
    delete legacy.dvd_random_pool;
    const migrated = validateDvdBackupPayload(legacy);
    assert.deepEqual(migrated.dvd_random_pool, []);
  });

  it('handles 1-item prefill, batch duplicate uncheck, hasCustomLocation protection, and Supabase error formatting', async () => {
    const salon = await createDvdLocation({ name: 'Salon', shelf_count: 3 });
    const bureau = await createDvdLocation({ name: 'Bureau', shelf_count: 2 });
    const existing = await createDvdItem(
      makeMovieInput({ title_fr: 'Inception', year: 2010 }),
    );
    const snap = await getDvdSnapshot();

    const parsed = parseDvdGeminiJson(
      JSON.stringify({
        items: [
          {
            media_type: 'movie',
            title_fr: 'inception',
            year: 2010,
            director: 'Christopher Nolan',
            cast_members: ['Leonardo DiCaprio'],
            genres: ['Science-fiction'],
            duration_min: 148,
            format: 'Blu-ray',
            languages: ['Français'],
            synopsis: 'Rêves imbriqués.',
            is_exact: true,
          },
          {
            media_type: 'movie',
            title_fr: 'Interstellar',
            year: 2014,
            director: 'Christopher Nolan',
            format: '4K',
            is_exact: true,
          },
          {
            media_type: 'series',
            title_fr: 'Andor',
            year: 2022,
            seasons: [{ season_number: 1, episode_count: 12, year: 2022 }],
            is_exact: false,
          },
        ],
      }),
    );
    assert.equal(parsed.ok, true);
    if (!parsed.ok) return;

    const initialCommon: DvdBatchCommonSettings = {
      ownership_type: 'physical',
      source_note: '',
      location_id: salon.id,
      shelf_level: 1,
    };

    // 1-item conversion helper
    const single = parsedGeminiToDvdItemInput(parsed.items[1], initialCommon);
    assert.equal(single.title_fr, 'Interstellar');
    assert.equal(single.location_id, salon.id);
    assert.equal(single.shelf_level, 1);
    assert.equal(single.poster_url, null);
    assert.equal(single.is_exact, true);

    // Even when Gemini explicitly sets is_exact: false, conversion forces is_exact: true
    const forcedExact = parsedGeminiToDvdItemInput(parsed.items[2], initialCommon);
    assert.equal(forcedExact.is_exact, true);

    // Batch drafts: duplicate (Inception 2010) auto-unchecked
    let drafts = createBatchDraftsFromGemini(parsed.items, snap.items, initialCommon);
    assert.equal(drafts[0].selected, false);
    assert.ok(drafts[0].duplicateTitle?.includes(existing.title_fr));
    assert.equal(drafts[1].selected, true);
    assert.equal(drafts[1].duplicateTitle, null);
    assert.equal(drafts[2].selected, true);

    // Customize Interstellar individually (Bureau, Étage 2)
    drafts = updateBatchDraftItem(
      drafts,
      drafts[1].key,
      {
        ...drafts[1].input,
        location_id: bureau.id,
        shelf_level: 2,
        poster_url: 'https://example.com/interstellar.jpg',
      },
      initialCommon,
      snap.items,
    );
    assert.equal(drafts[1].hasCustomLocation, true);

    // Change global batch settings to Streaming Netflix -> Interstellar stays untouched!
    drafts = applyBatchCommonSettings(drafts, {
      ownership_type: 'streaming_only',
      source_note: 'Netflix',
      location_id: '',
      shelf_level: null,
    });
    assert.equal(drafts[0].input.ownership_type, 'streaming_only');
    assert.equal(drafts[0].input.source_note, 'Netflix');
    assert.equal(drafts[2].input.ownership_type, 'streaming_only');
    assert.equal(drafts[1].input.ownership_type, 'physical');
    assert.equal(drafts[1].input.location_id, bureau.id);
    assert.equal(drafts[1].input.shelf_level, 2);
    assert.equal(
      drafts[1].input.poster_url,
      'https://example.com/interstellar.jpg',
    );

    // Supabase error helpers never return empty "{}"
    const emptyErr = formatSupabaseError('dvd_items', {});
    assert.match(emptyErr.message, /dvd_items/);
    assert.ok(emptyErr.message.length > 20);

    const missingErr = {
      code: 'PGRST205',
      message: "Could not find the table 'public.dvd_random_pool' in the schema cache",
    };
    assert.equal(isMissingTableError(missingErr, 'dvd_random_pool'), true);
    assert.match(formatSupabaseError('dvd_random_pool', missingErr).message, /PGRST205/);
  });

  it('supports Room -> Shelf -> Level hierarchy, room filtering, delete SET NULL, and legacy backup compatibility', async () => {
    assert.equal(
      formatDvdLocation({ name: 'Salon' }, { name: 'Billy' }, 2),
      'Salon · Billy · Étage 2',
    );
    assert.equal(
      formatDvdLocation(null, { name: 'Billy' }, null),
      'Billy',
    );
    assert.equal(formatDvdLocation(null, null, null), 'Emplacement non défini');

    const salon = await createDvdRoom({ name: 'Salon' });
    const bureau = await createDvdRoom({ name: 'Bureau' });
    await updateDvdRoom(bureau.id, { name: 'Bureau Haut' });
    await reorderDvdRooms([bureau.id, salon.id]);

    const shelfA = await createDvdLocation({
      name: 'Bibliothèque A',
      shelf_count: 3,
      room_id: salon.id,
    });
    const shelfB = await createDvdLocation({
      name: 'Étagère B',
      shelf_count: 2,
      room_id: bureau.id,
    });
    const shelfNoRoom = await createDvdLocation({
      name: 'Placard',
      shelf_count: 1,
      room_id: null,
    });

    const m1 = await createDvdItem(
      makeMovieInput({
        title_fr: 'Film Salon',
        location_id: shelfA.id,
        shelf_level: 2,
      }),
    );
    await createDvdItem(
      makeMovieInput({
        title_fr: 'Film Bureau',
        location_id: shelfB.id,
        shelf_level: 1,
      }),
    );
    await createDvdItem(
      makeMovieInput({
        title_fr: 'Film Placard',
        location_id: shelfNoRoom.id,
        shelf_level: 1,
      }),
    );

    const snap = await getDvdSnapshot();
    assert.deepEqual(
      snap.rooms.map((r) => r.name),
      ['Bureau Haut', 'Salon'],
    );

    // Filter by roomId
    const salonHits = filterDvdItems(
      snap.items,
      { ...createDefaultCollectionFilters(), roomId: salon.id },
      '',
      snap.locations,
    );
    assert.deepEqual(
      salonHits.map((i) => i.title_fr),
      ['Film Salon'],
    );

    // Room shelves view groups by room order + "Sans pièce"
    const view = buildRoomShelvesView(snap.rooms, snap.locations, snap.items);
    assert.deepEqual(
      view.roomGroups.map((g) => g.label),
      ['Bureau Haut', 'Salon', 'Sans pièce'],
    );
    assert.equal(view.roomGroups[1].locationViews[0].levels[1].placements[0].item.id, m1.id);

    // Move shelf from Bureau to Salon
    await updateDvdLocation(shelfB.id, { room_id: salon.id });
    const afterMove = await getDvdSnapshot();
    const salonHits2 = filterDvdItems(
      afterMove.items,
      { ...createDefaultCollectionFilters(), roomId: salon.id },
      '',
      afterMove.locations,
    );
    assert.equal(salonHits2.length, 2);

    // Export/import backup with dvd_rooms & legacy payload without dvd_rooms
    const backup = await exportDvdData();
    assert.equal(backup.dvd_rooms.length, 2);
    const legacy: Record<string, unknown> = { ...backup };
    delete legacy.dvd_rooms;
    assert.deepEqual(validateDvdBackupPayload(legacy).dvd_rooms, []);

    // Deleting room sets location.room_id to null without deleting locations/items
    await deleteDvdRoom(salon.id);
    const afterDelete = await getDvdSnapshot();
    assert.equal(afterDelete.rooms.length, 1);
    assert.equal(
      afterDelete.locations.find((l) => l.id === shelfA.id)?.room_id,
      null,
    );
    assert.equal(afterDelete.items.length, 3);
  });

  it('tracks multi-member watches, rewatches, review prompts, ratings, favorites filter, rating sort, and legacy backup compatibility', async () => {
    const snap0 = await getDvdSnapshot();
    const m1 = snap0.members[0].id;
    const m2 = snap0.members[1].id;

    const filmHigh = await createDvdItem(makeMovieInput({ title_fr: 'Chef d’œuvre' }));
    const filmMid = await createDvdItem(makeMovieInput({ title_fr: 'Correct' }));
    await createDvdItem(makeMovieInput({ title_fr: 'Pas noté' }));
    const series = await createDvdItem(
      makeMovieInput({
        media_type: 'series',
        title_fr: 'Ma Série',
        seasons: [{ season_number: 1, episode_count: 3, year: 2024 }],
      }),
    );

    // Put filmHigh in pool and log a shared watch removing it from pool
    await addRandomPoolItem(filmHigh.id, m1);
    await logDvdWatches({
      item_id: filmHigh.id,
      season_id: null,
      episode_number: null,
      member_ids: [m1, m2],
      active_member_id: m1,
      watched_date: '2026-12-20',
      rating: 5,
      comment: 'Incroyable !',
      remove_from_pool: true,
    });

    // Quick log rewatch for m1 (never overwrites previous row)
    await quickLogDvdWatch(filmHigh.id, m1, '2026-12-25');

    // Rate filmMid lower
    await logDvdWatches({
      item_id: filmMid.id,
      season_id: null,
      episode_number: null,
      member_ids: [m1],
      active_member_id: m1,
      watched_date: '2026-12-21',
      rating: 3,
      comment: null,
    });

    // Season-level & episode-level rating on series
    await logDvdWatches({
      item_id: series.id,
      season_id: series.seasons[0].id,
      episode_number: null,
      member_ids: [m1],
      active_member_id: m1,
      watched_date: '2026-12-22',
      rating: 4,
      comment: 'Très bonne saison',
    });
    await logDvdWatches({
      item_id: series.id,
      season_id: series.seasons[0].id,
      episode_number: 2,
      member_ids: [m2],
      active_member_id: m1,
      watched_date: '2026-12-23',
      rating: null,
      comment: null,
    });

    let snap = await getDvdSnapshot();
    // Removed from random pool
    assert.equal(snap.randomPool.length, 0);

    // Rewatch flag & descending chronological order
    const highItem = snap.items.find((i) => i.id === filmHigh.id)!;
    const history = buildWatchHistoryEntries(highItem.watches);
    assert.equal(history.length, 3);
    assert.equal(history[0].watch.watched_date, '2026-12-25');
    assert.equal(history[0].isRewatch, true);
    assert.equal(history[1].watch.rating, 5);
    assert.equal(history[1].isRewatch, false);

    // Pending review prompts for m2 (filmHigh + series S1 Ep 2 logged by m1 without rating/comment)
    const promptsM2 = getPendingReviewPrompts(snap.items, m2);
    assert.equal(promptsM2.length, 2);
    assert.equal(getPendingReviewPrompts(snap.items, m1).length, 0);

    // Rate filmHigh prompt -> average becomes (5+4)/2 = 4.5
    const filmPrompt = promptsM2.find((p) => p.item.id === filmHigh.id)!;
    await updateDvdWatchReview(filmPrompt.watch.id, {
      rating: 4,
      comment: 'Génial aussi',
    });

    // Dismiss episode prompt
    const epPrompt = promptsM2.find((p) => p.item.id === series.id)!;
    await dismissDvdWatchReviewPrompt(epPrompt.watch.id);

    snap = await getDvdSnapshot();
    assert.equal(getPendingReviewPrompts(snap.items, m2).length, 0);

    const updatedHigh = snap.items.find((i) => i.id === filmHigh.id)!;
    assert.deepEqual(getItemFamilyRating(updatedHigh), {
      average: 4.5,
      count: 2,
    });
    assert.equal(formatFamilyRating(4.5), '4,5');

    // Favorites filter (>= 4★)
    const favorites = filterDvdItems(
      snap.items,
      { ...createDefaultCollectionFilters(), favoritesOnly: true },
      m1,
    );
    assert.deepEqual(
      favorites.map((i) => i.title_fr),
      ['Chef d’œuvre', 'Ma Série'],
    );

    // Sort by rating_desc (unrated last)
    const sortedByRating = filterDvdItems(
      snap.items,
      { ...createDefaultCollectionFilters(), sortBy: 'rating_desc' },
      m1,
    );
    assert.deepEqual(
      sortedByRating.map((i) => i.title_fr),
      ['Chef d’œuvre', 'Ma Série', 'Correct', 'Pas noté'],
    );

    // Legacy backup without logged_by_member_id / review_prompt_dismissed defaults cleanly
    const backup = await exportDvdData();
    const strippedWatches = backup.dvd_watches.map((w) => {
      const copy: Record<string, unknown> = { ...w };
      delete copy.logged_by_member_id;
      delete copy.review_prompt_dismissed;
      return copy;
    });
    const validated = validateDvdBackupPayload({
      ...backup,
      dvd_watches: strippedWatches,
    });
    assert.equal(validated.dvd_watches[0].logged_by_member_id, null);
    assert.equal(validated.dvd_watches[0].review_prompt_dismissed, false);
  });

  it('detects unsaved form changes accurately (normalization, array order, revert, forceDirty, seasons)', async () => {
    const base = makeMovieInput({
      title_fr: 'Inception',
      cast_members: ['Leonardo DiCaprio', 'Marion Cotillard'],
      genres: ['Science-fiction', 'Thriller'],
      languages: ['Français', 'Anglais'],
    });

    // Identical -> clean
    assert.equal(isDvdItemFormDirty(base, base), false);

    // Extra whitespace and reordered genres/languages -> still clean
    assert.equal(
      isDvdItemFormDirty(
        {
          ...base,
          title_fr: '  Inception  ',
          cast_members: ['  Leonardo  DiCaprio ', 'marion cotillard'],
          genres: ['Thriller', 'Science-fiction'],
          languages: ['Anglais', 'Français'],
        },
        base,
      ),
      false,
    );

    // Reordering cast_members (billing order) -> dirty!
    assert.equal(
      isDvdItemFormDirty(
        {
          ...base,
          cast_members: ['Marion Cotillard', 'Leonardo DiCaprio'],
        },
        base,
      ),
      true,
    );

    // Exact non-alphabetical cast order preserved across create & update
    const orderedCast = ['Zoe Saldana', 'Sam Worthington', 'Sigourney Weaver'];
    const saved = await createDvdItem(
      makeMovieInput({ title_fr: 'Avatar', cast_members: orderedCast }),
    );
    assert.deepEqual(saved.cast_members, orderedCast);
    const reorderedCast = ['Sam Worthington', 'Zoe Saldana', 'Sigourney Weaver'];
    const updatedCast = await updateDvdItem(saved.id, {
      ...makeMovieInput({ title_fr: 'Avatar', cast_members: reorderedCast }),
    });
    assert.deepEqual(updatedCast.cast_members, reorderedCast);

    // Changing any meaningful field -> dirty
    assert.equal(isDvdItemFormDirty({ ...base, year: 2011 }, base), true);
    assert.equal(isDvdItemFormDirty({ ...base, note: 'Coffret collector' }, base), true);
    // is_exact is no longer exposed in the UI, so differing is_exact must NOT trigger dirty
    assert.equal(isDvdItemFormDirty({ ...base, is_exact: false }, base), false);
    assert.equal(
      isDvdItemFormDirty({ ...base, poster_url: 'https://example.com/p.jpg' }, base),
      true,
    );

    // Persistence always forces is_exact: true (create, batch, update)
    const createdForced = await createDvdItem(
      makeMovieInput({ title_fr: 'Forced Exact Film', is_exact: false }),
    );
    assert.equal(createdForced.is_exact, true);
    const batchForced = await createDvdItemsBatch([
      makeMovieInput({ title_fr: 'Forced Exact Batch', is_exact: false }),
    ]);
    assert.equal(batchForced[0].is_exact, true);
    const updatedForced = await updateDvdItem(createdForced.id, {
      ...makeMovieInput({ title_fr: 'Forced Exact Film', is_exact: false }),
    });
    assert.equal(updatedForced.is_exact, true);

    // Reverting manually -> clean again
    const reverted = { ...{ ...base, year: 2011 }, year: 2010 };
    assert.equal(isDvdItemFormDirty(reverted, base), false);

    // Streaming mode ignores physical location fields; physical ignores source_note
    assert.equal(
      isDvdItemFormDirty(
        { ...base, ownership_type: 'physical', source_note: 'Netflix' },
        { ...base, ownership_type: 'physical', source_note: null },
      ),
      false,
    );

    // Movies ignore seasons; series compare seasons
    assert.equal(
      isDvdItemFormDirty(
        {
          ...base,
          media_type: 'movie',
          seasons: [{ season_number: 1, episode_count: 10, year: 2020 }],
        },
        { ...base, media_type: 'movie', seasons: [] },
      ),
      false,
    );
    const seriesBase = {
      ...base,
      media_type: 'series' as const,
      seasons: [{ season_number: 1, episode_count: 10, year: 2020 }],
    };
    assert.equal(
      isDvdItemFormDirty(
        {
          ...seriesBase,
          seasons: [{ season_number: 1, episode_count: 12, year: 2020 }],
        },
        seriesBase,
      ),
      true,
    );

    // forceDirty (single JSON prefill) overrides equality check
    assert.equal(isDvdItemFormDirty(base, base, { forceDirty: true }), true);
    assert.equal(
      canonicalizeDvdItemInput({ ...base, director: '   ' }).director,
      null,
    );
  });

  it('detects every individual metadata and boxset-independent field change and persists them via updateDvdItem', async () => {
    const snap0 = await getDvdSnapshot();
    const m1 = snap0.members[0].id;
    const locA = await createDvdLocation({ name: 'Salon A', shelf_count: 3 });
    const locB = await createDvdLocation({ name: 'Chambre B', shelf_count: 2 });

    const created = await createDvdItem(
      makeMovieInput({
        title_fr: 'Film Initial',
        title_original: 'Original Title',
        year: 2010,
        duration_min: 120,
        director: 'Réalisateur A',
        cast_members: ['Acteur 1', 'Acteur 2'],
        genres: ['Drame'],
        languages: ['Français'],
        synopsis: 'Synopsis initial.',
        poster_url: 'https://example.com/a.jpg',
        note: 'Note initiale',
        barcode: '1111111111111',
        tmdb_id: 1001,
        format: 'DVD',
        ownership_type: 'physical',
        source_note: null,
        location_id: locA.id,
        shelf_level: 1,
        owner_member_ids: [m1],
      }),
    );

    // 1. dvdItemToInput called twice must produce independent array/season references
    const initial = dvdItemToInput(created);
    const current = dvdItemToInput(created);
    assert.notEqual(current.cast_members, initial.cast_members);
    assert.notEqual(current.genres, initial.genres);
    assert.notEqual(current.languages, initial.languages);
    assert.notEqual(current.owner_member_ids, initial.owner_member_ids);
    assert.notEqual(current.seasons, initial.seasons);
    current.cast_members.push('Muté');
    assert.equal(initial.cast_members.includes('Muté'), false);
    assert.equal(isDvdItemFormDirty(current, initial), true);

    // 2. Every single field modified individually triggers isDvdItemFormDirty = true
    const cleanBase = dvdItemToInput(created);
    assert.equal(isDvdItemFormDirty(cleanBase, cleanBase), false);

    const individualMutations: Array<[string, DvdItemInput]> = [
      ['title_fr', { ...cleanBase, title_fr: 'Film Modifié' }],
      ['title_original', { ...cleanBase, title_original: 'New Original' }],
      ['year', { ...cleanBase, year: 2024 }],
      ['duration_min', { ...cleanBase, duration_min: 135 }],
      ['director', { ...cleanBase, director: 'Réalisateur B' }],
      ['cast_members add', { ...cleanBase, cast_members: [...cleanBase.cast_members, 'Acteur 3'] }],
      ['cast_members remove', { ...cleanBase, cast_members: [cleanBase.cast_members[0]] }],
      ['cast_members reorder', { ...cleanBase, cast_members: [...cleanBase.cast_members].reverse() }],
      ['genres add', { ...cleanBase, genres: [...cleanBase.genres, 'Thriller'] }],
      ['genres remove', { ...cleanBase, genres: [] }],
      ['languages add', { ...cleanBase, languages: [...cleanBase.languages, 'Anglais'] }],
      ['languages remove', { ...cleanBase, languages: [] }],
      ['synopsis', { ...cleanBase, synopsis: 'Nouveau synopsis.' }],
      ['poster_url', { ...cleanBase, poster_url: 'https://example.com/b.jpg' }],
      ['note', { ...cleanBase, note: 'Note modifiée' }],
      ['barcode', { ...cleanBase, barcode: '2222222222222' }],
      ['tmdb_id', { ...cleanBase, tmdb_id: 2002 }],
      ['format', { ...cleanBase, format: 'Blu-ray' }],
      ['ownership_type', { ...cleanBase, ownership_type: 'streaming_only' }],
      ['location_id', { ...cleanBase, location_id: locB.id }],
      ['shelf_level', { ...cleanBase, shelf_level: 2 }],
      ['owner_member_ids', { ...cleanBase, owner_member_ids: [] }],
    ];
    for (const [label, mutated] of individualMutations) {
      assert.equal(
        isDvdItemFormDirty(mutated, cleanBase),
        true,
        `Expected dirty=true when modifying ${label}`,
      );
    }

    // source_note triggers dirty in streaming_only mode
    const streamingBase: DvdItemInput = {
      ...cleanBase,
      ownership_type: 'streaming_only',
      source_note: 'Netflix',
    };
    assert.equal(
      isDvdItemFormDirty({ ...streamingBase, source_note: 'Arte' }, streamingBase),
      true,
    );

    // 3. updateDvdItem persists every metadata field on standalone movie
    const updatedStandalone = await updateDvdItem(created.id, {
      ...cleanBase,
      title_fr: 'Film Persistant',
      title_original: 'Persisted Original',
      year: 2022,
      duration_min: 142,
      director: 'Réalisateur C',
      cast_members: ['Actrice X', 'Acteur Y'],
      genres: ['Action', 'Drame'],
      languages: ['Français', 'Japonais'],
      synopsis: 'Synopsis persisté.',
      poster_url: '/local/poster.jpg',
      note: 'Note persistée',
      barcode: '9999999999999',
      tmdb_id: 4242,
    });
    assert.equal(updatedStandalone.title_fr, 'Film Persistant');
    assert.equal(updatedStandalone.title_original, 'Persisted Original');
    assert.equal(updatedStandalone.year, 2022);
    assert.equal(updatedStandalone.duration_min, 142);
    assert.equal(updatedStandalone.director, 'Réalisateur C');
    assert.deepEqual(updatedStandalone.cast_members, ['Actrice X', 'Acteur Y']);
    assert.deepEqual(updatedStandalone.genres, ['Action', 'Drame']);
    assert.deepEqual(updatedStandalone.languages, ['Français', 'Japonais']);
    assert.equal(updatedStandalone.synopsis, 'Synopsis persisté.');
    assert.equal(updatedStandalone.poster_url, '/local/poster.jpg');
    assert.equal(updatedStandalone.note, 'Note persistée');
    assert.equal(updatedStandalone.barcode, '9999999999999');
    assert.equal(updatedStandalone.tmdb_id, 4242);

    // 4. updateDvdItem persists metadata changes on a boxed movie while preserving boxset_id
    const { boxset, items: boxed } = await createDvdBoxsetWithMovies(
      {
        name: 'Coffret Meta',
        format: '4K',
        barcode: '555',
        location_id: locA.id,
        shelf_level: 1,
        owner_member_ids: [m1],
      },
      [
        makeMovieInput({ title_fr: 'Boxed 1' }),
        makeMovieInput({ title_fr: 'Boxed 2' }),
      ],
    );
    const updatedBoxed = await updateDvdItem(boxed[0].id, {
      ...dvdItemToInput(boxed[0]),
      title_fr: 'Boxed 1 Renamed',
      year: 1999,
      synopsis: 'Synopsis coffret mis à jour.',
      director: 'Réal Coffret',
    });
    assert.equal(updatedBoxed.boxset_id, boxset.id);
    assert.equal(updatedBoxed.title_fr, 'Boxed 1 Renamed');
    assert.equal(updatedBoxed.year, 1999);
    assert.equal(updatedBoxed.synopsis, 'Synopsis coffret mis à jour.');
    assert.equal(updatedBoxed.director, 'Réal Coffret');
  });

  it('builds collection filters from URL search params (search & genre)', () => {
    const empty = createCollectionFiltersFromSearchParams({});
    assert.equal(empty.query, '');
    assert.equal(empty.genre, '');

    const fromSearch = createCollectionFiltersFromSearchParams({
      search: '  Christopher Nolan  ',
    });
    assert.equal(fromSearch.query, 'Christopher Nolan');
    assert.equal(fromSearch.genre, '');

    const fromGenre = createCollectionFiltersFromSearchParams({
      genre: ' Sci-Fi ',
    });
    assert.equal(fromGenre.query, '');
    assert.equal(fromGenre.genre, 'Sci-Fi');

    const combined = createCollectionFiltersFromSearchParams({
      search: 'Dune',
      genre: 'Science-fiction',
    });
    assert.equal(combined.query, 'Dune');
    assert.equal(combined.genre, 'Science-fiction');
  });

  it('converts a detailed DVD item to an editable input without aliasing arrays', async () => {
    const series = await createDvdItem(
      makeMovieInput({
        title_fr: 'Dark',
        media_type: 'series',
        cast_members: ['Louis Hofmann', 'Lisa Vicari'],
        genres: ['Thriller', 'Science-fiction'],
        languages: ['Allemand', 'Français'],
        seasons: [
          {
            season_number: 1,
            episode_count: 10,
            year: 2017,
            presence_status: 'loaned',
            loaned_to: 'Marc',
            loaned_at: '2026-12-01',
          },
        ],
      }),
    );

    const snapshot = await getDvdSnapshot();
    const detailed = snapshot.items.find((it) => it.id === series.id);
    assert.ok(detailed);

    const input = dvdItemToInput(detailed);
    assert.deepEqual(input.cast_members, ['Louis Hofmann', 'Lisa Vicari']);
    assert.deepEqual(input.genres, ['Thriller', 'Science-fiction']);
    assert.deepEqual(input.languages, ['Allemand', 'Français']);
    assert.equal(input.seasons.length, 1);
    assert.equal(input.seasons[0].season_number, 1);
    assert.equal(input.seasons[0].episode_count, 10);
    assert.equal(input.seasons[0].presence_status, 'loaned');
    assert.equal(input.seasons[0].loaned_to, 'Marc');

    // Mutating returned arrays must not mutate source item
    input.cast_members.push('Autre');
    input.genres.push('Drame');
    input.languages.push('Anglais');
    assert.equal(detailed.cast_members.length, 2);
    assert.equal(detailed.genres.length, 2);
    assert.equal(detailed.languages.length, 2);

    // Movie with no seasons gets a default editable season row
    const movie = await createDvdItem(makeMovieInput({ title_fr: 'Solo' }));
    const movieDetailed = (await getDvdSnapshot()).items.find(
      (it) => it.id === movie.id,
    );
    assert.ok(movieDetailed);
    const movieInput = dvdItemToInput(movieDetailed);
    assert.equal(movieInput.seasons.length, 1);
    assert.equal(movieInput.seasons[0].season_number, 1);
  });

  it('computes today watch session info and deletes full multi-member session cleanly', async () => {
    const snap0 = await getDvdSnapshot();
    const [m1, m2] = snap0.members;
    const movie = await createDvdItem(makeMovieInput({ title_fr: 'Heat' }));
    const today = '2026-12-27';

    // No watch today yet
    let detailed = (await getDvdSnapshot()).items.find((it) => it.id === movie.id)!;
    let info = getTodayWatchSession(detailed.watches, m1.id, today);
    assert.equal(info.activeMemberHasTodayWatch, false);
    assert.equal(info.sessionWatches.length, 0);
    assert.equal(info.needsDeleteConfirmation, false);

    // Log a past watch + unknown-date watch (should NOT count as today session)
    await logDvdWatches({
      item_id: movie.id,
      season_id: null,
      episode_number: null,
      member_ids: [m1.id],
      active_member_id: m1.id,
      watched_date: '2025-05-10',
      rating: 4,
      comment: 'Super polar',
    });
    await logDvdWatches({
      item_id: movie.id,
      season_id: null,
      episode_number: null,
      member_ids: [m1.id],
      active_member_id: m1.id,
      watched_date: null,
      rating: null,
      comment: null,
    });

    // Quick solo watch today without rating/comment -> no confirmation needed
    await logDvdWatches({
      item_id: movie.id,
      season_id: null,
      episode_number: null,
      member_ids: [m1.id],
      active_member_id: m1.id,
      watched_date: today,
      rating: null,
      comment: null,
    });
    detailed = (await getDvdSnapshot()).items.find((it) => it.id === movie.id)!;
    info = getTodayWatchSession(detailed.watches, m1.id, today);
    assert.equal(info.activeMemberHasTodayWatch, true);
    assert.equal(info.distinctMemberCount, 1);
    assert.equal(info.hasRatingOrComment, false);
    assert.equal(info.needsDeleteConfirmation, false);

    // Add second member today with rating/comment -> confirmation required
    await logDvdWatches({
      item_id: movie.id,
      season_id: null,
      episode_number: null,
      member_ids: [m2.id],
      active_member_id: m2.id,
      watched_date: today,
      rating: 5,
      comment: 'Chef-d’œuvre',
    });
    detailed = (await getDvdSnapshot()).items.find((it) => it.id === movie.id)!;
    info = getTodayWatchSession(detailed.watches, m1.id, today);
    assert.equal(info.activeMemberHasTodayWatch, true);
    assert.equal(info.distinctMemberCount, 2);
    assert.equal(info.hasRatingOrComment, true);
    assert.equal(info.needsDeleteConfirmation, true);

    // History ordering: dated DESC, unknown date ALWAYS last; rewatch flagged properly
    const history = buildWatchHistoryEntries(detailed.watches);
    assert.equal(history.length, 4);
    assert.equal(history[0].watch.watched_date, today);
    assert.equal(history[1].watch.watched_date, today);
    assert.equal(history[2].watch.watched_date, '2025-05-10');
    assert.equal(history[3].watch.watched_date, null);
    assert.equal(history[2].isRewatch, true); // m1 saw unknown-date (oldest) then 2025-05-10
    assert.equal(history[3].isRewatch, false);

    // Delete full today session -> removes both today watches, keeps older watches
    await deleteDvdWatches(info.sessionWatches.map((w) => w.id));
    detailed = (await getDvdSnapshot()).items.find((it) => it.id === movie.id)!;
    assert.equal(detailed.watches.length, 2);
    assert.equal(
      getTodayWatchSession(detailed.watches, m1.id, today).activeMemberHasTodayWatch,
      false,
    );
  });

  it('detects unsaved changes when editing a watch entry', () => {
    const initial = {
      watched_date: '2026-12-20',
      unknown_date: false,
      rating: 4,
      comment: 'Très bien',
    };

    assert.equal(isDvdWatchFormDirty(initial, initial), false);
    assert.equal(
      isDvdWatchFormDirty({ ...initial, comment: '  Très bien  ' }, initial),
      false,
    );
    assert.equal(
      isDvdWatchFormDirty({ ...initial, watched_date: '2026-12-21' }, initial),
      true,
    );
    assert.equal(
      isDvdWatchFormDirty({ ...initial, unknown_date: true }, initial),
      true,
    );
    assert.equal(
      isDvdWatchFormDirty({ ...initial, rating: 5 }, initial),
      true,
    );
    assert.equal(
      isDvdWatchFormDirty({ ...initial, comment: 'Génial' }, initial),
      true,
    );
    assert.equal(
      canonicalizeDvdWatchEditValue({
        watched_date: '2026-12-20',
        unknown_date: true,
        rating: 5,
        comment: '   ',
      }).watched_date,
      null,
    );
    assert.equal(
      canonicalizeDvdWatchEditValue({
        watched_date: '2026-12-20',
        unknown_date: true,
        rating: 5,
        comment: '   ',
      }).comment,
      null,
    );
  });

  it('keeps temporary and permanent lists strictly separate with owner rules, grouping, and clean cascade delete', async () => {
    const snap0 = await getDvdSnapshot();
    const [m1, m2, m3] = snap0.members;

    const movieA = await createDvdItem(makeMovieInput({ title_fr: 'Interstellar' }));
    const movieB = await createDvdItem(makeMovieInput({ title_fr: 'Arrival' }));

    // 1. Create a temporary list owned by m1 with all members by default
    const tempList = await createTempList({
      name: 'Soirée vendredi',
      owner_member_id: m1.id,
      member_ids: snap0.members.map((m) => m.id),
      hide_authors: false,
    });
    assert.equal(tempList.member_ids.length, 4);
    assert.equal(tempList.hide_authors, false);

    // 2. Create a permanent list
    const permList = await createPermList({
      name: 'Chefs-d’œuvre SF',
      owner_member_id: m1.id,
    });

    // 3. Add same movie by two members to temp list (should group into 1 card)
    await addDvdItemToTempList(tempList.id, movieA.id, m1.id);
    await addDvdItemToTempList(tempList.id, movieA.id, m2.id);
    await addDvdItemToTempList(tempList.id, movieA.id, m1.id); // duplicate idempotent
    await addDvdItemToTempList(tempList.id, movieB.id, m2.id);

    // Add movieA to permanent list (idempotent)
    await addDvdItemToPermList(permList.id, movieA.id, m1.id);
    await addDvdItemToPermList(permList.id, movieA.id, m2.id);

    // 4. Non-owner CANNOT update temporary list settings
    await assert.rejects(
      () =>
        updateTempListSettings(tempList.id, m2.id, {
          name: 'Piraté',
          hide_authors: true,
        }),
      /créateur/i,
    );

    // Owner CAN update settings (hide_authors reversible, rename, members)
    const updatedTemp = await updateTempListSettings(tempList.id, m1.id, {
      name: 'Soirée samedi',
      hide_authors: true,
      member_ids: [m1.id, m2.id],
    });
    assert.equal(updatedTemp.name, 'Soirée samedi');
    assert.equal(updatedTemp.hide_authors, true);
    assert.deepEqual(updatedTemp.member_ids, [m1.id, m2.id]);

    // Grouping deduplicates movieA into 1 card preserving contributor order
    const snap1 = await getDvdSnapshot();
    const itemMap = new Map(snap1.items.map((it) => [it.id, it]));
    const loadedTemp = snap1.tempLists.find((l) => l.id === tempList.id)!;
    const grouped = groupTempListItems(loadedTemp.items, itemMap);
    assert.equal(grouped.length, 2);
    assert.equal(grouped[0].item.id, movieA.id);
    assert.deepEqual(grouped[0].addedByMemberIds, [m1.id, m2.id]);

    // Permanent list stays untouched and deduplicated
    const loadedPerm = snap1.permLists.find((l) => l.id === permList.id)!;
    const resolvedPerm = buildPermListItems(loadedPerm.items, itemMap);
    assert.equal(resolvedPerm.length, 1);
    assert.equal(resolvedPerm[0].item.id, movieA.id);

    // Removing movieA from temp list does NOT remove it from perm list or collection
    await removeDvdItemFromTempList(tempList.id, movieA.id);
    const snap2 = await getDvdSnapshot();
    assert.equal(
      snap2.tempLists.find((l) => l.id === tempList.id)!.items.length,
      1,
    );
    assert.equal(
      snap2.permLists.find((l) => l.id === permList.id)!.items.length,
      1,
    );
    assert.equal(snap2.items.length, 2);

    // Anyone (even non-owner m3) can delete a temporary list cleanly
    void m3;
    await deleteTempList(tempList.id);
    const snap3 = await getDvdSnapshot();
    assert.equal(snap3.tempLists.length, 0);
    assert.equal(snap3.items.length, 2); // dvd_items intact
    assert.equal(snap3.permLists.length, 1); // dvd_perm_lists intact
    const rawDb = JSON.parse(
      window.localStorage.getItem(DVD_STORAGE_KEYS.localDb) ?? '{}',
    ) as Record<string, unknown[]>;
    assert.equal(rawDb.dvd_temp_lists.length, 0);
    assert.equal(rawDb.dvd_temp_list_members.length, 0);
    assert.equal(rawDb.dvd_temp_list_items.length, 0);

    // Permanent list rename / remove / delete
    const renamedPerm = await updatePermList(permList.id, { name: 'Top SF' });
    assert.equal(renamedPerm.name, 'Top SF');
    await removeDvdItemFromPermList(permList.id, movieA.id);
    assert.equal(
      (await getDvdSnapshot()).permLists.find((l) => l.id === permList.id)!.items
        .length,
      0,
    );
    await deletePermList(permList.id);
    assert.equal((await getDvdSnapshot()).permLists.length, 0);

    // Legacy backup payload without the 5 list tables still validates cleanly
    const legacy = validateDvdBackupPayload({
      version: 1,
      exported_at: '2026-12-20T00:00:00.000Z',
      dvd_members: snap3.members,
      dvd_locations: [],
      dvd_items: [],
      dvd_seasons: [],
      dvd_watches: [],
    });
    assert.deepEqual(legacy.dvd_temp_lists, []);
    assert.deepEqual(legacy.dvd_temp_list_members, []);
    assert.deepEqual(legacy.dvd_temp_list_items, []);
    assert.deepEqual(legacy.dvd_perm_lists, []);
    assert.deepEqual(legacy.dvd_perm_list_items, []);
    assert.deepEqual(legacy.dvd_wishlist, []);
  });

  it('manages family wishlist with per-member PIN and strict secret purchase visibility', async () => {
    const snap0 = await getDvdSnapshot();
    const [m1, m2] = snap0.members;

    // PIN validation & session key
    assert.equal(isValidWishlistPin('1234'), true);
    assert.equal(isValidWishlistPin('123'), false);
    assert.equal(isValidWishlistPin('12ab'), false);
    assert.equal(getWishlistSessionKey(m1.id), `dvd_wishlist_unlocked_${m1.id}`);

    // Update / reject / remove member wishlist PIN
    await assert.rejects(
      () => updateMemberWishlistPin(m1.id, '12a4'),
      /4 chiffres/i,
    );
    const withPin = await updateMemberWishlistPin(m1.id, '4321');
    assert.equal(withPin.wishlist_pin, '4321');
    assert.equal(
      (await getDvdSnapshot()).members.find((m) => m.id === m1.id)?.wishlist_pin,
      '4321',
    );
    const withoutPin = await updateMemberWishlistPin(m1.id, null);
    assert.equal(withoutPin.wishlist_pin, null);

    // Add item requested by m1
    const wish = await addWishlistItem({
      title_fr: 'Oppenheimer',
      title_original: 'Oppenheimer',
      media_type: 'movie',
      year: 2023,
      director: 'Christopher Nolan',
      cast_members: ['Cillian Murphy', 'Emily Blunt'],
      genres: ['Biopic', 'Drame'],
      duration_min: 180,
      languages: ['Anglais', 'Français'],
      poster_url: 'https://example.com/opp.jpg',
      synopsis: 'Biopic.',
      format_wanted: '4K',
      priority: 'high',
      added_by_member_id: m1.id,
      note: 'Édition steelbook',
    });
    assert.equal(wish.priority, 'high');
    assert.equal(wish.director, 'Christopher Nolan');
    assert.deepEqual(wish.cast_members, ['Cillian Murphy', 'Emily Blunt']);
    assert.deepEqual(wish.genres, ['Biopic', 'Drame']);
    assert.equal(wish.duration_min, 180);
    assert.deepEqual(wish.languages, ['Anglais', 'Français']);

    // Update wishlist item
    const edited = await updateWishlistItem(wish.id, { note: 'Anniversaire' });
    assert.equal(edited.note, 'Anniversaire');

    // Requester m1 CANNOT mark their own item as purchased
    await assert.rejects(
      () => toggleWishlistPurchased(wish.id, m1.id, true),
      /ne pouvez pas marquer/i,
    );

    // Other member m2 marks it as purchased
    const bought = await toggleWishlistPurchased(wish.id, m2.id, true);
    assert.equal(bought.is_purchased, true);
    assert.equal(bought.purchased_by_member_id, m2.id);
    assert.ok(bought.purchased_at);

    // STRICT SECRET RULE:
    // Requester (m1) sees ZERO hint of purchase
    const visForRequester = getWishlistItemVisibility(bought, m1.id);
    assert.equal(visForRequester.canSeePurchaseState, false);
    assert.equal(visForRequester.showAsPurchased, false);
    assert.equal(visForRequester.visiblePurchasedByMemberId, null);

    // Other member (m2) sees purchased state, buyer, and toggle
    const visForBuyer = getWishlistItemVisibility(bought, m2.id);
    assert.equal(visForBuyer.canSeePurchaseState, true);
    assert.equal(visForBuyer.showAsPurchased, true);
    assert.equal(visForBuyer.visiblePurchasedByMemberId, m2.id);

    // Prefill conversion to collection includes ALL metadata
    const prefill = wishlistItemToDvdPrefill(bought);
    assert.equal(prefill.title_fr, 'Oppenheimer');
    assert.equal(prefill.format, '4K');
    assert.equal(prefill.ownership_type, 'physical');
    assert.equal(prefill.director, 'Christopher Nolan');
    assert.deepEqual(prefill.cast_members, ['Cillian Murphy', 'Emily Blunt']);
    assert.deepEqual(prefill.genres, ['Biopic', 'Drame']);
    assert.equal(prefill.duration_min, 180);
    assert.deepEqual(prefill.languages, ['Anglais', 'Français']);
    assert.equal(prefill.is_exact, true);
    assert.equal(prefill.note, 'Anniversaire');

    // Search & sort wishlist items (add 2nd item with no year)
    const wish2 = await addWishlistItem({
      title_fr: 'Blade Runner',
      title_original: 'Blade Runner',
      media_type: 'movie',
      year: null,
      director: 'Ridley Scott',
      cast_members: ['Harrison Ford'],
      genres: ['Science-fiction'],
      duration_min: 117,
      languages: ['Anglais'],
      poster_url: null,
      synopsis: 'Classique SF.',
      format_wanted: 'Blu-ray',
      priority: 'normal',
      added_by_member_id: m2.id,
      note: 'Vu en occase',
    });

    const allWishes = [
      { ...bought, created_at: '2026-12-20T10:00:00.000Z' },
      { ...wish2, created_at: '2026-12-22T10:00:00.000Z' },
    ];
    assert.equal(
      filterAndSortWishlistItems(allWishes, {
        query: 'cillian',
        memberId: 'all',
        sortBy: 'newest',
      }).length,
      1,
    );
    assert.equal(
      filterAndSortWishlistItems(allWishes, {
        query: 'ridley',
        memberId: 'all',
        sortBy: 'newest',
      }).length,
      1,
    );
    assert.equal(
      filterAndSortWishlistItems(allWishes, {
        query: 'occase',
        memberId: 'all',
        sortBy: 'newest',
      }).length,
      1,
    );
    assert.deepEqual(
      filterAndSortWishlistItems(allWishes, {
        query: '',
        memberId: 'all',
        sortBy: 'newest',
      }).map((w) => w.title_fr),
      ['Blade Runner', 'Oppenheimer'],
    );
    assert.deepEqual(
      filterAndSortWishlistItems(allWishes, {
        query: '',
        memberId: 'all',
        sortBy: 'oldest',
      }).map((w) => w.title_fr),
      ['Oppenheimer', 'Blade Runner'],
    );
    assert.deepEqual(
      filterAndSortWishlistItems(allWishes, {
        query: '',
        memberId: 'all',
        sortBy: 'title_asc',
      }).map((w) => w.title_fr),
      ['Blade Runner', 'Oppenheimer'],
    );

    // Anti-spoiler hidePurchased:
    // - For m2 (NOT the requester of bought "Oppenheimer"), hidePurchased hides "Oppenheimer"
    assert.deepEqual(
      filterAndSortWishlistItems(allWishes, {
        query: '',
        memberId: 'all',
        sortBy: 'newest',
        hidePurchased: true,
        activeMemberId: m2.id,
      }).map((w) => w.title_fr),
      ['Blade Runner'],
    );
    // - For m1 (IS the requester of bought "Oppenheimer"), hidePurchased MUST STILL show it
    assert.deepEqual(
      filterAndSortWishlistItems(allWishes, {
        query: '',
        memberId: 'all',
        sortBy: 'newest',
        hidePurchased: true,
        activeMemberId: m1.id,
      }).map((w) => w.title_fr),
      ['Blade Runner', 'Oppenheimer'],
    );
    assert.deepEqual(
      filterAndSortWishlistItems(allWishes, {
        query: '',
        memberId: 'all',
        sortBy: 'year_desc',
      }).map((w) => w.title_fr),
      ['Oppenheimer', 'Blade Runner'], // null year at bottom
    );

    // Toggle back to not purchased & delete (anyone can delete)
    const unbought = await toggleWishlistPurchased(wish.id, m2.id, false);
    assert.equal(unbought.is_purchased, false);
    assert.equal(unbought.purchased_by_member_id, null);
    assert.equal(unbought.purchased_at, null);

    await deleteWishlistItem(wish.id);
    await deleteWishlistItem(wish2.id);
    assert.equal((await getDvdSnapshot()).wishlist.length, 0);

    // Legacy wishlist backup entry without extended columns normalizes cleanly
    const legacySnap = validateDvdBackupPayload({
      version: 1,
      exported_at: '2026-12-20T00:00:00.000Z',
      dvd_members: snap0.members,
      dvd_locations: [],
      dvd_items: [],
      dvd_seasons: [],
      dvd_watches: [],
      dvd_wishlist: [
        {
          id: 'w-legacy',
          title_fr: 'Ancien titre',
        },
      ],
    });
    assert.equal(legacySnap.dvd_wishlist[0].priority, 'normal');
    assert.equal(legacySnap.dvd_wishlist[0].director, null);
    assert.deepEqual(legacySnap.dvd_wishlist[0].cast_members, []);
    assert.deepEqual(legacySnap.dvd_wishlist[0].genres, []);
    assert.equal(legacySnap.dvd_wishlist[0].duration_min, null);
    assert.deepEqual(legacySnap.dvd_wishlist[0].languages, []);
  });

  it('defaults collection filter to physical and switches ownership cleanly while preserving dvd_watches', async () => {
    // 1. Default filter is physical and does NOT count as active filter
    const defaults = createDefaultCollectionFilters();
    assert.equal(defaults.ownershipType, 'physical');
    assert.equal(hasActiveCollectionFilters(defaults), false);
    assert.equal(
      hasActiveCollectionFilters({ ...defaults, ownershipType: 'all' }),
      true,
    );
    assert.equal(
      hasActiveCollectionFilters({
        ...defaults,
        ownershipType: 'streaming_only',
      }),
      true,
    );

    const snap0 = await getDvdSnapshot();
    const [m1] = snap0.members;
    const salon = await createDvdLocation({ name: 'Salon', shelf_count: 3 });

    // 2. Streaming -> Physical clears source_note, sets on_shelf, keeps watches
    const streamMovie = await createDvdItem(
      makeMovieInput({
        title_fr: 'Roma',
        ownership_type: 'streaming_only',
        source_note: 'Netflix',
        location_id: null,
        shelf_level: null,
      }),
    );
    await logDvdWatches({
      item_id: streamMovie.id,
      season_id: null,
      episode_number: null,
      member_ids: [m1.id],
      active_member_id: m1.id,
      watched_date: '2026-12-10',
      rating: 5,
      comment: 'Magnifique',
    });

    await updateDvdItemOwnership(streamMovie.id, {
      ownership_type: 'physical',
      source_note: null,
    });
    let snap = await getDvdSnapshot();
    const romaNow = snap.items.find((it) => it.id === streamMovie.id)!;
    assert.equal(romaNow.ownership_type, 'physical');
    assert.equal(romaNow.source_note, null);
    assert.equal(romaNow.presence_status, 'on_shelf');
    assert.equal(romaNow.watches.length, 1);
    assert.equal(romaNow.watches[0].rating, 5);
    assert.equal(romaNow.watches[0].comment, 'Magnifique');
    assert.equal(hasPhysicalDataToResetOnStreamingSwitch(romaNow), false);

    // 3. Physical -> Streaming resets item location/loan AND all season overrides, keeps watches
    const series = await createDvdItem(
      makeMovieInput({
        media_type: 'series',
        title_fr: 'Andor',
        ownership_type: 'physical',
        location_id: salon.id,
        shelf_level: 2,
        presence_status: 'loaned',
        loaned_to: 'Julie',
        loaned_at: '2026-12-01',
        seasons: [
          {
            season_number: 1,
            episode_count: 12,
            year: 2022,
            location_id: salon.id,
            shelf_level: 3,
            presence_status: 'missing',
            loaned_to: null,
            loaned_at: null,
          },
          {
            season_number: 2,
            episode_count: 12,
            year: 2025,
          },
        ],
      }),
    );
    await logDvdWatches({
      item_id: series.id,
      season_id: series.seasons[0].id,
      episode_number: 1,
      member_ids: [m1.id],
      active_member_id: m1.id,
      watched_date: '2026-12-12',
      rating: 5,
      comment: 'Excellent pilote',
    });

    snap = await getDvdSnapshot();
    const andorBefore = snap.items.find((it) => it.id === series.id)!;
    assert.equal(hasPhysicalDataToResetOnStreamingSwitch(andorBefore), true);

    await updateDvdItemOwnership(series.id, {
      ownership_type: 'streaming_only',
      source_note: 'Disney+',
      reset_seasons_presence: true,
    });

    snap = await getDvdSnapshot();
    const andorAfter = snap.items.find((it) => it.id === series.id)!;
    assert.equal(andorAfter.ownership_type, 'streaming_only');
    assert.equal(andorAfter.source_note, 'Disney+');
    assert.equal(andorAfter.location_id, null);
    assert.equal(andorAfter.shelf_level, null);
    assert.equal(andorAfter.presence_status, 'on_shelf');
    assert.equal(andorAfter.loaned_to, null);
    assert.equal(andorAfter.loaned_at, null);
    for (const s of andorAfter.seasons) {
      assert.equal(s.location_id, null);
      assert.equal(s.shelf_level, null);
      assert.equal(s.presence_status, null);
      assert.equal(s.loaned_to, null);
      assert.equal(s.loaned_at, null);
    }
    // Watch history remains intact
    assert.equal(andorAfter.watches.length, 1);
    assert.equal(andorAfter.watches[0].comment, 'Excellent pilote');
    assert.equal(hasPhysicalDataToResetOnStreamingSwitch(andorAfter), false);

    // Updating physical location with preserve_presence: true keeps loaned status intact
    const loanedFilm = await createDvdItem(
      makeMovieInput({
        title_fr: 'Film Prêté',
        ownership_type: 'physical',
        location_id: salon.id,
        shelf_level: 1,
        presence_status: 'loaned',
        loaned_to: 'Lucas',
        loaned_at: '2026-12-01',
      }),
    );
    const relocated = await updateDvdItemOwnership(loanedFilm.id, {
      ownership_type: 'physical',
      source_note: null,
      location_id: salon.id,
      shelf_level: 2,
      preserve_presence: true,
    });
    assert.equal(relocated.location_id, salon.id);
    assert.equal(relocated.shelf_level, 2);
    assert.equal(relocated.presence_status, 'loaned');
    assert.equal(relocated.loaned_to, 'Lucas');

    // Switching streaming -> physical sets location_id/shelf_level and resets to on_shelf
    const backToPhys = await updateDvdItemOwnership(series.id, {
      ownership_type: 'physical',
      source_note: null,
      location_id: salon.id,
      shelf_level: 1,
    });
    assert.equal(backToPhys.ownership_type, 'physical');
    assert.equal(backToPhys.source_note, null);
    assert.equal(backToPhys.location_id, salon.id);
    assert.equal(backToPhys.shelf_level, 1);
    assert.equal(backToPhys.presence_status, 'on_shelf');
  });

  it('persists last physical location and applies visual picker auto-preselection rules', async () => {
    const salon = await createDvdRoom({ name: 'Salon' });
    const bureau = await createDvdRoom({ name: 'Bureau' });
    const shelfA = await createDvdLocation({
      name: 'Billy A',
      room_id: salon.id,
      shelf_count: 3,
    });
    const shelfB = await createDvdLocation({
      name: 'Billy B',
      room_id: salon.id,
      shelf_count: 1,
    });
    const shelfC = await createDvdLocation({
      name: 'Petite étagère',
      room_id: bureau.id,
      shelf_count: 1,
    });
    const unassigned = await createDvdLocation({
      name: 'Carton',
      room_id: null,
      shelf_count: 2,
    });

    const rooms = [salon, bureau];
    const locations = [shelfA, shelfB, shelfC, unassigned];

    // None clears location and level
    assert.deepEqual(selectRoomForLocationPicker(LOCATION_PICKER_NONE, locations), {
      location_id: null,
      shelf_level: null,
    });

    // Room with 2 shelves does not guess which shelf
    assert.deepEqual(selectRoomForLocationPicker(salon.id, locations), {
      location_id: null,
      shelf_level: null,
    });

    // Room with 1 shelf auto-selects it AND level 1 when shelf_count === 1
    assert.deepEqual(selectRoomForLocationPicker(bureau.id, locations), {
      location_id: shelfC.id,
      shelf_level: 1,
    });

    // Unassigned room group with 1 shelf auto-selects shelf, leaves level null when shelf_count > 1
    assert.deepEqual(
      selectRoomForLocationPicker(LOCATION_PICKER_UNASSIGNED, locations),
      {
        location_id: unassigned.id,
        shelf_level: null,
      },
    );

    // Direct shelf selection
    assert.deepEqual(selectShelfForLocationPicker(shelfA), {
      location_id: shelfA.id,
      shelf_level: null,
    });
    assert.deepEqual(selectShelfForLocationPicker(shelfB), {
      location_id: shelfB.id,
      shelf_level: 1,
    });

    // Save & restore valid last location
    saveLastDvdLocation({
      room_id: salon.id,
      location_id: shelfA.id,
      shelf_level: 2,
    });
    assert.deepEqual(readLastDvdLocation(), {
      room_id: salon.id,
      location_id: shelfA.id,
      shelf_level: 2,
    });
    assert.deepEqual(
      resolveInitialPhysicalLocation(readLastDvdLocation(), rooms, locations),
      { location_id: shelfA.id, shelf_level: 2 },
    );

    // Out-of-range shelf_level falls back cleanly (null for multi-shelf, 1 for single-shelf)
    assert.deepEqual(
      resolveInitialPhysicalLocation(
        { room_id: salon.id, location_id: shelfA.id, shelf_level: 99 },
        rooms,
        locations,
      ),
      { location_id: shelfA.id, shelf_level: null },
    );

    // Deleted shelf in a room with 1 remaining shelf auto-selects that shelf
    assert.deepEqual(
      resolveInitialPhysicalLocation(
        { room_id: bureau.id, location_id: 'deleted-id', shelf_level: 2 },
        rooms,
        locations,
      ),
      { location_id: shelfC.id, shelf_level: 1 },
    );

    // Deleted room and shelf falls back to first available location cleanly
    assert.deepEqual(
      resolveInitialPhysicalLocation(
        { room_id: 'gone-room', location_id: 'gone-loc', shelf_level: 3 },
        rooms,
        locations,
      ),
      { location_id: shelfA.id, shelf_level: null },
    );
  });

  it('sorts collection items with all 7 sort modes, bottom-anchors missing values, tie-breaks by title_fr, and persists sort mode', () => {
    const makeItem = (
      id: string,
      title_fr: string,
      year: number | null,
      created_at: string,
      ratings: number[],
    ): DvdItemWithDetails => ({
      id,
      media_type: 'movie',
      ownership_type: 'physical',
      source_note: null,
      title_fr,
      title_original: null,
      year,
      duration_min: 100,
      director: null,
      cast_members: [],
      genres: [],
      languages: [],
      synopsis: null,
      poster_url: null,
      tmdb_id: null,
      format: 'DVD',
      barcode: null,
      location_id: null,
      shelf_level: null,
      shelf_order: null,
      boxset_id: null,
      presence_status: 'on_shelf',
      loaned_to: null,
      loaned_at: null,
      owner_member_ids: [],
      is_exact: true,
      note: null,
      created_at,
      updated_at: created_at,
      seasons: [],
      watches: ratings.map((rating, idx) => ({
        id: `w-${id}-${idx}`,
        item_id: id,
        season_id: null,
        episode_number: null,
        member_id: `m-${idx}`,
        watched_date: '2026-01-01',
        rating,
        comment: null,
        logged_by_member_id: `m-${idx}`,
        review_prompt_dismissed: false,
        created_at,
      })),
    });

    const items: DvdItemWithDetails[] = [
      makeItem('1', 'Zorro', 2020, '2026-01-02T10:00:00.000Z', [5]),
      makeItem('2', 'Avatar', 2010, '2026-01-03T10:00:00.000Z', [3]),
      makeItem('3', 'Écume', 2020, '2026-01-02T10:00:00.000Z', [3]),
      makeItem('4', 'Amélie', null, '2026-01-01T10:00:00.000Z', []),
      makeItem('5', 'Batman', null, '2026-01-04T10:00:00.000Z', [5]),
      makeItem('6', 'César', 2005, '2026-01-03T10:00:00.000Z', []),
    ];

    const titlesBy = (sortBy: ReturnType<typeof createDefaultCollectionFilters>['sortBy']) =>
      filterDvdItems(
        items,
        { ...createDefaultCollectionFilters(), sortBy },
        'm-0',
      ).map((i) => i.title_fr);

    // 1. title_asc (French collation: Amélie, Avatar, Batman, César, Écume, Zorro)
    assert.deepEqual(titlesBy('title_asc'), [
      'Amélie',
      'Avatar',
      'Batman',
      'César',
      'Écume',
      'Zorro',
    ]);

    // 2. rating_desc (tie-break by title_fr, unrated last)
    assert.deepEqual(titlesBy('rating_desc'), [
      'Batman',
      'Zorro',
      'Avatar',
      'Écume',
      'Amélie',
      'César',
    ]);

    // 3. rating_asc (tie-break by title_fr, unrated ALSO last)
    assert.deepEqual(titlesBy('rating_asc'), [
      'Avatar',
      'Écume',
      'Batman',
      'Zorro',
      'Amélie',
      'César',
    ]);

    // 4. year_desc (tie-break by title_fr, missing year last)
    assert.deepEqual(titlesBy('year_desc'), [
      'Écume',
      'Zorro',
      'Avatar',
      'César',
      'Amélie',
      'Batman',
    ]);

    // 5. year_asc (tie-break by title_fr, missing year ALSO last)
    assert.deepEqual(titlesBy('year_asc'), [
      'César',
      'Avatar',
      'Écume',
      'Zorro',
      'Amélie',
      'Batman',
    ]);

    // 6. created_desc (newest first, tie-break by title_fr)
    assert.deepEqual(titlesBy('created_desc'), [
      'Batman',
      'Avatar',
      'César',
      'Écume',
      'Zorro',
      'Amélie',
    ]);

    // 7. created_asc (oldest first, tie-break by title_fr)
    assert.deepEqual(titlesBy('created_asc'), [
      'Amélie',
      'Écume',
      'Zorro',
      'Avatar',
      'César',
      'Batman',
    ]);

    // Persistence in localStorage
    assert.equal(readCollectionSortMode(), 'title_asc');
    saveCollectionSortMode('created_desc');
    assert.equal(
      window.localStorage.getItem(DVD_STORAGE_KEYS.collectionSortMode),
      'created_desc',
    );
    assert.equal(readCollectionSortMode(), 'created_desc');

    // Invalid stored value falls back to title_asc
    window.localStorage.setItem(DVD_STORAGE_KEYS.collectionSortMode, 'invalid_sort');
    assert.equal(readCollectionSortMode(), 'title_asc');
  });

  it('computes physical collection stats for multi-owners without double counting grand total, filters multi-owner items and seasons, prefills transfer owner array, and converts legacy owner_member_id backups', async () => {
    const members: DvdMember[] = [
      { id: 'm1', name: 'Alice', color: '#f59e0b', created_at: '2026-01-01T00:00:00Z' },
      { id: 'm2', name: 'Bob', color: '#38bdf8', created_at: '2026-01-01T00:00:00Z' },
    ];

    const makeItem = (
      id: string,
      title_fr: string,
      media_type: 'movie' | 'series',
      ownership_type: 'physical' | 'streaming_only',
      owner_member_ids: string[],
      seasons: DvdSeason[] = [],
    ): DvdItemWithDetails => ({
      id,
      media_type,
      ownership_type,
      source_note: ownership_type === 'streaming_only' ? 'Netflix' : null,
      title_fr,
      title_original: null,
      year: 2022,
      duration_min: 100,
      director: null,
      cast_members: [],
      genres: [],
      languages: [],
      synopsis: null,
      poster_url: null,
      tmdb_id: null,
      format: ownership_type === 'streaming_only' ? 'Numérique' : 'DVD',
      barcode: null,
      location_id: null,
      shelf_level: null,
      shelf_order: null,
      boxset_id: null,
      presence_status: 'on_shelf',
      loaned_to: null,
      loaned_at: null,
      owner_member_ids,
      is_exact: true,
      note: null,
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
      seasons,
      watches: [],
    });

    const makeSeason = (
      id: string,
      item_id: string,
      season_number: number,
      owner_member_ids: string[],
    ): DvdSeason => ({
      id,
      item_id,
      season_number,
      episode_count: 10,
      year: 2022,
      poster_url: null,
      ownership_type: null,
      location_id: null,
      shelf_level: null,
      presence_status: null,
      loaned_to: null,
      loaned_at: null,
      owner_member_ids,
    });

    // Series 1: main owner ['m1']; S1 co-owned ['m1', 'm2'], S2 [] (inherits ['m1']), S3 ['m2']
    const s1 = makeSeason('s1', 'ser1', 1, ['m1', 'm2']);
    const s2 = makeSeason('s2', 'ser1', 2, []);
    const s3 = makeSeason('s3', 'ser1', 3, ['m2']);
    const seriesSplit = makeItem('ser1', 'Série Partagée', 'series', 'physical', ['m1'], [
      s1,
      s2,
      s3,
    ]);
    // Series 2: physical, no seasons -> counts as 1 on Bob
    const seriesEmpty = makeItem('ser2', 'Mini-série Bob', 'series', 'physical', ['m2'], []);
    // Series 3: streaming -> MUST be ignored in stats
    const sStream = makeSeason('s4', 'ser3', 1, ['m1', 'm2']);
    const seriesStreaming = makeItem(
      'ser3',
      'Série Streaming',
      'series',
      'streaming_only',
      ['m1'],
      [sStream],
    );

    const items: DvdItemWithDetails[] = [
      makeItem('mov1', 'Film Alice', 'movie', 'physical', ['m1']),
      makeItem('movCo', 'Film Commun A+B', 'movie', 'physical', ['m1', 'm2']),
      makeItem('mov2', 'Film Famille', 'movie', 'physical', []),
      makeItem('mov3', 'Film Streaming', 'movie', 'streaming_only', ['m1']),
      seriesSplit,
      seriesEmpty,
      seriesStreaming,
    ];
    const allSeasons = items.flatMap((it) => it.seasons);

    const stats = computeMemberCollectionStats(items, allSeasons, members);
    const alice = stats.members.find((r) => r.memberId === 'm1')!;
    const bob = stats.members.find((r) => r.memberId === 'm2')!;

    assert.deepEqual(alice, {
      memberId: 'm1',
      name: 'Alice',
      color: '#f59e0b',
      movies: 2, // Film Alice + Film Commun A+B
      series: 2, // S1 (co-owned) + S2 (inherited)
      total: 4,
    });
    assert.deepEqual(bob, {
      memberId: 'm2',
      name: 'Bob',
      color: '#38bdf8',
      movies: 1, // Film Commun A+B
      series: 3, // S1 (co-owned) + S3 + Mini-série Bob
      total: 4,
    });
    assert.deepEqual(stats.family, {
      memberId: null,
      name: 'Famille / Commun',
      color: null,
      movies: 1, // Film Famille
      series: 0,
      total: 1,
    });
    // Grand total counts each physical unit ONCE (no double counting)
    assert.deepEqual(stats.total, {
      movies: 3, // mov1, movCo, mov2
      series: 4, // s1, s2, s3, ser2
      total: 7,
    });
    assert.equal(stats.hasSharedOwnership, true);

    // Owner filter includes co-owned movies and series matching item or any season
    const bobItems = filterDvdItems(
      items,
      { ...createDefaultCollectionFilters(), ownerFilter: 'm2' },
      'm1',
    );
    assert.deepEqual(
      bobItems.map((i) => i.title_fr),
      ['Film Commun A+B', 'Mini-série Bob', 'Série Partagée'],
    );

    const aliceItems = filterDvdItems(
      items,
      { ...createDefaultCollectionFilters(), ownerFilter: 'm1' },
      'm1',
    );
    assert.deepEqual(
      aliceItems.map((i) => i.title_fr),
      ['Film Alice', 'Film Commun A+B', 'Série Partagée'],
    );

    const familyItems = filterDvdItems(
      items,
      {
        ...createDefaultCollectionFilters(),
        ownerFilter: DVD_OWNER_FILTER_FAMILY,
      },
      'm1',
    );
    assert.deepEqual(
      familyItems.map((i) => i.title_fr),
      ['Film Famille'],
    );

    // Wishlist transfer prefills owner_member_ids with [added_by_member_id]
    const wish = await addWishlistItem({
      title_fr: 'Souhait Bob',
      title_original: null,
      media_type: 'movie',
      year: 2024,
      director: null,
      cast_members: [],
      genres: [],
      duration_min: 120,
      languages: ['Français'],
      poster_url: null,
      synopsis: null,
      format_wanted: 'Blu-ray',
      priority: 'high',
      added_by_member_id: 'm2',
      note: null,
    });
    assert.deepEqual(wishlistItemToDvdPrefill(wish).owner_member_ids, ['m2']);

    // Editing added_by_member_id to match purchased_by_member_id succeeds without leaking spoiler
    await toggleWishlistPurchased(wish.id, 'm1', true);
    const updatedWish = await updateWishlistItem(wish.id, {
      added_by_member_id: 'm1',
    });
    assert.equal(updatedWish.added_by_member_id, 'm1');
    assert.equal(updatedWish.is_purchased, true);
    assert.deepEqual(getWishlistItemVisibility(updatedWish, 'm1'), {
      canSeePurchaseState: false,
      showAsPurchased: false,
      visiblePurchasedByMemberId: null,
    });
    // Another member can still reset the purchase state
    const resetWish = await toggleWishlistPurchased(wish.id, 'm2', false);
    assert.equal(resetWish.is_purchased, false);
    assert.equal(resetWish.purchased_by_member_id, null);

    // Legacy backup import with single owner_member_id auto-converts to owner_member_ids
    const backup = await exportDvdData();
    const legacyPayload = {
      ...backup,
      dvd_members: members,
      dvd_items: [
        {
          ...makeItem('legacy-ser', 'Ancienne Série', 'series', 'physical', []),
          owner_member_ids: undefined,
          owner_member_id: 'm1',
        },
      ],
      dvd_seasons: [
        {
          ...makeSeason('legacy-s1', 'legacy-ser', 1, []),
          owner_member_ids: undefined,
          owner_member_id: 'm2',
        },
      ],
      dvd_watches: [],
    };
    const validated = validateDvdBackupPayload(legacyPayload);
    assert.deepEqual(validated.dvd_items[0].owner_member_ids, ['m1']);
    assert.deepEqual(validated.dvd_seasons[0].owner_member_ids, ['m2']);
  });

  it('handles tmdb_id duplicate helpers, quality ranking, shared watches, streaming conversion, and random grouping', async () => {
    const snap0 = await getDvdSnapshot();
    const m1 = snap0.members[0].id;
    const m2 = snap0.members[1].id;
    const salon = await createDvdLocation({ name: 'Salon', shelf_count: 3 });

    const dune4k = await createDvdItem(
      makeMovieInput({
        title_fr: 'Dune',
        year: 2021,
        tmdb_id: 438631,
        ownership_type: 'physical',
        format: '4K',
        location_id: salon.id,
        shelf_level: 3,
        owner_member_ids: [m1],
      }),
    );
    const duneBluray = await createDvdItem(
      makeMovieInput({
        title_fr: 'Dune (Édition Blu-ray)',
        year: 2021,
        tmdb_id: 438631,
        ownership_type: 'physical',
        format: 'Blu-ray',
        location_id: salon.id,
        shelf_level: 2,
        owner_member_ids: [m2],
      }),
    );
    const duneStreaming = await createDvdItem(
      makeMovieInput({
        title_fr: 'Dune (Streaming)',
        year: 2021,
        tmdb_id: 438631,
        ownership_type: 'streaming_only',
        source_note: 'Canal+',
        format: 'Numérique',
      }),
    );
    const otherMovie = await createDvdItem(
      makeMovieInput({
        title_fr: 'Dune (1984)',
        year: 1984,
        tmdb_id: 841,
        ownership_type: 'physical',
        format: 'DVD',
      }),
    );
    const noTmdbMovie = await createDvdItem(
      makeMovieInput({
        title_fr: 'Film sans TMDB',
        year: 2005,
        tmdb_id: null,
        ownership_type: 'physical',
        format: 'DVD',
      }),
    );

    // Log a watch on the Blu-ray copy only for m1
    await logDvdWatches({
      item_id: duneBluray.id,
      season_id: null,
      episode_number: null,
      member_ids: [m1],
      active_member_id: m1,
      watched_date: '2026-12-15',
      rating: 5,
      comment: 'Superbe',
    });

    // Series duplicates sharing tmdb_id with watch logged on copy B
    const seriesA = await createDvdItem(
      makeMovieInput({
        media_type: 'series',
        title_fr: 'Andor',
        year: 2022,
        tmdb_id: 83867,
        ownership_type: 'physical',
        format: '4K',
        seasons: [{ season_number: 1, episode_count: 2, year: 2022 }],
      }),
    );
    const seriesB = await createDvdItem(
      makeMovieInput({
        media_type: 'series',
        title_fr: 'Andor (Streaming)',
        year: 2022,
        tmdb_id: 83867,
        ownership_type: 'streaming_only',
        source_note: 'Disney+',
        format: 'Numérique',
        seasons: [{ season_number: 1, episode_count: 2, year: 2022 }],
      }),
    );
    await markSeasonWatched(seriesB.id, seriesB.seasons[0].id, 2, m1, '2026-12-20');

    const snap = await getDvdSnapshot();

    // 1. findDvdItemsByTmdbId
    assert.deepEqual(
      findDvdItemsByTmdbId(snap.items, 438631).map((i) => i.id).sort(),
      [dune4k.id, duneBluray.id, duneStreaming.id].sort(),
    );
    assert.deepEqual(
      findDvdItemsByTmdbId(snap.items, 438631, dune4k.id).map((i) => i.id).sort(),
      [duneBluray.id, duneStreaming.id].sort(),
    );
    assert.deepEqual(findDvdItemsByTmdbId(snap.items, null), []);
    assert.deepEqual(findDvdItemsByTmdbId(snap.items, undefined), []);
    assert.deepEqual(findDvdItemsByTmdbId(snap.items, 0), []);
    assert.deepEqual(findDvdItemsByTmdbId(snap.items, Number.NaN), []);

    // 2. getDvdDuplicateCountMap
    const countMap = getDvdDuplicateCountMap(snap.items);
    assert.equal(countMap.get(438631), 3);
    assert.equal(countMap.get(83867), 2);
    assert.equal(countMap.get(841), 1);
    assert.equal(countMap.size, 3);

    // 3. rankDvdQuality
    assert.equal(rankDvdQuality({ ownership_type: 'physical', format: '4K' }), 3);
    assert.equal(rankDvdQuality({ ownership_type: 'physical', format: 'Blu-ray' }), 2);
    assert.equal(rankDvdQuality({ ownership_type: 'physical', format: 'DVD' }), 1);
    assert.equal(rankDvdQuality({ ownership_type: 'physical', format: 'Coffret' }), 1);
    assert.equal(
      rankDvdQuality({ ownership_type: 'streaming_only', format: '4K' }),
      0,
    );

    // 4. getWatchesForItemOrTmdb (with dedup by watch ID + isolation)
    const allWatches = snap.items.flatMap((it) => it.watches);
    const dune4kLive = snap.items.find((i) => i.id === dune4k.id)!;
    const sharedDuneWatches = getWatchesForItemOrTmdb(
      dune4kLive,
      snap.items,
      [...allWatches, ...allWatches],
    );
    assert.equal(sharedDuneWatches.length, 1);
    assert.equal(sharedDuneWatches[0].item_id, duneBluray.id);

    const otherLive = snap.items.find((i) => i.id === otherMovie.id)!;
    assert.equal(getWatchesForItemOrTmdb(otherLive, snap.items, allWatches).length, 0);
    const noTmdbLive = snap.items.find((i) => i.id === noTmdbMovie.id)!;
    assert.equal(getWatchesForItemOrTmdb(noTmdbLive, snap.items, allWatches).length, 0);

    // 5. Consolidated "Vu" / "Non vu par [membre]" across movie & series duplicates
    const seriesALive = snap.items.find((i) => i.id === seriesA.id)!;
    assert.equal(hasMemberWatchedMovie(dune4kLive, m1, snap.items), true);
    assert.equal(hasMemberWatchedMovie(dune4kLive, m2, snap.items), false);
    assert.equal(isUnwatchedByMember(dune4kLive, m1, snap.items), false);
    assert.deepEqual(getSeriesMemberProgress(seriesALive, m1, snap.items), {
      watched: 2,
      total: 2,
    });
    assert.equal(isUnwatchedByMember(seriesALive, m1, snap.items), false);

    const unwatchedByM1 = filterDvdItems(
      snap.items,
      {
        ...createDefaultCollectionFilters(),
        ownershipType: 'all',
        unwatchedByActiveMember: true,
      },
      m1,
    );
    assert.equal(unwatchedByM1.some((i) => i.id === dune4k.id), false);
    assert.equal(unwatchedByM1.some((i) => i.id === duneStreaming.id), false);
    assert.equal(unwatchedByM1.some((i) => i.id === seriesA.id), false);
    assert.equal(unwatchedByM1.some((i) => i.id === otherMovie.id), true);

    // 6. filterRandomCandidates groups duplicates by tmdb_id keeping best quality
    const randomAll = filterRandomCandidates(snap.items, {
      mediaType: 'movie',
      genres: [],
      languages: [],
      format: '',
      maxDurationMin: null,
      includeStreaming: true,
      unwatchedByMemberIds: [],
    });
    const duneInRandom = randomAll.filter((i) => i.tmdb_id === 438631);
    assert.equal(duneInRandom.length, 1);
    assert.equal(duneInRandom[0].id, dune4k.id);

    // When filtering by Blu-ray only, the Blu-ray copy is kept
    const randomBluray = filterRandomCandidates(snap.items, {
      mediaType: 'movie',
      genres: [],
      languages: [],
      format: 'Blu-ray',
      maxDurationMin: null,
      includeStreaming: false,
      unwatchedByMemberIds: [],
    });
    assert.deepEqual(
      randomBluray.map((i) => i.id),
      [duneBluray.id],
    );

    // Unwatched filter in random excludes ALL Dune copies for m1
    const randomUnwatchedM1 = filterRandomCandidates(snap.items, {
      mediaType: 'movie',
      genres: [],
      languages: [],
      format: '',
      maxDurationMin: null,
      includeStreaming: true,
      unwatchedByMemberIds: [m1],
    });
    assert.equal(randomUnwatchedM1.some((i) => i.tmdb_id === 438631), false);

    // 7. buildFamilyPoolSummary & pickFromFamilyPool merge duplicates by tmdb_id
    await addRandomPoolItem(dune4k.id, m1);
    await addRandomPoolItem(duneBluray.id, m2);
    await addRandomPoolItem(otherMovie.id, m1);
    const snapPool = await getDvdSnapshot();
    const poolSummary = buildFamilyPoolSummary(
      snapPool.randomPool,
      snapPool.items,
      snapPool.members,
    );
    assert.equal(poolSummary.entries.length, 2);
    assert.equal(poolSummary.totalVotes, 3);
    const mergedDuneEntry = poolSummary.entries.find((e) => e.item.tmdb_id === 438631)!;
    assert.equal(mergedDuneEntry.item.id, dune4k.id);
    assert.equal(mergedDuneEntry.weight, 2);
    assert.deepEqual(mergedDuneEntry.memberIds, [m1, m2]);
    assert.deepEqual(
      [...mergedDuneEntry.pooledItemIds].sort(),
      [dune4k.id, duneBluray.id].sort(),
    );
    // Weighted draw: [Dune(2), Dune1984(1)], rng=0.5 -> 1.5 -> Dune 4K
    assert.equal(
      pickFromFamilyPool(poolSummary.entries, 'weighted', null, () => 0.5)?.id,
      dune4k.id,
    );
    // Fair draw: [Dune(1), Dune1984(1)], rng=0.5 -> Dune1984
    assert.equal(
      pickFromFamilyPool(poolSummary.entries, 'fair', null, () => 0.5)?.id,
      otherMovie.id,
    );

    // 8. buildConvertedPhysicalInput + updateDvdItem preserves streaming item id and watches
    const seriesBLive = snap.items.find((i) => i.id === seriesB.id)!;
    const convertedInput = buildConvertedPhysicalInput(
      seriesBLive,
      makeMovieInput({
        media_type: 'series',
        title_fr: 'Andor',
        year: 2022,
        tmdb_id: 83867,
        ownership_type: 'physical',
        format: 'Blu-ray',
        location_id: salon.id,
        shelf_level: 1,
        owner_member_ids: [m2],
        seasons: [{ season_number: 1, episode_count: 2, year: 2022 }],
      }),
    );
    const converted = await updateDvdItem(seriesB.id, convertedInput);
    assert.equal(converted.id, seriesB.id);
    assert.equal(converted.ownership_type, 'physical');
    assert.equal(converted.source_note, null);
    assert.equal(converted.format, 'Blu-ray');
    assert.equal(converted.location_id, salon.id);
    assert.equal(converted.shelf_level, 1);
    assert.deepEqual(converted.owner_member_ids, [m2]);
    assert.equal(converted.seasons[0].id, seriesB.seasons[0].id);
    assert.deepEqual(
      getSeasonMemberProgress(converted.seasons[0], converted.watches, m1),
      { watched: 2, total: 2 },
    );
  });

  it('supports per-season ownership_type, series season merge without duplicates, and effective physical stats', async () => {
    const snap0 = await getDvdSnapshot();
    const m1 = snap0.members[0].id;
    const m2 = snap0.members[1].id;
    const salon = await createDvdLocation({ name: 'Salon', shelf_count: 3 });
    const chambre = await createDvdLocation({ name: 'Chambre', shelf_count: 2 });

    // Create a series with S1 (physical inherited) and S2 (explicit streaming_only)
    const series = await createDvdItem(
      makeMovieInput({
        media_type: 'series',
        title_fr: 'Dark',
        year: 2017,
        tmdb_id: 70523,
        ownership_type: 'physical',
        location_id: salon.id,
        shelf_level: 2,
        owner_member_ids: [m1],
        seasons: [
          { season_number: 1, episode_count: 10, year: 2017, ownership_type: null },
          {
            season_number: 2,
            episode_count: 8,
            year: 2019,
            ownership_type: 'streaming_only',
          },
        ],
      }),
    );

    await markSeasonWatched(series.id, series.seasons[1].id, 4, m1, '2026-12-10');

    // 1. getEffectiveSeasonOwnership
    assert.equal(getEffectiveSeasonOwnership(series, series.seasons[0]), 'physical');
    assert.equal(
      getEffectiveSeasonOwnership(series, series.seasons[1]),
      'streaming_only',
    );

    // 2. buildSeriesMergeSeasonRows when form is physical with S1, S2, S3
    const rowsPhysical = buildSeriesMergeSeasonRows(
      series,
      [
        { season_number: 1, episode_count: 10, year: 2017 },
        { season_number: 2, episode_count: 8, year: 2019 },
        { season_number: 3, episode_count: 8, year: 2020 },
      ],
      'physical',
    );
    assert.deepEqual(
      rowsPhysical.map((r) => [r.season_number, r.status, r.canSelect]),
      [
        [1, 'existing_locked', false],
        [2, 'existing_upgradeable', true],
        [3, 'missing', true],
      ],
    );

    // When form is streaming_only, S2 is locked (already streaming) and S3 is missing
    const rowsStreaming = buildSeriesMergeSeasonRows(
      series,
      [
        { season_number: 1, episode_count: 10, year: 2017 },
        { season_number: 2, episode_count: 8, year: 2019 },
        { season_number: 3, episode_count: 8, year: 2020 },
      ],
      'streaming_only',
    );
    assert.deepEqual(
      rowsStreaming.map((r) => [r.season_number, r.status, r.canSelect]),
      [
        [1, 'existing_locked', false],
        [2, 'existing_locked', false],
        [3, 'missing', true],
      ],
    );

    // 3. mergeDvdSeriesSeasons upgrades S2 to physical and adds S3 with m2 & chambre, leaving S1 and parent untouched
    const merged = await mergeDvdSeriesSeasons(series.id, [
      {
        id: series.seasons[1].id,
        season_number: 2,
        episode_count: 8,
        year: 2019,
        ownership_type: 'physical',
        location_id: chambre.id,
        shelf_level: 1,
        owner_member_ids: [m2],
      },
      {
        season_number: 3,
        episode_count: 8,
        year: 2020,
        ownership_type: 'physical',
        location_id: chambre.id,
        shelf_level: 2,
        owner_member_ids: [m2],
      },
    ]);
    assert.equal(merged.id, series.id);
    assert.equal(merged.ownership_type, 'physical');
    assert.equal(merged.location_id, salon.id);
    assert.equal(merged.seasons.length, 3);
    // S1 untouched
    assert.equal(merged.seasons[0].ownership_type, null);
    assert.deepEqual(merged.seasons[0].owner_member_ids, []);
    // S2 upgraded in place preserving id and watches
    assert.equal(merged.seasons[1].id, series.seasons[1].id);
    assert.equal(merged.seasons[1].ownership_type, 'physical');
    assert.equal(merged.seasons[1].location_id, chambre.id);
    assert.equal(merged.seasons[1].shelf_level, 1);
    assert.deepEqual(merged.seasons[1].owner_member_ids, [m2]);
    assert.deepEqual(
      getSeasonMemberProgress(merged.seasons[1], merged.watches, m1),
      { watched: 4, total: 8 },
    );
    // S3 added
    assert.equal(merged.seasons[2].season_number, 3);
    assert.equal(merged.seasons[2].ownership_type, 'physical');
    assert.equal(merged.seasons[2].location_id, chambre.id);
    assert.equal(merged.seasons[2].shelf_level, 2);
    assert.deepEqual(merged.seasons[2].owner_member_ids, [m2]);

    // 4. updateDvdSeasonOwnership switches S3 individually to streaming_only and clears its physical overrides
    const downgradedS3 = await updateDvdSeasonOwnership(merged.seasons[2].id, {
      ownership_type: 'streaming_only',
    });
    assert.equal(downgradedS3.ownership_type, 'streaming_only');
    assert.equal(downgradedS3.location_id, null);
    assert.equal(downgradedS3.shelf_level, null);

    // 5. computeMemberCollectionStats counts only effectively physical seasons (S1 for m1, S2 for m2; S3 excluded)
    const snapStats = await getDvdSnapshot();
    const stats = computeMemberCollectionStats(
      snapStats.items,
      snapStats.items.flatMap((it) => it.seasons),
      snapStats.members,
    );
    const m1Row = stats.members.find((r) => r.memberId === m1)!;
    const m2Row = stats.members.find((r) => r.memberId === m2)!;
    assert.equal(m1Row.series, 1);
    assert.equal(m2Row.series, 1);
    assert.equal(stats.total.series, 2);

    // 6. Backup export/import preserves ownership_type and stays backward-compatible with legacy exports
    const backup = await exportDvdData();
    const validated = validateDvdBackupPayload(backup);
    assert.equal(
      validated.dvd_seasons.find((s) => s.season_number === 2)?.ownership_type,
      'physical',
    );
    assert.equal(
      validated.dvd_seasons.find((s) => s.season_number === 3)?.ownership_type,
      'streaming_only',
    );

    const legacyBackup = {
      ...backup,
      dvd_seasons: backup.dvd_seasons.map((s) => {
        const copy: Record<string, unknown> = { ...s };
        delete copy.ownership_type;
        return copy;
      }),
    };
    const validatedLegacy = validateDvdBackupPayload(legacyBackup);
    assert.equal(validatedLegacy.dvd_seasons[0].ownership_type, null);
  });
});

describe('DVD boxsets (coffrets de films)', () => {
  beforeEach(() => {
    installLocalStorageMock();
  });

  it('creates a boxset with synced common fields and rejects fewer than 2 movies', async () => {
    const snap0 = await getDvdSnapshot();
    const m1 = snap0.members[0].id;
    const m2 = snap0.members[1].id;
    const salon = await createDvdLocation({
      name: 'Salon A',
      shelf_count: 3,
    });

    await assert.rejects(
      () =>
        createDvdBoxsetWithMovies(
          {
            name: 'Solo',
            format: 'Blu-ray',
            barcode: '123',
            location_id: salon.id,
            shelf_level: 1,
            owner_member_ids: [m1],
          },
          [makeMovieInput({ title_fr: 'Seul film' })],
        ),
      /au moins 2 films/,
    );

    const { boxset, items } = await createDvdBoxsetWithMovies(
      {
        name: 'Trilogie Test',
        format: '4K',
        barcode: '3333333333333',
        location_id: salon.id,
        shelf_level: 2,
        owner_member_ids: [m1, m2],
      },
      [
        makeMovieInput({ title_fr: 'Film 1', format: 'DVD', year: 2001 }),
        makeMovieInput({ title_fr: 'Film 2', format: 'DVD', year: 2002 }),
      ],
    );

    assert.equal(boxset.name, 'Trilogie Test');
    assert.equal(items.length, 2);
    for (const movie of items) {
      assert.equal(movie.boxset_id, boxset.id);
      assert.equal(movie.ownership_type, 'physical');
      assert.equal(movie.format, '4K');
      assert.equal(movie.barcode, '3333333333333');
      assert.equal(movie.location_id, salon.id);
      assert.equal(movie.shelf_level, 2);
      assert.deepEqual(movie.owner_member_ids, [m1, m2]);
    }
  });

  it('detects common field changes and syncs updates across the whole boxset', async () => {
    const snap0 = await getDvdSnapshot();
    const m1 = snap0.members[0].id;
    const m2 = snap0.members[1].id;
    const locA = await createDvdLocation({ name: 'Étagère A', shelf_count: 3 });
    const locB = await createDvdLocation({ name: 'Étagère B', shelf_count: 4 });

    const { boxset, items } = await createDvdBoxsetWithMovies(
      {
        name: 'Coffret Init',
        format: 'DVD',
        barcode: '111',
        location_id: locA.id,
        shelf_level: 1,
        owner_member_ids: [m1],
      },
      [
        makeMovieInput({ title_fr: 'Part 1' }),
        makeMovieInput({ title_fr: 'Part 2' }),
      ],
    );

    const unchanged = dvdItemToInput(items[0]);
    assert.equal(hasBoxsetCommonFieldsChanged(items[0], unchanged), false);
    assert.equal(
      hasBoxsetCommonFieldsChanged(items[0], { ...unchanged, format: 'Blu-ray' }),
      true,
    );
    assert.equal(
      hasBoxsetCommonFieldsChanged(items[0], { ...unchanged, barcode: '222' }),
      true,
    );
    assert.equal(
      hasBoxsetCommonFieldsChanged(items[0], { ...unchanged, location_id: locB.id }),
      true,
    );
    assert.equal(
      hasBoxsetCommonFieldsChanged(items[0], { ...unchanged, shelf_level: 3 }),
      true,
    );
    assert.equal(
      hasBoxsetCommonFieldsChanged(items[0], {
        ...unchanged,
        owner_member_ids: [m2],
      }),
      true,
    );

    await syncDvdBoxset(boxset.id, {
      name: 'Coffret Synced',
      format: 'Blu-ray',
      barcode: '222',
      location_id: locB.id,
      shelf_level: 3,
      owner_member_ids: [m2],
    });

    const snapAfter = await getDvdSnapshot();
    const updatedBoxset = snapAfter.boxsets.find((b) => b.id === boxset.id)!;
    assert.equal(updatedBoxset.name, 'Coffret Synced');
    const linked = snapAfter.items.filter((it) => it.boxset_id === boxset.id);
    assert.equal(linked.length, 2);
    for (const movie of linked) {
      assert.equal(movie.format, 'Blu-ray');
      assert.equal(movie.barcode, '222');
      assert.equal(movie.location_id, locB.id);
      assert.equal(movie.shelf_level, 3);
      assert.deepEqual(movie.owner_member_ids, [m2]);
    }
  });

  it('evaluates boxset movie linking warnings for other boxset and owner mismatch', async () => {
    const snap0 = await getDvdSnapshot();
    const m1 = snap0.members[0].id;
    const m2 = snap0.members[1].id;

    assert.deepEqual(
      evaluateBoxsetMovieLink(
        { boxset_id: 'box-a', owner_member_ids: [m1] },
        'box-b',
        [m2],
      ),
      { inOtherBoxset: true, ownersDiffer: true },
    );
    assert.deepEqual(
      evaluateBoxsetMovieLink(
        { boxset_id: 'box-a', owner_member_ids: [m1] },
        'box-a',
        [m1],
      ),
      { inOtherBoxset: false, ownersDiffer: false },
    );
    assert.deepEqual(
      evaluateBoxsetMovieLink(
        { boxset_id: null, owner_member_ids: [m1] },
        null,
        [m1, m2],
      ),
      { inOtherBoxset: false, ownersDiffer: true },
    );
  });

  it('auto-dissolves source boxset when moving a movie via addMovieToDvdBoxset', async () => {
    const snap0 = await getDvdSnapshot();
    const m1 = snap0.members[0].id;
    const m2 = snap0.members[1].id;
    const locB = await createDvdLocation({ name: 'Étagère B', shelf_count: 2 });

    const a = await createDvdBoxsetWithMovies(
      {
        name: 'Box A',
        format: 'DVD',
        barcode: 'AAA',
        location_id: null,
        shelf_level: null,
        owner_member_ids: [m1],
      },
      [
        makeMovieInput({ title_fr: 'A1' }),
        makeMovieInput({ title_fr: 'A2' }),
      ],
    );
    const b = await createDvdBoxsetWithMovies(
      {
        name: 'Box B',
        format: '4K',
        barcode: 'BBB',
        location_id: locB.id,
        shelf_level: 2,
        owner_member_ids: [m2],
      },
      [
        makeMovieInput({ title_fr: 'B1' }),
        makeMovieInput({ title_fr: 'B2' }),
      ],
    );

    const movedId = a.items[0].id;
    const survivorId = a.items[1].id;
    await addMovieToDvdBoxset(b.boxset.id, movedId);

    const snapAfter = await getDvdSnapshot();
    // Box A dissolved cleanly
    assert.equal(
      snapAfter.boxsets.some((bx) => bx.id === a.boxset.id),
      false,
    );
    const survivor = snapAfter.items.find((it) => it.id === survivorId)!;
    assert.equal(survivor.boxset_id, null);

    // Moved movie synced to Box B
    const moved = snapAfter.items.find((it) => it.id === movedId)!;
    assert.equal(moved.boxset_id, b.boxset.id);
    assert.equal(moved.format, '4K');
    assert.equal(moved.barcode, 'BBB');
    assert.equal(moved.location_id, locB.id);
    assert.equal(moved.shelf_level, 2);
    assert.deepEqual(moved.owner_member_ids, [m2]);
  });

  it('auto-dissolves boxset at 1 remaining movie on detach or delete, and supports deleteDvdBoxset', async () => {
    const snap0 = await getDvdSnapshot();
    const m1 = snap0.members[0].id;

    // 1. Detach from 2-movie boxset dissolves it
    const b1 = await createDvdBoxsetWithMovies(
      {
        name: 'Coffret Détach',
        format: 'Blu-ray',
        barcode: null,
        location_id: null,
        shelf_level: null,
        owner_member_ids: [m1],
      },
      [
        makeMovieInput({ title_fr: 'D1' }),
        makeMovieInput({ title_fr: 'D2' }),
      ],
    );
    const detachRes = await detachMovieFromDvdBoxset(b1.items[0].id);
    assert.equal(detachRes.dissolvedBoxsetId, b1.boxset.id);
    let snap = await getDvdSnapshot();
    assert.equal(snap.boxsets.some((bx) => bx.id === b1.boxset.id), false);
    assert.equal(
      snap.items.find((it) => it.id === b1.items[0].id)?.boxset_id,
      null,
    );
    assert.equal(
      snap.items.find((it) => it.id === b1.items[1].id)?.boxset_id,
      null,
    );

    // 2. Delete movie from 2-movie boxset dissolves it
    const b2 = await createDvdBoxsetWithMovies(
      {
        name: 'Coffret Suppr',
        format: 'DVD',
        barcode: null,
        location_id: null,
        shelf_level: null,
        owner_member_ids: [],
      },
      [
        makeMovieInput({ title_fr: 'S1' }),
        makeMovieInput({ title_fr: 'S2' }),
      ],
    );
    await deleteDvdItem(b2.items[0].id);
    snap = await getDvdSnapshot();
    assert.equal(snap.boxsets.some((bx) => bx.id === b2.boxset.id), false);
    assert.equal(
      snap.items.find((it) => it.id === b2.items[1].id)?.boxset_id,
      null,
    );

    // 3. createDvdBoxsetFromExistingMovies + deleteDvdBoxset keeps all movies intact
    const mA = await createDvdItem(makeMovieInput({ title_fr: 'E1' }));
    const mB = await createDvdItem(makeMovieInput({ title_fr: 'E2' }));
    const created = await createDvdBoxsetFromExistingMovies(
      {
        name: 'Existant',
        format: '4K',
        barcode: '999',
        location_id: null,
        shelf_level: null,
        owner_member_ids: [m1],
      },
      [mA.id, mB.id],
    );
    await deleteDvdBoxset(created.id);
    snap = await getDvdSnapshot();
    assert.equal(snap.boxsets.some((bx) => bx.id === created.id), false);
    assert.equal(snap.items.find((it) => it.id === mA.id)?.boxset_id, null);
    assert.equal(snap.items.find((it) => it.id === mB.id)?.boxset_id, null);
  });

  it('analyzes draft boxset diffs, origin/current dissolutions, and swap order safely', async () => {
    const snap0 = await getDvdSnapshot();
    const m1 = snap0.members[0].id;
    const m2 = snap0.members[1].id;

    const currentBox = await createDvdBoxsetWithMovies(
      {
        name: 'Coffret Actuel',
        format: 'DVD',
        barcode: '111',
        location_id: null,
        shelf_level: null,
        owner_member_ids: [m1],
      },
      [
        makeMovieInput({ title_fr: 'A1' }),
        makeMovieInput({ title_fr: 'A2' }),
      ],
    );
    const originBox = await createDvdBoxsetWithMovies(
      {
        name: 'Coffret Origine',
        format: 'Blu-ray',
        barcode: '222',
        location_id: null,
        shelf_level: null,
        owner_member_ids: [m2],
      },
      [
        makeMovieInput({ title_fr: 'B1' }),
        makeMovieInput({ title_fr: 'B2' }),
      ],
    );
    const freeMovie = await createDvdItem(makeMovieInput({ title_fr: 'Libre' }));

    const allItems = (await getDvdSnapshot()).items;
    const a1 = currentBox.items[0].id;
    const a2 = currentBox.items[1].id;
    const b1 = originBox.items[0].id;
    const b2 = originBox.items[1].id;

    // 1. Add + remove same movie -> moviesChanged false
    const noopDiff = analyzeBoxsetDraftChanges({
      currentItemId: a1,
      currentBoxsetId: currentBox.boxset.id,
      boxsetActive: true,
      initialOtherMovieIds: [a2],
      draftOtherMovieIds: [a2],
      allItems,
    });
    assert.equal(noopDiff.moviesChanged, false);
    assert.deepEqual(noopDiff.toAdd, []);
    assert.deepEqual(noopDiff.toRemove, []);
    assert.equal(noopDiff.currentBoxsetDissolved, false);
    assert.deepEqual(noopDiff.dissolvedOriginBoxsetIds, []);

    // 2. Removing the only other movie dissolves current boxset
    const dissolveCurrent = analyzeBoxsetDraftChanges({
      currentItemId: a1,
      currentBoxsetId: currentBox.boxset.id,
      boxsetActive: true,
      initialOtherMovieIds: [a2],
      draftOtherMovieIds: [],
      allItems,
    });
    assert.equal(dissolveCurrent.moviesChanged, true);
    assert.equal(dissolveCurrent.finalMovieCount, 1);
    assert.equal(dissolveCurrent.currentBoxsetDissolved, true);
    assert.deepEqual(dissolveCurrent.toRemove, [a2]);

    // 3. Swapping A2 for B1 (from 2-movie origin boxset) keeps current boxset and dissolves origin
    const swapDiff = analyzeBoxsetDraftChanges({
      currentItemId: a1,
      currentBoxsetId: currentBox.boxset.id,
      boxsetActive: true,
      initialOtherMovieIds: [a2],
      draftOtherMovieIds: [b1],
      allItems,
    });
    assert.equal(swapDiff.moviesChanged, true);
    assert.deepEqual(swapDiff.toAdd, [b1]);
    assert.deepEqual(swapDiff.toRemove, [a2]);
    assert.equal(swapDiff.finalMovieCount, 2);
    assert.equal(swapDiff.currentBoxsetDissolved, false);
    assert.deepEqual(swapDiff.dissolvedOriginBoxsetIds, [originBox.boxset.id]);

    // Executing toAdd BEFORE toRemove preserves currentBox and dissolves originBox
    for (const id of swapDiff.toAdd) {
      await addMovieToDvdBoxset(currentBox.boxset.id, id);
    }
    for (const id of swapDiff.toRemove) {
      await detachMovieFromDvdBoxset(id);
    }
    const afterSwap = await getDvdSnapshot();
    assert.equal(
      afterSwap.boxsets.some((b) => b.id === currentBox.boxset.id),
      true,
    );
    assert.equal(
      afterSwap.boxsets.some((b) => b.id === originBox.boxset.id),
      false,
    );
    assert.equal(
      afterSwap.items.find((it) => it.id === b1)?.boxset_id,
      currentBox.boxset.id,
    );
    assert.equal(afterSwap.items.find((it) => it.id === a2)?.boxset_id, null);
    assert.equal(afterSwap.items.find((it) => it.id === b2)?.boxset_id, null);

    // 4. Unchecking Coffret on a 2-movie boxset vs 3-movie boxset
    const uncheckTwo = analyzeBoxsetDraftChanges({
      currentItemId: a1,
      currentBoxsetId: currentBox.boxset.id,
      boxsetActive: false,
      initialOtherMovieIds: [b1],
      draftOtherMovieIds: [b1],
      allItems: afterSwap.items,
    });
    assert.equal(uncheckTwo.detachCurrentItem, true);
    assert.equal(uncheckTwo.currentBoxsetDissolved, true);

    const uncheckThree = analyzeBoxsetDraftChanges({
      currentItemId: a1,
      currentBoxsetId: currentBox.boxset.id,
      boxsetActive: false,
      initialOtherMovieIds: [b1, freeMovie.id],
      draftOtherMovieIds: [b1, freeMovie.id],
      allItems: afterSwap.items,
    });
    assert.equal(uncheckThree.detachCurrentItem, true);
    assert.equal(uncheckThree.currentBoxsetDissolved, false);

    // 5. Creating a new draft boxset by moving a movie from a 2-movie origin boxset
    const origin2 = await createDvdBoxsetWithMovies(
      {
        name: 'Origine 2',
        format: 'DVD',
        barcode: null,
        location_id: null,
        shelf_level: null,
        owner_member_ids: [],
      },
      [
        makeMovieInput({ title_fr: 'O1' }),
        makeMovieInput({ title_fr: 'O2' }),
      ],
    );
    const snapDraft = await getDvdSnapshot();
    const newDraftDiff = analyzeBoxsetDraftChanges({
      currentItemId: freeMovie.id,
      currentBoxsetId: null,
      boxsetActive: true,
      initialOtherMovieIds: [],
      draftOtherMovieIds: [origin2.items[0].id],
      allItems: snapDraft.items,
    });
    assert.equal(newDraftDiff.currentBoxsetDissolved, false);
    assert.equal(newDraftDiff.finalMovieCount, 2);
    assert.deepEqual(newDraftDiff.dissolvedOriginBoxsetIds, [origin2.boxset.id]);
  });

  it('normalizes accents, diaereses, ligatures and case for DVD search text', () => {
    assert.equal(normalizeSearchText('  Amélie  '), 'amelie');
    assert.equal(normalizeSearchText('Noël & Naïf'), 'noel & naif');
    assert.equal(normalizeSearchText('Ça / Étrange / Être'), 'ca / etrange / etre');
    assert.equal(normalizeSearchText('Cœur d’Œuvre'), 'coeur d’oeuvre');
    assert.equal(normalizeSearchText('Æon Flux'), 'aeon flux');
  });
});
