import {
  evaluateTmdbConfidence,
  type TmdbMappedItem,
  type TmdbMatchStatus,
  type TmdbMediaType,
  type TmdbSearchCandidate,
} from '@/lib/tmdb/mapper';
import {
  areOwnerListsEqual,
  findProbableDuplicate,
  normalizeSearchText,
} from './domain';
import type { ParsedGeminiDvdItem } from './geminiPrompt';
import type {
  DvdItem,
  DvdItemInput,
  DvdMediaType,
  DvdOwnershipType,
  DvdSeasonInput,
  DvdWishlistFormat,
  DvdWishlistItem,
  DvdWishlistPriority,
} from './types';

export interface DvdBatchCommonSettings {
  ownership_type: DvdOwnershipType;
  source_note: string;
  location_id: string;
  shelf_level: number | null;
  owner_member_ids?: string[];
}

export interface DvdBatchItemDraft {
  key: string;
  selected: boolean;
  input: DvdItemInput;
  hasCustomLocation: boolean;
  duplicateTitle: string | null;
  tmdbStatus?: TmdbMatchStatus;
  tmdbCandidates?: TmdbSearchCandidate[];
  hasCustomMetadata?: boolean;
}

function formatDuplicateLabel(dup: DvdItem | null): string | null {
  if (!dup) return null;
  return `${dup.title_fr}${dup.year ? ` (${dup.year})` : ''}`;
}

export function parsedGeminiToDvdItemInput(
  parsed: ParsedGeminiDvdItem,
  defaults: DvdBatchCommonSettings,
): DvdItemInput {
  const isPhysical = defaults.ownership_type === 'physical';
  return {
    media_type: parsed.media_type,
    ownership_type: defaults.ownership_type,
    source_note: isPhysical ? null : defaults.source_note.trim() || null,
    title_fr: parsed.title_fr,
    title_original: parsed.title_original,
    year: parsed.year,
    director: parsed.director,
    cast_members: [...parsed.cast_members],
    genres: [...parsed.genres],
    duration_min: parsed.duration_min,
    format:
      !isPhysical && parsed.format === 'DVD' ? 'Numérique' : parsed.format,
    languages: [...parsed.languages],
    synopsis: parsed.synopsis,
    poster_url: null,
    tmdb_id: null,
    barcode: null,
    location_id: isPhysical ? defaults.location_id || null : null,
    shelf_level:
      isPhysical && defaults.location_id && defaults.shelf_level && defaults.shelf_level >= 1
        ? defaults.shelf_level
        : null,
    shelf_order: null,
    presence_status: 'on_shelf',
    loaned_to: null,
    loaned_at: null,
    owner_member_ids: [...(defaults.owner_member_ids ?? [])],
    is_exact: true,
    note: parsed.note ?? null,
    seasons:
      parsed.media_type === 'series'
        ? parsed.seasons.map((s) => ({ ...s, owner_member_ids: [] }))
        : [],
  };
}

export function createBatchDraftsFromGemini(
  parsedItems: ParsedGeminiDvdItem[],
  existingItems: DvdItem[],
  defaults: DvdBatchCommonSettings,
): DvdBatchItemDraft[] {
  return parsedItems.map((parsed, idx) => {
    const input = parsedGeminiToDvdItemInput(parsed, defaults);
    const dup = findProbableDuplicate(
      { title_fr: input.title_fr, year: input.year, tmdb_id: input.tmdb_id },
      existingItems,
    );
    return {
      key: `${idx}-${parsed.title_fr}-${parsed.year ?? 'na'}`,
      selected: !dup,
      input,
      hasCustomLocation: false,
      duplicateTitle: formatDuplicateLabel(dup),
      tmdbStatus: 'idle',
      tmdbCandidates: [],
      hasCustomMetadata: false,
    };
  });
}

export function applyBatchCommonSettings(
  drafts: DvdBatchItemDraft[],
  nextSettings: DvdBatchCommonSettings,
): DvdBatchItemDraft[] {
  const isPhysical = nextSettings.ownership_type === 'physical';
  return drafts.map((draft) => {
    if (draft.hasCustomLocation) {
      return draft;
    }
    const nextInput: DvdItemInput = {
      ...draft.input,
      ownership_type: nextSettings.ownership_type,
      source_note: isPhysical ? null : nextSettings.source_note.trim() || null,
      location_id: isPhysical ? nextSettings.location_id || null : null,
      shelf_level:
        isPhysical &&
        nextSettings.location_id &&
        nextSettings.shelf_level &&
        nextSettings.shelf_level >= 1
          ? nextSettings.shelf_level
          : null,
      presence_status: isPhysical ? draft.input.presence_status : 'on_shelf',
      owner_member_ids: [...(nextSettings.owner_member_ids ?? [])],
      format:
        !isPhysical && draft.input.format === 'DVD'
          ? 'Numérique'
          : draft.input.format,
    };
    return { ...draft, input: nextInput };
  });
}

function differsFromCommonSettings(
  input: DvdItemInput,
  common: DvdBatchCommonSettings,
): boolean {
  if (!areOwnerListsEqual(input.owner_member_ids, common.owner_member_ids)) {
    return true;
  }
  if (input.ownership_type !== common.ownership_type) return true;
  if (common.ownership_type === 'streaming_only') {
    return (input.source_note ?? '').trim() !== common.source_note.trim();
  }
  const commonLoc = common.location_id || null;
  const inputLoc = input.location_id || null;
  if (inputLoc !== commonLoc) return true;
  const commonLevel = commonLoc ? common.shelf_level : null;
  const inputLevel = inputLoc ? input.shelf_level : null;
  return inputLevel !== commonLevel;
}

export function updateBatchDraftItem(
  drafts: DvdBatchItemDraft[],
  key: string,
  nextInput: DvdItemInput,
  currentCommonSettings: DvdBatchCommonSettings,
  existingItems: DvdItem[],
  options?: { markCustomMetadata?: boolean },
): DvdBatchItemDraft[] {
  return drafts.map((draft) => {
    if (draft.key !== key) return draft;
    const dup = findProbableDuplicate(
      {
        title_fr: nextInput.title_fr,
        year: nextInput.year,
        tmdb_id: nextInput.tmdb_id,
      },
      existingItems,
    );
    const hasCustomLocation =
      draft.hasCustomLocation ||
      differsFromCommonSettings(nextInput, currentCommonSettings);
    const hasCustomMetadata = Boolean(
      draft.hasCustomMetadata || options?.markCustomMetadata,
    );
    return {
      ...draft,
      input: nextInput,
      hasCustomLocation,
      hasCustomMetadata,
      duplicateTitle: formatDuplicateLabel(dup),
    };
  });
}

function mergeSeasonsPreservingPhysical(
  currentSeasons: DvdSeasonInput[],
  tmdbSeasons: TmdbMappedItem['seasons'],
): DvdSeasonInput[] {
  if (tmdbSeasons.length === 0) return currentSeasons;
  const byNumber = new Map(currentSeasons.map((s) => [s.season_number, s]));
  return tmdbSeasons.map((ts) => {
    const existing = byNumber.get(ts.season_number);
    return {
      id: existing?.id,
      season_number: ts.season_number,
      episode_count: ts.episode_count,
      year: ts.year ?? existing?.year ?? null,
      poster_url: ts.poster_url ?? existing?.poster_url ?? null,
      ownership_type: existing?.ownership_type ?? null,
      location_id: existing?.location_id ?? null,
      shelf_level: existing?.shelf_level ?? null,
      presence_status: existing?.presence_status ?? null,
      loaned_to: existing?.loaned_to ?? null,
      loaned_at: existing?.loaned_at ?? null,
      owner_member_ids: existing?.owner_member_ids
        ? [...existing.owner_member_ids]
        : [],
    };
  });
}

/**
 * Merges TMDB metadata into a DvdItemInput.
 * TMDB wins on metadata unless `hasCustomMetadata` is true.
 * Physical fields (format, ownership_type, source_note, location_id, shelf_level,
 * shelf_order, presence_status, loaned_to, loaned_at, note, barcode)
 * are always preserved; is_exact is forced to true.
 */
export function mergeTmdbIntoItemInput(
  current: DvdItemInput,
  tmdb: TmdbMappedItem,
  options?: { hasCustomMetadata?: boolean },
): DvdItemInput {
  if (options?.hasCustomMetadata) {
    return current;
  }

  return {
    ...current,
    media_type: tmdb.media_type,
    tmdb_id: tmdb.tmdb_id,
    title_fr: tmdb.title_fr || current.title_fr,
    title_original: tmdb.title_original ?? current.title_original,
    year: tmdb.year ?? current.year,
    director: tmdb.director ?? current.director,
    cast_members:
      tmdb.cast_members.length > 0
        ? [...tmdb.cast_members]
        : [...current.cast_members],
    genres: tmdb.genres.length > 0 ? [...tmdb.genres] : [...current.genres],
    duration_min: tmdb.duration_min ?? current.duration_min,
    languages:
      tmdb.languages.length > 0 ? [...tmdb.languages] : [...current.languages],
    synopsis: tmdb.synopsis ?? current.synopsis,
    poster_url: tmdb.poster_url ?? current.poster_url,
    seasons:
      tmdb.media_type === 'series'
        ? mergeSeasonsPreservingPhysical(current.seasons, tmdb.seasons)
        : [],
    // Physical & user fields strictly preserved
    format: current.format,
    ownership_type: current.ownership_type,
    source_note: current.source_note,
    location_id: current.location_id,
    shelf_level: current.shelf_level,
    shelf_order: current.shelf_order,
    presence_status: current.presence_status,
    loaned_to: current.loaned_to,
    loaned_at: current.loaned_at,
    owner_member_ids: current.owner_member_ids
      ? [...current.owner_member_ids]
      : [],
    is_exact: true,
    note: current.note,
    barcode: current.barcode,
  };
}

export async function searchTmdbApi(
  query: string,
  mediaType: TmdbMediaType,
  year?: number | null,
  signal?: AbortSignal,
): Promise<TmdbSearchCandidate[]> {
  const params = new URLSearchParams({
    q: query.trim(),
    type: mediaType,
  });
  if (typeof year === 'number' && Number.isFinite(year) && year > 0) {
    params.set('year', String(Math.round(year)));
  }

  const res = await fetch(`/api/tmdb/search?${params.toString()}`, { signal });
  const data = (await res.json().catch(() => ({}))) as {
    results?: TmdbSearchCandidate[];
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || `Erreur TMDB (HTTP ${res.status}).`);
  }
  return Array.isArray(data.results) ? data.results : [];
}

export async function fetchTmdbDetailsApi(
  tmdbId: number,
  mediaType: TmdbMediaType,
  signal?: AbortSignal,
): Promise<TmdbMappedItem> {
  const params = new URLSearchParams({
    id: String(Math.round(tmdbId)),
    type: mediaType,
  });

  const res = await fetch(`/api/tmdb/details?${params.toString()}`, { signal });
  const data = (await res.json().catch(() => ({}))) as {
    item?: TmdbMappedItem;
    error?: string;
  };
  if (!res.ok || !data.item) {
    throw new Error(data.error || `Erreur TMDB (HTTP ${res.status}).`);
  }
  return data.item;
}

export interface EnrichSingleResult {
  item: DvdItemInput;
  status: TmdbMatchStatus;
  candidates: TmdbSearchCandidate[];
  errorMessage?: string;
}

export interface SearchAndEnrichMetadataResult {
  mapped: TmdbMappedItem | null;
  status: TmdbMatchStatus;
  candidates: TmdbSearchCandidate[];
  errorMessage?: string;
}

export async function searchAndEnrichTmdbMetadata(
  queryInput: {
    title_fr: string;
    title_original?: string | null;
    year?: number | null;
    media_type: DvdMediaType;
  },
  signal?: AbortSignal,
): Promise<SearchAndEnrichMetadataResult> {
  const query =
    queryInput.title_fr.trim() || (queryInput.title_original ?? '').trim();
  if (!query) {
    return { mapped: null, status: 'not_found', candidates: [] };
  }

  const tmdbType: TmdbMediaType =
    queryInput.media_type === 'series' ? 'tv' : 'movie';

  try {
    let candidates: TmdbSearchCandidate[] = [];
    if (queryInput.year) {
      candidates = await searchTmdbApi(query, tmdbType, queryInput.year, signal);
    }
    if (candidates.length === 0) {
      candidates = await searchTmdbApi(query, tmdbType, null, signal);
    }
    if (candidates.length === 0 && queryInput.title_original?.trim()) {
      const orig = queryInput.title_original.trim();
      if (orig.toLowerCase() !== query.toLowerCase()) {
        candidates = await searchTmdbApi(orig, tmdbType, null, signal);
      }
    }

    if (candidates.length === 0) {
      return { mapped: null, status: 'not_found', candidates: [] };
    }

    const best = candidates[0];
    const confidence = evaluateTmdbConfidence(
      {
        title_fr: queryInput.title_fr,
        title_original: queryInput.title_original,
        year: queryInput.year,
      },
      best,
    );

    const mapped = await fetchTmdbDetailsApi(best.tmdb_id, tmdbType, signal);
    return {
      mapped,
      status: confidence,
      candidates,
    };
  } catch (err) {
    if (signal?.aborted || (err instanceof Error && err.name === 'AbortError')) {
      throw err;
    }
    return {
      mapped: null,
      status: 'error',
      candidates: [],
      errorMessage:
        err instanceof Error ? err.message : 'Erreur lors de l’appel TMDB.',
    };
  }
}

export async function enrichSingleItemWithTmdb(
  input: DvdItemInput,
  signal?: AbortSignal,
): Promise<EnrichSingleResult> {
  const result = await searchAndEnrichTmdbMetadata(
    {
      title_fr: input.title_fr,
      title_original: input.title_original,
      year: input.year,
      media_type: input.media_type,
    },
    signal,
  );
  if (!result.mapped) {
    return {
      item: input,
      status: result.status,
      candidates: result.candidates,
      errorMessage: result.errorMessage,
    };
  }
  return {
    item: mergeTmdbIntoItemInput(input, result.mapped),
    status: result.status,
    candidates: result.candidates,
  };
}

export interface EnrichBatchOptions {
  concurrency?: number;
  signal?: AbortSignal;
  onProgress?: (completed: number, total: number) => void;
  onDraftUpdated?: (
    key: string,
    updater: (current: DvdBatchItemDraft) => DvdBatchItemDraft,
  ) => void;
}

export async function enrichBatchDraftsWithTmdb(
  drafts: DvdBatchItemDraft[],
  existingItems: DvdItem[],
  options: EnrichBatchOptions = {},
): Promise<void> {
  const total = drafts.length;
  if (total === 0) {
    options.onProgress?.(0, 0);
    return;
  }

  const concurrency = Math.max(1, Math.min(4, options.concurrency ?? 3));
  let cursor = 0;
  let completed = 0;

  async function worker() {
    while (true) {
      if (options.signal?.aborted) return;
      const index = cursor;
      cursor += 1;
      if (index >= total) return;

      const draft = drafts[index];
      options.onDraftUpdated?.(draft.key, (current) => ({
        ...current,
        tmdbStatus: 'loading',
      }));

      try {
        const result = await enrichSingleItemWithTmdb(
          draft.input,
          options.signal,
        );
        if (options.signal?.aborted) return;

        options.onDraftUpdated?.(draft.key, (current) => {
          const nextInput = current.hasCustomMetadata
            ? current.input
            : {
                ...result.item,
                // Preserve any physical/location edits made while enrichment was running
                ownership_type: current.input.ownership_type,
                source_note: current.input.source_note,
                location_id: current.input.location_id,
                shelf_level: current.input.shelf_level,
                shelf_order: current.input.shelf_order,
                format: current.input.format,
                note: current.input.note,
                barcode: current.input.barcode,
                presence_status: current.input.presence_status,
                loaned_to: current.input.loaned_to,
                loaned_at: current.input.loaned_at,
                is_exact: true,
              };
          const dup = findProbableDuplicate(
            {
              title_fr: nextInput.title_fr,
              year: nextInput.year,
              tmdb_id: nextInput.tmdb_id,
            },
            existingItems,
          );
          const duplicateTitle = formatDuplicateLabel(dup);
          return {
            ...current,
            input: nextInput,
            tmdbStatus: result.status,
            tmdbCandidates: result.candidates,
            duplicateTitle,
            selected: duplicateTitle ? false : current.selected,
          };
        });
      } catch (err) {
        if (
          options.signal?.aborted ||
          (err instanceof Error && err.name === 'AbortError')
        ) {
          return;
        }
        options.onDraftUpdated?.(draft.key, (current) => ({
          ...current,
          tmdbStatus: 'error',
        }));
      }

      completed += 1;
      options.onProgress?.(completed, total);
    }
  }

  const workerCount = Math.min(concurrency, total);
  await Promise.all(Array.from({ length: workerCount }, () => worker()));
}

export async function applyTmdbCandidateToDraft(
  draft: DvdBatchItemDraft,
  candidate: TmdbSearchCandidate,
  existingItems: DvdItem[],
  signal?: AbortSignal,
): Promise<DvdBatchItemDraft> {
  const mapped = await fetchTmdbDetailsApi(
    candidate.tmdb_id,
    candidate.media_type,
    signal,
  );
  const nextInput = mergeTmdbIntoItemInput(draft.input, mapped, {
    hasCustomMetadata: false,
  });
  const dup = findProbableDuplicate(
    {
      title_fr: nextInput.title_fr,
      year: nextInput.year,
      tmdb_id: nextInput.tmdb_id,
    },
    existingItems,
  );
  const duplicateTitle = formatDuplicateLabel(dup);
  return {
    ...draft,
    input: nextInput,
    tmdbStatus: 'matched',
    hasCustomMetadata: false,
    duplicateTitle,
    selected: duplicateTitle ? false : draft.selected,
  };
}

// =============================================================================
// Wishlist TMDB & Gemini JSON Batch Helpers
// =============================================================================

export interface WishlistDraftData {
  title_fr: string;
  title_original: string | null;
  media_type: DvdMediaType;
  year: number | null;
  director: string | null;
  cast_members: string[];
  genres: string[];
  duration_min: number | null;
  languages: string[];
  poster_url: string | null;
  synopsis: string | null;
  tmdb_id: number | null;
  format_wanted: DvdWishlistFormat;
  priority: DvdWishlistPriority;
  note: string | null;
}

export interface DvdWishlistBatchDraft {
  key: string;
  selected: boolean;
  data: WishlistDraftData;
  duplicateSource: 'collection' | 'wishlist' | null;
  duplicateTitle: string | null;
  tmdbStatus: TmdbMatchStatus;
  tmdbCandidates: TmdbSearchCandidate[];
  hasCustomMetadata: boolean;
}

export function mapGeminiFormatToWishlistFormat(
  fmt: string,
): DvdWishlistFormat {
  if (fmt === 'DVD' || fmt === 'Blu-ray' || fmt === '4K') return fmt;
  return 'Peu importe';
}

export function parsedGeminiToWishlistDraftData(
  parsed: ParsedGeminiDvdItem,
  defaults?: {
    format_wanted?: DvdWishlistFormat;
    priority?: DvdWishlistPriority;
  },
): WishlistDraftData {
  return {
    title_fr: parsed.title_fr,
    title_original: parsed.title_original,
    media_type: parsed.media_type,
    year: parsed.year,
    director: parsed.director,
    cast_members: [...parsed.cast_members],
    genres: [...parsed.genres],
    duration_min: parsed.duration_min,
    languages: parsed.languages.length > 0 ? [...parsed.languages] : ['Français'],
    poster_url: null,
    synopsis: parsed.synopsis,
    tmdb_id: null,
    format_wanted:
      defaults?.format_wanted ?? mapGeminiFormatToWishlistFormat(parsed.format),
    priority: defaults?.priority ?? 'normal',
    note: parsed.note ?? null,
  };
}

/**
 * Merges TMDB metadata into a WishlistDraftData.
 * Strictly preserves Wishlist-specific fields: priority, format_wanted, note.
 */
export function mergeTmdbIntoWishlistDraft(
  current: WishlistDraftData,
  tmdb: TmdbMappedItem,
  options?: { hasCustomMetadata?: boolean },
): WishlistDraftData {
  if (options?.hasCustomMetadata) {
    return current;
  }

  return {
    ...current,
    media_type: tmdb.media_type,
    tmdb_id: tmdb.tmdb_id,
    title_fr: tmdb.title_fr || current.title_fr,
    title_original: tmdb.title_original ?? current.title_original,
    year: tmdb.year ?? current.year,
    director: tmdb.director ?? current.director,
    cast_members:
      tmdb.cast_members.length > 0
        ? [...tmdb.cast_members]
        : [...current.cast_members],
    genres: tmdb.genres.length > 0 ? [...tmdb.genres] : [...current.genres],
    duration_min: tmdb.duration_min ?? current.duration_min,
    languages:
      tmdb.languages.length > 0 ? [...tmdb.languages] : [...current.languages],
    synopsis: tmdb.synopsis ?? current.synopsis,
    poster_url: tmdb.poster_url ?? current.poster_url,
    // Strictly preserved Wishlist fields
    priority: current.priority,
    format_wanted: current.format_wanted,
    note: current.note,
  };
}

export function findWishlistOrCollectionDuplicate(
  candidate: { title_fr: string; year: number | null; tmdb_id?: number | null },
  existingItems: DvdItem[],
  wishlist: DvdWishlistItem[],
): { source: 'collection' | 'wishlist' | null; label: string | null } {
  const inCollection = findProbableDuplicate(candidate, existingItems);
  if (inCollection) {
    return {
      source: 'collection',
      label: `${inCollection.title_fr}${inCollection.year ? ` (${inCollection.year})` : ''}`,
    };
  }

  const targetTitle = normalizeSearchText(candidate.title_fr);
  if (targetTitle) {
    for (const item of wishlist) {
      if (normalizeSearchText(item.title_fr) !== targetTitle) continue;
      if (
        candidate.year === null ||
        item.year === null ||
        candidate.year === item.year
      ) {
        return {
          source: 'wishlist',
          label: `${item.title_fr}${item.year ? ` (${item.year})` : ''}`,
        };
      }
    }
  }

  return { source: null, label: null };
}

export function createWishlistBatchDraftsFromGemini(
  parsedItems: ParsedGeminiDvdItem[],
  existingItems: DvdItem[],
  wishlist: DvdWishlistItem[],
  defaults?: {
    format_wanted?: DvdWishlistFormat;
    priority?: DvdWishlistPriority;
  },
): DvdWishlistBatchDraft[] {
  return parsedItems.map((parsed, idx) => {
    const data = parsedGeminiToWishlistDraftData(parsed, defaults);
    const dup = findWishlistOrCollectionDuplicate(
      { title_fr: data.title_fr, year: data.year, tmdb_id: data.tmdb_id },
      existingItems,
      wishlist,
    );
    return {
      key: `${idx}-${parsed.title_fr}-${parsed.year ?? 'na'}`,
      selected: !dup.source,
      data,
      duplicateSource: dup.source,
      duplicateTitle: dup.label,
      tmdbStatus: 'idle',
      tmdbCandidates: [],
      hasCustomMetadata: false,
    };
  });
}

export interface EnrichSingleWishlistResult {
  data: WishlistDraftData;
  status: TmdbMatchStatus;
  candidates: TmdbSearchCandidate[];
  errorMessage?: string;
}

export async function enrichSingleWishlistWithTmdb(
  data: WishlistDraftData,
  signal?: AbortSignal,
): Promise<EnrichSingleWishlistResult> {
  const result = await searchAndEnrichTmdbMetadata(
    {
      title_fr: data.title_fr,
      title_original: data.title_original,
      year: data.year,
      media_type: data.media_type,
    },
    signal,
  );
  if (!result.mapped) {
    return {
      data,
      status: result.status,
      candidates: result.candidates,
      errorMessage: result.errorMessage,
    };
  }
  return {
    data: mergeTmdbIntoWishlistDraft(data, result.mapped),
    status: result.status,
    candidates: result.candidates,
  };
}

export interface EnrichWishlistBatchOptions {
  concurrency?: number;
  signal?: AbortSignal;
  onProgress?: (completed: number, total: number) => void;
  onDraftUpdated?: (
    key: string,
    updater: (current: DvdWishlistBatchDraft) => DvdWishlistBatchDraft,
  ) => void;
}

export async function enrichWishlistBatchDraftsWithTmdb(
  drafts: DvdWishlistBatchDraft[],
  existingItems: DvdItem[],
  wishlist: DvdWishlistItem[],
  options: EnrichWishlistBatchOptions = {},
): Promise<void> {
  const total = drafts.length;
  if (total === 0) {
    options.onProgress?.(0, 0);
    return;
  }

  const concurrency = Math.max(1, Math.min(4, options.concurrency ?? 3));
  let cursor = 0;
  let completed = 0;

  async function worker() {
    while (true) {
      if (options.signal?.aborted) return;
      const index = cursor;
      cursor += 1;
      if (index >= total) return;

      const draft = drafts[index];
      options.onDraftUpdated?.(draft.key, (current) => ({
        ...current,
        tmdbStatus: 'loading',
      }));

      try {
        const result = await enrichSingleWishlistWithTmdb(
          draft.data,
          options.signal,
        );
        if (options.signal?.aborted) return;

        options.onDraftUpdated?.(draft.key, (current) => {
          const nextData = current.hasCustomMetadata
            ? current.data
            : {
                ...result.data,
                // Preserve in-flight Wishlist field edits made while enriching
                priority: current.data.priority,
                format_wanted: current.data.format_wanted,
                note: current.data.note,
              };
          const dup = findWishlistOrCollectionDuplicate(
            {
              title_fr: nextData.title_fr,
              year: nextData.year,
              tmdb_id: nextData.tmdb_id,
            },
            existingItems,
            wishlist,
          );
          return {
            ...current,
            data: nextData,
            tmdbStatus: result.status,
            tmdbCandidates: result.candidates,
            duplicateSource: dup.source,
            duplicateTitle: dup.label,
            selected: dup.source ? false : current.selected,
          };
        });
      } catch (err) {
        if (
          options.signal?.aborted ||
          (err instanceof Error && err.name === 'AbortError')
        ) {
          return;
        }
        options.onDraftUpdated?.(draft.key, (current) => ({
          ...current,
          tmdbStatus: 'error',
        }));
      }

      completed += 1;
      options.onProgress?.(completed, total);
    }
  }

  const workerCount = Math.min(concurrency, total);
  await Promise.all(Array.from({ length: workerCount }, () => worker()));
}

export async function applyTmdbCandidateToWishlistData(
  current: WishlistDraftData,
  candidate: TmdbSearchCandidate,
  signal?: AbortSignal,
): Promise<WishlistDraftData> {
  const mapped = await fetchTmdbDetailsApi(
    candidate.tmdb_id,
    candidate.media_type,
    signal,
  );
  return mergeTmdbIntoWishlistDraft(current, mapped, {
    hasCustomMetadata: false,
  });
}

export async function applyTmdbCandidateToWishlistDraft(
  draft: DvdWishlistBatchDraft,
  candidate: TmdbSearchCandidate,
  existingItems: DvdItem[],
  wishlist: DvdWishlistItem[],
  signal?: AbortSignal,
): Promise<DvdWishlistBatchDraft> {
  const nextData = await applyTmdbCandidateToWishlistData(
    draft.data,
    candidate,
    signal,
  );
  const dup = findWishlistOrCollectionDuplicate(
    {
      title_fr: nextData.title_fr,
      year: nextData.year,
      tmdb_id: nextData.tmdb_id,
    },
    existingItems,
    wishlist,
  );
  const nextCandidates = draft.tmdbCandidates.some(
    (c) => c.tmdb_id === candidate.tmdb_id && c.media_type === candidate.media_type,
  )
    ? draft.tmdbCandidates
    : [candidate, ...draft.tmdbCandidates];
  return {
    ...draft,
    data: nextData,
    tmdbStatus: 'matched',
    tmdbCandidates: nextCandidates,
    hasCustomMetadata: false,
    duplicateSource: dup.source,
    duplicateTitle: dup.label,
    selected: dup.source ? false : draft.selected,
  };
}
