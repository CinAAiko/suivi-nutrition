import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  buildTmdbPosterUrl,
  evaluateTmdbConfidence,
  extractTmdbFilePath,
  formatLanguageLabelFr,
  isSamePosterUrl,
  mapTmdbDetails,
  mapTmdbImagesResponse,
  mapTmdbSearchResult,
  pickPreferredPosterPath,
  selectInitialPosterLanguage,
} from '../tmdb/mapper';
import { buildTmdbRequestConfig } from '../tmdb/server';
import { findProbableDuplicate } from '../dvd/domain';
import {
  createWishlistBatchDraftsFromGemini,
  findWishlistOrCollectionDuplicate,
  mergeTmdbIntoItemInput,
  mergeTmdbIntoWishlistDraft,
  type WishlistDraftData,
} from '../dvd/batchImport';
import { parseDvdGeminiJson } from '../dvd/geminiPrompt';
import type { DvdItem, DvdItemInput, DvdWishlistItem } from '../dvd/types';

function makeExistingItem(overrides: Partial<DvdItem> = {}): DvdItem {
  return {
    id: 'item-1',
    media_type: 'movie',
    ownership_type: 'physical',
    source_note: null,
    title_fr: 'Inception',
    title_original: 'Inception',
    year: 2010,
    director: 'Christopher Nolan',
    cast_members: ['Leonardo DiCaprio'],
    genres: ['Science-fiction'],
    duration_min: 148,
    format: 'Blu-ray',
    languages: ['Anglais'],
    synopsis: 'Un voleur infiltre les rêves.',
    poster_url: null,
    tmdb_id: 27205,
    barcode: null,
    location_id: 'loc-1',
    shelf_level: 2,
    shelf_order: null,
    boxset_id: null,
    presence_status: 'on_shelf',
    loaned_to: null,
    loaned_at: null,
    owner_member_ids: [],
    is_exact: true,
    note: null,
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function makeItemInput(overrides: Partial<DvdItemInput> = {}): DvdItemInput {
  return {
    media_type: 'movie',
    ownership_type: 'physical',
    source_note: null,
    title_fr: 'Dune',
    title_original: null,
    year: 2021,
    director: null,
    cast_members: [],
    genres: [],
    duration_min: null,
    format: '4K',
    languages: ['Français'],
    synopsis: null,
    poster_url: null,
    tmdb_id: null,
    barcode: '3333299999999',
    location_id: 'loc-salon',
    shelf_level: 3,
    shelf_order: 5,
    presence_status: 'on_shelf',
    loaned_to: null,
    loaned_at: null,
    owner_member_ids: [],
    is_exact: true,
    note: 'Steelbook collector',
    seasons: [],
    ...overrides,
  };
}

describe('TMDB server request config', () => {
  it('uses Bearer Authorization header for v4 JWT tokens', () => {
    const token = 'eyJhbGciOiJIUzI1NiJ9.payload.signature';
    const cfg = buildTmdbRequestConfig('/search/movie', { query: 'Dune', year: 2021 }, token);
    assert.equal(cfg.authMode, 'bearer');
    assert.equal(cfg.headers.Authorization, `Bearer ${token}`);
    assert.equal(cfg.url.includes('api_key='), false);
    assert.match(cfg.url, /query=Dune/);
    assert.match(cfg.url, /year=2021/);
  });

  it('uses Bearer Authorization header for long tokens (> 40 chars)', () => {
    const token = 'a'.repeat(45);
    const cfg = buildTmdbRequestConfig('/movie/27205', { language: 'fr-FR' }, token);
    assert.equal(cfg.authMode, 'bearer');
    assert.equal(cfg.headers.Authorization, `Bearer ${token}`);
    assert.equal(cfg.url.includes('api_key='), false);
  });

  it('uses api_key query param for classic v3 API keys', () => {
    const key = '1234567890abcdef1234567890abcdef';
    const cfg = buildTmdbRequestConfig('/search/tv', { query: 'Lost' }, key);
    assert.equal(cfg.authMode, 'api_key');
    assert.equal(cfg.headers.Authorization, undefined);
    assert.match(cfg.url, /api_key=1234567890abcdef1234567890abcdef/);
  });
});

describe('TMDB mapper helpers', () => {
  it('formats ISO language codes to capitalized French labels', () => {
    assert.equal(formatLanguageLabelFr('fr'), 'Français');
    assert.equal(formatLanguageLabelFr('en'), 'Anglais');
    assert.equal(formatLanguageLabelFr('ja'), 'Japonais');
    assert.equal(formatLanguageLabelFr('ko'), 'Coréen');
    assert.equal(formatLanguageLabelFr(''), '');
  });

  it('picks preferred poster path in FR -> EN -> default order', () => {
    assert.equal(
      pickPreferredPosterPath('/default.jpg', [
        { iso_639_1: 'en', file_path: '/en.jpg', vote_count: 50, vote_average: 8 },
        { iso_639_1: 'fr', file_path: '/fr-low.jpg', vote_count: 5, vote_average: 6 },
        { iso_639_1: 'fr', file_path: '/fr-best.jpg', vote_count: 20, vote_average: 7.5 },
      ]),
      '/fr-best.jpg',
    );
    assert.equal(
      pickPreferredPosterPath('/default.jpg', [
        { iso_639_1: 'de', file_path: '/de.jpg', vote_count: 10 },
        { iso_639_1: 'en', file_path: '/en-fallback.jpg', vote_count: 10 },
      ]),
      '/en-fallback.jpg',
    );
    assert.equal(pickPreferredPosterPath('/default.jpg', []), '/default.jpg');
    assert.equal(pickPreferredPosterPath(null, []), null);
    assert.equal(
      buildTmdbPosterUrl('/abc.jpg'),
      'https://image.tmdb.org/t/p/w500/abc.jpg',
    );
  });

  it('maps movie and tv search results cleanly', () => {
    const movie = mapTmdbSearchResult(
      {
        id: 27205,
        title: 'Inception',
        original_title: 'Inception',
        release_date: '2010-07-15',
        poster_path: '/poster.jpg',
        overview: 'Rêves partagés.',
      },
      'movie',
    );
    assert.equal(movie.tmdb_id, 27205);
    assert.equal(movie.media_type, 'movie');
    assert.equal(movie.year, 2010);
    assert.equal(movie.poster_url, 'https://image.tmdb.org/t/p/w500/poster.jpg');

    const tv = mapTmdbSearchResult(
      {
        id: 1396,
        name: 'Breaking Bad',
        original_name: 'Breaking Bad',
        first_air_date: '2008-01-20',
        poster_path: null,
        overview: '',
      },
      'tv',
    );
    assert.equal(tv.tmdb_id, 1396);
    assert.equal(tv.media_type, 'tv');
    assert.equal(tv.year, 2008);
    assert.equal(tv.poster_url, null);
    assert.equal(tv.overview, null);
  });

  it('maps movie details respecting billing order, limit of 15, FR->EN poster, and EN synopsis fallback', () => {
    const cast = Array.from({ length: 18 }, (_, i) => ({
      name: `Acteur ${18 - i}`,
      order: 18 - i,
    }));

    const mapped = mapTmdbDetails(
      {
        id: 438631,
        title: 'Dune',
        original_title: 'Dune',
        release_date: '2021-09-15',
        runtime: 155,
        original_language: 'en',
        overview: '   ',
        poster_path: '/default.jpg',
        genres: [{ name: 'Science-fiction' }, { name: 'Aventure' }],
        credits: {
          crew: [
            { job: 'Producer', name: 'Mary Parent' },
            { job: 'Director', name: 'Denis Villeneuve' },
          ],
          cast,
        },
        images: {
          posters: [
            { iso_639_1: 'en', file_path: '/en.jpg', vote_count: 100 },
            { iso_639_1: 'fr', file_path: '/fr.jpg', vote_count: 10 },
          ],
        },
      },
      'movie',
      { overview: 'A mythic and emotionally charged hero journey.' },
    );

    assert.equal(mapped.tmdb_id, 438631);
    assert.equal(mapped.media_type, 'movie');
    assert.equal(mapped.director, 'Denis Villeneuve');
    assert.equal(mapped.cast_members.length, 15);
    assert.equal(mapped.cast_members[0], 'Acteur 1');
    assert.equal(mapped.cast_members[14], 'Acteur 15');
    assert.deepEqual(mapped.genres, ['Science-fiction', 'Aventure']);
    assert.equal(mapped.duration_min, 155);
    assert.deepEqual(mapped.languages, ['Anglais']);
    assert.equal(mapped.synopsis, 'A mythic and emotionally charged hero journey.');
    assert.equal(mapped.poster_url, 'https://image.tmdb.org/t/p/w500/fr.jpg');
    assert.deepEqual(mapped.seasons, []);
  });

  it('maps tv details with creators, episode runtime, seasons > 0, and EN season poster fallback', () => {
    const mapped = mapTmdbDetails(
      {
        id: 1396,
        name: 'Breaking Bad',
        original_name: 'Breaking Bad',
        first_air_date: '2008-01-20',
        episode_run_time: [47],
        original_language: 'en',
        overview: 'Un professeur de chimie...',
        poster_path: '/bb-fr.jpg',
        created_by: [{ name: 'Vince Gilligan' }],
        genres: [{ name: 'Drame' }],
        credits: { cast: [{ name: 'Bryan Cranston', order: 0 }] },
        seasons: [
          { season_number: 0, episode_count: 5, air_date: '2009-02-17', poster_path: '/sp.jpg' },
          { season_number: 1, episode_count: 7, air_date: '2008-01-20', poster_path: '/s1-fr.jpg' },
          { season_number: 2, episode_count: 13, air_date: '2009-03-08', poster_path: null },
        ],
      },
      'tv',
      {
        seasons: [
          { season_number: 2, poster_path: '/s2-en.jpg' },
        ],
      },
    );

    assert.equal(mapped.media_type, 'series');
    assert.equal(mapped.director, 'Vince Gilligan');
    assert.equal(mapped.duration_min, 47);
    assert.equal(mapped.seasons.length, 2);
    assert.equal(mapped.seasons[0].season_number, 1);
    assert.equal(mapped.seasons[0].poster_url, 'https://image.tmdb.org/t/p/w500/s1-fr.jpg');
    assert.equal(mapped.seasons[1].season_number, 2);
    assert.equal(mapped.seasons[1].poster_url, 'https://image.tmdb.org/t/p/w500/s2-en.jpg');
  });

  it('evaluates TMDB match confidence accurately', () => {
    assert.equal(
      evaluateTmdbConfidence(
        { title_fr: 'Le Fabuleux Destin d’Amélie Poulain', year: 2001 },
        { title_fr: 'Le fabuleux destin d amelie poulain', title_original: null, year: 2001 },
      ),
      'matched',
    );
    assert.equal(
      evaluateTmdbConfidence(
        { title_fr: 'Film inconnu', title_original: 'Dune', year: 2021 },
        { title_fr: 'Dune', title_original: 'Dune', year: 2022 },
      ),
      'matched',
    );
    assert.equal(
      evaluateTmdbConfidence(
        { title_fr: 'Dune', year: 2021 },
        { title_fr: 'Dune', title_original: 'Dune', year: 1984 },
      ),
      'ambiguous',
    );
    assert.equal(
      evaluateTmdbConfidence(
        { title_fr: 'Avatar', year: 2009 },
        { title_fr: 'Avatar : La Voie de l’eau', title_original: 'Avatar 2', year: 2009 },
      ),
      'ambiguous',
    );
  });
});

describe('TMDB duplicate detection & merge rules', () => {
  it('matches duplicates by tmdb_id first and avoids false positives on distinct remakes', () => {
    const existing = [
      makeExistingItem({ id: 'old-dune', title_fr: 'Dune', year: 1984, tmdb_id: 841 }),
      makeExistingItem({ id: 'legacy-no-id', title_fr: 'Interstellar', year: 2014, tmdb_id: null }),
    ];

    // Exact tmdb_id match even if title differs
    const byId = findProbableDuplicate(
      { title_fr: 'Dune (1984)', year: 1984, tmdb_id: 841 },
      existing,
    );
    assert.equal(byId?.id, 'old-dune');

    // Different tmdb_id with same title -> NOT a duplicate
    const remake = findProbableDuplicate(
      { title_fr: 'Dune', year: 1984, tmdb_id: 438631 },
      existing,
    );
    assert.equal(remake, null);

    // Fallback to title_fr + year when existing item has no tmdb_id
    const legacyDup = findProbableDuplicate(
      { title_fr: 'Interstellar', year: 2014, tmdb_id: 157336 },
      existing,
    );
    assert.equal(legacyDup?.id, 'legacy-no-id');
  });

  it('merges TMDB metadata while strictly preserving physical fields and respecting hasCustomMetadata', () => {
    const current = makeItemInput();
    const tmdb = {
      tmdb_id: 438631,
      media_type: 'movie' as const,
      title_fr: 'Dune',
      title_original: 'Dune',
      year: 2021,
      director: 'Denis Villeneuve',
      cast_members: ['Timothée Chalamet', 'Rebecca Ferguson'],
      genres: ['Science-fiction'],
      duration_min: 155,
      languages: ['Anglais'],
      synopsis: 'Paul Atreides rejoint Arrakis.',
      poster_url: 'https://image.tmdb.org/t/p/w500/dune.jpg',
      seasons: [],
    };

    const merged = mergeTmdbIntoItemInput(current, tmdb);
    assert.equal(merged.tmdb_id, 438631);
    assert.equal(merged.director, 'Denis Villeneuve');
    assert.equal(merged.poster_url, 'https://image.tmdb.org/t/p/w500/dune.jpg');
    assert.equal(merged.format, '4K');
    assert.equal(merged.barcode, '3333299999999');
    assert.equal(merged.location_id, 'loc-salon');
    assert.equal(merged.shelf_level, 3);
    assert.equal(merged.note, 'Steelbook collector');

    const untouched = mergeTmdbIntoItemInput(current, tmdb, {
      hasCustomMetadata: true,
    });
    assert.deepEqual(untouched, current);
  });
});

describe('Gemini JSON parser backwards compatibility', () => {
  it('parses both the new lightened format (with note) and legacy full format', () => {
    const light = parseDvdGeminiJson(
      JSON.stringify({
        items: [
          {
            media_type: 'movie',
            title_fr: 'Matrix',
            title_original: 'The Matrix',
            year: 1999,
            format: 'Blu-ray',
            note: 'Édition collector',
          },
        ],
      }),
    );
    assert.equal(light.ok, true);
    if (light.ok) {
      assert.equal(light.items[0].title_fr, 'Matrix');
      assert.equal(light.items[0].format, 'Blu-ray');
      assert.equal(light.items[0].note, 'Édition collector');
      assert.deepEqual(light.items[0].cast_members, []);
      assert.equal(light.items[0].director, null);
    }

    const legacy = parseDvdGeminiJson(
      JSON.stringify({
        items: [
          {
            media_type: 'series',
            title_fr: 'Dark',
            title_original: 'Dark',
            year: 2017,
            director: 'Baran bo Odar',
            cast_members: ['Louis Hofmann', 'Lisa Vicari'],
            genres: ['Thriller', 'Science-fiction'],
            duration_min: 55,
            format: 'Coffret',
            languages: ['Allemand', 'Français'],
            synopsis: 'Des disparitions à Winden.',
            seasons: [{ season_number: 1, episode_count: 10, year: 2017 }],
            is_exact: true,
          },
        ],
      }),
    );
    assert.equal(legacy.ok, true);
    if (legacy.ok) {
      assert.equal(legacy.items[0].director, 'Baran bo Odar');
      assert.deepEqual(legacy.items[0].cast_members, ['Louis Hofmann', 'Lisa Vicari']);
      assert.equal(legacy.items[0].seasons.length, 1);
      assert.equal(legacy.items[0].is_exact, true);
    }
  });
});

describe('Wishlist TMDB merge & duplicate detection', () => {
  it('merges TMDB metadata while preserving priority, format_wanted, note, and respecting hasCustomMetadata', () => {
    const base: WishlistDraftData = {
      title_fr: 'Dune 2',
      title_original: null,
      media_type: 'movie',
      year: 2024,
      director: null,
      cast_members: [],
      genres: [],
      duration_min: null,
      languages: ['Français'],
      poster_url: null,
      synopsis: null,
      tmdb_id: null,
      format_wanted: '4K',
      priority: 'high',
      note: 'Édition steelbook',
    };

    const tmdb = {
      tmdb_id: 693134,
      media_type: 'movie' as const,
      title_fr: 'Dune : Deuxième Partie',
      title_original: 'Dune: Part Two',
      year: 2024,
      director: 'Denis Villeneuve',
      cast_members: ['Timothée Chalamet', 'Zendaya'],
      genres: ['Science-fiction', 'Aventure'],
      duration_min: 166,
      languages: ['Anglais'],
      synopsis: 'Paul Atreides s’unit aux Fremen.',
      poster_url: 'https://image.tmdb.org/t/p/w500/dune2-fr.jpg',
      seasons: [],
    };

    const merged = mergeTmdbIntoWishlistDraft(base, tmdb);
    assert.equal(merged.title_fr, 'Dune : Deuxième Partie');
    assert.equal(merged.title_original, 'Dune: Part Two');
    assert.equal(merged.tmdb_id, 693134);
    assert.equal(merged.director, 'Denis Villeneuve');
    assert.deepEqual(merged.cast_members, ['Timothée Chalamet', 'Zendaya']);
    assert.deepEqual(merged.genres, ['Science-fiction', 'Aventure']);
    assert.equal(merged.duration_min, 166);
    assert.deepEqual(merged.languages, ['Anglais']);
    assert.equal(merged.poster_url, 'https://image.tmdb.org/t/p/w500/dune2-fr.jpg');
    assert.equal(merged.synopsis, 'Paul Atreides s’unit aux Fremen.');
    // Strictly preserved Wishlist fields
    assert.equal(merged.format_wanted, '4K');
    assert.equal(merged.priority, 'high');
    assert.equal(merged.note, 'Édition steelbook');

    // hasCustomMetadata blocks overwrite
    const unchanged = mergeTmdbIntoWishlistDraft(base, tmdb, {
      hasCustomMetadata: true,
    });
    assert.equal(unchanged, base);
  });

  it('detects duplicates in collection (tmdb_id priority) and wishlist, and auto-unchecks them in batch drafts', () => {
    const existing = [
      makeExistingItem({ id: 'c1', title_fr: 'Inception', year: 2010, tmdb_id: 27205 }),
    ];
    const wishlist: DvdWishlistItem[] = [
      {
        id: 'w1',
        title_fr: 'Blade Runner',
        title_original: 'Blade Runner',
        media_type: 'movie',
        year: 1982,
        director: 'Ridley Scott',
        cast_members: [],
        genres: [],
        duration_min: 117,
        languages: ['Anglais'],
        poster_url: null,
        synopsis: null,
        format_wanted: 'Blu-ray',
        priority: 'normal',
        added_by_member_id: null,
        is_purchased: false,
        purchased_by_member_id: null,
        purchased_at: null,
        note: null,
        created_at: '2026-12-20T00:00:00.000Z',
      },
    ];

    assert.equal(
      findWishlistOrCollectionDuplicate(
        { title_fr: 'Origine', year: 2010, tmdb_id: 27205 },
        existing,
        wishlist,
      ).source,
      'collection',
    );
    assert.equal(
      findWishlistOrCollectionDuplicate(
        { title_fr: 'blade runner', year: 1982, tmdb_id: null },
        existing,
        wishlist,
      ).source,
      'wishlist',
    );
    assert.equal(
      findWishlistOrCollectionDuplicate(
        { title_fr: 'Interstellar', year: 2014, tmdb_id: 157336 },
        existing,
        wishlist,
      ).source,
      null,
    );

    const parsed = parseDvdGeminiJson(
      JSON.stringify({
        items: [
          { title_fr: 'Inception', year: 2010, media_type: 'movie', format: 'DVD' },
          { title_fr: 'Blade Runner', year: 1982, media_type: 'movie', format: '4K' },
          { title_fr: 'Interstellar', year: 2014, media_type: 'movie', format: 'Blu-ray' },
        ],
      }),
    );
    assert.equal(parsed.ok, true);
    if (!parsed.ok) return;

    const drafts = createWishlistBatchDraftsFromGemini(
      parsed.items,
      existing,
      wishlist,
      { format_wanted: '4K', priority: 'high' },
    );
    assert.equal(drafts.length, 3);
    assert.equal(drafts[0].duplicateSource, 'collection');
    assert.equal(drafts[0].selected, false);
    assert.equal(drafts[1].duplicateSource, 'wishlist');
    assert.equal(drafts[1].selected, false);
    assert.equal(drafts[2].duplicateSource, null);
    assert.equal(drafts[2].selected, true);
    assert.equal(drafts[2].data.format_wanted, '4K');
    assert.equal(drafts[2].data.priority, 'high');
  });
});

describe('TMDB images picker helpers', () => {
  it('extracts TMDB file paths and compares poster URLs across sizes', () => {
    assert.equal(
      extractTmdbFilePath('https://image.tmdb.org/t/p/w500/abc123.jpg'),
      '/abc123.jpg',
    );
    assert.equal(
      extractTmdbFilePath('https://image.tmdb.org/t/p/w185/abc123.jpg'),
      '/abc123.jpg',
    );
    assert.equal(
      extractTmdbFilePath('https://example.com/poster.jpg'),
      null,
    );
    assert.equal(
      isSamePosterUrl(
        'https://image.tmdb.org/t/p/w500/abc123.jpg',
        'https://image.tmdb.org/t/p/w185/abc123.jpg',
      ),
      true,
    );
    assert.equal(
      isSamePosterUrl(
        'https://image.tmdb.org/t/p/w500/abc123.jpg',
        'https://image.tmdb.org/t/p/w500/xyz789.jpg',
      ),
      false,
    );
    assert.equal(
      isSamePosterUrl(
        'https://example.com/a.jpg',
        'https://example.com/a.jpg',
      ),
      true,
    );
    assert.equal(isSamePosterUrl(null, 'https://example.com/a.jpg'), false);
  });

  it('normalizes, deduplicates, sorts posters and orders languages (fr -> en -> null -> alpha FR)', () => {
    const result = mapTmdbImagesResponse({
      posters: [
        {
          file_path: '/de1.jpg',
          iso_639_1: 'de',
          vote_average: 5.0,
          vote_count: 10,
          width: 1000,
          height: 1500,
        },
        {
          file_path: '/fr-best.jpg',
          iso_639_1: 'FR',
          vote_average: 9.0,
          vote_count: 5,
          width: 2000,
          height: 3000,
        },
        // Duplicate path ignored
        {
          file_path: '/fr-best.jpg',
          iso_639_1: 'fr',
          vote_average: 1.0,
          vote_count: 1,
        },
        {
          file_path: '/fr-tie.jpg',
          iso_639_1: 'fr',
          vote_average: 9.0,
          vote_count: 20,
          width: 1000,
          height: 1500,
        },
        {
          file_path: 'en1.jpg',
          iso_639_1: 'en',
          vote_average: 7.5,
          vote_count: 50,
          width: 1000,
          height: 1500,
        },
        {
          file_path: '/notext.jpg',
          iso_639_1: null,
          vote_average: 6.0,
          vote_count: 3,
          width: 1000,
          height: 1500,
        },
        {
          file_path: '/ja1.jpg',
          iso_639_1: 'ja',
          vote_average: 8.0,
          vote_count: 12,
          width: 1000,
          height: 1500,
        },
      ],
    });

    assert.equal(result.posters.length, 6);
    assert.equal(result.posters[0].file_path, '/fr-tie.jpg');
    assert.equal(result.posters[1].file_path, '/fr-best.jpg');
    assert.equal(result.posters[2].file_path, '/ja1.jpg');
    assert.equal(
      result.posters[0].thumb_url,
      'https://image.tmdb.org/t/p/w185/fr-tie.jpg',
    );
    assert.equal(
      result.posters[0].preview_url,
      'https://image.tmdb.org/t/p/w500/fr-tie.jpg',
    );
    assert.equal(result.posters[3].file_path, '/en1.jpg');

    assert.deepEqual(result.languages, [
      { code: 'fr', label: 'Français (2)', count: 2 },
      { code: 'en', label: 'Anglais (1)', count: 1 },
      { code: 'null', label: 'Sans texte (1)', count: 1 },
      { code: 'de', label: 'Allemand (1)', count: 1 },
      { code: 'ja', label: 'Japonais (1)', count: 1 },
    ]);
  });

  it('selects initial poster language with FR -> EN (with notice flag) -> null -> first available', () => {
    assert.deepEqual(
      selectInitialPosterLanguage([
        { code: 'fr', label: 'Français (2)', count: 2 },
        { code: 'en', label: 'Anglais (4)', count: 4 },
      ]),
      { code: 'fr', fallbackToEnglish: false },
    );

    assert.deepEqual(
      selectInitialPosterLanguage([
        { code: 'en', label: 'Anglais (4)', count: 4 },
        { code: 'null', label: 'Sans texte (1)', count: 1 },
      ]),
      { code: 'en', fallbackToEnglish: true },
    );

    assert.deepEqual(
      selectInitialPosterLanguage([
        { code: 'null', label: 'Sans texte (3)', count: 3 },
        { code: 'ja', label: 'Japonais (1)', count: 1 },
      ]),
      { code: 'null', fallbackToEnglish: false },
    );

    assert.deepEqual(
      selectInitialPosterLanguage([
        { code: 'ja', label: 'Japonais (2)', count: 2 },
      ]),
      { code: 'ja', fallbackToEnglish: false },
    );

    assert.deepEqual(selectInitialPosterLanguage([]), {
      code: 'all',
      fallbackToEnglish: false,
    });
  });
});
