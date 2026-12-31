import type { DvdItemInput, DvdSeasonInput } from './types';

function normText(value: string | null | undefined): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim().replace(/\s+/g, ' ');
  return trimmed.length > 0 ? trimmed : null;
}

function normMultiline(value: string | null | undefined): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function normInt(value: number | null | undefined): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return Math.round(value);
}

function normStringList(list: readonly string[] | null | undefined): string[] {
  if (!Array.isArray(list)) return [];
  const seen = new Set<string>();
  const normalized: string[] = [];
  for (const entry of list) {
    if (typeof entry !== 'string') continue;
    const trimmed = entry.trim().replace(/\s+/g, ' ');
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    normalized.push(key);
  }
  return normalized.sort((a, b) => a.localeCompare(b));
}

function normOrderedStringList(
  list: readonly string[] | null | undefined,
): string[] {
  if (!Array.isArray(list)) return [];
  const seen = new Set<string>();
  const normalized: string[] = [];
  for (const entry of list) {
    if (typeof entry !== 'string') continue;
    const trimmed = entry.trim().replace(/\s+/g, ' ');
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    normalized.push(key);
  }
  return normalized;
}

function normSeasons(
  seasons: readonly DvdSeasonInput[] | null | undefined,
): Array<{
  season_number: number;
  episode_count: number;
  year: number | null;
  poster_url: string | null;
  ownership_type: 'physical' | 'streaming_only' | null;
  owner_member_ids: string[];
}> {
  if (!Array.isArray(seasons)) return [];
  return seasons
    .map((s) => ({
      season_number: Math.max(1, Math.round(s.season_number || 1)),
      episode_count: Math.max(1, Math.round(s.episode_count || 1)),
      year: normInt(s.year),
      poster_url: normText(s.poster_url),
      ownership_type: s.ownership_type ?? null,
      owner_member_ids: normStringList(s.owner_member_ids),
    }))
    .sort((a, b) => {
      if (a.season_number !== b.season_number) {
        return a.season_number - b.season_number;
      }
      if (a.episode_count !== b.episode_count) {
        return a.episode_count - b.episode_count;
      }
      return (a.year ?? 0) - (b.year ?? 0);
    });
}

export function canonicalizeDvdItemInput(input: DvdItemInput) {
  const isPhysical = input.ownership_type === 'physical';
  const presence = isPhysical ? input.presence_status : 'on_shelf';

  return {
    media_type: input.media_type,
    ownership_type: input.ownership_type,
    source_note: isPhysical ? null : normText(input.source_note),
    title_fr: normText(input.title_fr),
    title_original: normText(input.title_original),
    year: normInt(input.year),
    director: normText(input.director),
    cast_members: normOrderedStringList(input.cast_members),
    genres: normStringList(input.genres),
    duration_min: normInt(input.duration_min),
    format: input.format,
    languages: normStringList(input.languages),
    synopsis: normMultiline(input.synopsis),
    poster_url: normText(input.poster_url),
    tmdb_id: normInt(input.tmdb_id),
    barcode: normText(input.barcode),
    location_id: isPhysical ? normText(input.location_id) : null,
    shelf_level:
      isPhysical && normText(input.location_id) ? normInt(input.shelf_level) : null,
    presence_status: presence,
    loaned_to:
      isPhysical && presence === 'loaned' ? normText(input.loaned_to) : null,
    loaned_at:
      isPhysical && presence === 'loaned' ? normText(input.loaned_at) : null,
    owner_member_ids: normStringList(input.owner_member_ids),
    note: normMultiline(input.note),
    seasons: input.media_type === 'series' ? normSeasons(input.seasons) : [],
  };
}

export function serializeDvdItemSnapshot(input: DvdItemInput): string {
  return JSON.stringify(canonicalizeDvdItemInput(input));
}

export function isDvdItemFormDirty(
  current: DvdItemInput | null,
  initial: DvdItemInput | null,
  options?: { forceDirty?: boolean },
): boolean {
  if (options?.forceDirty) return true;
  if (!current || !initial) return false;
  return serializeDvdItemSnapshot(current) !== serializeDvdItemSnapshot(initial);
}

export interface DvdWatchEditValue {
  watched_date: string | null;
  unknown_date: boolean;
  rating: number | null;
  comment: string;
}

export function canonicalizeDvdWatchEditValue(value: DvdWatchEditValue) {
  const rating =
    typeof value.rating === 'number' &&
    Number.isFinite(value.rating) &&
    value.rating >= 1 &&
    value.rating <= 5
      ? Math.round(value.rating)
      : null;

  return {
    watched_date: value.unknown_date ? null : normText(value.watched_date),
    rating,
    comment: normMultiline(value.comment),
  };
}

export function isDvdWatchFormDirty(
  current: DvdWatchEditValue | null,
  initial: DvdWatchEditValue | null,
): boolean {
  if (!current || !initial) return false;
  return (
    JSON.stringify(canonicalizeDvdWatchEditValue(current)) !==
    JSON.stringify(canonicalizeDvdWatchEditValue(initial))
  );
}
