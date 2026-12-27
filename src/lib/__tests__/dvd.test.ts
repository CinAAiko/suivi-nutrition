import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  buildFamilyPoolSummary,
  buildPermListItems,
  buildRoomShelvesView,
  buildShelfLocationView,
  buildWatchHistoryEntries,
  createCollectionFiltersFromSearchParams,
  createDefaultCollectionFilters,
  dvdItemToInput,
  extractCatalogSuggestions,
  filterAndSortWishlistItems,
  filterDvdItems,
  filterRandomCandidates,
  findProbableDuplicate,
  formatDvdLocation,
  formatFamilyRating,
  getEffectiveSeasonLocation,
  getEffectiveSeasonPresence,
  getItemFamilyRating,
  getOutEntries,
  getPendingReviewPrompts,
  getSeasonMemberProgress,
  getTodayWatchSession,
  getWishlistItemVisibility,
  getWishlistSessionKey,
  groupTempListItems,
  isValidWishlistPin,
  pickFromFamilyPool,
  pickRandomItem,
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
  addDvdItemToPermList,
  addDvdItemToTempList,
  addRandomPoolItem,
  addWishlistItem,
  clearAllRandomPool,
  clearMemberRandomPool,
  createDvdItem,
  createDvdLocation,
  createDvdRoom,
  createPermList,
  createTempList,
  deleteDvdItem,
  deleteDvdLocation,
  deleteDvdRoom,
  deleteDvdWatches,
  deletePermList,
  deleteTempList,
  deleteWishlistItem,
  dismissDvdWatchReviewPrompt,
  exportDvdData,
  formatSupabaseError,
  getDvdSnapshot,
  importDvdData,
  isMissingTableError,
  logDvdWatches,
  markSeasonWatched,
  quickLogDvdWatch,
  removeDvdItemFromPermList,
  removeDvdItemFromTempList,
  removeRandomPoolItem,
  reorderDvdRooms,
  toggleMovieWatch,
  toggleRandomPoolItem,
  toggleWishlistPurchased,
  updateDvdItem,
  updateDvdLocation,
  updateDvdMember,
  updateDvdRoom,
  updateDvdSeasonPresence,
  updateDvdWatchReview,
  updateMemberWishlistPin,
  updatePermList,
  updateTempListSettings,
  updateWishlistItem,
  validateDvdBackupPayload,
} from '../dvd/dataStore';
import { DVD_STORAGE_KEYS, type DvdItemInput } from '../dvd/types';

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
  it('forbids asking Gemini for poster URLs and requires billing order for cast_members', () => {
    assert.match(DVD_GEMINI_PROMPT, /items/);
    assert.match(DVD_GEMINI_PROMPT, /poster_url/);
    assert.match(DVD_GEMINI_PROMPT, /INTERDICTION ABSOLUE/i);
    assert.match(DVD_GEMINI_PROMPT, /ordre d'importance|tête d'affiche/i);
    assert.match(DVD_GEMINI_PROMPT, /JAMAIS par ordre alphabétique/i);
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
    assert.equal(isDvdItemFormDirty({ ...base, is_exact: false }, base), true);
    assert.equal(
      isDvdItemFormDirty({ ...base, poster_url: 'https://example.com/p.jpg' }, base),
      true,
    );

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
});
