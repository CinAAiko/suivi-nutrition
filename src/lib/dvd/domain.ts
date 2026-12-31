import {
  DVD_OWNER_FILTER_FAMILY,
  DVD_SORT_OPTIONS,
  DVD_STORAGE_KEYS,
  type DvdCollectionFilters,
  type DvdItem,
  type DvdItemInput,
  type DvdItemWithDetails,
  type DvdLocation,
  type DvdMember,
  type DvdOwnershipType,
  type DvdPermListItem,
  type DvdPoolDrawMode,
  type DvdPresenceStatus,
  type DvdRandomCriteria,
  type DvdRandomPoolEntry,
  type DvdRoom,
  type DvdSeason,
  type DvdSeasonInput,
  type DvdSortOption,
  type DvdTempListItem,
  type DvdWatch,
  type DvdWishlistItem,
  type DvdWishlistSortOption,
} from './types';

function hasBrowserStorage(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.localStorage?.getItem === 'function' &&
    typeof window.localStorage?.setItem === 'function'
  );
}

export function isValidDvdSortOption(value: unknown): value is DvdSortOption {
  return (
    typeof value === 'string' &&
    (DVD_SORT_OPTIONS as readonly string[]).includes(value)
  );
}

export function readCollectionSortMode(): DvdSortOption {
  if (!hasBrowserStorage()) return 'title_asc';
  try {
    const raw = window.localStorage.getItem(DVD_STORAGE_KEYS.collectionSortMode);
    return isValidDvdSortOption(raw) ? raw : 'title_asc';
  } catch {
    return 'title_asc';
  }
}

export function saveCollectionSortMode(sortBy: DvdSortOption): void {
  if (!hasBrowserStorage()) return;
  if (!isValidDvdSortOption(sortBy)) return;
  try {
    window.localStorage.setItem(DVD_STORAGE_KEYS.collectionSortMode, sortBy);
  } catch {
    // Ignore storage quota or privacy-mode errors.
  }
}

export function compareDvdItemsBySort(
  a: DvdItemWithDetails,
  b: DvdItemWithDetails,
  sortBy: DvdSortOption,
): number {
  if (sortBy === 'rating_desc' || sortBy === 'rating_asc') {
    const ra = getItemFamilyRating(a);
    const rb = getItemFamilyRating(b);
    if (ra && !rb) return -1;
    if (!ra && rb) return 1;
    if (ra && rb && ra.average !== rb.average) {
      return sortBy === 'rating_desc'
        ? rb.average - ra.average
        : ra.average - rb.average;
    }
  } else if (sortBy === 'year_desc' || sortBy === 'year_asc') {
    const ya =
      typeof a.year === 'number' && Number.isFinite(a.year) ? a.year : null;
    const yb =
      typeof b.year === 'number' && Number.isFinite(b.year) ? b.year : null;
    if (ya !== null && yb === null) return -1;
    if (ya === null && yb !== null) return 1;
    if (ya !== null && yb !== null && ya !== yb) {
      return sortBy === 'year_desc' ? yb - ya : ya - yb;
    }
  } else if (sortBy === 'created_desc' || sortBy === 'created_asc') {
    const ta = typeof a.created_at === 'string' ? Date.parse(a.created_at) : NaN;
    const tb = typeof b.created_at === 'string' ? Date.parse(b.created_at) : NaN;
    const aValid = Number.isFinite(ta);
    const bValid = Number.isFinite(tb);
    if (aValid && !bValid) return -1;
    if (!aValid && bValid) return 1;
    if (aValid && bValid && ta !== tb) {
      return sortBy === 'created_desc' ? tb - ta : ta - tb;
    }
  }
  return a.title_fr.localeCompare(b.title_fr, 'fr');
}

export function normalizeSearchText(value: string): string {
  return value
    .replace(/œ/gi, 'oe')
    .replace(/æ/gi, 'ae')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function createDefaultCollectionFilters(): DvdCollectionFilters {
  return {
    query: '',
    mediaType: 'all',
    ownershipType: 'physical',
    missingOrLoanedOnly: false,
    unwatchedByActiveMember: false,
    favoritesOnly: false,
    genre: '',
    language: '',
    format: '',
    roomId: '',
    locationId: '',
    ownerFilter: '',
    focusFilter: null,
    sortBy: 'title_asc',
  };
}

export function createCollectionFiltersFromSearchParams(params: {
  search?: string | null;
  genre?: string | null;
}): DvdCollectionFilters {
  const base = createDefaultCollectionFilters();
  const search = typeof params.search === 'string' ? params.search.trim() : '';
  const genre = typeof params.genre === 'string' ? params.genre.trim() : '';
  if (search) base.query = search;
  if (genre) base.genre = genre;
  return base;
}

export function dvdItemToInput(item: DvdItemWithDetails): DvdItemInput {
  return {
    media_type: item.media_type,
    ownership_type: item.ownership_type,
    source_note: item.source_note,
    title_fr: item.title_fr,
    title_original: item.title_original,
    year: item.year,
    director: item.director,
    cast_members: [...item.cast_members],
    genres: [...item.genres],
    duration_min: item.duration_min,
    format: item.format,
    languages: [...item.languages],
    synopsis: item.synopsis,
    poster_url: item.poster_url,
    tmdb_id: item.tmdb_id,
    barcode: item.barcode,
    boxset_id: item.boxset_id,
    location_id: item.location_id,
    shelf_level: item.shelf_level,
    shelf_order: item.shelf_order,
    presence_status: item.presence_status,
    loaned_to: item.loaned_to,
    loaned_at: item.loaned_at,
    owner_member_ids: [...item.owner_member_ids],
    is_exact: item.is_exact,
    note: item.note,
    seasons:
      item.seasons.length > 0
        ? item.seasons.map((s) => ({
            id: s.id,
            season_number: s.season_number,
            episode_count: s.episode_count,
            year: s.year,
            poster_url: s.poster_url,
            ownership_type: s.ownership_type,
            location_id: s.location_id,
            shelf_level: s.shelf_level,
            presence_status: s.presence_status,
            loaned_to: s.loaned_to,
            loaned_at: s.loaned_at,
            owner_member_ids: [...s.owner_member_ids],
          }))
        : [
            {
              season_number: 1,
              episode_count: 10,
              year: null,
              owner_member_ids: [],
            },
          ],
  };
}

export function formatReadableDvdError(err: unknown): string {
  if (!err) return 'Erreur inconnue.';
  if (err instanceof Error && err.message) return err.message;
  if (typeof err === 'object') {
    const e = err as Record<string, unknown>;
    const parts: string[] = [];
    if (typeof e.code === 'string' && e.code) parts.push(`[${e.code}]`);
    if (typeof e.status === 'number' && e.status > 0) parts.push(`HTTP ${e.status}`);
    if (typeof e.message === 'string' && e.message.trim()) {
      parts.push(e.message.trim());
    } else if (typeof e.error_description === 'string' && e.error_description.trim()) {
      parts.push(e.error_description.trim());
    } else if (typeof e.statusText === 'string' && e.statusText.trim()) {
      parts.push(e.statusText.trim());
    }
    if (typeof e.details === 'string' && e.details.trim()) {
      parts.push(`(${e.details.trim()})`);
    }
    if (typeof e.hint === 'string' && e.hint.trim()) {
      parts.push(`— ${e.hint.trim()}`);
    }
    if (parts.length > 0) return parts.join(' ');
    try {
      const json = JSON.stringify(err);
      if (json && json !== '{}') return json;
    } catch {
      // ignore circular JSON
    }
    return 'Erreur Supabase sans détail (vérifiez que les tables dvd_* existent et que les droits GRANT/RLS sont appliqués).';
  }
  return String(err);
}

export function hasActiveCollectionFilters(filters: DvdCollectionFilters): boolean {
  return Boolean(
    filters.query.trim() ||
      filters.mediaType !== 'all' ||
      filters.ownershipType !== 'physical' ||
      filters.missingOrLoanedOnly ||
      filters.unwatchedByActiveMember ||
      filters.favoritesOnly ||
      filters.genre ||
      filters.language ||
      filters.format ||
      filters.roomId ||
      filters.locationId ||
      filters.ownerFilter ||
      filters.focusFilter,
  );
}

/**
 * Returns true when switching a physical item to streaming_only would clear
 * an assigned shelf/location, loan/missing status, or any season-level override.
 */
export function hasPhysicalDataToResetOnStreamingSwitch(
  item: DvdItemWithDetails,
): boolean {
  if (item.ownership_type !== 'physical') return false;
  if (
    item.location_id !== null ||
    item.shelf_level !== null ||
    item.presence_status !== 'on_shelf' ||
    Boolean(item.loaned_to?.trim()) ||
    Boolean(item.loaned_at?.trim())
  ) {
    return true;
  }
  return item.seasons.some(
    (s) =>
      s.location_id !== null ||
      s.shelf_level !== null ||
      s.presence_status !== null ||
      Boolean(s.loaned_to?.trim()) ||
      Boolean(s.loaned_at?.trim()),
  );
}

// =============================================================================
// Effective season location / presence (inheritance from parent item)
// =============================================================================

export interface EffectiveLocation {
  location_id: string | null;
  shelf_level: number | null;
  isOverride: boolean;
}

export interface EffectivePresence {
  presence_status: DvdPresenceStatus;
  loaned_to: string | null;
  loaned_at: string | null;
  isOverride: boolean;
}

export function getEffectiveSeasonOwnership(
  item: Pick<DvdItem, 'ownership_type'>,
  season: Pick<DvdSeason, 'ownership_type'>,
): DvdOwnershipType {
  return season.ownership_type ?? item.ownership_type;
}

export type SeriesMergeSeasonStatus =
  | 'missing'
  | 'existing_upgradeable'
  | 'existing_locked';

export interface SeriesMergeSeasonRow {
  season_number: number;
  episode_count: number;
  year: number | null;
  poster_url: string | null;
  existingSeason: DvdSeason | null;
  effectiveExistingOwnership: DvdOwnershipType | null;
  status: SeriesMergeSeasonStatus;
  canSelect: boolean;
}

/**
 * Builds the sorted union of existing series seasons and form seasons for
 * merging missing seasons or upgrading streaming seasons to physical.
 */
export function buildSeriesMergeSeasonRows(
  existingSeries: DvdItemWithDetails,
  formSeasons: readonly DvdSeasonInput[],
  formOwnership: DvdOwnershipType,
): SeriesMergeSeasonRow[] {
  const existingByNum = new Map<number, DvdSeason>();
  for (const s of existingSeries.seasons) {
    existingByNum.set(s.season_number, s);
  }
  const formByNum = new Map<number, DvdSeasonInput>();
  for (const s of formSeasons) {
    const num = Math.max(1, Math.round(s.season_number || 1));
    formByNum.set(num, { ...s, season_number: num });
  }

  const allNumbers = Array.from(
    new Set([...existingByNum.keys(), ...formByNum.keys()]),
  ).sort((a, b) => a - b);

  return allNumbers.map((seasonNumber) => {
    const existingSeason = existingByNum.get(seasonNumber) ?? null;
    const formSeason = formByNum.get(seasonNumber) ?? null;
    const effectiveExistingOwnership = existingSeason
      ? getEffectiveSeasonOwnership(existingSeries, existingSeason)
      : null;

    let status: SeriesMergeSeasonStatus;
    if (!existingSeason) {
      status = 'missing';
    } else if (
      effectiveExistingOwnership === 'streaming_only' &&
      formOwnership === 'physical'
    ) {
      status = 'existing_upgradeable';
    } else {
      status = 'existing_locked';
    }

    return {
      season_number: seasonNumber,
      episode_count: Math.max(
        1,
        Math.round(formSeason?.episode_count ?? existingSeason?.episode_count ?? 1),
      ),
      year: formSeason?.year ?? existingSeason?.year ?? null,
      poster_url: formSeason?.poster_url ?? existingSeason?.poster_url ?? null,
      existingSeason,
      effectiveExistingOwnership,
      status,
      canSelect: status !== 'existing_locked',
    };
  });
}

export function getEffectiveSeasonLocation(
  item: Pick<DvdItem, 'location_id' | 'shelf_level'>,
  season: Pick<DvdSeason, 'location_id' | 'shelf_level'>,
): EffectiveLocation {
  const isOverride = season.location_id !== null || season.shelf_level !== null;
  return {
    location_id: season.location_id ?? item.location_id,
    shelf_level:
      season.location_id !== null
        ? season.shelf_level
        : (season.shelf_level ?? item.shelf_level),
    isOverride,
  };
}

export function getEffectiveSeasonPresence(
  item: Pick<DvdItem, 'presence_status' | 'loaned_to' | 'loaned_at'>,
  season: Pick<DvdSeason, 'presence_status' | 'loaned_to' | 'loaned_at'>,
): EffectivePresence {
  if (season.presence_status !== null) {
    return {
      presence_status: season.presence_status,
      loaned_to: season.presence_status === 'loaned' ? season.loaned_to : null,
      loaned_at: season.presence_status === 'loaned' ? season.loaned_at : null,
      isOverride: true,
    };
  }
  return {
    presence_status: item.presence_status,
    loaned_to: item.presence_status === 'loaned' ? item.loaned_to : null,
    loaned_at: item.presence_status === 'loaned' ? item.loaned_at : null,
    isOverride: false,
  };
}

export function formatDvdLocation(
  room: Pick<DvdRoom, 'name'> | null | undefined,
  location: Pick<DvdLocation, 'name'> | null | undefined,
  shelfLevel: number | null | undefined,
): string {
  const parts: string[] = [];
  if (room?.name?.trim()) parts.push(room.name.trim());
  if (location?.name?.trim()) parts.push(location.name.trim());
  if (shelfLevel !== null && shelfLevel !== undefined && shelfLevel >= 1) {
    parts.push(`Étage ${shelfLevel}`);
  }
  return parts.length > 0 ? parts.join(' · ') : 'Emplacement non défini';
}

export function formatLocationLabel(
  locationId: string | null,
  shelfLevel: number | null,
  locationMap: Map<string, DvdLocation>,
  roomMap?: Map<string, DvdRoom>,
): string {
  if (!locationId) return 'Emplacement non défini';
  const loc = locationMap.get(locationId);
  if (!loc) return 'Emplacement non défini';
  const room = loc.room_id && roomMap ? roomMap.get(loc.room_id) : null;
  return formatDvdLocation(room, loc, shelfLevel);
}

// =============================================================================
// Out / Loaned / Missing helpers
// =============================================================================

export function isItemOrAnySeasonOut(item: DvdItemWithDetails): boolean {
  if (
    item.ownership_type === 'physical' &&
    (item.presence_status === 'loaned' || item.presence_status === 'missing')
  ) {
    return true;
  }
  if (item.media_type === 'series') {
    return item.seasons.some((season) => {
      if (getEffectiveSeasonOwnership(item, season) !== 'physical') {
        return false;
      }
      const effective = getEffectiveSeasonPresence(item, season);
      return (
        effective.presence_status === 'loaned' ||
        effective.presence_status === 'missing'
      );
    });
  }
  return false;
}

export interface DvdOutEntry {
  key: string;
  item: DvdItemWithDetails;
  season: DvdSeason | null;
  status: 'loaned' | 'missing';
  loaned_to: string | null;
  loaned_at: string | null;
  location_id: string | null;
  shelf_level: number | null;
}

export function getOutEntries(items: DvdItemWithDetails[]): DvdOutEntry[] {
  const entries: DvdOutEntry[] = [];
  for (const item of items) {
    if (
      item.ownership_type === 'physical' &&
      (item.presence_status === 'loaned' || item.presence_status === 'missing')
    ) {
      entries.push({
        key: `item:${item.id}`,
        item,
        season: null,
        status: item.presence_status,
        loaned_to: item.presence_status === 'loaned' ? item.loaned_to : null,
        loaned_at: item.presence_status === 'loaned' ? item.loaned_at : null,
        location_id: item.location_id,
        shelf_level: item.shelf_level,
      });
    }

    if (item.media_type === 'series') {
      for (const season of item.seasons) {
        if (getEffectiveSeasonOwnership(item, season) !== 'physical') {
          continue;
        }
        if (
          season.presence_status === 'loaned' ||
          season.presence_status === 'missing'
        ) {
          const effLoc = getEffectiveSeasonLocation(item, season);
          entries.push({
            key: `season:${season.id}`,
            item,
            season,
            status: season.presence_status,
            loaned_to: season.presence_status === 'loaned' ? season.loaned_to : null,
            loaned_at: season.presence_status === 'loaned' ? season.loaned_at : null,
            location_id: effLoc.location_id,
            shelf_level: effLoc.shelf_level,
          });
        }
      }
    }
  }

  return entries.sort((a, b) => {
    if (a.status !== b.status) return a.status === 'missing' ? -1 : 1;
    const titleCmp = a.item.title_fr.localeCompare(b.item.title_fr, 'fr');
    if (titleCmp !== 0) return titleCmp;
    return (a.season?.season_number ?? 0) - (b.season?.season_number ?? 0);
  });
}

// =============================================================================
// Watch & Progress helpers
// =============================================================================

export function getMovieWatches(item: DvdItemWithDetails): DvdWatch[] {
  return item.watches.filter((w) => w.season_id === null && w.episode_number === null);
}

export function getSeasonReviewWatches(
  item: DvdItemWithDetails,
  seasonId: string,
): DvdWatch[] {
  return item.watches.filter(
    (w) => w.season_id === seasonId && w.episode_number === null,
  );
}

export function getEpisodeWatches(
  item: DvdItemWithDetails,
  seasonId: string,
  episodeNumber: number,
): DvdWatch[] {
  return item.watches.filter(
    (w) => w.season_id === seasonId && w.episode_number === episodeNumber,
  );
}

export interface FamilyRatingSummary {
  average: number;
  count: number;
}

export function getItemFamilyRating(
  item: Pick<DvdItemWithDetails, 'watches'>,
): FamilyRatingSummary | null {
  const ratings: number[] = [];
  for (const w of item.watches) {
    if (w.rating !== null && Number.isFinite(w.rating) && w.rating >= 1 && w.rating <= 5) {
      ratings.push(w.rating);
    }
  }
  if (ratings.length === 0) return null;
  const sum = ratings.reduce((acc, r) => acc + r, 0);
  return {
    average: Math.round((sum / ratings.length) * 10) / 10,
    count: ratings.length,
  };
}

export function formatFamilyRating(average: number): string {
  return average.toFixed(1).replace('.', ',');
}

export interface TodaySessionInfo {
  sessionWatches: DvdWatch[];
  activeMemberHasTodayWatch: boolean;
  distinctMemberCount: number;
  hasRatingOrComment: boolean;
  needsDeleteConfirmation: boolean;
}

export function getTodayWatchSession(
  watches: DvdWatch[],
  activeMemberId: string,
  todayDate: string,
  scope?: { seasonId?: string | null; episodeNumber?: number | null },
): TodaySessionInfo {
  const targetSeasonId = scope?.seasonId ?? null;
  const targetEpisodeNumber = scope?.episodeNumber ?? null;

  const sessionWatches = watches.filter(
    (w) =>
      w.season_id === targetSeasonId &&
      w.episode_number === targetEpisodeNumber &&
      w.watched_date === todayDate,
  );

  const memberIds = new Set(sessionWatches.map((w) => w.member_id));
  const activeMemberHasTodayWatch = Boolean(
    activeMemberId && memberIds.has(activeMemberId),
  );
  const distinctMemberCount = memberIds.size;
  const hasRatingOrComment = sessionWatches.some(
    (w) =>
      w.rating !== null || Boolean(w.comment && w.comment.trim().length > 0),
  );

  return {
    sessionWatches,
    activeMemberHasTodayWatch,
    distinctMemberCount,
    hasRatingOrComment,
    needsDeleteConfirmation: hasRatingOrComment || distinctMemberCount > 1,
  };
}

export interface WatchHistoryEntry {
  watch: DvdWatch;
  isRewatch: boolean;
}

function compareWatchChronoAsc(a: DvdWatch, b: DvdWatch): number {
  const da = a.watched_date ?? '';
  const db = b.watched_date ?? '';
  if (da && db && da !== db) return da.localeCompare(db);
  if (da && !db) return 1; // unknown dates considered older
  if (!da && db) return -1;
  return a.created_at.localeCompare(b.created_at);
}

/**
 * Returns watches sorted newest first (watched_date DESC NULLS LAST, created_at DESC)
 * and marks any watch after the chronologically first view for the same
 * (member_id, season_id, episode_number) as isRewatch = true.
 */
export function buildWatchHistoryEntries(watches: DvdWatch[]): WatchHistoryEntry[] {
  const sortedAsc = [...watches].sort(compareWatchChronoAsc);
  const seenKeys = new Set<string>();
  const rewatchIds = new Set<string>();

  for (const w of sortedAsc) {
    const key = `${w.member_id}|${w.season_id ?? ''}|${w.episode_number ?? ''}`;
    if (seenKeys.has(key)) {
      rewatchIds.add(w.id);
    } else {
      seenKeys.add(key);
    }
  }

  return [...watches]
    .sort((a, b) => compareWatchChronoAsc(b, a))
    .map((watch) => ({
      watch,
      isRewatch: rewatchIds.has(watch.id),
    }));
}

export interface PendingReviewPrompt {
  watch: DvdWatch;
  item: DvdItemWithDetails;
  label: string;
}

export function getPendingReviewPrompts(
  items: DvdItemWithDetails[],
  activeMemberId: string,
): PendingReviewPrompt[] {
  if (!activeMemberId) return [];
  const prompts: PendingReviewPrompt[] = [];

  for (const item of items) {
    const seasonMap = new Map(item.seasons.map((s) => [s.id, s]));
    for (const w of item.watches) {
      const hasComment = Boolean(w.comment && w.comment.trim().length > 0);
      if (
        w.member_id === activeMemberId &&
        w.logged_by_member_id !== null &&
        w.logged_by_member_id !== activeMemberId &&
        !w.review_prompt_dismissed &&
        w.rating === null &&
        !hasComment
      ) {
        let label = item.title_fr;
        if (w.season_id) {
          const season = seasonMap.get(w.season_id);
          if (season) {
            label += ` · S${season.season_number}`;
          }
          if (w.episode_number !== null) {
            label += ` Ép. ${w.episode_number}`;
          }
        }
        prompts.push({ watch: w, item, label });
      }
    }
  }

  return prompts.sort((a, b) => compareWatchChronoAsc(b.watch, a.watch));
}

export interface ProgressCounts {
  watched: number;
  total: number;
}

export function getSeasonMemberProgress(
  season: DvdSeason,
  watches: DvdWatch[],
  memberId: string,
  seasonNumberById?: ReadonlyMap<string, number>,
): ProgressCounts {
  const total = Math.max(0, season.episode_count);
  if (!memberId || total === 0) return { watched: 0, total };
  const watchedSet = new Set<number>();
  for (const w of watches) {
    const matchesSeason =
      w.season_id === season.id ||
      (seasonNumberById !== undefined &&
        w.season_id !== null &&
        seasonNumberById.get(w.season_id) === season.season_number);
    if (
      w.member_id === memberId &&
      matchesSeason &&
      w.episode_number !== null &&
      w.episode_number >= 1 &&
      w.episode_number <= total
    ) {
      watchedSet.add(w.episode_number);
    }
  }
  return { watched: watchedSet.size, total };
}

function buildSeasonNumberByIdForItemAndTmdb(
  item: Pick<DvdItemWithDetails, 'id' | 'tmdb_id' | 'seasons'>,
  allItems: readonly Pick<DvdItemWithDetails, 'id' | 'tmdb_id' | 'seasons'>[],
): Map<string, number> {
  const map = new Map<string, number>();
  for (const s of item.seasons) {
    map.set(s.id, s.season_number);
  }
  const peers = findDvdItemsByTmdbId(allItems, item.tmdb_id, item.id);
  for (const peer of peers) {
    for (const s of peer.seasons) {
      map.set(s.id, s.season_number);
    }
  }
  return map;
}

export function getSeriesMemberProgress(
  item: DvdItemWithDetails,
  memberId: string,
  allItems?: readonly DvdItemWithDetails[],
): ProgressCounts {
  const watches = allItems
    ? getWatchesForItemOrTmdb(
        item,
        allItems,
        allItems.flatMap((it) => it.watches),
      )
    : item.watches;
  const seasonNumberById = allItems
    ? buildSeasonNumberByIdForItemAndTmdb(item, allItems)
    : undefined;
  let watched = 0;
  let total = 0;
  for (const season of item.seasons) {
    const p = getSeasonMemberProgress(season, watches, memberId, seasonNumberById);
    watched += p.watched;
    total += p.total;
  }
  return { watched, total };
}

export function hasMemberWatchedMovie(
  item: DvdItemWithDetails,
  memberId: string,
  allItems?: readonly DvdItemWithDetails[],
): boolean {
  if (!memberId) return false;
  const watches = allItems
    ? getWatchesForItemOrTmdb(
        item,
        allItems,
        allItems.flatMap((it) => it.watches),
      )
    : item.watches;
  return watches.some(
    (w) =>
      w.member_id === memberId && w.season_id === null && w.episode_number === null,
  );
}

export function isUnwatchedByMember(
  item: DvdItemWithDetails,
  memberId: string,
  allItems?: readonly DvdItemWithDetails[],
): boolean {
  if (!memberId) return true;
  if (item.media_type === 'movie') {
    return !hasMemberWatchedMovie(item, memberId, allItems);
  }
  const progress = getSeriesMemberProgress(item, memberId, allItems);
  if (progress.total === 0) {
    // Series with no seasons defined yet: check if member has any watch at all
    const watches = allItems
      ? getWatchesForItemOrTmdb(
          item,
          allItems,
          allItems.flatMap((it) => it.watches),
        )
      : item.watches;
    return !watches.some((w) => w.member_id === memberId);
  }
  return progress.watched < progress.total;
}

// =============================================================================
// Filtering & Search
// =============================================================================

export function filterDvdItems(
  items: DvdItemWithDetails[],
  filters: DvdCollectionFilters,
  activeMemberId: string,
  locations: DvdLocation[] = [],
): DvdItemWithDetails[] {
  const queryNorm = normalizeSearchText(filters.query);
  const focusNorm = filters.focusFilter
    ? normalizeSearchText(filters.focusFilter.value)
    : '';
  const genreNorm = normalizeSearchText(filters.genre);
  const langNorm = normalizeSearchText(filters.language);
  const roomLocationIds = filters.roomId
    ? new Set(
        locations
          .filter((l) => l.room_id === filters.roomId)
          .map((l) => l.id),
      )
    : null;

  return items
    .filter((item) => {
      if (filters.mediaType !== 'all' && item.media_type !== filters.mediaType) {
        return false;
      }
      if (filters.ownershipType !== 'all') {
        const matchesItem = item.ownership_type === filters.ownershipType;
        const matchesSeason =
          item.media_type === 'series' &&
          item.seasons.some(
            (s) => getEffectiveSeasonOwnership(item, s) === filters.ownershipType,
          );
        if (!matchesItem && !matchesSeason) return false;
      }
      if (filters.missingOrLoanedOnly && !isItemOrAnySeasonOut(item)) {
        return false;
      }
      if (
        filters.unwatchedByActiveMember &&
        activeMemberId &&
        !isUnwatchedByMember(item, activeMemberId, items)
      ) {
        return false;
      }
      if (filters.favoritesOnly) {
        const rating = getItemFamilyRating(item);
        if (!rating || rating.average < 4) return false;
      }
      if (genreNorm) {
        const hasGenre = item.genres.some(
          (g) => normalizeSearchText(g) === genreNorm,
        );
        if (!hasGenre) return false;
      }
      if (langNorm) {
        const hasLang = item.languages.some(
          (l) => normalizeSearchText(l) === langNorm,
        );
        if (!hasLang) return false;
      }
      if (filters.format && item.format !== filters.format) {
        return false;
      }
      if (roomLocationIds) {
        const matchesItem =
          item.ownership_type === 'physical' &&
          Boolean(item.location_id && roomLocationIds.has(item.location_id));
        const matchesSeason =
          item.media_type === 'series' &&
          item.seasons.some((s) => {
            if (getEffectiveSeasonOwnership(item, s) !== 'physical') {
              return false;
            }
            const effLocId = getEffectiveSeasonLocation(item, s).location_id;
            return Boolean(effLocId && roomLocationIds.has(effLocId));
          });
        if (!matchesItem && !matchesSeason) return false;
      }
      if (filters.locationId) {
        const matchesItem =
          item.ownership_type === 'physical' &&
          item.location_id === filters.locationId;
        const matchesSeason =
          item.media_type === 'series' &&
          item.seasons.some(
            (s) =>
              getEffectiveSeasonOwnership(item, s) === 'physical' &&
              getEffectiveSeasonLocation(item, s).location_id ===
                filters.locationId,
          );
        if (!matchesItem && !matchesSeason) return false;
      }
      if (filters.ownerFilter) {
        if (filters.ownerFilter === DVD_OWNER_FILTER_FAMILY) {
          const matchesItem = item.owner_member_ids.length === 0;
          const matchesSeason =
            item.media_type === 'series' &&
            item.seasons.some(
              (s) => getEffectiveSeasonOwners(item, s).length === 0,
            );
          if (!matchesItem && !matchesSeason) return false;
        } else {
          const matchesItem = item.owner_member_ids.includes(
            filters.ownerFilter,
          );
          const matchesSeason =
            item.media_type === 'series' &&
            item.seasons.some((s) =>
              getEffectiveSeasonOwners(item, s).includes(filters.ownerFilter),
            );
          if (!matchesItem && !matchesSeason) return false;
        }
      }
      if (filters.focusFilter && focusNorm) {
        if (filters.focusFilter.type === 'actor') {
          const hit = item.cast_members.some(
            (actor) => normalizeSearchText(actor) === focusNorm,
          );
          if (!hit) return false;
        } else if (filters.focusFilter.type === 'director') {
          if (normalizeSearchText(item.director ?? '') !== focusNorm) {
            return false;
          }
        } else if (filters.focusFilter.type === 'genre') {
          const hit = item.genres.some(
            (g) => normalizeSearchText(g) === focusNorm,
          );
          if (!hit) return false;
        }
      }
      if (queryNorm) {
        const haystack = [
          item.title_fr,
          item.title_original ?? '',
          item.director ?? '',
          ...item.cast_members,
          ...item.genres,
          item.note ?? '',
          item.source_note ?? '',
          item.barcode ?? '',
        ]
          .map(normalizeSearchText)
          .join(' ');
        if (!haystack.includes(queryNorm)) return false;
      }
      return true;
    })
    .sort((a, b) => compareDvdItemsBySort(a, b, filters.sortBy));
}

// =============================================================================
// Shelves view grouping
// =============================================================================

export interface ShelfPlacement {
  key: string;
  item: DvdItemWithDetails;
  season: DvdSeason | null;
  status: DvdPresenceStatus;
  loaned_to: string | null;
  loaned_at: string | null;
}

export interface ShelfLevelGroup {
  level: number | null; // null = "Étage non précisé"
  label: string;
  placements: ShelfPlacement[];
}

export interface ShelfLocationView {
  location: DvdLocation;
  totalCount: number;
  levels: ShelfLevelGroup[]; // Ordered Étage N -> Étage 1, then null if non-empty
}

export interface ShelvesViewData {
  locationViews: ShelfLocationView[];
  unassignedPhysicalItems: ShelfPlacement[];
}

export function buildShelfLocationView(
  locations: DvdLocation[],
  items: DvdItemWithDetails[],
): ShelvesViewData {
  const sortedLocations = [...locations].sort((a, b) => {
    if (a.sort_order !== b.sort_order) return a.sort_order - b.sort_order;
    return a.name.localeCompare(b.name, 'fr');
  });

  const bucketMap = new Map<string, Map<number | null, ShelfPlacement[]>>();
  for (const loc of sortedLocations) {
    const levelMap = new Map<number | null, ShelfPlacement[]>();
    const count = Math.max(1, loc.shelf_count);
    for (let lvl = count; lvl >= 1; lvl -= 1) {
      levelMap.set(lvl, []);
    }
    bucketMap.set(loc.id, levelMap);
  }

  const unassigned: ShelfPlacement[] = [];

  const addPlacement = (
    locationId: string | null,
    shelfLevel: number | null,
    placement: ShelfPlacement,
  ) => {
    if (!locationId || !bucketMap.has(locationId)) {
      unassigned.push(placement);
      return;
    }
    const loc = sortedLocations.find((l) => l.id === locationId)!;
    const levelMap = bucketMap.get(locationId)!;
    const clampedLevel =
      shelfLevel !== null && shelfLevel >= 1 && shelfLevel <= loc.shelf_count
        ? shelfLevel
        : null;
    const existing = levelMap.get(clampedLevel) ?? [];
    existing.push(placement);
    levelMap.set(clampedLevel, existing);
  };

  for (const item of items) {
    const physicalSeasons =
      item.media_type === 'series'
        ? item.seasons.filter(
            (s) => getEffectiveSeasonOwnership(item, s) === 'physical',
          )
        : [];
    const hasPhysicalParent = item.ownership_type === 'physical';
    if (!hasPhysicalParent && physicalSeasons.length === 0) continue;

    const overriddenSeasons = hasPhysicalParent
      ? physicalSeasons.filter(
          (s) => s.location_id !== null || s.shelf_level !== null,
        )
      : physicalSeasons;
    const allSeasonsOverridden =
      item.media_type === 'series' &&
      item.seasons.length > 0 &&
      overriddenSeasons.length === item.seasons.length;

    if (hasPhysicalParent && !allSeasonsOverridden) {
      addPlacement(item.location_id, item.shelf_level, {
        key: `item:${item.id}`,
        item,
        season: null,
        status: item.presence_status,
        loaned_to: item.presence_status === 'loaned' ? item.loaned_to : null,
        loaned_at: item.presence_status === 'loaned' ? item.loaned_at : null,
      });
    }

    for (const season of overriddenSeasons) {
      const effLoc = getEffectiveSeasonLocation(item, season);
      const effPres = getEffectiveSeasonPresence(item, season);
      addPlacement(effLoc.location_id, effLoc.shelf_level, {
        key: `season:${season.id}`,
        item,
        season,
        status: effPres.presence_status,
        loaned_to: effPres.loaned_to,
        loaned_at: effPres.loaned_at,
      });
    }
  }

  const sortPlacements = (list: ShelfPlacement[]) =>
    list.sort((a, b) => {
      const oa = a.item.shelf_order ?? Number.MAX_SAFE_INTEGER;
      const ob = b.item.shelf_order ?? Number.MAX_SAFE_INTEGER;
      if (oa !== ob) return oa - ob;
      const cmp = a.item.title_fr.localeCompare(b.item.title_fr, 'fr');
      if (cmp !== 0) return cmp;
      return (a.season?.season_number ?? 0) - (b.season?.season_number ?? 0);
    });

  const locationViews: ShelfLocationView[] = sortedLocations.map((loc) => {
    const levelMap = bucketMap.get(loc.id)!;
    const levels: ShelfLevelGroup[] = [];
    let totalCount = 0;

    for (let lvl = Math.max(1, loc.shelf_count); lvl >= 1; lvl -= 1) {
      const placements = sortPlacements(levelMap.get(lvl) ?? []);
      totalCount += placements.length;
      levels.push({
        level: lvl,
        label: `Étage ${lvl}`,
        placements,
      });
    }

    const unspecified = sortPlacements(levelMap.get(null) ?? []);
    if (unspecified.length > 0) {
      totalCount += unspecified.length;
      levels.push({
        level: null,
        label: 'Étage non précisé',
        placements: unspecified,
      });
    }

    return {
      location: loc,
      totalCount,
      levels,
    };
  });

  return {
    locationViews,
    unassignedPhysicalItems: sortPlacements(unassigned),
  };
}

export interface RoomShelfGroup {
  room: DvdRoom | null; // null = "Sans pièce"
  label: string;
  locationViews: ShelfLocationView[];
  totalCount: number;
}

export interface RoomShelvesViewData {
  roomGroups: RoomShelfGroup[];
  unassignedPhysicalItems: ShelfPlacement[];
}

export function buildRoomShelvesView(
  rooms: DvdRoom[],
  locations: DvdLocation[],
  items: DvdItemWithDetails[],
): RoomShelvesViewData {
  const { locationViews, unassignedPhysicalItems } = buildShelfLocationView(
    locations,
    items,
  );
  const sortedRooms = [...rooms].sort((a, b) => {
    if (a.sort_order !== b.sort_order) return a.sort_order - b.sort_order;
    return a.name.localeCompare(b.name, 'fr');
  });
  const roomIds = new Set(sortedRooms.map((r) => r.id));

  const roomGroups: RoomShelfGroup[] = [];
  for (const room of sortedRooms) {
    const views = locationViews.filter((v) => v.location.room_id === room.id);
    const totalCount = views.reduce((sum, v) => sum + v.totalCount, 0);
    roomGroups.push({
      room,
      label: room.name,
      locationViews: views,
      totalCount,
    });
  }

  const noRoomViews = locationViews.filter(
    (v) => !v.location.room_id || !roomIds.has(v.location.room_id),
  );
  if (noRoomViews.length > 0) {
    roomGroups.push({
      room: null,
      label: 'Sans pièce',
      locationViews: noRoomViews,
      totalCount: noRoomViews.reduce((sum, v) => sum + v.totalCount, 0),
    });
  }

  return { roomGroups, unassignedPhysicalItems };
}

// =============================================================================
// Random picker
// =============================================================================

export function deduplicateDvdItemsByTmdbBestQuality<
  T extends Pick<DvdItem, 'id' | 'tmdb_id' | 'ownership_type' | 'format' | 'presence_status'>,
>(items: readonly T[]): T[] {
  const bestByKey = new Map<string, T>();
  const order: string[] = [];

  for (const item of items) {
    const normalizedTmdb = normalizeValidTmdbId(item.tmdb_id);
    const key = normalizedTmdb !== null ? `tmdb:${normalizedTmdb}` : `id:${item.id}`;
    const existing = bestByKey.get(key);
    if (!existing) {
      bestByKey.set(key, item);
      order.push(key);
      continue;
    }
    const candidateRank = rankDvdQuality(item);
    const existingRank = rankDvdQuality(existing);
    if (
      candidateRank > existingRank ||
      (candidateRank === existingRank &&
        existing.presence_status !== 'on_shelf' &&
        item.presence_status === 'on_shelf')
    ) {
      bestByKey.set(key, item);
    }
  }

  return order.map((key) => bestByKey.get(key)!);
}

export function filterRandomCandidates(
  items: DvdItemWithDetails[],
  criteria: DvdRandomCriteria,
): DvdItemWithDetails[] {
  const genreNorms = new Set(criteria.genres.map(normalizeSearchText).filter(Boolean));
  const langNorms = new Set(criteria.languages.map(normalizeSearchText).filter(Boolean));

  const matched = items.filter((item) => {
    if (criteria.mediaType !== 'any' && item.media_type !== criteria.mediaType) {
      return false;
    }
    if (!criteria.includeStreaming && item.ownership_type === 'streaming_only') {
      return false;
    }
    if (criteria.format && item.format !== criteria.format) {
      return false;
    }
    if (genreNorms.size > 0) {
      const hasGenre = item.genres.some((g) => genreNorms.has(normalizeSearchText(g)));
      if (!hasGenre) return false;
    }
    if (langNorms.size > 0) {
      const hasLang = item.languages.some((l) => langNorms.has(normalizeSearchText(l)));
      if (!hasLang) return false;
    }
    if (criteria.maxDurationMin !== null && criteria.maxDurationMin > 0) {
      if (item.duration_min === null || item.duration_min > criteria.maxDurationMin) {
        return false;
      }
    }
    if (criteria.unwatchedByMemberIds.length > 0) {
      const unwatchedByAll = criteria.unwatchedByMemberIds.every((memberId) =>
        isUnwatchedByMember(item, memberId, items),
      );
      if (!unwatchedByAll) return false;
    }
    return true;
  });

  return deduplicateDvdItemsByTmdbBestQuality(matched);
}

export function pickRandomItem(
  candidates: DvdItemWithDetails[],
  excludeId?: string | null,
  rng: () => number = Math.random,
): DvdItemWithDetails | null {
  if (candidates.length === 0) return null;
  if (candidates.length === 1) return candidates[0];
  const pool = excludeId
    ? candidates.filter((c) => c.id !== excludeId)
    : candidates;
  const effectivePool = pool.length > 0 ? pool : candidates;
  const idx = Math.min(
    effectivePool.length - 1,
    Math.max(0, Math.floor(rng() * effectivePool.length)),
  );
  return effectivePool[idx];
}

// =============================================================================
// Collaborative family random pool
// =============================================================================

export interface FamilyPoolItemSummary {
  item: DvdItemWithDetails;
  memberIds: string[];
  weight: number;
  pooledItemIds: string[];
}

export interface FamilyPoolMemberCount {
  member: DvdMember;
  count: number;
}

export interface FamilyPoolSummary {
  entries: FamilyPoolItemSummary[];
  memberCounts: FamilyPoolMemberCount[];
  totalVotes: number;
}

export function buildFamilyPoolSummary(
  poolEntries: DvdRandomPoolEntry[],
  items: DvdItemWithDetails[],
  members: DvdMember[],
): FamilyPoolSummary {
  const itemMap = new Map(items.map((it) => [it.id, it]));
  const memberOrder = new Map(members.map((m, idx) => [m.id, idx]));
  const memberVoteMap = new Map<string, number>();
  for (const m of members) memberVoteMap.set(m.id, 0);

  const grouped = new Map<
    string,
    {
      bestItem: DvdItemWithDetails;
      memberSet: Set<string>;
      pooledItemIds: Set<string>;
    }
  >();

  for (const entry of poolEntries) {
    const item = itemMap.get(entry.item_id);
    if (!item || !memberOrder.has(entry.member_id)) {
      continue;
    }
    const normalizedTmdb = normalizeValidTmdbId(item.tmdb_id);
    const groupKey =
      normalizedTmdb !== null ? `tmdb:${normalizedTmdb}` : `id:${item.id}`;

    let group = grouped.get(groupKey);
    if (!group) {
      group = {
        bestItem: item,
        memberSet: new Set<string>(),
        pooledItemIds: new Set<string>(),
      };
      grouped.set(groupKey, group);
    } else {
      const candidateRank = rankDvdQuality(item);
      const existingRank = rankDvdQuality(group.bestItem);
      if (
        candidateRank > existingRank ||
        (candidateRank === existingRank &&
          group.bestItem.presence_status !== 'on_shelf' &&
          item.presence_status === 'on_shelf')
      ) {
        group.bestItem = item;
      }
    }

    group.pooledItemIds.add(item.id);
    if (!group.memberSet.has(entry.member_id)) {
      group.memberSet.add(entry.member_id);
      memberVoteMap.set(
        entry.member_id,
        (memberVoteMap.get(entry.member_id) ?? 0) + 1,
      );
    }
  }

  let totalVotes = 0;
  const entries: FamilyPoolItemSummary[] = [];
  for (const group of grouped.values()) {
    const memberIds = Array.from(group.memberSet).sort(
      (a, b) => (memberOrder.get(a) ?? 999) - (memberOrder.get(b) ?? 999),
    );
    totalVotes += memberIds.length;
    entries.push({
      item: group.bestItem,
      memberIds,
      weight: memberIds.length,
      pooledItemIds: Array.from(group.pooledItemIds),
    });
  }

  entries.sort((a, b) => {
    if (b.weight !== a.weight) return b.weight - a.weight;
    return a.item.title_fr.localeCompare(b.item.title_fr, 'fr');
  });

  const memberCounts: FamilyPoolMemberCount[] = members.map((member) => ({
    member,
    count: memberVoteMap.get(member.id) ?? 0,
  }));

  return { entries, memberCounts, totalVotes };
}

export function pickFromFamilyPool(
  entries: FamilyPoolItemSummary[],
  mode: DvdPoolDrawMode,
  excludeId?: string | null,
  rng: () => number = Math.random,
): DvdItemWithDetails | null {
  if (entries.length === 0) return null;
  if (entries.length === 1) return entries[0].item;

  const filtered = excludeId
    ? entries.filter((e) => e.item.id !== excludeId)
    : entries;
  const pool = filtered.length > 0 ? filtered : entries;

  if (mode === 'fair') {
    const idx = Math.min(
      pool.length - 1,
      Math.max(0, Math.floor(rng() * pool.length)),
    );
    return pool[idx].item;
  }

  const totalWeight = pool.reduce(
    (sum, entry) => sum + Math.max(1, entry.weight),
    0,
  );
  const clampedRng = Math.min(0.999999999, Math.max(0, rng()));
  let cursor = clampedRng * totalWeight;
  for (const entry of pool) {
    cursor -= Math.max(1, entry.weight);
    if (cursor < 0) return entry.item;
  }
  return pool[pool.length - 1].item;
}

// =============================================================================
// Suggestions & Duplicate detection
// =============================================================================

export interface CatalogSuggestions {
  actors: string[];
  directors: string[];
  genres: string[];
  languages: string[];
  sourceNotes: string[];
  borrowers: string[];
}

export function extractCatalogSuggestions(
  items: DvdItemWithDetails[],
): CatalogSuggestions {
  const pushUnique = (map: Map<string, string>, raw: string | null | undefined) => {
    const trimmed = (raw ?? '').trim();
    if (!trimmed) return;
    const key = normalizeSearchText(trimmed);
    if (!map.has(key)) map.set(key, trimmed);
  };

  const actors = new Map<string, string>();
  const directors = new Map<string, string>();
  const genres = new Map<string, string>();
  const languages = new Map<string, string>();
  const sourceNotes = new Map<string, string>();
  const borrowers = new Map<string, string>();

  for (const item of items) {
    pushUnique(directors, item.director);
    pushUnique(sourceNotes, item.source_note);
    pushUnique(borrowers, item.loaned_to);
    for (const actor of item.cast_members) pushUnique(actors, actor);
    for (const genre of item.genres) pushUnique(genres, genre);
    for (const lang of item.languages) pushUnique(languages, lang);
    for (const s of item.seasons) pushUnique(borrowers, s.loaned_to);
  }

  const sortMap = (map: Map<string, string>) =>
    Array.from(map.values()).sort((a, b) => a.localeCompare(b, 'fr'));

  return {
    actors: sortMap(actors),
    directors: sortMap(directors),
    genres: sortMap(genres),
    languages: sortMap(languages),
    sourceNotes: sortMap(sourceNotes),
    borrowers: sortMap(borrowers),
  };
}

function normalizeValidTmdbId(
  tmdbId: number | null | undefined,
): number | null {
  if (typeof tmdbId !== 'number' || !Number.isFinite(tmdbId) || tmdbId <= 0) {
    return null;
  }
  return Math.round(tmdbId);
}

/**
 * Returns every item sharing the exact same valid tmdb_id (excluding excludeId if provided).
 */
export function findDvdItemsByTmdbId<T extends Pick<DvdItem, 'id' | 'tmdb_id'>>(
  items: readonly T[],
  tmdbId: number | null | undefined,
  excludeId?: string | null,
): T[] {
  const target = normalizeValidTmdbId(tmdbId);
  if (target === null) return [];
  return items.filter(
    (item) =>
      normalizeValidTmdbId(item.tmdb_id) === target &&
      (!excludeId || item.id !== excludeId),
  );
}

/**
 * Returns the number of copies per valid tmdb_id (used for the ×2 / ×N badge).
 */
export function getDvdDuplicateCountMap(
  items: readonly Pick<DvdItem, 'tmdb_id'>[],
): Map<number, number> {
  const counts = new Map<number, number>();
  for (const item of items) {
    const id = normalizeValidTmdbId(item.tmdb_id);
    if (id === null) continue;
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return counts;
}

/**
 * Ranks support quality: 4K (3) > Blu-ray (2) > DVD / Coffret (1) > streaming_only (0).
 */
export function rankDvdQuality(
  item: Pick<DvdItem, 'ownership_type' | 'format'>,
): number {
  if (item.ownership_type === 'streaming_only') return 0;
  switch (item.format) {
    case '4K':
      return 3;
    case 'Blu-ray':
      return 2;
    case 'DVD':
    case 'Coffret':
      return 1;
    default:
      return 0;
  }
}

/**
 * Returns watches linked to item.id OR any other item sharing the same tmdb_id,
 * deduplicated by watch row ID.
 */
export function getWatchesForItemOrTmdb(
  item: Pick<DvdItem, 'id' | 'tmdb_id'>,
  allItems: readonly Pick<DvdItem, 'id' | 'tmdb_id'>[],
  allWatches: readonly DvdWatch[],
): DvdWatch[] {
  const relatedIds = new Set<string>([item.id]);
  for (const other of findDvdItemsByTmdbId(allItems, item.tmdb_id, item.id)) {
    relatedIds.add(other.id);
  }

  const seenWatchIds = new Set<string>();
  const result: DvdWatch[] = [];
  for (const w of allWatches) {
    if (!relatedIds.has(w.item_id) || seenWatchIds.has(w.id)) continue;
    seenWatchIds.add(w.id);
    result.push(w);
  }
  return result;
}

/**
 * Builds the updateDvdItem payload to convert an existing streaming_only item
 * into a physical item while preserving its ID, seasons IDs, and all dvd_watches.
 */
export function buildConvertedPhysicalInput(
  existingStreamingItem: DvdItemWithDetails,
  physicalPayload: DvdItemInput,
): DvdItemInput {
  const base = dvdItemToInput(existingStreamingItem);
  const existingSeasonByNumber = new Map(
    existingStreamingItem.seasons.map((s) => [s.season_number, s]),
  );

  const nextSeasons =
    physicalPayload.media_type === 'series'
      ? (physicalPayload.seasons.length > 0
          ? physicalPayload.seasons
          : base.seasons
        ).map((s) => {
          const match = existingSeasonByNumber.get(s.season_number);
          return {
            ...s,
            id: match?.id ?? s.id,
            owner_member_ids:
              s.owner_member_ids !== undefined
                ? [...s.owner_member_ids]
                : match
                  ? [...match.owner_member_ids]
                  : [],
          };
        })
      : [];

  return {
    ...base,
    media_type: physicalPayload.media_type,
    ownership_type: 'physical',
    source_note: null,
    title_fr: physicalPayload.title_fr.trim() || base.title_fr,
    title_original: physicalPayload.title_original ?? base.title_original,
    year: physicalPayload.year ?? base.year,
    director: physicalPayload.director ?? base.director,
    cast_members:
      physicalPayload.cast_members.length > 0
        ? [...physicalPayload.cast_members]
        : base.cast_members,
    genres:
      physicalPayload.genres.length > 0
        ? [...physicalPayload.genres]
        : base.genres,
    duration_min: physicalPayload.duration_min ?? base.duration_min,
    format: physicalPayload.format,
    languages:
      physicalPayload.languages.length > 0
        ? [...physicalPayload.languages]
        : base.languages,
    synopsis: physicalPayload.synopsis ?? base.synopsis,
    poster_url: physicalPayload.poster_url ?? base.poster_url,
    tmdb_id: physicalPayload.tmdb_id ?? base.tmdb_id,
    barcode: physicalPayload.barcode ?? base.barcode,
    location_id: physicalPayload.location_id,
    shelf_level: physicalPayload.location_id ? physicalPayload.shelf_level : null,
    shelf_order: physicalPayload.shelf_order ?? base.shelf_order,
    presence_status: 'on_shelf',
    loaned_to: null,
    loaned_at: null,
    owner_member_ids:
      physicalPayload.owner_member_ids !== undefined
        ? [...physicalPayload.owner_member_ids]
        : [...existingStreamingItem.owner_member_ids],
    is_exact: true,
    note: physicalPayload.note ?? base.note,
    seasons: nextSeasons,
  };
}

export function findProbableDuplicate(
  candidate: { title_fr: string; year: number | null; tmdb_id?: number | null },
  existingItems: DvdItem[],
): DvdItem | null {
  const candidateTmdbId = normalizeValidTmdbId(candidate.tmdb_id);

  if (candidateTmdbId !== null) {
    const byTmdb = findDvdItemsByTmdbId(existingItems, candidateTmdbId);
    if (byTmdb.length > 0) {
      return byTmdb[0];
    }
  }

  const targetTitle = normalizeSearchText(candidate.title_fr);
  if (!targetTitle) return null;

  for (const item of existingItems) {
    // If both entries have a distinct tmdb_id, they are different works (e.g. remakes)
    if (candidateTmdbId !== null && item.tmdb_id !== null) continue;
    if (normalizeSearchText(item.title_fr) !== targetTitle) continue;
    if (
      candidate.year === null ||
      item.year === null ||
      candidate.year === item.year
    ) {
      return item;
    }
  }
  return null;
}

export function formatDuration(durationMin: number | null): string | null {
  if (!durationMin || durationMin <= 0) return null;
  const h = Math.floor(durationMin / 60);
  const m = durationMin % 60;
  if (h === 0) return `${m} min`;
  if (m === 0) return `${h}h`;
  return `${h}h${String(m).padStart(2, '0')}`;
}

export function formatFrenchDateShort(isoDate: string | null): string {
  if (!isoDate) return 'Date inconnue';
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate.trim());
  if (!match) return isoDate;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

// =============================================================================
// Lists Helpers (Temporary & Permanent kept strictly separate)
// =============================================================================

export interface GroupedTempListItem {
  item: DvdItemWithDetails;
  addedByMemberIds: string[];
  entryIds: string[];
  firstCreatedAt: string;
}

/**
 * Groups duplicate rows for the same item_id inside a temporary list into a
 * single card entry while preserving chronological contributor order.
 */
export function groupTempListItems(
  listItems: DvdTempListItem[],
  itemMap: Map<string, DvdItemWithDetails>,
): GroupedTempListItem[] {
  const sorted = [...listItems].sort((a, b) =>
    a.created_at.localeCompare(b.created_at),
  );
  const byItem = new Map<string, GroupedTempListItem>();

  for (const row of sorted) {
    const item = itemMap.get(row.item_id);
    if (!item) continue;
    const existing = byItem.get(row.item_id);
    if (existing) {
      existing.entryIds.push(row.id);
      if (
        row.added_by_member_id &&
        !existing.addedByMemberIds.includes(row.added_by_member_id)
      ) {
        existing.addedByMemberIds.push(row.added_by_member_id);
      }
    } else {
      byItem.set(row.item_id, {
        item,
        addedByMemberIds: row.added_by_member_id ? [row.added_by_member_id] : [],
        entryIds: [row.id],
        firstCreatedAt: row.created_at,
      });
    }
  }

  return Array.from(byItem.values());
}

export interface ResolvedPermListItem {
  entryId: string;
  item: DvdItemWithDetails;
  createdAt: string;
}

/**
 * Resolves items inside a permanent list without contributor/guest-member logic.
 */
export function buildPermListItems(
  listItems: DvdPermListItem[],
  itemMap: Map<string, DvdItemWithDetails>,
): ResolvedPermListItem[] {
  const sorted = [...listItems].sort((a, b) =>
    a.created_at.localeCompare(b.created_at),
  );
  const resolved: ResolvedPermListItem[] = [];
  const seen = new Set<string>();

  for (const row of sorted) {
    if (seen.has(row.item_id)) continue;
    const item = itemMap.get(row.item_id);
    if (!item) continue;
    seen.add(row.item_id);
    resolved.push({
      entryId: row.id,
      item,
      createdAt: row.created_at,
    });
  }

  return resolved;
}

// =============================================================================
// Wishlist Helpers (PIN validation, secret purchase visibility, conversion)
// =============================================================================

export const WISHLIST_PIN_REGEX = /^[0-9]{4}$/;

export function isValidWishlistPin(pin: string): boolean {
  return WISHLIST_PIN_REGEX.test(pin.trim());
}

export function getWishlistSessionKey(memberId: string): string {
  return `dvd_wishlist_unlocked_${memberId}`;
}

export interface WishlistItemVisibility {
  canSeePurchaseState: boolean;
  showAsPurchased: boolean;
  visiblePurchasedByMemberId: string | null;
}

/**
 * Enforces the secret "Acheté · Chut" rule:
 * - For the member who added the item: ZERO indication of purchase state.
 * - For every other member: shows purchased state, buyer, and toggle button.
 */
export function getWishlistItemVisibility(
  item: Pick<
    DvdWishlistItem,
    'added_by_member_id' | 'is_purchased' | 'purchased_by_member_id'
  >,
  activeMemberId: string | null | undefined,
): WishlistItemVisibility {
  const isOwner = Boolean(
    activeMemberId &&
      item.added_by_member_id &&
      activeMemberId === item.added_by_member_id,
  );
  if (isOwner) {
    return {
      canSeePurchaseState: false,
      showAsPurchased: false,
      visiblePurchasedByMemberId: null,
    };
  }
  const showAsPurchased = Boolean(item.is_purchased);
  return {
    canSeePurchaseState: true,
    showAsPurchased,
    visiblePurchasedByMemberId: showAsPurchased
      ? item.purchased_by_member_id
      : null,
  };
}

export function wishlistItemToDvdPrefill(
  item: DvdWishlistItem,
): Partial<DvdItemInput> {
  const format =
    item.format_wanted === 'DVD' ||
    item.format_wanted === 'Blu-ray' ||
    item.format_wanted === '4K'
      ? item.format_wanted
      : 'DVD';
  return {
    media_type: item.media_type,
    ownership_type: 'physical',
    title_fr: item.title_fr,
    title_original: item.title_original,
    year: item.year,
    director: item.director,
    cast_members: [...item.cast_members],
    genres: [...item.genres],
    duration_min: item.duration_min,
    languages: [...item.languages],
    poster_url: item.poster_url,
    synopsis: item.synopsis,
    format,
    owner_member_ids: item.added_by_member_id ? [item.added_by_member_id] : [],
    is_exact: true,
    note: item.note,
  };
}

export interface WishlistFilterOptions {
  query: string;
  memberId: string; // 'all' or specific member id
  sortBy: DvdWishlistSortOption;
  hidePurchased?: boolean;
  activeMemberId?: string | null;
}

export function filterAndSortWishlistItems(
  items: DvdWishlistItem[],
  options: WishlistFilterOptions,
): DvdWishlistItem[] {
  const queryNorm = normalizeSearchText(options.query);

  return items
    .filter((item) => {
      if (
        options.memberId !== 'all' &&
        item.added_by_member_id !== options.memberId
      ) {
        return false;
      }
      if (options.hidePurchased) {
        const vis = getWishlistItemVisibility(item, options.activeMemberId);
        if (vis.showAsPurchased) return false;
      }
      if (queryNorm) {
        const haystack = [
          item.title_fr,
          item.title_original ?? '',
          item.director ?? '',
          ...item.cast_members,
          ...item.genres,
          item.note ?? '',
        ]
          .map(normalizeSearchText)
          .join(' ');
        if (!haystack.includes(queryNorm)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (options.sortBy === 'oldest') {
        const cmp = a.created_at.localeCompare(b.created_at);
        if (cmp !== 0) return cmp;
      } else if (options.sortBy === 'title_asc') {
        const cmp = a.title_fr.localeCompare(b.title_fr, 'fr');
        if (cmp !== 0) return cmp;
      } else if (options.sortBy === 'year_desc') {
        const ya = a.year;
        const yb = b.year;
        if (ya !== null && yb === null) return -1;
        if (ya === null && yb !== null) return 1;
        if (ya !== null && yb !== null && yb !== ya) return yb - ya;
        return a.title_fr.localeCompare(b.title_fr, 'fr');
      } else {
        // 'newest' (default)
        const cmp = b.created_at.localeCompare(a.created_at);
        if (cmp !== 0) return cmp;
      }
      return a.title_fr.localeCompare(b.title_fr, 'fr');
    });
}

// =============================================================================
// Ownership & Physical Collection Stats (multi-owner, 1 season = 1 series)
// =============================================================================

export function hasBoxsetCommonFieldsChanged(
  original: Pick<
    DvdItem,
    'format' | 'barcode' | 'location_id' | 'shelf_level' | 'owner_member_ids'
  >,
  next: Pick<
    DvdItemInput,
    'format' | 'barcode' | 'location_id' | 'shelf_level' | 'owner_member_ids'
  >,
): boolean {
  const normText = (v: string | null | undefined) => (v ?? '').trim();
  const nextLoc = normText(next.location_id) || null;
  const origLoc = normText(original.location_id) || null;
  const nextLevel = nextLoc ? (next.shelf_level ?? null) : null;
  const origLevel = origLoc ? (original.shelf_level ?? null) : null;

  return (
    original.format !== next.format ||
    normText(original.barcode) !== normText(next.barcode) ||
    origLoc !== nextLoc ||
    origLevel !== nextLevel ||
    !areOwnerListsEqual(original.owner_member_ids, next.owner_member_ids)
  );
}

export function evaluateBoxsetMovieLink(
  candidate: Pick<DvdItem, 'boxset_id' | 'owner_member_ids'>,
  targetBoxsetId: string | null,
  targetOwners: readonly string[],
): { inOtherBoxset: boolean; ownersDiffer: boolean } {
  const inOtherBoxset = Boolean(
    candidate.boxset_id &&
      (!targetBoxsetId || candidate.boxset_id !== targetBoxsetId),
  );
  const ownersDiffer = !areOwnerListsEqual(
    candidate.owner_member_ids,
    targetOwners,
  );
  return { inOtherBoxset, ownersDiffer };
}

export interface BoxsetDraftAnalysis {
  toAdd: string[];
  toRemove: string[];
  detachCurrentItem: boolean;
  finalMovieCount: number;
  currentBoxsetDissolved: boolean;
  dissolvedOriginBoxsetIds: string[];
  moviesChanged: boolean;
}

export function analyzeBoxsetDraftChanges(params: {
  currentItemId: string;
  currentBoxsetId: string | null;
  boxsetActive: boolean;
  initialOtherMovieIds: readonly string[];
  draftOtherMovieIds: readonly string[];
  allItems: readonly Pick<DvdItem, 'id' | 'media_type' | 'boxset_id'>[];
}): BoxsetDraftAnalysis {
  const {
    currentItemId,
    currentBoxsetId,
    boxsetActive,
    initialOtherMovieIds,
    draftOtherMovieIds,
    allItems,
  } = params;

  const normalizeOtherIds = (ids: readonly string[]) =>
    Array.from(new Set(ids.filter((id) => Boolean(id) && id !== currentItemId)));

  const initialUnique = normalizeOtherIds(initialOtherMovieIds);
  const draftUnique = normalizeOtherIds(draftOtherMovieIds);
  const initialSet = new Set(initialUnique);
  const draftSet = new Set(draftUnique);

  const moviesChanged =
    initialUnique.slice().sort().join(',') !==
    draftUnique.slice().sort().join(',');

  if (!boxsetActive) {
    return {
      toAdd: [],
      toRemove: [],
      detachCurrentItem: Boolean(currentBoxsetId),
      finalMovieCount: 0,
      currentBoxsetDissolved: Boolean(currentBoxsetId && initialSet.size <= 1),
      dissolvedOriginBoxsetIds: [],
      moviesChanged,
    };
  }

  const toAdd = draftUnique.filter((id) => !initialSet.has(id));
  const toRemove = initialUnique.filter((id) => !draftSet.has(id));
  const finalMovieCount = 1 + draftUnique.length;
  const currentBoxsetDissolved = Boolean(
    currentBoxsetId && finalMovieCount <= 1,
  );

  // Predict dissolution of origin boxsets for movies moved in via toAdd
  const itemById = new Map(allItems.map((it) => [it.id, it]));
  const movedOutByOriginBoxset = new Map<string, number>();
  for (const movieId of toAdd) {
    const originBoxsetId = itemById.get(movieId)?.boxset_id ?? null;
    if (!originBoxsetId || originBoxsetId === currentBoxsetId) continue;
    movedOutByOriginBoxset.set(
      originBoxsetId,
      (movedOutByOriginBoxset.get(originBoxsetId) ?? 0) + 1,
    );
  }

  const dissolvedOriginBoxsetIds: string[] = [];
  for (const [originBoxsetId, movedOutCount] of movedOutByOriginBoxset) {
    const totalInOrigin = allItems.filter(
      (it) => it.media_type === 'movie' && it.boxset_id === originBoxsetId,
    ).length;
    if (totalInOrigin - movedOutCount <= 1) {
      dissolvedOriginBoxsetIds.push(originBoxsetId);
    }
  }

  return {
    toAdd,
    toRemove,
    detachCurrentItem: false,
    finalMovieCount,
    currentBoxsetDissolved,
    dissolvedOriginBoxsetIds,
    moviesChanged,
  };
}

export function normalizeOwnerMemberIds(
  rawIds: unknown,
  legacySingleId?: unknown,
): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  if (Array.isArray(rawIds)) {
    for (const entry of rawIds) {
      if (typeof entry !== 'string') continue;
      const clean = entry.trim();
      if (!clean || seen.has(clean)) continue;
      seen.add(clean);
      result.push(clean);
    }
  }
  if (result.length === 0 && typeof legacySingleId === 'string') {
    const clean = legacySingleId.trim();
    if (clean) result.push(clean);
  }
  return result;
}

export function areOwnerListsEqual(
  a: readonly string[] | undefined,
  b: readonly string[] | undefined,
): boolean {
  const normA = Array.from(new Set((a ?? []).map((s) => s.trim()).filter(Boolean))).sort();
  const normB = Array.from(new Set((b ?? []).map((s) => s.trim()).filter(Boolean))).sort();
  if (normA.length !== normB.length) return false;
  for (let i = 0; i < normA.length; i += 1) {
    if (normA[i] !== normB[i]) return false;
  }
  return true;
}

export function toggleOwnerMemberId(
  current: readonly string[],
  memberId: string,
): string[] {
  const clean = normalizeOwnerMemberIds(current);
  if (clean.includes(memberId)) {
    return clean.filter((id) => id !== memberId);
  }
  return [...clean, memberId];
}

export function getEffectiveSeasonOwners(
  item: Pick<DvdItem, 'owner_member_ids'>,
  season: Pick<DvdSeason, 'owner_member_ids'>,
): string[] {
  return season.owner_member_ids.length > 0
    ? season.owner_member_ids
    : item.owner_member_ids;
}

export interface DvdOwnerStatRow {
  memberId: string | null;
  name: string;
  color: string | null;
  movies: number;
  series: number;
  total: number;
}

export interface DvdCollectionStatsResult {
  members: DvdOwnerStatRow[];
  family: DvdOwnerStatRow;
  total: {
    movies: number;
    series: number;
    total: number;
  };
  hasSharedOwnership: boolean;
}

/**
 * Computes physical collection counts per family member + "Famille / Commun" + unique grand total.
 * Rules:
 * - Only physical items (ownership_type === 'physical'); streaming items are excluded.
 * - Each physical movie counts as +1 for EVERY owner listed in owner_member_ids (or Famille if empty).
 * - Each physical series with seasons counts 1 unit per season, attributed to every owner in
 *   season.owner_member_ids (inheriting item.owner_member_ids when empty).
 * - Each physical series with no seasons counts as 1 unit using item.owner_member_ids.
 * - The grand total counts each physical unit ONCE (no double counting on co-owned items).
 */
export function computeMemberCollectionStats(
  items: readonly DvdItem[],
  seasons: readonly DvdSeason[],
  members: readonly DvdMember[],
): DvdCollectionStatsResult {
  const seasonsByItem = new Map<string, DvdSeason[]>();
  for (const season of seasons) {
    const list = seasonsByItem.get(season.item_id) ?? [];
    list.push(season);
    seasonsByItem.set(season.item_id, list);
  }

  const memberRows: DvdOwnerStatRow[] = members.map((m) => ({
    memberId: m.id,
    name: m.name,
    color: m.color,
    movies: 0,
    series: 0,
    total: 0,
  }));
  const rowByMemberId = new Map(memberRows.map((r) => [r.memberId!, r]));

  const family: DvdOwnerStatRow = {
    memberId: null,
    name: 'Famille / Commun',
    color: null,
    movies: 0,
    series: 0,
    total: 0,
  };

  let uniqueMovies = 0;
  let uniqueSeries = 0;
  let hasSharedOwnership = false;

  const creditUnit = (ownerIds: readonly string[], field: 'movies' | 'series') => {
    if (field === 'movies') uniqueMovies += 1;
    else uniqueSeries += 1;

    const validIds: string[] = [];
    const seen = new Set<string>();
    for (const id of ownerIds) {
      if (seen.has(id) || !rowByMemberId.has(id)) continue;
      seen.add(id);
      validIds.push(id);
    }

    if (validIds.length === 0) {
      family[field] += 1;
      return;
    }
    if (validIds.length > 1) {
      hasSharedOwnership = true;
    }
    for (const id of validIds) {
      rowByMemberId.get(id)![field] += 1;
    }
  };

  for (const item of items) {
    if (item.media_type === 'movie') {
      if (item.ownership_type !== 'physical') continue;
      creditUnit(item.owner_member_ids, 'movies');
    } else {
      const itemSeasons = seasonsByItem.get(item.id) ?? [];
      if (itemSeasons.length > 0) {
        for (const s of itemSeasons) {
          if (getEffectiveSeasonOwnership(item, s) !== 'physical') continue;
          creditUnit(getEffectiveSeasonOwners(item, s), 'series');
        }
      } else if (item.ownership_type === 'physical') {
        creditUnit(item.owner_member_ids, 'series');
      }
    }
  }

  family.total = family.movies + family.series;
  for (const row of memberRows) {
    row.total = row.movies + row.series;
  }

  return {
    members: memberRows,
    family,
    total: {
      movies: uniqueMovies,
      series: uniqueSeries,
      total: uniqueMovies + uniqueSeries,
    },
    hasSharedOwnership,
  };
}
