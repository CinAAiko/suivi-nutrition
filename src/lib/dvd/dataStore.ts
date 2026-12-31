import { generateClientId } from '@/lib/nutrition';
import { getSupabaseClient, isSupabaseConfigured } from '@/lib/supabase';
import {
  fetchAllRows,
  insertInChunks,
  type TransferClientLike,
} from '@/lib/supabaseTransfer';
import { normalizeOwnerMemberIds } from './domain';
import {
  DVD_FORMATS,
  DVD_STORAGE_KEYS,
  type DvdBackupPayload,
  type DvdBoxset,
  type DvdBoxsetInput,
  type DvdFormat,
  type DvdItem,
  type DvdItemInput,
  type DvdItemWithDetails,
  type DvdLocation,
  type DvdLogWatchPayload,
  type DvdMember,
  type DvdOwnershipType,
  type DvdPermList,
  type DvdPermListItem,
  type DvdPermListWithDetails,
  type DvdPresencePatch,
  type DvdPresenceStatus,
  type DvdRandomPoolEntry,
  type DvdRoom,
  type DvdSeason,
  type DvdSeasonInput,
  type DvdSeasonPresencePatch,
  type DvdSnapshot,
  type DvdTempList,
  type DvdTempListItem,
  type DvdTempListMember,
  type DvdTempListWithDetails,
  type DvdWatch,
  type DvdWishlistFormat,
  type DvdWishlistInput,
  type DvdWishlistItem,
  type DvdWishlistPriority,
} from './types';

export const dvdStorageMode: 'supabase' | 'local' = isSupabaseConfigured
  ? 'supabase'
  : 'local';

// =============================================================================
// Supabase Error Helpers
// =============================================================================

export function isMissingTableError(err: unknown, tableName?: string): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as Record<string, unknown>;
  const code = typeof e.code === 'string' ? e.code : '';
  const msg = typeof e.message === 'string' ? e.message.toLowerCase() : '';
  const details = typeof e.details === 'string' ? e.details.toLowerCase() : '';
  const isMissingCode = code === '42P01' || code === 'PGRST205';
  const isMissingMsg =
    msg.includes('does not exist') ||
    msg.includes('could not find the table') ||
    msg.includes('schema cache') ||
    details.includes('does not exist');
  if (!isMissingCode && !isMissingMsg) return false;
  if (!tableName) return true;
  const target = tableName.toLowerCase();
  return msg.includes(target) || details.includes(target) || isMissingCode;
}

export function isMissingColumnError(
  err: unknown,
  columnName?: string,
): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as Record<string, unknown>;
  const code = typeof e.code === 'string' ? e.code : '';
  const msg = typeof e.message === 'string' ? e.message.toLowerCase() : '';
  const details = typeof e.details === 'string' ? e.details.toLowerCase() : '';
  const isMissingCode = code === '42703' || code === 'PGRST204';
  const isMissingMsg =
    (msg.includes('column') && msg.includes('does not exist')) ||
    msg.includes('could not find the') ||
    (details.includes('column') && details.includes('does not exist'));
  if (!isMissingCode && !isMissingMsg) return false;
  if (!columnName) return true;
  const target = columnName.toLowerCase();
  return msg.includes(target) || details.includes(target) || isMissingCode;
}

export function formatSupabaseError(table: string, err: unknown): Error {
  if (err instanceof Error && err.message) {
    return err;
  }
  if (err && typeof err === 'object') {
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
    if (parts.length > 0) {
      return new Error(`${table} : ${parts.join(' ')}`);
    }
    try {
      const json = JSON.stringify(err);
      if (json && json !== '{}') {
        return new Error(`${table} : ${json}`);
      }
    } catch {
      // ignore circular JSON
    }
  }
  return new Error(
    `${table} : Erreur Supabase sans détail (vérifiez que la table existe et que les permissions GRANT/RLS sont appliquées).`,
  );
}

// =============================================================================
// LocalStorage Database (dvd_local_db_v1)
// =============================================================================

interface DvdLocalDb {
  dvd_members: DvdMember[];
  dvd_rooms: DvdRoom[];
  dvd_locations: DvdLocation[];
  dvd_boxsets: DvdBoxset[];
  dvd_items: DvdItem[];
  dvd_seasons: DvdSeason[];
  dvd_watches: DvdWatch[];
  dvd_random_pool: DvdRandomPoolEntry[];
  dvd_temp_lists: DvdTempList[];
  dvd_temp_list_members: DvdTempListMember[];
  dvd_temp_list_items: DvdTempListItem[];
  dvd_perm_lists: DvdPermList[];
  dvd_perm_list_items: DvdPermListItem[];
  dvd_wishlist: DvdWishlistItem[];
}

const SEED_MEMBERS: Array<{ id: string; name: string; color: string }> = [
  { id: '10000000-0000-4000-8000-000000000001', name: 'Membre 1', color: '#f59e0b' },
  { id: '10000000-0000-4000-8000-000000000002', name: 'Membre 2', color: '#38bdf8' },
  { id: '10000000-0000-4000-8000-000000000003', name: 'Membre 3', color: '#10b981' },
  { id: '10000000-0000-4000-8000-000000000004', name: 'Membre 4', color: '#f43f5e' },
];

function hasBrowserStorage(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.localStorage?.getItem === 'function' &&
    typeof window.localStorage?.setItem === 'function'
  );
}

function createInitialLocalDb(): DvdLocalDb {
  const now = new Date().toISOString();
  return {
    dvd_members: SEED_MEMBERS.map((m) => ({
      id: m.id,
      name: m.name,
      color: m.color,
      created_at: now,
    })),
    dvd_rooms: [],
    dvd_locations: [],
    dvd_boxsets: [],
    dvd_items: [],
    dvd_seasons: [],
    dvd_watches: [],
    dvd_random_pool: [],
    dvd_temp_lists: [],
    dvd_temp_list_members: [],
    dvd_temp_list_items: [],
    dvd_perm_lists: [],
    dvd_perm_list_items: [],
    dvd_wishlist: [],
  };
}

let inMemoryFallbackDb: DvdLocalDb | null = null;

function readLocalDb(): DvdLocalDb {
  if (!hasBrowserStorage()) {
    if (!inMemoryFallbackDb) {
      inMemoryFallbackDb = createInitialLocalDb();
    }
    return inMemoryFallbackDb;
  }

  const raw = window.localStorage.getItem(DVD_STORAGE_KEYS.localDb);
  if (!raw) {
    const initial = createInitialLocalDb();
    writeLocalDb(initial);
    return initial;
  }

  try {
    const parsed = JSON.parse(raw) as Partial<DvdLocalDb>;
    const db: DvdLocalDb = {
      dvd_members: Array.isArray(parsed.dvd_members)
        ? parsed.dvd_members.map((m) => normalizeMember(m as unknown as Record<string, unknown>))
        : [],
      dvd_rooms: Array.isArray(parsed.dvd_rooms)
        ? parsed.dvd_rooms.map((r) => normalizeRoom(r as unknown as Record<string, unknown>))
        : [],
      dvd_locations: Array.isArray(parsed.dvd_locations)
        ? parsed.dvd_locations.map((l) => normalizeLocation(l as unknown as Record<string, unknown>))
        : [],
      dvd_boxsets: Array.isArray(parsed.dvd_boxsets)
        ? parsed.dvd_boxsets.map((b) =>
            normalizeBoxset(b as unknown as Record<string, unknown>),
          )
        : [],
      dvd_items: Array.isArray(parsed.dvd_items)
        ? parsed.dvd_items.map((it) => normalizeItem(it as unknown as Record<string, unknown>))
        : [],
      dvd_seasons: Array.isArray(parsed.dvd_seasons)
        ? parsed.dvd_seasons.map((s) => normalizeSeason(s as unknown as Record<string, unknown>))
        : [],
      dvd_watches: Array.isArray(parsed.dvd_watches)
        ? parsed.dvd_watches.map((w) => normalizeWatch(w as unknown as Record<string, unknown>))
        : [],
      dvd_random_pool: Array.isArray(parsed.dvd_random_pool)
        ? parsed.dvd_random_pool.map((p) =>
            normalizeRandomPoolEntry(p as unknown as Record<string, unknown>),
          )
        : [],
      dvd_temp_lists: Array.isArray(parsed.dvd_temp_lists)
        ? parsed.dvd_temp_lists.map((l) =>
            normalizeTempList(l as unknown as Record<string, unknown>),
          )
        : [],
      dvd_temp_list_members: Array.isArray(parsed.dvd_temp_list_members)
        ? parsed.dvd_temp_list_members.map((m) =>
            normalizeTempListMember(m as unknown as Record<string, unknown>),
          )
        : [],
      dvd_temp_list_items: Array.isArray(parsed.dvd_temp_list_items)
        ? parsed.dvd_temp_list_items.map((it) =>
            normalizeTempListItem(it as unknown as Record<string, unknown>),
          )
        : [],
      dvd_perm_lists: Array.isArray(parsed.dvd_perm_lists)
        ? parsed.dvd_perm_lists.map((l) =>
            normalizePermList(l as unknown as Record<string, unknown>),
          )
        : [],
      dvd_perm_list_items: Array.isArray(parsed.dvd_perm_list_items)
        ? parsed.dvd_perm_list_items.map((it) =>
            normalizePermListItem(it as unknown as Record<string, unknown>),
          )
        : [],
      dvd_wishlist: Array.isArray(parsed.dvd_wishlist)
        ? parsed.dvd_wishlist.map((w) =>
            normalizeWishlistItem(w as unknown as Record<string, unknown>),
          )
        : [],
    };
    if (db.dvd_members.length === 0) {
      const now = new Date().toISOString();
      db.dvd_members = SEED_MEMBERS.map((m) => ({
        id: m.id,
        name: m.name,
        color: m.color,
        created_at: now,
      }));
      writeLocalDb(db);
    }
    return db;
  } catch {
    const initial = createInitialLocalDb();
    writeLocalDb(initial);
    return initial;
  }
}

function writeLocalDb(db: DvdLocalDb): void {
  if (!hasBrowserStorage()) {
    inMemoryFallbackDb = db;
    return;
  }
  window.localStorage.setItem(DVD_STORAGE_KEYS.localDb, JSON.stringify(db));
}

// =============================================================================
// Normalizers
// =============================================================================

function normalizeFormat(value: unknown): DvdFormat {
  if (typeof value === 'string') {
    const found = DVD_FORMATS.find((f) => f === value);
    if (found) return found;
  }
  return 'DVD';
}

function normalizePresence(value: unknown): DvdPresenceStatus {
  if (value === 'loaned' || value === 'missing') return value;
  return 'on_shelf';
}

function normalizeNullablePresence(value: unknown): DvdPresenceStatus | null {
  if (value === 'on_shelf' || value === 'loaned' || value === 'missing') {
    return value;
  }
  return null;
}

function normalizeNullableOwnership(value: unknown): DvdOwnershipType | null {
  if (value === 'physical' || value === 'streaming_only') {
    return value;
  }
  return null;
}

function normalizeStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((entry): entry is string => typeof entry === 'string')
    .map((s) => s.trim())
    .filter(Boolean);
}

function normalizeNullableString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function normalizeNullableInt(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const num = Number(value);
  if (!Number.isFinite(num)) return null;
  return Math.round(num);
}

function normalizeWishlistPin(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return /^[0-9]{4}$/.test(trimmed) ? trimmed : null;
}

function normalizeWishlistFormat(value: unknown): DvdWishlistFormat | null {
  if (
    value === 'DVD' ||
    value === 'Blu-ray' ||
    value === '4K' ||
    value === 'Peu importe'
  ) {
    return value;
  }
  return null;
}

function normalizeMember(row: Record<string, unknown>): DvdMember {
  return {
    id: String(row.id),
    name: String(row.name ?? 'Membre'),
    color: typeof row.color === 'string' && row.color.trim() ? row.color : '#f59e0b',
    wishlist_pin: normalizeWishlistPin(row.wishlist_pin),
    created_at:
      typeof row.created_at === 'string' ? row.created_at : new Date().toISOString(),
  };
}

function normalizeWishlistPriority(value: unknown): DvdWishlistPriority {
  return value === 'high' ? 'high' : 'normal';
}

function normalizeWishlistItem(row: Record<string, unknown>): DvdWishlistItem {
  const dur = normalizeNullableInt(row.duration_min);
  return {
    id: String(row.id),
    title_fr: typeof row.title_fr === 'string' ? row.title_fr.trim() : '',
    title_original: normalizeNullableString(row.title_original),
    media_type: row.media_type === 'series' ? 'series' : 'movie',
    year: normalizeNullableInt(row.year),
    director: normalizeNullableString(row.director),
    cast_members: normalizeStringArray(row.cast_members),
    genres: normalizeStringArray(row.genres),
    duration_min: dur !== null && dur > 0 ? dur : null,
    languages: normalizeStringArray(row.languages),
    poster_url: normalizeNullableString(row.poster_url),
    synopsis: normalizeNullableString(row.synopsis),
    format_wanted: normalizeWishlistFormat(row.format_wanted),
    priority: normalizeWishlistPriority(row.priority),
    added_by_member_id: normalizeNullableString(row.added_by_member_id),
    is_purchased: Boolean(row.is_purchased),
    purchased_by_member_id: normalizeNullableString(row.purchased_by_member_id),
    purchased_at: normalizeNullableString(row.purchased_at),
    note: normalizeNullableString(row.note),
    created_at:
      typeof row.created_at === 'string' ? row.created_at : new Date().toISOString(),
  };
}

function normalizeRoom(row: Record<string, unknown>): DvdRoom {
  return {
    id: String(row.id),
    name: String(row.name ?? 'Pièce'),
    sort_order: normalizeNullableInt(row.sort_order) ?? 0,
    created_at:
      typeof row.created_at === 'string' ? row.created_at : new Date().toISOString(),
  };
}

function normalizeLocation(row: Record<string, unknown>): DvdLocation {
  const shelfCount = normalizeNullableInt(row.shelf_count) ?? 1;
  return {
    id: String(row.id),
    room_id: normalizeNullableString(row.room_id),
    name: String(row.name ?? 'Étagère'),
    shelf_count: Math.max(1, shelfCount),
    sort_order: normalizeNullableInt(row.sort_order) ?? 0,
    created_at:
      typeof row.created_at === 'string' ? row.created_at : new Date().toISOString(),
  };
}

function normalizeBoxset(row: Record<string, unknown>): DvdBoxset {
  const formatVal =
    typeof row.format === 'string' && row.format.trim()
      ? normalizeFormat(row.format)
      : null;
  const shelfLvl = normalizeNullableInt(row.shelf_level);
  const locationId = normalizeNullableString(row.location_id);
  return {
    id: String(row.id),
    name: normalizeNullableString(row.name),
    format: formatVal,
    barcode: normalizeNullableString(row.barcode),
    location_id: locationId,
    shelf_level: locationId && shelfLvl !== null && shelfLvl >= 1 ? shelfLvl : null,
    owner_member_ids: normalizeOwnerMemberIds(row.owner_member_ids),
    note: normalizeNullableString(row.note),
    created_at:
      typeof row.created_at === 'string' ? row.created_at : new Date().toISOString(),
  };
}

function normalizeItem(row: Record<string, unknown>): DvdItem {
  const ownership = row.ownership_type === 'streaming_only' ? 'streaming_only' : 'physical';
  const presence = normalizePresence(row.presence_status);
  return {
    id: String(row.id),
    media_type: row.media_type === 'series' ? 'series' : 'movie',
    ownership_type: ownership,
    source_note:
      ownership === 'streaming_only' ? normalizeNullableString(row.source_note) : null,
    title_fr: String(row.title_fr ?? ''),
    title_original: normalizeNullableString(row.title_original),
    year: normalizeNullableInt(row.year),
    director: normalizeNullableString(row.director),
    cast_members: normalizeStringArray(row.cast_members),
    genres: normalizeStringArray(row.genres),
    duration_min: (() => {
      const d = normalizeNullableInt(row.duration_min);
      return d !== null && d > 0 ? d : null;
    })(),
    format: normalizeFormat(row.format),
    languages: normalizeStringArray(row.languages),
    synopsis: normalizeNullableString(row.synopsis),
    poster_url: normalizeNullableString(row.poster_url),
    tmdb_id: normalizeNullableInt(row.tmdb_id),
    barcode: normalizeNullableString(row.barcode),
    boxset_id:
      row.media_type === 'series' ? null : normalizeNullableString(row.boxset_id),
    location_id:
      ownership === 'physical' ? normalizeNullableString(row.location_id) : null,
    shelf_level:
      ownership === 'physical'
        ? (() => {
            const lvl = normalizeNullableInt(row.shelf_level);
            return lvl !== null && lvl >= 1 ? lvl : null;
          })()
        : null,
    shelf_order:
      ownership === 'physical' ? normalizeNullableInt(row.shelf_order) : null,
    presence_status: ownership === 'physical' ? presence : 'on_shelf',
    loaned_to:
      ownership === 'physical' && presence === 'loaned'
        ? normalizeNullableString(row.loaned_to)
        : null,
    loaned_at:
      ownership === 'physical' && presence === 'loaned'
        ? normalizeNullableString(row.loaned_at)
        : null,
    owner_member_ids: normalizeOwnerMemberIds(
      row.owner_member_ids,
      row.owner_member_id,
    ),
    is_exact: typeof row.is_exact === 'boolean' ? row.is_exact : true,
    note: normalizeNullableString(row.note),
    created_at:
      typeof row.created_at === 'string' ? row.created_at : new Date().toISOString(),
    updated_at:
      typeof row.updated_at === 'string' ? row.updated_at : new Date().toISOString(),
  };
}

function normalizeSeason(row: Record<string, unknown>): DvdSeason {
  const presence = normalizeNullablePresence(row.presence_status);
  return {
    id: String(row.id),
    item_id: String(row.item_id),
    season_number: Math.max(1, normalizeNullableInt(row.season_number) ?? 1),
    episode_count: Math.max(1, normalizeNullableInt(row.episode_count) ?? 1),
    year: normalizeNullableInt(row.year),
    poster_url: normalizeNullableString(row.poster_url),
    ownership_type: normalizeNullableOwnership(row.ownership_type),
    location_id: normalizeNullableString(row.location_id),
    shelf_level: (() => {
      const lvl = normalizeNullableInt(row.shelf_level);
      return lvl !== null && lvl >= 1 ? lvl : null;
    })(),
    presence_status: presence,
    loaned_to: presence === 'loaned' ? normalizeNullableString(row.loaned_to) : null,
    loaned_at: presence === 'loaned' ? normalizeNullableString(row.loaned_at) : null,
    owner_member_ids: normalizeOwnerMemberIds(
      row.owner_member_ids,
      row.owner_member_id,
    ),
  };
}

function normalizeWatch(row: Record<string, unknown>): DvdWatch {
  const rating = normalizeNullableInt(row.rating);
  return {
    id: String(row.id),
    item_id: String(row.item_id),
    season_id: normalizeNullableString(row.season_id),
    episode_number: (() => {
      const ep = normalizeNullableInt(row.episode_number);
      return ep !== null && ep >= 1 ? ep : null;
    })(),
    member_id: String(row.member_id),
    watched_date: normalizeNullableString(row.watched_date),
    rating: rating !== null && rating >= 1 && rating <= 5 ? rating : null,
    comment: normalizeNullableString(row.comment),
    logged_by_member_id: normalizeNullableString(row.logged_by_member_id),
    review_prompt_dismissed: Boolean(row.review_prompt_dismissed),
    created_at:
      typeof row.created_at === 'string' ? row.created_at : new Date().toISOString(),
  };
}

function normalizeRandomPoolEntry(row: Record<string, unknown>): DvdRandomPoolEntry {
  return {
    id: String(row.id),
    item_id: String(row.item_id),
    member_id: String(row.member_id),
    created_at:
      typeof row.created_at === 'string' ? row.created_at : new Date().toISOString(),
  };
}

function normalizeTempList(row: Record<string, unknown>): DvdTempList {
  return {
    id: String(row.id),
    name: typeof row.name === 'string' ? row.name.trim() || 'Liste' : 'Liste',
    owner_member_id: normalizeNullableString(row.owner_member_id),
    hide_authors: Boolean(row.hide_authors),
    created_at:
      typeof row.created_at === 'string' ? row.created_at : new Date().toISOString(),
  };
}

function normalizeTempListMember(row: Record<string, unknown>): DvdTempListMember {
  return {
    list_id: String(row.list_id),
    member_id: String(row.member_id),
  };
}

function normalizeTempListItem(row: Record<string, unknown>): DvdTempListItem {
  return {
    id: String(row.id),
    list_id: String(row.list_id),
    item_id: String(row.item_id),
    added_by_member_id: normalizeNullableString(row.added_by_member_id),
    created_at:
      typeof row.created_at === 'string' ? row.created_at : new Date().toISOString(),
  };
}

function normalizePermList(row: Record<string, unknown>): DvdPermList {
  return {
    id: String(row.id),
    name: typeof row.name === 'string' ? row.name.trim() || 'Liste' : 'Liste',
    owner_member_id: normalizeNullableString(row.owner_member_id),
    created_at:
      typeof row.created_at === 'string' ? row.created_at : new Date().toISOString(),
  };
}

function normalizePermListItem(row: Record<string, unknown>): DvdPermListItem {
  return {
    id: String(row.id),
    list_id: String(row.list_id),
    item_id: String(row.item_id),
    added_by_member_id: normalizeNullableString(row.added_by_member_id),
    created_at:
      typeof row.created_at === 'string' ? row.created_at : new Date().toISOString(),
  };
}

function hydrateTempLists(
  lists: DvdTempList[],
  listMembers: DvdTempListMember[],
  listItems: DvdTempListItem[],
): DvdTempListWithDetails[] {
  const membersByList = new Map<string, string[]>();
  for (const lm of listMembers) {
    const arr = membersByList.get(lm.list_id) ?? [];
    if (!arr.includes(lm.member_id)) arr.push(lm.member_id);
    membersByList.set(lm.list_id, arr);
  }
  const itemsByList = new Map<string, DvdTempListItem[]>();
  for (const li of listItems) {
    const arr = itemsByList.get(li.list_id) ?? [];
    arr.push(li);
    itemsByList.set(li.list_id, arr);
  }
  return [...lists]
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map((list) => ({
      ...list,
      member_ids: membersByList.get(list.id) ?? [],
      items: (itemsByList.get(list.id) ?? []).sort((a, b) =>
        a.created_at.localeCompare(b.created_at),
      ),
    }));
}

function hydratePermLists(
  lists: DvdPermList[],
  listItems: DvdPermListItem[],
): DvdPermListWithDetails[] {
  const itemsByList = new Map<string, DvdPermListItem[]>();
  for (const li of listItems) {
    const arr = itemsByList.get(li.list_id) ?? [];
    arr.push(li);
    itemsByList.set(li.list_id, arr);
  }
  return [...lists]
    .sort((a, b) => a.name.localeCompare(b.name, 'fr'))
    .map((list) => ({
      ...list,
      items: (itemsByList.get(list.id) ?? []).sort((a, b) =>
        a.created_at.localeCompare(b.created_at),
      ),
    }));
}

function hydrateItems(
  items: DvdItem[],
  seasons: DvdSeason[],
  watches: DvdWatch[],
): DvdItemWithDetails[] {
  const seasonsByItem = new Map<string, DvdSeason[]>();
  for (const s of seasons) {
    const list = seasonsByItem.get(s.item_id) ?? [];
    list.push(s);
    seasonsByItem.set(s.item_id, list);
  }
  const watchesByItem = new Map<string, DvdWatch[]>();
  for (const w of watches) {
    const list = watchesByItem.get(w.item_id) ?? [];
    list.push(w);
    watchesByItem.set(w.item_id, list);
  }

  return items
    .map((item) => ({
      ...item,
      seasons: (seasonsByItem.get(item.id) ?? []).sort(
        (a, b) => a.season_number - b.season_number,
      ),
      watches: watchesByItem.get(item.id) ?? [],
    }))
    .sort((a, b) => a.title_fr.localeCompare(b.title_fr, 'fr'));
}

function sanitizeItemInputForDb(input: DvdItemInput) {
  const isPhysical = input.ownership_type === 'physical';
  const presence: DvdPresenceStatus = isPhysical ? input.presence_status : 'on_shelf';
  return {
    media_type: input.media_type,
    ownership_type: input.ownership_type,
    source_note: isPhysical ? null : normalizeNullableString(input.source_note),
    title_fr: input.title_fr.trim(),
    title_original: normalizeNullableString(input.title_original),
    year: normalizeNullableInt(input.year),
    director: normalizeNullableString(input.director),
    cast_members: normalizeStringArray(input.cast_members),
    genres: normalizeStringArray(input.genres),
    duration_min:
      input.duration_min !== null && input.duration_min > 0
        ? Math.round(input.duration_min)
        : null,
    format: normalizeFormat(input.format),
    languages: normalizeStringArray(input.languages),
    synopsis: normalizeNullableString(input.synopsis),
    poster_url: normalizeNullableString(input.poster_url),
    tmdb_id: normalizeNullableInt(input.tmdb_id),
    barcode: normalizeNullableString(input.barcode),
    boxset_id:
      input.media_type === 'movie' && input.boxset_id !== undefined
        ? normalizeNullableString(input.boxset_id)
        : null,
    location_id: isPhysical ? normalizeNullableString(input.location_id) : null,
    shelf_level:
      isPhysical && input.location_id && input.shelf_level && input.shelf_level >= 1
        ? Math.round(input.shelf_level)
        : null,
    shelf_order: isPhysical ? normalizeNullableInt(input.shelf_order) : null,
    presence_status: presence,
    loaned_to:
      isPhysical && presence === 'loaned'
        ? normalizeNullableString(input.loaned_to)
        : null,
    loaned_at:
      isPhysical && presence === 'loaned'
        ? normalizeNullableString(input.loaned_at)
        : null,
    owner_member_ids: normalizeOwnerMemberIds(input.owner_member_ids),
    is_exact: true,
    note: normalizeNullableString(input.note),
  };
}

function sanitizeSeasonInputs(seasons: DvdSeasonInput[]): DvdSeasonInput[] {
  const byNumber = new Map<number, DvdSeasonInput>();
  for (const s of seasons) {
    const num = Math.max(1, Math.round(s.season_number));
    byNumber.set(num, {
      ...s,
      season_number: num,
      episode_count: Math.max(1, Math.round(s.episode_count || 1)),
      year: normalizeNullableInt(s.year),
      poster_url: normalizeNullableString(s.poster_url),
      ownership_type:
        s.ownership_type === undefined
          ? undefined
          : normalizeNullableOwnership(s.ownership_type),
      location_id: normalizeNullableString(s.location_id),
      shelf_level:
        s.shelf_level !== undefined && s.shelf_level !== null && s.shelf_level >= 1
          ? Math.round(s.shelf_level)
          : null,
      presence_status: s.presence_status ?? null,
      loaned_to:
        s.presence_status === 'loaned' ? normalizeNullableString(s.loaned_to) : null,
      loaned_at:
        s.presence_status === 'loaned' ? normalizeNullableString(s.loaned_at) : null,
      owner_member_ids: normalizeOwnerMemberIds(s.owner_member_ids),
    });
  }
  return Array.from(byNumber.values()).sort(
    (a, b) => a.season_number - b.season_number,
  );
}

// =============================================================================
// Snapshot Load (with auto-seed of 4 members if empty)
// =============================================================================

export async function getDvdSnapshot(): Promise<DvdSnapshot> {
  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    return {
      members: [...db.dvd_members],
      rooms: [...db.dvd_rooms].sort((a, b) =>
        a.sort_order !== b.sort_order
          ? a.sort_order - b.sort_order
          : a.name.localeCompare(b.name, 'fr'),
      ),
      locations: [...db.dvd_locations].sort((a, b) =>
        a.sort_order !== b.sort_order
          ? a.sort_order - b.sort_order
          : a.name.localeCompare(b.name, 'fr'),
      ),
      boxsets: [...db.dvd_boxsets].sort((a, b) =>
        a.created_at.localeCompare(b.created_at),
      ),
      items: hydrateItems(db.dvd_items, db.dvd_seasons, db.dvd_watches),
      randomPool: [...db.dvd_random_pool],
      tempLists: hydrateTempLists(
        db.dvd_temp_lists,
        db.dvd_temp_list_members,
        db.dvd_temp_list_items,
      ),
      permLists: hydratePermLists(db.dvd_perm_lists, db.dvd_perm_list_items),
      wishlist: [...db.dvd_wishlist].sort((a, b) =>
        b.created_at.localeCompare(a.created_at),
      ),
    };
  }

  const [
    membersRes,
    roomsRes,
    locationsRes,
    boxsetsRes,
    itemsRes,
    seasonsRes,
    watchesRes,
    poolRes,
    tempListsRes,
    tempListMembersRes,
    tempListItemsRes,
    permListsRes,
    permListItemsRes,
    wishlistRes,
  ] = await Promise.all([
    sb.from('dvd_members').select('*').order('created_at', { ascending: true }),
    sb
      .from('dvd_rooms')
      .select('*')
      .order('sort_order', { ascending: true })
      .order('name', { ascending: true }),
    sb
      .from('dvd_locations')
      .select('*')
      .order('sort_order', { ascending: true })
      .order('name', { ascending: true }),
    sb.from('dvd_boxsets').select('*').order('created_at', { ascending: true }),
    sb.from('dvd_items').select('*').order('title_fr', { ascending: true }),
    sb.from('dvd_seasons').select('*').order('season_number', { ascending: true }),
    sb.from('dvd_watches').select('*').order('created_at', { ascending: true }),
    sb.from('dvd_random_pool').select('*').order('created_at', { ascending: true }),
    sb.from('dvd_temp_lists').select('*').order('created_at', { ascending: false }),
    sb.from('dvd_temp_list_members').select('*'),
    sb
      .from('dvd_temp_list_items')
      .select('*')
      .order('created_at', { ascending: true }),
    sb.from('dvd_perm_lists').select('*').order('name', { ascending: true }),
    sb
      .from('dvd_perm_list_items')
      .select('*')
      .order('created_at', { ascending: true }),
    sb.from('dvd_wishlist').select('*').order('created_at', { ascending: false }),
  ]);

  const firstCoreEntry = (
    [
      ['dvd_members', membersRes.error],
      ['dvd_locations', locationsRes.error],
      ['dvd_items', itemsRes.error],
      ['dvd_seasons', seasonsRes.error],
      ['dvd_watches', watchesRes.error],
    ] as const
  ).find(([, err]) => Boolean(err));
  if (firstCoreEntry) {
    throw formatSupabaseError(firstCoreEntry[0], firstCoreEntry[1]);
  }

  let roomsTableMissing = false;
  let rooms: DvdRoom[] = [];
  if (roomsRes.error) {
    if (isMissingTableError(roomsRes.error, 'dvd_rooms')) {
      roomsTableMissing = true;
    } else {
      throw formatSupabaseError('dvd_rooms', roomsRes.error);
    }
  } else {
    rooms = (roomsRes.data ?? []).map((r) =>
      normalizeRoom(r as Record<string, unknown>),
    );
  }

  let boxsetsTableMissing = false;
  let boxsets: DvdBoxset[] = [];
  if (boxsetsRes.error) {
    if (isMissingTableError(boxsetsRes.error, 'dvd_boxsets')) {
      boxsetsTableMissing = true;
    } else {
      throw formatSupabaseError('dvd_boxsets', boxsetsRes.error);
    }
  } else {
    boxsets = (boxsetsRes.data ?? []).map((r) =>
      normalizeBoxset(r as Record<string, unknown>),
    );
  }

  let poolTableMissing = false;
  let randomPool: DvdRandomPoolEntry[] = [];
  if (poolRes.error) {
    if (isMissingTableError(poolRes.error, 'dvd_random_pool')) {
      poolTableMissing = true;
    } else {
      throw formatSupabaseError('dvd_random_pool', poolRes.error);
    }
  } else {
    randomPool = (poolRes.data ?? []).map((r) =>
      normalizeRandomPoolEntry(r as Record<string, unknown>),
    );
  }

  let listsTablesMissing = false;
  let rawTempLists: DvdTempList[] = [];
  let rawTempListMembers: DvdTempListMember[] = [];
  let rawTempListItems: DvdTempListItem[] = [];
  let rawPermLists: DvdPermList[] = [];
  let rawPermListItems: DvdPermListItem[] = [];

  const listQueries = [
    {
      table: 'dvd_temp_lists',
      res: tempListsRes,
      assign: (rows: Record<string, unknown>[]) => {
        rawTempLists = rows.map(normalizeTempList);
      },
    },
    {
      table: 'dvd_temp_list_members',
      res: tempListMembersRes,
      assign: (rows: Record<string, unknown>[]) => {
        rawTempListMembers = rows.map(normalizeTempListMember);
      },
    },
    {
      table: 'dvd_temp_list_items',
      res: tempListItemsRes,
      assign: (rows: Record<string, unknown>[]) => {
        rawTempListItems = rows.map(normalizeTempListItem);
      },
    },
    {
      table: 'dvd_perm_lists',
      res: permListsRes,
      assign: (rows: Record<string, unknown>[]) => {
        rawPermLists = rows.map(normalizePermList);
      },
    },
    {
      table: 'dvd_perm_list_items',
      res: permListItemsRes,
      assign: (rows: Record<string, unknown>[]) => {
        rawPermListItems = rows.map(normalizePermListItem);
      },
    },
  ];
  for (const q of listQueries) {
    if (q.res.error) {
      if (isMissingTableError(q.res.error, q.table)) {
        listsTablesMissing = true;
      } else {
        throw formatSupabaseError(q.table, q.res.error);
      }
    } else {
      q.assign((q.res.data ?? []) as Record<string, unknown>[]);
    }
  }

  let wishlistTableMissing = false;
  let wishlist: DvdWishlistItem[] = [];
  if (wishlistRes.error) {
    if (isMissingTableError(wishlistRes.error, 'dvd_wishlist')) {
      wishlistTableMissing = true;
    } else {
      throw formatSupabaseError('dvd_wishlist', wishlistRes.error);
    }
  } else {
    wishlist = (wishlistRes.data ?? []).map((r) =>
      normalizeWishlistItem(r as Record<string, unknown>),
    );
  }

  let members = (membersRes.data ?? []).map((r) =>
    normalizeMember(r as Record<string, unknown>),
  );

  // Seed 4 generic members if table is empty
  if (members.length === 0) {
    const { data: seeded, error: seedError } = await sb
      .from('dvd_members')
      .insert(SEED_MEMBERS.map((m) => ({ name: m.name, color: m.color })))
      .select('*');
    if (seedError) throw formatSupabaseError('dvd_members', seedError);
    members = (seeded ?? []).map((r) =>
      normalizeMember(r as Record<string, unknown>),
    );
  }

  const locations = (locationsRes.data ?? []).map((r) =>
    normalizeLocation(r as Record<string, unknown>),
  );
  const items = (itemsRes.data ?? []).map((r) =>
    normalizeItem(r as Record<string, unknown>),
  );
  const seasons = (seasonsRes.data ?? []).map((r) =>
    normalizeSeason(r as Record<string, unknown>),
  );
  const watches = (watchesRes.data ?? []).map((r) =>
    normalizeWatch(r as Record<string, unknown>),
  );

  return {
    members,
    rooms,
    locations,
    boxsets,
    items: hydrateItems(items, seasons, watches),
    randomPool,
    tempLists: hydrateTempLists(
      rawTempLists,
      rawTempListMembers,
      rawTempListItems,
    ),
    permLists: hydratePermLists(rawPermLists, rawPermListItems),
    wishlist,
    poolTableMissing,
    roomsTableMissing,
    boxsetsTableMissing,
    listsTablesMissing,
    wishlistTableMissing,
  };
}

// =============================================================================
// Members CRUD
// =============================================================================

export async function updateDvdMember(
  id: string,
  patch: { name: string; color: string },
): Promise<DvdMember> {
  const cleanName = patch.name.trim() || 'Membre';
  const cleanColor = patch.color.trim() || '#f59e0b';

  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    const target = db.dvd_members.find((m) => m.id === id);
    if (!target) throw new Error('Membre introuvable.');
    target.name = cleanName;
    target.color = cleanColor;
    writeLocalDb(db);
    return { ...target };
  }

  const { data, error } = await sb
    .from('dvd_members')
    .update({ name: cleanName, color: cleanColor })
    .eq('id', id)
    .select('*')
    .single();
  if (error) throw error;
  return normalizeMember(data as Record<string, unknown>);
}

export async function updateMemberWishlistPin(
  memberId: string,
  pin: string | null,
): Promise<DvdMember> {
  const cleaned = pin === null ? null : pin.trim() === '' ? null : pin.trim();
  if (cleaned !== null && !/^[0-9]{4}$/.test(cleaned)) {
    throw new Error('Le code PIN Wishlist doit contenir exactement 4 chiffres.');
  }

  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    const target = db.dvd_members.find((m) => m.id === memberId);
    if (!target) throw new Error('Membre introuvable.');
    target.wishlist_pin = cleaned;
    writeLocalDb(db);
    return { ...target };
  }

  const { data, error } = await sb
    .from('dvd_members')
    .update({ wishlist_pin: cleaned })
    .eq('id', memberId)
    .select('*')
    .single();
  if (error) {
    const errObj = error as { code?: string; message?: string };
    const msg = (errObj.message ?? '').toLowerCase();
    if (errObj.code === '42703' || errObj.code === 'PGRST204' || msg.includes('wishlist_pin')) {
      throw new Error(
        'La colonne wishlist_pin est absente. Exécutez supabase/migrations/20261227_add_dvd_wishlist.sql dans le SQL Editor de Supabase.',
      );
    }
    throw formatSupabaseError('dvd_members', error);
  }
  return normalizeMember(data as Record<string, unknown>);
}

// =============================================================================
// Rooms CRUD (dvd_rooms)
// =============================================================================

export async function createDvdRoom(input: { name: string }): Promise<DvdRoom> {
  const name = input.name.trim();
  if (!name) throw new Error('Le nom de la pièce est requis.');

  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    const maxOrder = db.dvd_rooms.reduce(
      (acc, r) => Math.max(acc, r.sort_order),
      -1,
    );
    const created: DvdRoom = {
      id: generateClientId(),
      name,
      sort_order: maxOrder + 1,
      created_at: new Date().toISOString(),
    };
    db.dvd_rooms.push(created);
    writeLocalDb(db);
    return created;
  }

  const { data: existing, error: listError } = await sb
    .from('dvd_rooms')
    .select('sort_order');
  if (listError) {
    if (isMissingTableError(listError, 'dvd_rooms')) {
      throw new Error(
        'La table dvd_rooms est absente. Exécutez supabase/migrations/20261226_add_dvd_rooms.sql dans le SQL Editor de Supabase.',
      );
    }
    throw formatSupabaseError('dvd_rooms', listError);
  }
  const maxOrder = (existing ?? []).reduce(
    (acc, r) => Math.max(acc, Number((r as { sort_order?: number }).sort_order ?? 0)),
    -1,
  );

  const { data, error } = await sb
    .from('dvd_rooms')
    .insert({ name, sort_order: maxOrder + 1 })
    .select('*')
    .single();
  if (error) throw formatSupabaseError('dvd_rooms', error);
  return normalizeRoom(data as Record<string, unknown>);
}

export async function updateDvdRoom(
  id: string,
  patch: { name?: string; sort_order?: number },
): Promise<DvdRoom> {
  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    const target = db.dvd_rooms.find((r) => r.id === id);
    if (!target) throw new Error('Pièce introuvable.');
    if (patch.name !== undefined) target.name = patch.name.trim() || target.name;
    if (patch.sort_order !== undefined) target.sort_order = patch.sort_order;
    writeLocalDb(db);
    return { ...target };
  }

  const payload: Record<string, unknown> = {};
  if (patch.name !== undefined) payload.name = patch.name.trim();
  if (patch.sort_order !== undefined) payload.sort_order = patch.sort_order;

  const { data, error } = await sb
    .from('dvd_rooms')
    .update(payload)
    .eq('id', id)
    .select('*')
    .single();
  if (error) throw formatSupabaseError('dvd_rooms', error);
  return normalizeRoom(data as Record<string, unknown>);
}

export async function reorderDvdRooms(orderedIds: string[]): Promise<void> {
  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    orderedIds.forEach((roomId, index) => {
      const target = db.dvd_rooms.find((r) => r.id === roomId);
      if (target) target.sort_order = index;
    });
    writeLocalDb(db);
    return;
  }

  for (let i = 0; i < orderedIds.length; i += 1) {
    const { error } = await sb
      .from('dvd_rooms')
      .update({ sort_order: i })
      .eq('id', orderedIds[i]);
    if (error) throw formatSupabaseError('dvd_rooms', error);
  }
}

export async function deleteDvdRoom(id: string): Promise<void> {
  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    db.dvd_rooms = db.dvd_rooms.filter((r) => r.id !== id);
    for (const loc of db.dvd_locations) {
      if (loc.room_id === id) {
        loc.room_id = null;
      }
    }
    writeLocalDb(db);
    return;
  }

  const { error } = await sb.from('dvd_rooms').delete().eq('id', id);
  if (error) throw formatSupabaseError('dvd_rooms', error);
}

// =============================================================================
// Locations CRUD
// =============================================================================

export async function createDvdLocation(input: {
  name: string;
  shelf_count: number;
  room_id?: string | null;
}): Promise<DvdLocation> {
  const name = input.name.trim();
  if (!name) throw new Error('Le nom de l’étagère est requis.');
  const shelf_count = Math.max(1, Math.round(input.shelf_count || 1));
  const room_id = normalizeNullableString(input.room_id);

  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    const maxOrder = db.dvd_locations.reduce(
      (acc, l) => Math.max(acc, l.sort_order),
      -1,
    );
    const created: DvdLocation = {
      id: generateClientId(),
      room_id,
      name,
      shelf_count,
      sort_order: maxOrder + 1,
      created_at: new Date().toISOString(),
    };
    db.dvd_locations.push(created);
    writeLocalDb(db);
    return created;
  }

  const { data: existing, error: listError } = await sb
    .from('dvd_locations')
    .select('sort_order');
  if (listError) throw formatSupabaseError('dvd_locations', listError);
  const maxOrder = (existing ?? []).reduce(
    (acc, r) => Math.max(acc, Number((r as { sort_order?: number }).sort_order ?? 0)),
    -1,
  );

  const { data, error } = await sb
    .from('dvd_locations')
    .insert({ name, shelf_count, room_id, sort_order: maxOrder + 1 })
    .select('*')
    .single();
  if (error) throw formatSupabaseError('dvd_locations', error);
  return normalizeLocation(data as Record<string, unknown>);
}

export async function updateDvdLocation(
  id: string,
  patch: {
    name?: string;
    shelf_count?: number;
    sort_order?: number;
    room_id?: string | null;
  },
): Promise<DvdLocation> {
  const sb = getSupabaseClient();
  const nextShelfCount =
    patch.shelf_count !== undefined
      ? Math.max(1, Math.round(patch.shelf_count || 1))
      : undefined;

  if (!sb) {
    const db = readLocalDb();
    const target = db.dvd_locations.find((l) => l.id === id);
    if (!target) throw new Error('Emplacement introuvable.');
    if (patch.name !== undefined) target.name = patch.name.trim() || target.name;
    if (patch.room_id !== undefined) target.room_id = normalizeNullableString(patch.room_id);
    if (nextShelfCount !== undefined) {
      target.shelf_count = nextShelfCount;
      // Clamp any items/seasons pointing above the new shelf_count
      for (const item of db.dvd_items) {
        if (
          item.location_id === id &&
          item.shelf_level !== null &&
          item.shelf_level > nextShelfCount
        ) {
          item.shelf_level = nextShelfCount;
        }
      }
      for (const season of db.dvd_seasons) {
        if (
          season.location_id === id &&
          season.shelf_level !== null &&
          season.shelf_level > nextShelfCount
        ) {
          season.shelf_level = nextShelfCount;
        }
      }
      for (const boxset of db.dvd_boxsets) {
        if (
          boxset.location_id === id &&
          boxset.shelf_level !== null &&
          boxset.shelf_level > nextShelfCount
        ) {
          boxset.shelf_level = nextShelfCount;
        }
      }
    }
    if (patch.sort_order !== undefined) target.sort_order = patch.sort_order;
    writeLocalDb(db);
    return { ...target };
  }

  const payload: Record<string, unknown> = {};
  if (patch.name !== undefined) payload.name = patch.name.trim();
  if (patch.room_id !== undefined) payload.room_id = normalizeNullableString(patch.room_id);
  if (nextShelfCount !== undefined) payload.shelf_count = nextShelfCount;
  if (patch.sort_order !== undefined) payload.sort_order = patch.sort_order;

  const { data, error } = await sb
    .from('dvd_locations')
    .update(payload)
    .eq('id', id)
    .select('*')
    .single();
  if (error) throw formatSupabaseError('dvd_locations', error);

  if (nextShelfCount !== undefined) {
    await Promise.all([
      sb
        .from('dvd_items')
        .update({ shelf_level: nextShelfCount })
        .eq('location_id', id)
        .gt('shelf_level', nextShelfCount),
      sb
        .from('dvd_seasons')
        .update({ shelf_level: nextShelfCount })
        .eq('location_id', id)
        .gt('shelf_level', nextShelfCount),
      sb
        .from('dvd_boxsets')
        .update({ shelf_level: nextShelfCount })
        .eq('location_id', id)
        .gt('shelf_level', nextShelfCount),
    ]);
  }

  return normalizeLocation(data as Record<string, unknown>);
}

export async function reorderDvdLocations(orderedIds: string[]): Promise<void> {
  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    orderedIds.forEach((locId, index) => {
      const target = db.dvd_locations.find((l) => l.id === locId);
      if (target) target.sort_order = index;
    });
    writeLocalDb(db);
    return;
  }

  for (let i = 0; i < orderedIds.length; i += 1) {
    const { error } = await sb
      .from('dvd_locations')
      .update({ sort_order: i })
      .eq('id', orderedIds[i]);
    if (error) throw error;
  }
}

export async function deleteDvdLocation(id: string): Promise<void> {
  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    db.dvd_locations = db.dvd_locations.filter((l) => l.id !== id);
    for (const item of db.dvd_items) {
      if (item.location_id === id) {
        item.location_id = null;
        item.shelf_level = null;
      }
    }
    for (const season of db.dvd_seasons) {
      if (season.location_id === id) {
        season.location_id = null;
        season.shelf_level = null;
      }
    }
    for (const boxset of db.dvd_boxsets) {
      if (boxset.location_id === id) {
        boxset.location_id = null;
        boxset.shelf_level = null;
      }
    }
    writeLocalDb(db);
    return;
  }

  // Clear shelf_level before deleting so orphaned shelf_level values don't linger
  await Promise.all([
    sb
      .from('dvd_items')
      .update({ location_id: null, shelf_level: null })
      .eq('location_id', id),
    sb
      .from('dvd_seasons')
      .update({ location_id: null, shelf_level: null })
      .eq('location_id', id),
    sb
      .from('dvd_boxsets')
      .update({ location_id: null, shelf_level: null })
      .eq('location_id', id),
  ]);

  const { error } = await sb.from('dvd_locations').delete().eq('id', id);
  if (error) throw error;
}

// =============================================================================
// Items & Seasons CRUD
// =============================================================================

export async function createDvdItem(input: DvdItemInput): Promise<DvdItemWithDetails> {
  const cleaned = sanitizeItemInputForDb(input);
  if (!cleaned.title_fr) throw new Error('Le titre français est requis.');
  const seasons =
    cleaned.media_type === 'series' ? sanitizeSeasonInputs(input.seasons) : [];
  const now = new Date().toISOString();

  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    const item: DvdItem = {
      id: generateClientId(),
      ...cleaned,
      created_at: now,
      updated_at: now,
    };
    const createdSeasons: DvdSeason[] = seasons.map((s) => ({
      id: generateClientId(),
      item_id: item.id,
      season_number: s.season_number,
      episode_count: s.episode_count,
      year: s.year,
      poster_url: s.poster_url ?? null,
      ownership_type: normalizeNullableOwnership(s.ownership_type),
      location_id: s.location_id ?? null,
      shelf_level: s.shelf_level ?? null,
      presence_status: s.presence_status ?? null,
      loaned_to: s.loaned_to ?? null,
      loaned_at: s.loaned_at ?? null,
      owner_member_ids: normalizeOwnerMemberIds(s.owner_member_ids),
    }));
    db.dvd_items.push(item);
    db.dvd_seasons.push(...createdSeasons);
    writeLocalDb(db);
    return { ...item, seasons: createdSeasons, watches: [] };
  }

  const { data: insertedItem, error: itemError } = await sb
    .from('dvd_items')
    .insert({ ...cleaned, created_at: now, updated_at: now })
    .select('*')
    .single();
  if (itemError) throw itemError;
  const item = normalizeItem(insertedItem as Record<string, unknown>);

  let createdSeasons: DvdSeason[] = [];
  if (seasons.length > 0) {
    const { data: insertedSeasons, error: seasonError } = await sb
      .from('dvd_seasons')
      .insert(
        seasons.map((s) => ({
          item_id: item.id,
          season_number: s.season_number,
          episode_count: s.episode_count,
          year: s.year,
          poster_url: s.poster_url ?? null,
          ownership_type: normalizeNullableOwnership(s.ownership_type),
          location_id: s.location_id ?? null,
          shelf_level: s.shelf_level ?? null,
          presence_status: s.presence_status ?? null,
          loaned_to: s.loaned_to ?? null,
          loaned_at: s.loaned_at ?? null,
          owner_member_ids: normalizeOwnerMemberIds(s.owner_member_ids),
        })),
      )
      .select('*');
    if (seasonError) throw seasonError;
    createdSeasons = (insertedSeasons ?? [])
      .map((r) => normalizeSeason(r as Record<string, unknown>))
      .sort((a, b) => a.season_number - b.season_number);
  }

  return { ...item, seasons: createdSeasons, watches: [] };
}

export async function createDvdItemsBatch(
  inputs: DvdItemInput[],
): Promise<DvdItemWithDetails[]> {
  const results: DvdItemWithDetails[] = [];
  for (const input of inputs) {
    const created = await createDvdItem(input);
    results.push(created);
  }
  return results;
}

/**
 * Updates an item and reconciles its seasons IN PLACE (matching by id or season_number)
 * so existing dvd_watches.season_id links are preserved!
 */
export async function updateDvdItem(
  id: string,
  input: DvdItemInput,
): Promise<DvdItemWithDetails> {
  const cleaned = sanitizeItemInputForDb(input);
  if (!cleaned.title_fr) throw new Error('Le titre français est requis.');
  const desiredSeasons =
    cleaned.media_type === 'series' ? sanitizeSeasonInputs(input.seasons) : [];
  const now = new Date().toISOString();

  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    const idx = db.dvd_items.findIndex((it) => it.id === id);
    if (idx === -1) throw new Error('Œuvre introuvable.');
    const previousBoxsetId = db.dvd_items[idx].boxset_id;
    const nextBoxsetId =
      cleaned.media_type === 'movie'
        ? input.boxset_id !== undefined
          ? cleaned.boxset_id
          : previousBoxsetId
        : null;
    const updatedItem: DvdItem = {
      ...db.dvd_items[idx],
      ...cleaned,
      boxset_id: nextBoxsetId,
      updated_at: now,
    };
    db.dvd_items[idx] = updatedItem;

    if (previousBoxsetId && previousBoxsetId !== nextBoxsetId) {
      dissolveBoxsetInLocalDb(db, previousBoxsetId);
    }

    const existingSeasons = db.dvd_seasons.filter((s) => s.item_id === id);
    if (cleaned.media_type !== 'series') {
      const removedIds = new Set(existingSeasons.map((s) => s.id));
      db.dvd_seasons = db.dvd_seasons.filter((s) => s.item_id !== id);
      db.dvd_watches = db.dvd_watches.filter(
        (w) => !(w.item_id === id && w.season_id && removedIds.has(w.season_id)),
      );
    } else {
      const keptIds = new Set<string>();
      const nextSeasons: DvdSeason[] = [];

      for (const ds of desiredSeasons) {
        const match =
          (ds.id ? existingSeasons.find((es) => es.id === ds.id) : undefined) ??
          existingSeasons.find((es) => es.season_number === ds.season_number);

        if (match) {
          keptIds.add(match.id);
          match.season_number = ds.season_number;
          match.episode_count = ds.episode_count;
          match.year = ds.year;
          if (ds.poster_url !== undefined) match.poster_url = ds.poster_url ?? null;
          if (ds.ownership_type !== undefined) {
            match.ownership_type = normalizeNullableOwnership(ds.ownership_type);
          }
          if (ds.location_id !== undefined) match.location_id = ds.location_id ?? null;
          if (ds.shelf_level !== undefined) match.shelf_level = ds.shelf_level ?? null;
          if (ds.presence_status !== undefined) {
            match.presence_status = ds.presence_status ?? null;
            match.loaned_to = ds.presence_status === 'loaned' ? ds.loaned_to ?? null : null;
            match.loaned_at = ds.presence_status === 'loaned' ? ds.loaned_at ?? null : null;
          }
          if (ds.owner_member_ids !== undefined) {
            match.owner_member_ids = normalizeOwnerMemberIds(
              ds.owner_member_ids,
            );
          }
          nextSeasons.push(match);
        } else {
          const created: DvdSeason = {
            id: generateClientId(),
            item_id: id,
            season_number: ds.season_number,
            episode_count: ds.episode_count,
            year: ds.year,
            poster_url: ds.poster_url ?? null,
            ownership_type: normalizeNullableOwnership(ds.ownership_type),
            location_id: ds.location_id ?? null,
            shelf_level: ds.shelf_level ?? null,
            presence_status: ds.presence_status ?? null,
            loaned_to: ds.loaned_to ?? null,
            loaned_at: ds.loaned_at ?? null,
            owner_member_ids: normalizeOwnerMemberIds(ds.owner_member_ids),
          };
          keptIds.add(created.id);
          db.dvd_seasons.push(created);
          nextSeasons.push(created);
        }
      }

      const removedIds = new Set(
        existingSeasons.filter((es) => !keptIds.has(es.id)).map((es) => es.id),
      );
      if (removedIds.size > 0) {
        db.dvd_seasons = db.dvd_seasons.filter((s) => !removedIds.has(s.id));
        db.dvd_watches = db.dvd_watches.filter(
          (w) => !(w.season_id && removedIds.has(w.season_id)),
        );
      }
      // Trim watches pointing beyond the reduced episode_count
      for (const s of nextSeasons) {
        db.dvd_watches = db.dvd_watches.filter(
          (w) =>
            !(
              w.season_id === s.id &&
              w.episode_number !== null &&
              w.episode_number > s.episode_count
            ),
        );
      }
    }

    writeLocalDb(db);
    const seasons = db.dvd_seasons
      .filter((s) => s.item_id === id)
      .sort((a, b) => a.season_number - b.season_number);
    const watches = db.dvd_watches.filter((w) => w.item_id === id);
    return { ...updatedItem, seasons, watches };
  }

  // Supabase path: reconcile seasons in place
  const { data: prevItemRow, error: prevItemErr } = await sb
    .from('dvd_items')
    .select('boxset_id')
    .eq('id', id)
    .single();
  const hasBoxsetColumn = !prevItemErr || !isMissingColumnError(prevItemErr, 'boxset_id');
  if (prevItemErr && hasBoxsetColumn) throw prevItemErr;
  const previousBoxsetId = hasBoxsetColumn
    ? normalizeNullableString(
        (prevItemRow as Record<string, unknown> | null)?.boxset_id,
      )
    : null;
  const nextBoxsetId =
    cleaned.media_type === 'movie'
      ? input.boxset_id !== undefined
        ? cleaned.boxset_id
        : previousBoxsetId
      : null;

  const updatePayload: Record<string, unknown> = { ...cleaned, updated_at: now };
  if (hasBoxsetColumn) {
    updatePayload.boxset_id = nextBoxsetId;
  } else {
    delete updatePayload.boxset_id;
  }

  const { data: updatedRow, error: itemError } = await sb
    .from('dvd_items')
    .update(updatePayload)
    .eq('id', id)
    .select('*')
    .single();
  if (itemError) throw itemError;
  const updatedItem = normalizeItem(updatedRow as Record<string, unknown>);

  if (hasBoxsetColumn && previousBoxsetId && previousBoxsetId !== nextBoxsetId) {
    await dissolveBoxsetIfUnderPopulatedSupabase(sb, previousBoxsetId);
  }

  const { data: existingSeasonRows, error: fetchSeasonErr } = await sb
    .from('dvd_seasons')
    .select('*')
    .eq('item_id', id);
  if (fetchSeasonErr) throw fetchSeasonErr;
  const existingSeasons = (existingSeasonRows ?? []).map((r) =>
    normalizeSeason(r as Record<string, unknown>),
  );

  if (cleaned.media_type !== 'series') {
    if (existingSeasons.length > 0) {
      const { error: delErr } = await sb
        .from('dvd_seasons')
        .delete()
        .eq('item_id', id);
      if (delErr) throw delErr;
    }
  } else {
    const keptIds = new Set<string>();
    const toUpdate: Array<{ id: string; payload: Record<string, unknown>; episodeCount: number }> = [];
    const toInsert: Array<Record<string, unknown>> = [];

    for (const ds of desiredSeasons) {
      const match =
        (ds.id ? existingSeasons.find((es) => es.id === ds.id) : undefined) ??
        existingSeasons.find((es) => es.season_number === ds.season_number);

      if (match) {
        keptIds.add(match.id);
        const payload: Record<string, unknown> = {
          season_number: ds.season_number,
          episode_count: ds.episode_count,
          year: ds.year,
        };
        if (ds.poster_url !== undefined) payload.poster_url = ds.poster_url ?? null;
        if (ds.ownership_type !== undefined) {
          payload.ownership_type = normalizeNullableOwnership(ds.ownership_type);
        }
        if (ds.location_id !== undefined) payload.location_id = ds.location_id ?? null;
        if (ds.shelf_level !== undefined) payload.shelf_level = ds.shelf_level ?? null;
        if (ds.presence_status !== undefined) {
          payload.presence_status = ds.presence_status ?? null;
          payload.loaned_to = ds.presence_status === 'loaned' ? ds.loaned_to ?? null : null;
          payload.loaned_at = ds.presence_status === 'loaned' ? ds.loaned_at ?? null : null;
        }
        if (ds.owner_member_ids !== undefined) {
          payload.owner_member_ids = normalizeOwnerMemberIds(
            ds.owner_member_ids,
          );
        }
        toUpdate.push({ id: match.id, payload, episodeCount: ds.episode_count });
      } else {
        toInsert.push({
          item_id: id,
          season_number: ds.season_number,
          episode_count: ds.episode_count,
          year: ds.year,
          poster_url: ds.poster_url ?? null,
          ownership_type: normalizeNullableOwnership(ds.ownership_type),
          location_id: ds.location_id ?? null,
          shelf_level: ds.shelf_level ?? null,
          presence_status: ds.presence_status ?? null,
          loaned_to: ds.loaned_to ?? null,
          loaned_at: ds.loaned_at ?? null,
          owner_member_ids: normalizeOwnerMemberIds(ds.owner_member_ids),
        });
      }
    }

    const removedIds = existingSeasons
      .filter((es) => !keptIds.has(es.id))
      .map((es) => es.id);
    if (removedIds.length > 0) {
      const { error: delErr } = await sb
        .from('dvd_seasons')
        .delete()
        .in('id', removedIds);
      if (delErr) throw delErr;
    }

    for (const upd of toUpdate) {
      const { error: updErr } = await sb
        .from('dvd_seasons')
        .update(upd.payload)
        .eq('id', upd.id);
      if (updErr) throw updErr;
      await sb
        .from('dvd_watches')
        .delete()
        .eq('season_id', upd.id)
        .gt('episode_number', upd.episodeCount);
    }

    if (toInsert.length > 0) {
      const { error: insErr } = await sb.from('dvd_seasons').insert(toInsert);
      if (insErr) throw insErr;
    }
  }

  const [finalSeasonsRes, finalWatchesRes] = await Promise.all([
    sb
      .from('dvd_seasons')
      .select('*')
      .eq('item_id', id)
      .order('season_number', { ascending: true }),
    sb.from('dvd_watches').select('*').eq('item_id', id),
  ]);
  if (finalSeasonsRes.error) throw finalSeasonsRes.error;
  if (finalWatchesRes.error) throw finalWatchesRes.error;

  return {
    ...updatedItem,
    seasons: (finalSeasonsRes.data ?? []).map((r) =>
      normalizeSeason(r as Record<string, unknown>),
    ),
    watches: (finalWatchesRes.data ?? []).map((r) =>
      normalizeWatch(r as Record<string, unknown>),
    ),
  };
}

export async function updateDvdItemPresence(
  itemId: string,
  patch: DvdPresencePatch,
): Promise<DvdItem> {
  const now = new Date().toISOString();
  const payload: Record<string, unknown> = {
    presence_status: patch.presence_status,
    loaned_to:
      patch.presence_status === 'loaned'
        ? normalizeNullableString(patch.loaned_to)
        : null,
    loaned_at:
      patch.presence_status === 'loaned'
        ? normalizeNullableString(patch.loaned_at)
        : null,
    updated_at: now,
  };
  if (patch.location_id !== undefined) {
    payload.location_id = normalizeNullableString(patch.location_id);
  }
  if (patch.shelf_level !== undefined) {
    payload.shelf_level =
      patch.location_id && patch.shelf_level && patch.shelf_level >= 1
        ? Math.round(patch.shelf_level)
        : null;
  }

  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    const target = db.dvd_items.find((it) => it.id === itemId);
    if (!target) throw new Error('Œuvre introuvable.');
    Object.assign(target, payload);
    writeLocalDb(db);
    return { ...target };
  }

  const { data, error } = await sb
    .from('dvd_items')
    .update(payload)
    .eq('id', itemId)
    .select('*')
    .single();
  if (error) throw error;
  return normalizeItem(data as Record<string, unknown>);
}

export async function updateDvdSeasonPresence(
  seasonId: string,
  patch: DvdSeasonPresencePatch,
): Promise<DvdSeason> {
  const payload = {
    location_id: normalizeNullableString(patch.location_id),
    shelf_level:
      patch.location_id && patch.shelf_level && patch.shelf_level >= 1
        ? Math.round(patch.shelf_level)
        : null,
    presence_status: patch.presence_status,
    loaned_to:
      patch.presence_status === 'loaned'
        ? normalizeNullableString(patch.loaned_to)
        : null,
    loaned_at:
      patch.presence_status === 'loaned'
        ? normalizeNullableString(patch.loaned_at)
        : null,
  };

  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    const target = db.dvd_seasons.find((s) => s.id === seasonId);
    if (!target) throw new Error('Saison introuvable.');
    Object.assign(target, payload);
    writeLocalDb(db);
    return { ...target };
  }

  const { data, error } = await sb
    .from('dvd_seasons')
    .update(payload)
    .eq('id', seasonId)
    .select('*')
    .single();
  if (error) throw error;
  return normalizeSeason(data as Record<string, unknown>);
}

export async function updateDvdSeasonOwners(
  seasonId: string,
  ownerMemberIds: string[],
): Promise<DvdSeason> {
  const payload = {
    owner_member_ids: normalizeOwnerMemberIds(ownerMemberIds),
  };

  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    const target = db.dvd_seasons.find((s) => s.id === seasonId);
    if (!target) throw new Error('Saison introuvable.');
    target.owner_member_ids = [...payload.owner_member_ids];
    writeLocalDb(db);
    return { ...target };
  }

  const { data, error } = await sb
    .from('dvd_seasons')
    .update(payload)
    .eq('id', seasonId)
    .select('*')
    .single();
  if (error) throw formatSupabaseError('dvd_seasons', error);
  return normalizeSeason(data as Record<string, unknown>);
}

export interface DvdSeasonOwnershipPatch {
  ownership_type: DvdOwnershipType | null;
  location_id?: string | null;
  shelf_level?: number | null;
}

/**
 * Updates ownership_type (and optionally physical location) for a SINGLE season
 * without touching sibling seasons or the parent dvd_items row.
 * Switching to 'streaming_only' resets physical location/presence overrides on
 * that season only.
 */
export async function updateDvdSeasonOwnership(
  seasonId: string,
  patch: DvdSeasonOwnershipPatch,
): Promise<DvdSeason> {
  const nextOwnership = normalizeNullableOwnership(patch.ownership_type);
  const payload: Record<string, unknown> = {
    ownership_type: nextOwnership,
  };

  if (nextOwnership === 'streaming_only') {
    payload.location_id = null;
    payload.shelf_level = null;
    payload.presence_status = null;
    payload.loaned_to = null;
    payload.loaned_at = null;
  } else if (patch.location_id !== undefined) {
    const cleanLoc = normalizeNullableString(patch.location_id);
    payload.location_id = cleanLoc;
    payload.shelf_level =
      cleanLoc &&
      typeof patch.shelf_level === 'number' &&
      Number.isFinite(patch.shelf_level) &&
      patch.shelf_level >= 1
        ? Math.round(patch.shelf_level)
        : null;
  }

  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    const target = db.dvd_seasons.find((s) => s.id === seasonId);
    if (!target) throw new Error('Saison introuvable.');
    Object.assign(target, payload);
    writeLocalDb(db);
    return { ...target };
  }

  const { data, error } = await sb
    .from('dvd_seasons')
    .update(payload)
    .eq('id', seasonId)
    .select('*')
    .single();
  if (error) throw formatSupabaseError('dvd_seasons', error);
  return normalizeSeason(data as Record<string, unknown>);
}

/**
 * Merges selected seasons into an existing series item WITHOUT modifying the
 * parent dvd_items row or any unselected seasons.
 * - Existing matching season_number: updated in place (preserves id & dvd_watches).
 * - Missing season_number: inserted into dvd_seasons.
 */
export async function mergeDvdSeriesSeasons(
  seriesItemId: string,
  seasonUpdates: DvdSeasonInput[],
): Promise<DvdItemWithDetails> {
  const cleanedSeasons = sanitizeSeasonInputs(seasonUpdates);
  if (cleanedSeasons.length === 0) {
    throw new Error('Sélectionnez au moins une saison à ajouter ou mettre à jour.');
  }

  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    const parent = db.dvd_items.find((it) => it.id === seriesItemId);
    if (!parent) throw new Error('Série introuvable.');

    const existingSeasons = db.dvd_seasons.filter(
      (s) => s.item_id === seriesItemId,
    );
    for (const ds of cleanedSeasons) {
      const targetOwnership = normalizeNullableOwnership(ds.ownership_type);
      const isStreaming = targetOwnership === 'streaming_only';
      const cleanLoc = isStreaming ? null : normalizeNullableString(ds.location_id);
      const cleanLevel =
        cleanLoc && ds.shelf_level && ds.shelf_level >= 1
          ? Math.round(ds.shelf_level)
          : null;
      const owners = normalizeOwnerMemberIds(ds.owner_member_ids);

      const match =
        (ds.id ? existingSeasons.find((es) => es.id === ds.id) : undefined) ??
        existingSeasons.find((es) => es.season_number === ds.season_number);

      if (match) {
        match.ownership_type = targetOwnership;
        match.owner_member_ids = owners;
        match.location_id = cleanLoc;
        match.shelf_level = cleanLevel;
        match.presence_status = null;
        match.loaned_to = null;
        match.loaned_at = null;
      } else {
        const created: DvdSeason = {
          id: generateClientId(),
          item_id: seriesItemId,
          season_number: ds.season_number,
          episode_count: ds.episode_count,
          year: ds.year,
          poster_url: ds.poster_url ?? null,
          ownership_type: targetOwnership,
          location_id: cleanLoc,
          shelf_level: cleanLevel,
          presence_status: null,
          loaned_to: null,
          loaned_at: null,
          owner_member_ids: owners,
        };
        db.dvd_seasons.push(created);
      }
    }

    writeLocalDb(db);
    return {
      ...parent,
      seasons: db.dvd_seasons
        .filter((s) => s.item_id === seriesItemId)
        .sort((a, b) => a.season_number - b.season_number),
      watches: db.dvd_watches.filter((w) => w.item_id === seriesItemId),
    };
  }

  const { data: parentRow, error: parentErr } = await sb
    .from('dvd_items')
    .select('*')
    .eq('id', seriesItemId)
    .single();
  if (parentErr) throw formatSupabaseError('dvd_items', parentErr);
  const parent = normalizeItem(parentRow as Record<string, unknown>);

  const { data: existingSeasonRows, error: fetchErr } = await sb
    .from('dvd_seasons')
    .select('*')
    .eq('item_id', seriesItemId);
  if (fetchErr) throw formatSupabaseError('dvd_seasons', fetchErr);
  const existingSeasons = (existingSeasonRows ?? []).map((r) =>
    normalizeSeason(r as Record<string, unknown>),
  );

  const toInsert: Array<Record<string, unknown>> = [];
  for (const ds of cleanedSeasons) {
    const targetOwnership = normalizeNullableOwnership(ds.ownership_type);
    const isStreaming = targetOwnership === 'streaming_only';
    const cleanLoc = isStreaming ? null : normalizeNullableString(ds.location_id);
    const cleanLevel =
      cleanLoc && ds.shelf_level && ds.shelf_level >= 1
        ? Math.round(ds.shelf_level)
        : null;
    const owners = normalizeOwnerMemberIds(ds.owner_member_ids);

    const match =
      (ds.id ? existingSeasons.find((es) => es.id === ds.id) : undefined) ??
      existingSeasons.find((es) => es.season_number === ds.season_number);

    if (match) {
      const { error: updErr } = await sb
        .from('dvd_seasons')
        .update({
          ownership_type: targetOwnership,
          owner_member_ids: owners,
          location_id: cleanLoc,
          shelf_level: cleanLevel,
          presence_status: null,
          loaned_to: null,
          loaned_at: null,
        })
        .eq('id', match.id);
      if (updErr) throw formatSupabaseError('dvd_seasons', updErr);
    } else {
      toInsert.push({
        item_id: seriesItemId,
        season_number: ds.season_number,
        episode_count: ds.episode_count,
        year: ds.year,
        poster_url: ds.poster_url ?? null,
        ownership_type: targetOwnership,
        location_id: cleanLoc,
        shelf_level: cleanLevel,
        presence_status: null,
        loaned_to: null,
        loaned_at: null,
        owner_member_ids: owners,
      });
    }
  }

  if (toInsert.length > 0) {
    const { error: insErr } = await sb.from('dvd_seasons').insert(toInsert);
    if (insErr) throw formatSupabaseError('dvd_seasons', insErr);
  }

  const [finalSeasonsRes, finalWatchesRes] = await Promise.all([
    sb
      .from('dvd_seasons')
      .select('*')
      .eq('item_id', seriesItemId)
      .order('season_number', { ascending: true }),
    sb.from('dvd_watches').select('*').eq('item_id', seriesItemId),
  ]);
  if (finalSeasonsRes.error) {
    throw formatSupabaseError('dvd_seasons', finalSeasonsRes.error);
  }
  if (finalWatchesRes.error) {
    throw formatSupabaseError('dvd_watches', finalWatchesRes.error);
  }

  return {
    ...parent,
    seasons: (finalSeasonsRes.data ?? []).map((r) =>
      normalizeSeason(r as Record<string, unknown>),
    ),
    watches: (finalWatchesRes.data ?? []).map((r) =>
      normalizeWatch(r as Record<string, unknown>),
    ),
  };
}

export interface DvdOwnershipPatch {
  ownership_type: DvdOwnershipType;
  source_note?: string | null;
  location_id?: string | null;
  shelf_level?: number | null;
  preserve_presence?: boolean;
  reset_seasons_presence?: boolean;
}

/**
 * Switches an item between 'physical' and 'streaming_only' (or updates its
 * physical location) without altering dvd_watches (history, ratings, comments
 * remain untouched).
 * - To 'physical': clears source_note, optionally sets location_id/shelf_level,
 *   and sets presence_status = 'on_shelf' unless preserve_presence is true.
 * - To 'streaming_only': resets location/shelf/presence/loan fields on the item
 *   and (unless reset_seasons_presence === false) on all linked dvd_seasons.
 */
export async function updateDvdItemOwnership(
  itemId: string,
  patch: DvdOwnershipPatch,
): Promise<DvdItem> {
  const now = new Date().toISOString();
  const isStreaming = patch.ownership_type === 'streaming_only';
  const shouldResetSeasons =
    isStreaming && patch.reset_seasons_presence !== false;

  const normalizedLocId =
    patch.location_id !== undefined
      ? normalizeNullableString(patch.location_id)
      : undefined;
  const normalizedShelfLevel =
    patch.location_id !== undefined
      ? normalizedLocId &&
        typeof patch.shelf_level === 'number' &&
        Number.isFinite(patch.shelf_level) &&
        patch.shelf_level >= 1
        ? Math.round(patch.shelf_level)
        : null
      : undefined;

  const itemPayload: Record<string, unknown> = isStreaming
    ? {
        ownership_type: 'streaming_only',
        source_note: normalizeNullableString(patch.source_note),
        location_id: null,
        shelf_level: null,
        presence_status: 'on_shelf',
        loaned_to: null,
        loaned_at: null,
        updated_at: now,
      }
    : {
        ownership_type: 'physical',
        source_note: null,
        ...(normalizedLocId !== undefined
          ? { location_id: normalizedLocId, shelf_level: normalizedShelfLevel }
          : {}),
        ...(!patch.preserve_presence
          ? {
              presence_status: 'on_shelf',
              loaned_to: null,
              loaned_at: null,
            }
          : {}),
        updated_at: now,
      };

  const seasonResetPayload = {
    location_id: null,
    shelf_level: null,
    presence_status: null,
    loaned_to: null,
    loaned_at: null,
  };

  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    const target = db.dvd_items.find((it) => it.id === itemId);
    if (!target) throw new Error('Œuvre introuvable.');
    Object.assign(target, itemPayload);
    if (shouldResetSeasons) {
      for (const season of db.dvd_seasons) {
        if (season.item_id === itemId) {
          Object.assign(season, seasonResetPayload);
        }
      }
    }
    writeLocalDb(db);
    return { ...target };
  }

  const { data, error } = await sb
    .from('dvd_items')
    .update(itemPayload)
    .eq('id', itemId)
    .select('*')
    .single();
  if (error) throw error;

  if (shouldResetSeasons) {
    const { error: seasonsError } = await sb
      .from('dvd_seasons')
      .update(seasonResetPayload)
      .eq('item_id', itemId);
    if (seasonsError) throw seasonsError;
  }

  return normalizeItem(data as Record<string, unknown>);
}

export async function deleteDvdItem(id: string): Promise<void> {
  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    const target = db.dvd_items.find((it) => it.id === id);
    const oldBoxsetId = target?.boxset_id ?? null;
    db.dvd_items = db.dvd_items.filter((it) => it.id !== id);
    db.dvd_seasons = db.dvd_seasons.filter((s) => s.item_id !== id);
    db.dvd_watches = db.dvd_watches.filter((w) => w.item_id !== id);
    db.dvd_random_pool = db.dvd_random_pool.filter((p) => p.item_id !== id);
    db.dvd_temp_list_items = db.dvd_temp_list_items.filter((li) => li.item_id !== id);
    db.dvd_perm_list_items = db.dvd_perm_list_items.filter((li) => li.item_id !== id);
    if (oldBoxsetId) {
      dissolveBoxsetInLocalDb(db, oldBoxsetId);
    }
    writeLocalDb(db);
    return;
  }

  const { data: existingRow, error: existingRowErr } = await sb
    .from('dvd_items')
    .select('boxset_id')
    .eq('id', id)
    .maybeSingle();
  const oldBoxsetId =
    existingRowErr && isMissingColumnError(existingRowErr, 'boxset_id')
      ? null
      : normalizeNullableString(
          (existingRow as Record<string, unknown> | null)?.boxset_id,
        );

  const { error } = await sb.from('dvd_items').delete().eq('id', id);
  if (error) throw error;

  if (oldBoxsetId) {
    await dissolveBoxsetIfUnderPopulatedSupabase(sb, oldBoxsetId);
  }
}

// =============================================================================
// Boxsets CRUD (movies only) with automatic dissolution when <= 1 movie remains
// =============================================================================

function dissolveBoxsetInLocalDb(db: DvdLocalDb, boxsetId: string): boolean {
  const linked = db.dvd_items.filter((it) => it.boxset_id === boxsetId);
  if (linked.length > 1) return false;
  for (const movie of linked) {
    movie.boxset_id = null;
  }
  db.dvd_boxsets = db.dvd_boxsets.filter((b) => b.id !== boxsetId);
  return true;
}

async function dissolveBoxsetIfUnderPopulatedSupabase(
  sb: NonNullable<ReturnType<typeof getSupabaseClient>>,
  boxsetId: string,
): Promise<boolean> {
  const { data: remaining, error: remErr } = await sb
    .from('dvd_items')
    .select('id')
    .eq('boxset_id', boxsetId);
  if (remErr) {
    if (isMissingTableError(remErr, 'dvd_boxsets')) return false;
    throw formatSupabaseError('dvd_items', remErr);
  }
  const rows = remaining ?? [];
  if (rows.length > 1) return false;
  if (rows.length === 1) {
    const { error: detachErr } = await sb
      .from('dvd_items')
      .update({ boxset_id: null })
      .eq('id', (rows[0] as { id: string }).id);
    if (detachErr) throw formatSupabaseError('dvd_items', detachErr);
  }
  const { error: delErr } = await sb
    .from('dvd_boxsets')
    .delete()
    .eq('id', boxsetId);
  if (delErr && !isMissingTableError(delErr, 'dvd_boxsets')) {
    throw formatSupabaseError('dvd_boxsets', delErr);
  }
  return true;
}

function sanitizeBoxsetInput(input: DvdBoxsetInput) {
  const locationId = normalizeNullableString(input.location_id);
  const shelfLvl =
    locationId &&
    typeof input.shelf_level === 'number' &&
    Number.isFinite(input.shelf_level) &&
    input.shelf_level >= 1
      ? Math.round(input.shelf_level)
      : null;
  return {
    name: normalizeNullableString(input.name),
    format: input.format ? normalizeFormat(input.format) : 'DVD',
    barcode: normalizeNullableString(input.barcode),
    location_id: locationId,
    shelf_level: shelfLvl,
    owner_member_ids: normalizeOwnerMemberIds(input.owner_member_ids),
    note: normalizeNullableString(input.note),
  };
}

export async function createDvdBoxsetWithMovies(
  boxsetInput: DvdBoxsetInput,
  movieInputs: DvdItemInput[],
): Promise<{ boxset: DvdBoxset; items: DvdItemWithDetails[] }> {
  const moviesOnly = movieInputs.filter((m) => m.media_type === 'movie');
  if (moviesOnly.length < 2) {
    throw new Error('Un coffret doit contenir au moins 2 films.');
  }
  const cleanedBoxset = sanitizeBoxsetInput(boxsetInput);
  const now = new Date().toISOString();

  const applyCommonFields = (m: DvdItemInput): DvdItemInput => ({
    ...m,
    media_type: 'movie',
    ownership_type: 'physical',
    source_note: null,
    format: cleanedBoxset.format ?? m.format,
    barcode: cleanedBoxset.barcode,
    location_id: cleanedBoxset.location_id,
    shelf_level: cleanedBoxset.shelf_level,
    owner_member_ids: [...cleanedBoxset.owner_member_ids],
    presence_status: 'on_shelf',
    loaned_to: null,
    loaned_at: null,
    is_exact: true,
    seasons: [],
  });

  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    const boxset: DvdBoxset = {
      id: generateClientId(),
      ...cleanedBoxset,
      created_at: now,
    };
    db.dvd_boxsets.push(boxset);
    const createdItems: DvdItemWithDetails[] = [];
    for (const rawMovie of moviesOnly) {
      const cleanedItem = sanitizeItemInputForDb({
        ...applyCommonFields(rawMovie),
        boxset_id: boxset.id,
      });
      if (!cleanedItem.title_fr) continue;
      const item: DvdItem = {
        id: generateClientId(),
        ...cleanedItem,
        boxset_id: boxset.id,
        created_at: now,
        updated_at: now,
      };
      db.dvd_items.push(item);
      createdItems.push({ ...item, seasons: [], watches: [] });
    }
    writeLocalDb(db);
    return { boxset, items: createdItems };
  }

  const { data: boxsetRow, error: boxsetErr } = await sb
    .from('dvd_boxsets')
    .insert({ ...cleanedBoxset, created_at: now })
    .select('*')
    .single();
  if (boxsetErr) {
    if (isMissingTableError(boxsetErr, 'dvd_boxsets')) {
      throw new Error(
        'La table dvd_boxsets est absente. Exécutez supabase/migrations/20261231_add_dvd_boxsets.sql dans le SQL Editor de Supabase.',
      );
    }
    throw formatSupabaseError('dvd_boxsets', boxsetErr);
  }
  const boxset = normalizeBoxset(boxsetRow as Record<string, unknown>);

  const createdItems: DvdItemWithDetails[] = [];
  for (const rawMovie of moviesOnly) {
    const created = await createDvdItem({
      ...applyCommonFields(rawMovie),
      boxset_id: boxset.id,
    });
    createdItems.push(created);
  }
  return { boxset, items: createdItems };
}

export async function createDvdBoxsetFromExistingMovies(
  boxsetInput: DvdBoxsetInput,
  movieIds: string[],
): Promise<DvdBoxset> {
  const uniqueIds = Array.from(new Set(movieIds.filter(Boolean)));
  if (uniqueIds.length < 2) {
    throw new Error('Un coffret doit contenir au moins 2 films.');
  }
  const cleanedBoxset = sanitizeBoxsetInput(boxsetInput);
  const now = new Date().toISOString();

  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    const boxset: DvdBoxset = {
      id: generateClientId(),
      ...cleanedBoxset,
      created_at: now,
    };
    const oldBoxsetIds = new Set<string>();
    for (const id of uniqueIds) {
      const target = db.dvd_items.find(
        (it) => it.id === id && it.media_type === 'movie',
      );
      if (!target) continue;
      if (target.boxset_id) oldBoxsetIds.add(target.boxset_id);
      target.boxset_id = boxset.id;
      target.ownership_type = 'physical';
      target.source_note = null;
      if (cleanedBoxset.format) target.format = cleanedBoxset.format;
      target.barcode = cleanedBoxset.barcode;
      target.location_id = cleanedBoxset.location_id;
      target.shelf_level = cleanedBoxset.shelf_level;
      target.owner_member_ids = [...cleanedBoxset.owner_member_ids];
      target.updated_at = now;
    }
    db.dvd_boxsets.push(boxset);
    for (const oldId of oldBoxsetIds) {
      dissolveBoxsetInLocalDb(db, oldId);
    }
    writeLocalDb(db);
    return boxset;
  }

  const { data: prevRows, error: prevErr } = await sb
    .from('dvd_items')
    .select('id, boxset_id')
    .in('id', uniqueIds);
  if (prevErr) throw formatSupabaseError('dvd_items', prevErr);
  const oldBoxsetIds = new Set<string>();
  for (const r of prevRows ?? []) {
    const bId = normalizeNullableString((r as Record<string, unknown>).boxset_id);
    if (bId) oldBoxsetIds.add(bId);
  }

  const { data: boxsetRow, error: boxsetErr } = await sb
    .from('dvd_boxsets')
    .insert({ ...cleanedBoxset, created_at: now })
    .select('*')
    .single();
  if (boxsetErr) {
    if (isMissingTableError(boxsetErr, 'dvd_boxsets')) {
      throw new Error(
        'La table dvd_boxsets est absente. Exécutez supabase/migrations/20261231_add_dvd_boxsets.sql dans le SQL Editor de Supabase.',
      );
    }
    throw formatSupabaseError('dvd_boxsets', boxsetErr);
  }
  const boxset = normalizeBoxset(boxsetRow as Record<string, unknown>);

  const syncPayload: Record<string, unknown> = {
    boxset_id: boxset.id,
    ownership_type: 'physical',
    source_note: null,
    barcode: cleanedBoxset.barcode,
    location_id: cleanedBoxset.location_id,
    shelf_level: cleanedBoxset.shelf_level,
    owner_member_ids: cleanedBoxset.owner_member_ids,
    updated_at: now,
  };
  if (cleanedBoxset.format) syncPayload.format = cleanedBoxset.format;

  const { error: updErr } = await sb
    .from('dvd_items')
    .update(syncPayload)
    .in('id', uniqueIds);
  if (updErr) throw formatSupabaseError('dvd_items', updErr);

  for (const oldId of oldBoxsetIds) {
    await dissolveBoxsetIfUnderPopulatedSupabase(sb, oldId);
  }

  return boxset;
}

export async function syncDvdBoxset(
  boxsetId: string,
  patch: Partial<DvdBoxsetInput>,
): Promise<DvdBoxset> {
  const now = new Date().toISOString();
  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    const boxset = db.dvd_boxsets.find((b) => b.id === boxsetId);
    if (!boxset) throw new Error('Coffret introuvable.');
    if (patch.name !== undefined) boxset.name = normalizeNullableString(patch.name);
    if (patch.format !== undefined) {
      boxset.format = patch.format ? normalizeFormat(patch.format) : boxset.format;
    }
    if (patch.barcode !== undefined) {
      boxset.barcode = normalizeNullableString(patch.barcode);
    }
    if (patch.location_id !== undefined) {
      boxset.location_id = normalizeNullableString(patch.location_id);
      if (!boxset.location_id) boxset.shelf_level = null;
    }
    if (patch.shelf_level !== undefined) {
      boxset.shelf_level =
        boxset.location_id && patch.shelf_level && patch.shelf_level >= 1
          ? Math.round(patch.shelf_level)
          : null;
    }
    if (patch.owner_member_ids !== undefined) {
      boxset.owner_member_ids = normalizeOwnerMemberIds(patch.owner_member_ids);
    }
    if (patch.note !== undefined) boxset.note = normalizeNullableString(patch.note);

    for (const item of db.dvd_items) {
      if (item.boxset_id !== boxsetId) continue;
      item.ownership_type = 'physical';
      item.source_note = null;
      if (boxset.format) item.format = boxset.format;
      item.barcode = boxset.barcode;
      item.location_id = boxset.location_id;
      item.shelf_level = boxset.shelf_level;
      item.owner_member_ids = [...boxset.owner_member_ids];
      item.updated_at = now;
    }
    writeLocalDb(db);
    return { ...boxset };
  }

  const boxsetPatch: Record<string, unknown> = {};
  if (patch.name !== undefined) boxsetPatch.name = normalizeNullableString(patch.name);
  if (patch.format !== undefined && patch.format) {
    boxsetPatch.format = normalizeFormat(patch.format);
  }
  if (patch.barcode !== undefined) {
    boxsetPatch.barcode = normalizeNullableString(patch.barcode);
  }
  if (patch.location_id !== undefined) {
    const loc = normalizeNullableString(patch.location_id);
    boxsetPatch.location_id = loc;
    if (!loc) boxsetPatch.shelf_level = null;
  }
  if (patch.shelf_level !== undefined) {
    boxsetPatch.shelf_level =
      (patch.location_id !== undefined
        ? normalizeNullableString(patch.location_id)
        : true) &&
      patch.shelf_level &&
      patch.shelf_level >= 1
        ? Math.round(patch.shelf_level)
        : null;
  }
  if (patch.owner_member_ids !== undefined) {
    boxsetPatch.owner_member_ids = normalizeOwnerMemberIds(patch.owner_member_ids);
  }
  if (patch.note !== undefined) boxsetPatch.note = normalizeNullableString(patch.note);

  const { data: updatedRow, error: updBoxErr } = await sb
    .from('dvd_boxsets')
    .update(boxsetPatch)
    .eq('id', boxsetId)
    .select('*')
    .single();
  if (updBoxErr) throw formatSupabaseError('dvd_boxsets', updBoxErr);
  const updatedBoxset = normalizeBoxset(updatedRow as Record<string, unknown>);

  const syncItemPayload: Record<string, unknown> = {
    ownership_type: 'physical',
    source_note: null,
    barcode: updatedBoxset.barcode,
    location_id: updatedBoxset.location_id,
    shelf_level: updatedBoxset.shelf_level,
    owner_member_ids: updatedBoxset.owner_member_ids,
    updated_at: now,
  };
  if (updatedBoxset.format) syncItemPayload.format = updatedBoxset.format;

  const { error: syncErr } = await sb
    .from('dvd_items')
    .update(syncItemPayload)
    .eq('boxset_id', boxsetId);
  if (syncErr) throw formatSupabaseError('dvd_items', syncErr);

  return updatedBoxset;
}

export async function addMovieToDvdBoxset(
  boxsetId: string,
  movieId: string,
): Promise<{ dissolvedOldBoxsetId: string | null }> {
  const now = new Date().toISOString();
  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    const boxset = db.dvd_boxsets.find((b) => b.id === boxsetId);
    if (!boxset) throw new Error('Coffret introuvable.');
    const movie = db.dvd_items.find(
      (it) => it.id === movieId && it.media_type === 'movie',
    );
    if (!movie) throw new Error('Film introuvable.');
    const oldBoxsetId = movie.boxset_id;
    movie.boxset_id = boxsetId;
    movie.ownership_type = 'physical';
    movie.source_note = null;
    if (boxset.format) movie.format = boxset.format;
    movie.barcode = boxset.barcode;
    movie.location_id = boxset.location_id;
    movie.shelf_level = boxset.shelf_level;
    movie.owner_member_ids = [...boxset.owner_member_ids];
    movie.updated_at = now;

    let dissolvedOldBoxsetId: string | null = null;
    if (oldBoxsetId && oldBoxsetId !== boxsetId) {
      const dissolved = dissolveBoxsetInLocalDb(db, oldBoxsetId);
      if (dissolved) dissolvedOldBoxsetId = oldBoxsetId;
    }
    writeLocalDb(db);
    return { dissolvedOldBoxsetId };
  }

  const [{ data: boxsetRow, error: boxErr }, { data: movieRow, error: movErr }] =
    await Promise.all([
      sb.from('dvd_boxsets').select('*').eq('id', boxsetId).single(),
      sb.from('dvd_items').select('id, boxset_id, media_type').eq('id', movieId).single(),
    ]);
  if (boxErr) throw formatSupabaseError('dvd_boxsets', boxErr);
  if (movErr) throw formatSupabaseError('dvd_items', movErr);
  const boxset = normalizeBoxset(boxsetRow as Record<string, unknown>);
  const oldBoxsetId = normalizeNullableString(
    (movieRow as Record<string, unknown>).boxset_id,
  );

  const syncPayload: Record<string, unknown> = {
    boxset_id: boxsetId,
    ownership_type: 'physical',
    source_note: null,
    barcode: boxset.barcode,
    location_id: boxset.location_id,
    shelf_level: boxset.shelf_level,
    owner_member_ids: boxset.owner_member_ids,
    updated_at: now,
  };
  if (boxset.format) syncPayload.format = boxset.format;

  const { error: updErr } = await sb
    .from('dvd_items')
    .update(syncPayload)
    .eq('id', movieId);
  if (updErr) throw formatSupabaseError('dvd_items', updErr);

  let dissolvedOldBoxsetId: string | null = null;
  if (oldBoxsetId && oldBoxsetId !== boxsetId) {
    const dissolved = await dissolveBoxsetIfUnderPopulatedSupabase(sb, oldBoxsetId);
    if (dissolved) dissolvedOldBoxsetId = oldBoxsetId;
  }
  return { dissolvedOldBoxsetId };
}

export async function detachMovieFromDvdBoxset(
  movieId: string,
): Promise<{ dissolvedBoxsetId: string | null }> {
  const now = new Date().toISOString();
  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    const movie = db.dvd_items.find((it) => it.id === movieId);
    if (!movie) throw new Error('Film introuvable.');
    const oldBoxsetId = movie.boxset_id;
    movie.boxset_id = null;
    movie.updated_at = now;
    let dissolvedBoxsetId: string | null = null;
    if (oldBoxsetId) {
      const dissolved = dissolveBoxsetInLocalDb(db, oldBoxsetId);
      if (dissolved) dissolvedBoxsetId = oldBoxsetId;
    }
    writeLocalDb(db);
    return { dissolvedBoxsetId };
  }

  const { data: movieRow, error: fetchErr } = await sb
    .from('dvd_items')
    .select('boxset_id')
    .eq('id', movieId)
    .single();
  if (fetchErr) throw formatSupabaseError('dvd_items', fetchErr);
  const oldBoxsetId = normalizeNullableString(
    (movieRow as Record<string, unknown>).boxset_id,
  );
  if (!oldBoxsetId) return { dissolvedBoxsetId: null };

  const { error: updErr } = await sb
    .from('dvd_items')
    .update({ boxset_id: null, updated_at: now })
    .eq('id', movieId);
  if (updErr) throw formatSupabaseError('dvd_items', updErr);

  const dissolved = await dissolveBoxsetIfUnderPopulatedSupabase(sb, oldBoxsetId);
  return { dissolvedBoxsetId: dissolved ? oldBoxsetId : null };
}

export async function deleteDvdBoxset(boxsetId: string): Promise<void> {
  const now = new Date().toISOString();
  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    for (const item of db.dvd_items) {
      if (item.boxset_id === boxsetId) {
        item.boxset_id = null;
        item.updated_at = now;
      }
    }
    db.dvd_boxsets = db.dvd_boxsets.filter((b) => b.id !== boxsetId);
    writeLocalDb(db);
    return;
  }

  const { error: detachErr } = await sb
    .from('dvd_items')
    .update({ boxset_id: null, updated_at: now })
    .eq('boxset_id', boxsetId);
  if (detachErr) throw formatSupabaseError('dvd_items', detachErr);

  const { error: delErr } = await sb
    .from('dvd_boxsets')
    .delete()
    .eq('id', boxsetId);
  if (delErr) throw formatSupabaseError('dvd_boxsets', delErr);
}

// =============================================================================
// Watches CRUD
// =============================================================================

export async function upsertDvdWatch(input: {
  id?: string;
  item_id: string;
  season_id: string | null;
  episode_number: number | null;
  member_id: string;
  watched_date: string | null;
  rating: number | null;
  comment: string | null;
  logged_by_member_id?: string | null;
  review_prompt_dismissed?: boolean;
}): Promise<DvdWatch> {
  const cleaned: Record<string, unknown> = {
    item_id: input.item_id,
    season_id: input.season_id,
    episode_number: input.episode_number,
    member_id: input.member_id,
    watched_date: normalizeNullableString(input.watched_date),
    rating:
      input.rating !== null && input.rating >= 1 && input.rating <= 5
        ? Math.round(input.rating)
        : null,
    comment: normalizeNullableString(input.comment),
  };
  if (input.logged_by_member_id !== undefined) {
    cleaned.logged_by_member_id = normalizeNullableString(input.logged_by_member_id);
  }
  if (input.review_prompt_dismissed !== undefined) {
    cleaned.review_prompt_dismissed = Boolean(input.review_prompt_dismissed);
  }

  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    if (input.id) {
      const existing = db.dvd_watches.find((w) => w.id === input.id);
      if (existing) {
        Object.assign(existing, cleaned);
        writeLocalDb(db);
        return { ...existing };
      }
    }
    const created: DvdWatch = {
      id: generateClientId(),
      item_id: input.item_id,
      season_id: input.season_id,
      episode_number: input.episode_number,
      member_id: input.member_id,
      watched_date: cleaned.watched_date as string | null,
      rating: cleaned.rating as number | null,
      comment: cleaned.comment as string | null,
      logged_by_member_id: (cleaned.logged_by_member_id as string | null) ?? null,
      review_prompt_dismissed: Boolean(cleaned.review_prompt_dismissed),
      created_at: new Date().toISOString(),
    };
    db.dvd_watches.push(created);
    writeLocalDb(db);
    return created;
  }

  if (input.id) {
    const { data, error } = await sb
      .from('dvd_watches')
      .update(cleaned)
      .eq('id', input.id)
      .select('*')
      .single();
    if (error) throw formatSupabaseError('dvd_watches', error);
    return normalizeWatch(data as Record<string, unknown>);
  }

  const { data, error } = await sb
    .from('dvd_watches')
    .insert({ ...cleaned, created_at: new Date().toISOString() })
    .select('*')
    .single();
  if (error) throw formatSupabaseError('dvd_watches', error);
  return normalizeWatch(data as Record<string, unknown>);
}

/**
 * Always inserts a NEW row in dvd_watches (never overwrites previous watches).
 */
export async function quickLogDvdWatch(
  itemId: string,
  memberId: string,
  watchedDate: string | null,
  seasonId: string | null = null,
  episodeNumber: number | null = null,
): Promise<DvdWatch> {
  return upsertDvdWatch({
    item_id: itemId,
    season_id: seasonId,
    episode_number: episodeNumber,
    member_id: memberId,
    watched_date: watchedDate,
    rating: null,
    comment: null,
    logged_by_member_id: memberId,
    review_prompt_dismissed: false,
  });
}

/**
 * Logs a watch (or rewatch) for one or multiple members simultaneously.
 * For members other than active_member_id, sets logged_by_member_id = active_member_id
 * and leaves rating/comment as null so they get prompted to rate/comment.
 * Never overwrites existing watch rows.
 */
export async function logDvdWatches(
  payload: DvdLogWatchPayload,
): Promise<DvdWatch[]> {
  const uniqueMemberIds = Array.from(new Set(payload.member_ids.filter(Boolean)));
  if (uniqueMemberIds.length === 0) {
    throw new Error('Sélectionnez au moins un membre.');
  }

  const dateClean = normalizeNullableString(payload.watched_date);
  const ratingClean =
    payload.rating !== null && payload.rating >= 1 && payload.rating <= 5
      ? Math.round(payload.rating)
      : null;
  const commentClean = normalizeNullableString(payload.comment);
  const now = new Date().toISOString();

  const rowsToInsert = uniqueMemberIds.map((memberId) => {
    const isActive = memberId === payload.active_member_id;
    return {
      item_id: payload.item_id,
      season_id: payload.season_id,
      episode_number: payload.episode_number,
      member_id: memberId,
      watched_date: dateClean,
      rating: isActive ? ratingClean : null,
      comment: isActive ? commentClean : null,
      logged_by_member_id: payload.active_member_id,
      review_prompt_dismissed: false,
      created_at: now,
    };
  });

  const sb = getSupabaseClient();
  let created: DvdWatch[] = [];
  if (!sb) {
    const db = readLocalDb();
    created = rowsToInsert.map((row) => ({
      id: generateClientId(),
      ...row,
    }));
    db.dvd_watches.push(...created);
    if (payload.remove_from_pool) {
      db.dvd_random_pool = db.dvd_random_pool.filter(
        (p) => p.item_id !== payload.item_id,
      );
    }
    writeLocalDb(db);
    return created;
  }

  const { data, error } = await sb
    .from('dvd_watches')
    .insert(rowsToInsert)
    .select('*');
  if (error) throw formatSupabaseError('dvd_watches', error);
  created = (data ?? []).map((r) => normalizeWatch(r as Record<string, unknown>));

  if (payload.remove_from_pool) {
    const { error: poolErr } = await sb
      .from('dvd_random_pool')
      .delete()
      .eq('item_id', payload.item_id);
    if (poolErr && !isMissingTableError(poolErr, 'dvd_random_pool')) {
      throw formatSupabaseError('dvd_random_pool', poolErr);
    }
  }

  return created;
}

export async function updateDvdWatchReview(
  watchId: string,
  patch: {
    watched_date?: string | null;
    rating?: number | null;
    comment?: string | null;
    review_prompt_dismissed?: boolean;
  },
): Promise<DvdWatch> {
  const payload: Record<string, unknown> = {};
  if (patch.watched_date !== undefined) {
    payload.watched_date = normalizeNullableString(patch.watched_date);
  }
  if (patch.rating !== undefined) {
    payload.rating =
      patch.rating !== null && patch.rating >= 1 && patch.rating <= 5
        ? Math.round(patch.rating)
        : null;
  }
  if (patch.comment !== undefined) {
    payload.comment = normalizeNullableString(patch.comment);
  }
  if (patch.review_prompt_dismissed !== undefined) {
    payload.review_prompt_dismissed = Boolean(patch.review_prompt_dismissed);
  }

  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    const target = db.dvd_watches.find((w) => w.id === watchId);
    if (!target) throw new Error('Visionnage introuvable.');
    Object.assign(target, payload);
    writeLocalDb(db);
    return { ...target };
  }

  const { data, error } = await sb
    .from('dvd_watches')
    .update(payload)
    .eq('id', watchId)
    .select('*')
    .single();
  if (error) throw formatSupabaseError('dvd_watches', error);
  return normalizeWatch(data as Record<string, unknown>);
}

export async function dismissDvdWatchReviewPrompt(
  watchId: string,
): Promise<void> {
  await updateDvdWatchReview(watchId, { review_prompt_dismissed: true });
}

export async function deleteDvdWatch(watchId: string): Promise<void> {
  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    db.dvd_watches = db.dvd_watches.filter((w) => w.id !== watchId);
    writeLocalDb(db);
    return;
  }

  const { error } = await sb.from('dvd_watches').delete().eq('id', watchId);
  if (error) throw formatSupabaseError('dvd_watches', error);
}

export async function deleteDvdWatches(watchIds: string[]): Promise<void> {
  const uniqueIds = Array.from(new Set(watchIds.filter(Boolean)));
  if (uniqueIds.length === 0) return;

  const sb = getSupabaseClient();
  if (!sb) {
    const idSet = new Set(uniqueIds);
    const db = readLocalDb();
    db.dvd_watches = db.dvd_watches.filter((w) => !idSet.has(w.id));
    writeLocalDb(db);
    return;
  }

  const { error } = await sb.from('dvd_watches').delete().in('id', uniqueIds);
  if (error) throw formatSupabaseError('dvd_watches', error);
}

export async function toggleMovieWatch(
  itemId: string,
  memberId: string,
  watchedDate: string | null = null,
): Promise<{ watched: boolean }> {
  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    const existing = db.dvd_watches.filter(
      (w) =>
        w.item_id === itemId &&
        w.member_id === memberId &&
        w.season_id === null &&
        w.episode_number === null,
    );
    if (existing.length > 0) {
      const ids = new Set(existing.map((w) => w.id));
      db.dvd_watches = db.dvd_watches.filter((w) => !ids.has(w.id));
      writeLocalDb(db);
      return { watched: false };
    }
    db.dvd_watches.push({
      id: generateClientId(),
      item_id: itemId,
      season_id: null,
      episode_number: null,
      member_id: memberId,
      watched_date: normalizeNullableString(watchedDate),
      rating: null,
      comment: null,
      logged_by_member_id: memberId,
      review_prompt_dismissed: false,
      created_at: new Date().toISOString(),
    });
    writeLocalDb(db);
    return { watched: true };
  }

  const { data: existing, error: fetchError } = await sb
    .from('dvd_watches')
    .select('id')
    .eq('item_id', itemId)
    .eq('member_id', memberId)
    .is('season_id', null)
    .is('episode_number', null);
  if (fetchError) throw fetchError;

  if (existing && existing.length > 0) {
    const { error: delError } = await sb
      .from('dvd_watches')
      .delete()
      .in(
        'id',
        existing.map((r) => String((r as { id: string }).id)),
      );
    if (delError) throw delError;
    return { watched: false };
  }

  const { error: insError } = await sb.from('dvd_watches').insert({
    item_id: itemId,
    season_id: null,
    episode_number: null,
    member_id: memberId,
    watched_date: normalizeNullableString(watchedDate),
    rating: null,
    comment: null,
    logged_by_member_id: memberId,
    review_prompt_dismissed: false,
  });
  if (insError) throw insError;
  return { watched: true };
}

export async function toggleEpisodeWatch(
  itemId: string,
  seasonId: string,
  episodeNumber: number,
  memberId: string,
  watchedDate: string | null = null,
): Promise<{ watched: boolean }> {
  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    const existing = db.dvd_watches.filter(
      (w) =>
        w.item_id === itemId &&
        w.season_id === seasonId &&
        w.episode_number === episodeNumber &&
        w.member_id === memberId,
    );
    if (existing.length > 0) {
      const ids = new Set(existing.map((w) => w.id));
      db.dvd_watches = db.dvd_watches.filter((w) => !ids.has(w.id));
      writeLocalDb(db);
      return { watched: false };
    }
    db.dvd_watches.push({
      id: generateClientId(),
      item_id: itemId,
      season_id: seasonId,
      episode_number: episodeNumber,
      member_id: memberId,
      watched_date: normalizeNullableString(watchedDate),
      rating: null,
      comment: null,
      logged_by_member_id: memberId,
      review_prompt_dismissed: false,
      created_at: new Date().toISOString(),
    });
    writeLocalDb(db);
    return { watched: true };
  }

  const { data: existing, error: fetchError } = await sb
    .from('dvd_watches')
    .select('id')
    .eq('item_id', itemId)
    .eq('season_id', seasonId)
    .eq('episode_number', episodeNumber)
    .eq('member_id', memberId);
  if (fetchError) throw fetchError;

  if (existing && existing.length > 0) {
    const { error: delError } = await sb
      .from('dvd_watches')
      .delete()
      .in(
        'id',
        existing.map((r) => String((r as { id: string }).id)),
      );
    if (delError) throw delError;
    return { watched: false };
  }

  const { error: insError } = await sb.from('dvd_watches').insert({
    item_id: itemId,
    season_id: seasonId,
    episode_number: episodeNumber,
    member_id: memberId,
    watched_date: normalizeNullableString(watchedDate),
    rating: null,
    comment: null,
    logged_by_member_id: memberId,
    review_prompt_dismissed: false,
  });
  if (insError) throw insError;
  return { watched: true };
}

export async function markSeasonWatched(
  itemId: string,
  seasonId: string,
  episodeCount: number,
  memberId: string,
  watchedDate: string | null = null,
): Promise<void> {
  const total = Math.max(0, Math.round(episodeCount));
  if (total === 0) return;
  const dateClean = normalizeNullableString(watchedDate);
  const now = new Date().toISOString();

  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    const already = new Set<number>();
    for (const w of db.dvd_watches) {
      if (
        w.season_id === seasonId &&
        w.member_id === memberId &&
        w.episode_number !== null
      ) {
        already.add(w.episode_number);
      }
    }
    for (let ep = 1; ep <= total; ep += 1) {
      if (already.has(ep)) continue;
      db.dvd_watches.push({
        id: generateClientId(),
        item_id: itemId,
        season_id: seasonId,
        episode_number: ep,
        member_id: memberId,
        watched_date: dateClean,
        rating: null,
        comment: null,
        logged_by_member_id: memberId,
        review_prompt_dismissed: false,
        created_at: now,
      });
    }
    writeLocalDb(db);
    return;
  }

  const { data: existing, error: fetchError } = await sb
    .from('dvd_watches')
    .select('episode_number')
    .eq('season_id', seasonId)
    .eq('member_id', memberId);
  if (fetchError) throw fetchError;

  const already = new Set<number>(
    (existing ?? [])
      .map((r) => Number((r as { episode_number?: number | null }).episode_number))
      .filter((n) => Number.isFinite(n) && n > 0),
  );

  const inserts: Array<Record<string, unknown>> = [];
  for (let ep = 1; ep <= total; ep += 1) {
    if (already.has(ep)) continue;
    inserts.push({
      item_id: itemId,
      season_id: seasonId,
      episode_number: ep,
      member_id: memberId,
      watched_date: dateClean,
      rating: null,
      comment: null,
    });
  }
  if (inserts.length > 0) {
    const { error: insError } = await sb.from('dvd_watches').insert(inserts);
    if (insError) throw insError;
  }
}

export async function unmarkSeasonWatched(
  seasonId: string,
  memberId: string,
): Promise<void> {
  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    db.dvd_watches = db.dvd_watches.filter(
      (w) => !(w.season_id === seasonId && w.member_id === memberId),
    );
    writeLocalDb(db);
    return;
  }

  const { error } = await sb
    .from('dvd_watches')
    .delete()
    .eq('season_id', seasonId)
    .eq('member_id', memberId);
  if (error) throw error;
}

// =============================================================================
// Collaborative Random Pool CRUD (dvd_random_pool)
// =============================================================================

export async function addRandomPoolItem(
  itemId: string,
  memberId: string,
): Promise<void> {
  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    const exists = db.dvd_random_pool.some(
      (p) => p.item_id === itemId && p.member_id === memberId,
    );
    if (exists) return;
    db.dvd_random_pool.push({
      id: generateClientId(),
      item_id: itemId,
      member_id: memberId,
      created_at: new Date().toISOString(),
    });
    writeLocalDb(db);
    return;
  }

  const { error } = await sb
    .from('dvd_random_pool')
    .upsert(
      { item_id: itemId, member_id: memberId },
      { onConflict: 'item_id,member_id', ignoreDuplicates: true },
    );
  if (error) {
    if (isMissingTableError(error, 'dvd_random_pool')) {
      throw new Error(
        'La table dvd_random_pool est absente. Exécutez supabase/migrations/20261226_add_dvd_random_pool.sql dans le SQL Editor de Supabase.',
      );
    }
    throw formatSupabaseError('dvd_random_pool', error);
  }
}

export async function removeRandomPoolItem(
  itemId: string,
  memberId: string,
): Promise<void> {
  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    db.dvd_random_pool = db.dvd_random_pool.filter(
      (p) => !(p.item_id === itemId && p.member_id === memberId),
    );
    writeLocalDb(db);
    return;
  }

  const { error } = await sb
    .from('dvd_random_pool')
    .delete()
    .eq('item_id', itemId)
    .eq('member_id', memberId);
  if (error) throw formatSupabaseError('dvd_random_pool', error);
}

export async function toggleRandomPoolItem(
  itemId: string,
  memberId: string,
): Promise<{ inPool: boolean }> {
  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    const existing = db.dvd_random_pool.find(
      (p) => p.item_id === itemId && p.member_id === memberId,
    );
    if (existing) {
      db.dvd_random_pool = db.dvd_random_pool.filter((p) => p.id !== existing.id);
      writeLocalDb(db);
      return { inPool: false };
    }
    db.dvd_random_pool.push({
      id: generateClientId(),
      item_id: itemId,
      member_id: memberId,
      created_at: new Date().toISOString(),
    });
    writeLocalDb(db);
    return { inPool: true };
  }

  const { data: existing, error: fetchError } = await sb
    .from('dvd_random_pool')
    .select('id')
    .eq('item_id', itemId)
    .eq('member_id', memberId)
    .maybeSingle();
  if (fetchError) {
    if (isMissingTableError(fetchError, 'dvd_random_pool')) {
      throw new Error(
        'La table dvd_random_pool est absente. Exécutez supabase/migrations/20261226_add_dvd_random_pool.sql dans le SQL Editor de Supabase.',
      );
    }
    throw formatSupabaseError('dvd_random_pool', fetchError);
  }

  if (existing) {
    await removeRandomPoolItem(itemId, memberId);
    return { inPool: false };
  }
  await addRandomPoolItem(itemId, memberId);
  return { inPool: true };
}

export async function clearMemberRandomPool(memberId: string): Promise<void> {
  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    db.dvd_random_pool = db.dvd_random_pool.filter((p) => p.member_id !== memberId);
    writeLocalDb(db);
    return;
  }

  const { error } = await sb
    .from('dvd_random_pool')
    .delete()
    .eq('member_id', memberId);
  if (error) throw formatSupabaseError('dvd_random_pool', error);
}

export async function clearAllRandomPool(): Promise<void> {
  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    db.dvd_random_pool = [];
    writeLocalDb(db);
    return;
  }

  const nilUuid = '00000000-0000-0000-0000-000000000000';
  const { error } = await sb.from('dvd_random_pool').delete().neq('id', nilUuid);
  if (error) throw formatSupabaseError('dvd_random_pool', error);
}

// =============================================================================
// Temporary Lists CRUD (dvd_temp_lists, dvd_temp_list_members, dvd_temp_list_items)
// Strictly separate from Permanent Lists.
// =============================================================================

export async function createTempList(input: {
  name: string;
  owner_member_id: string | null;
  member_ids: string[];
  hide_authors?: boolean;
}): Promise<DvdTempListWithDetails> {
  const cleanName = input.name.trim();
  if (!cleanName) throw new Error('Le nom de la liste temporaire est requis.');
  const uniqueMemberIds = Array.from(new Set(input.member_ids.filter(Boolean)));
  const hideAuthors = Boolean(input.hide_authors);
  const now = new Date().toISOString();

  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    const list: DvdTempList = {
      id: generateClientId(),
      name: cleanName,
      owner_member_id: input.owner_member_id,
      hide_authors: hideAuthors,
      created_at: now,
    };
    db.dvd_temp_lists.push(list);
    for (const memberId of uniqueMemberIds) {
      db.dvd_temp_list_members.push({ list_id: list.id, member_id: memberId });
    }
    writeLocalDb(db);
    return {
      ...list,
      member_ids: uniqueMemberIds,
      items: [],
    };
  }

  const { data: createdList, error: listErr } = await sb
    .from('dvd_temp_lists')
    .insert({
      name: cleanName,
      owner_member_id: input.owner_member_id,
      hide_authors: hideAuthors,
    })
    .select('*')
    .single();
  if (listErr) {
    if (isMissingTableError(listErr, 'dvd_temp_lists')) {
      throw new Error(
        'Les tables des listes sont absentes. Exécutez supabase/migrations/20261227_add_dvd_lists.sql dans le SQL Editor de Supabase.',
      );
    }
    throw formatSupabaseError('dvd_temp_lists', listErr);
  }
  const normalizedList = normalizeTempList(createdList as Record<string, unknown>);

  if (uniqueMemberIds.length > 0) {
    const { error: memErr } = await sb.from('dvd_temp_list_members').insert(
      uniqueMemberIds.map((memberId) => ({
        list_id: normalizedList.id,
        member_id: memberId,
      })),
    );
    if (memErr) throw formatSupabaseError('dvd_temp_list_members', memErr);
  }

  return {
    ...normalizedList,
    member_ids: uniqueMemberIds,
    items: [],
  };
}

export async function updateTempListSettings(
  listId: string,
  actingMemberId: string,
  patch: {
    name?: string;
    hide_authors?: boolean;
    member_ids?: string[];
  },
): Promise<DvdTempListWithDetails> {
  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    const target = db.dvd_temp_lists.find((l) => l.id === listId);
    if (!target) throw new Error('Liste temporaire introuvable.');
    if (target.owner_member_id !== actingMemberId) {
      throw new Error(
        'Seul le créateur de cette liste temporaire peut modifier ses paramètres.',
      );
    }
    if (patch.name !== undefined) {
      const cleanName = patch.name.trim();
      if (!cleanName) throw new Error('Le nom de la liste temporaire est requis.');
      target.name = cleanName;
    }
    if (patch.hide_authors !== undefined) {
      target.hide_authors = Boolean(patch.hide_authors);
    }
    if (patch.member_ids !== undefined) {
      const uniqueMemberIds = Array.from(new Set(patch.member_ids.filter(Boolean)));
      db.dvd_temp_list_members = db.dvd_temp_list_members.filter(
        (lm) => lm.list_id !== listId,
      );
      for (const memberId of uniqueMemberIds) {
        db.dvd_temp_list_members.push({ list_id: listId, member_id: memberId });
      }
    }
    writeLocalDb(db);
    return {
      ...target,
      member_ids: db.dvd_temp_list_members
        .filter((lm) => lm.list_id === listId)
        .map((lm) => lm.member_id),
      items: db.dvd_temp_list_items
        .filter((li) => li.list_id === listId)
        .sort((a, b) => a.created_at.localeCompare(b.created_at)),
    };
  }

  const { data: existingRow, error: fetchErr } = await sb
    .from('dvd_temp_lists')
    .select('*')
    .eq('id', listId)
    .single();
  if (fetchErr) throw formatSupabaseError('dvd_temp_lists', fetchErr);
  const existing = normalizeTempList(existingRow as Record<string, unknown>);
  if (existing.owner_member_id !== actingMemberId) {
    throw new Error(
      'Seul le créateur de cette liste temporaire peut modifier ses paramètres.',
    );
  }

  const updatePayload: Record<string, unknown> = {};
  if (patch.name !== undefined) {
    const cleanName = patch.name.trim();
    if (!cleanName) throw new Error('Le nom de la liste temporaire est requis.');
    updatePayload.name = cleanName;
  }
  if (patch.hide_authors !== undefined) {
    updatePayload.hide_authors = Boolean(patch.hide_authors);
  }

  let updatedList = existing;
  if (Object.keys(updatePayload).length > 0) {
    const { data, error } = await sb
      .from('dvd_temp_lists')
      .update(updatePayload)
      .eq('id', listId)
      .select('*')
      .single();
    if (error) throw formatSupabaseError('dvd_temp_lists', error);
    updatedList = normalizeTempList(data as Record<string, unknown>);
  }

  if (patch.member_ids !== undefined) {
    const uniqueMemberIds = Array.from(new Set(patch.member_ids.filter(Boolean)));
    const { error: delErr } = await sb
      .from('dvd_temp_list_members')
      .delete()
      .eq('list_id', listId);
    if (delErr) throw formatSupabaseError('dvd_temp_list_members', delErr);
    if (uniqueMemberIds.length > 0) {
      const { error: insErr } = await sb.from('dvd_temp_list_members').insert(
        uniqueMemberIds.map((memberId) => ({
          list_id: listId,
          member_id: memberId,
        })),
      );
      if (insErr) throw formatSupabaseError('dvd_temp_list_members', insErr);
    }
  }

  const [memRes, itemRes] = await Promise.all([
    sb.from('dvd_temp_list_members').select('*').eq('list_id', listId),
    sb
      .from('dvd_temp_list_items')
      .select('*')
      .eq('list_id', listId)
      .order('created_at', { ascending: true }),
  ]);
  if (memRes.error) throw formatSupabaseError('dvd_temp_list_members', memRes.error);
  if (itemRes.error) throw formatSupabaseError('dvd_temp_list_items', itemRes.error);

  return {
    ...updatedList,
    member_ids: (memRes.data ?? []).map((r) =>
      String((r as Record<string, unknown>).member_id),
    ),
    items: (itemRes.data ?? []).map((r) =>
      normalizeTempListItem(r as Record<string, unknown>),
    ),
  };
}

export async function deleteTempList(listId: string): Promise<void> {
  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    db.dvd_temp_lists = db.dvd_temp_lists.filter((l) => l.id !== listId);
    db.dvd_temp_list_members = db.dvd_temp_list_members.filter(
      (lm) => lm.list_id !== listId,
    );
    db.dvd_temp_list_items = db.dvd_temp_list_items.filter(
      (li) => li.list_id !== listId,
    );
    writeLocalDb(db);
    return;
  }

  // ON DELETE CASCADE cleans dvd_temp_list_members and dvd_temp_list_items
  // without touching dvd_items or dvd_perm_lists*.
  const { error } = await sb.from('dvd_temp_lists').delete().eq('id', listId);
  if (error) throw formatSupabaseError('dvd_temp_lists', error);
}

export async function addDvdItemToTempList(
  listId: string,
  itemId: string,
  addedByMemberId: string | null,
): Promise<void> {
  const now = new Date().toISOString();
  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    const exists = db.dvd_temp_list_items.some(
      (li) =>
        li.list_id === listId &&
        li.item_id === itemId &&
        li.added_by_member_id === addedByMemberId,
    );
    if (exists) return;
    db.dvd_temp_list_items.push({
      id: generateClientId(),
      list_id: listId,
      item_id: itemId,
      added_by_member_id: addedByMemberId,
      created_at: now,
    });
    writeLocalDb(db);
    return;
  }

  if (addedByMemberId === null) {
    const { data: existing, error: checkErr } = await sb
      .from('dvd_temp_list_items')
      .select('id')
      .eq('list_id', listId)
      .eq('item_id', itemId)
      .is('added_by_member_id', null)
      .maybeSingle();
    if (checkErr) throw formatSupabaseError('dvd_temp_list_items', checkErr);
    if (existing) return;
  }

  const { error } = await sb.from('dvd_temp_list_items').upsert(
    {
      list_id: listId,
      item_id: itemId,
      added_by_member_id: addedByMemberId,
      created_at: now,
    },
    { onConflict: 'list_id,item_id,added_by_member_id', ignoreDuplicates: true },
  );
  if (error) {
    if (isMissingTableError(error, 'dvd_temp_list_items')) {
      throw new Error(
        'Les tables des listes sont absentes. Exécutez supabase/migrations/20261227_add_dvd_lists.sql dans le SQL Editor de Supabase.',
      );
    }
    throw formatSupabaseError('dvd_temp_list_items', error);
  }
}

export async function removeDvdItemFromTempList(
  listId: string,
  itemId: string,
  addedByMemberId?: string | null,
): Promise<void> {
  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    db.dvd_temp_list_items = db.dvd_temp_list_items.filter((li) => {
      if (li.list_id !== listId || li.item_id !== itemId) return true;
      if (addedByMemberId !== undefined) {
        return li.added_by_member_id !== addedByMemberId;
      }
      return false;
    });
    writeLocalDb(db);
    return;
  }

  let query = sb
    .from('dvd_temp_list_items')
    .delete()
    .eq('list_id', listId)
    .eq('item_id', itemId);
  if (addedByMemberId !== undefined) {
    query =
      addedByMemberId === null
        ? query.is('added_by_member_id', null)
        : query.eq('added_by_member_id', addedByMemberId);
  }
  const { error } = await query;
  if (error) throw formatSupabaseError('dvd_temp_list_items', error);
}

// =============================================================================
// Permanent Lists CRUD (dvd_perm_lists, dvd_perm_list_items)
// Strictly separate from Temporary Lists.
// =============================================================================

export async function createPermList(input: {
  name: string;
  owner_member_id: string | null;
}): Promise<DvdPermListWithDetails> {
  const cleanName = input.name.trim();
  if (!cleanName) throw new Error('Le nom de la liste permanente est requis.');
  const now = new Date().toISOString();

  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    const list: DvdPermList = {
      id: generateClientId(),
      name: cleanName,
      owner_member_id: input.owner_member_id,
      created_at: now,
    };
    db.dvd_perm_lists.push(list);
    writeLocalDb(db);
    return {
      ...list,
      items: [],
    };
  }

  const { data, error } = await sb
    .from('dvd_perm_lists')
    .insert({
      name: cleanName,
      owner_member_id: input.owner_member_id,
    })
    .select('*')
    .single();
  if (error) {
    if (isMissingTableError(error, 'dvd_perm_lists')) {
      throw new Error(
        'Les tables des listes sont absentes. Exécutez supabase/migrations/20261227_add_dvd_lists.sql dans le SQL Editor de Supabase.',
      );
    }
    throw formatSupabaseError('dvd_perm_lists', error);
  }
  return {
    ...normalizePermList(data as Record<string, unknown>),
    items: [],
  };
}

export async function updatePermList(
  listId: string,
  patch: { name: string },
): Promise<DvdPermList> {
  const cleanName = patch.name.trim();
  if (!cleanName) throw new Error('Le nom de la liste permanente est requis.');

  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    const target = db.dvd_perm_lists.find((l) => l.id === listId);
    if (!target) throw new Error('Liste permanente introuvable.');
    target.name = cleanName;
    writeLocalDb(db);
    return { ...target };
  }

  const { data, error } = await sb
    .from('dvd_perm_lists')
    .update({ name: cleanName })
    .eq('id', listId)
    .select('*')
    .single();
  if (error) throw formatSupabaseError('dvd_perm_lists', error);
  return normalizePermList(data as Record<string, unknown>);
}

export async function deletePermList(listId: string): Promise<void> {
  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    db.dvd_perm_lists = db.dvd_perm_lists.filter((l) => l.id !== listId);
    db.dvd_perm_list_items = db.dvd_perm_list_items.filter(
      (li) => li.list_id !== listId,
    );
    writeLocalDb(db);
    return;
  }

  // ON DELETE CASCADE cleans dvd_perm_list_items without touching dvd_items or dvd_temp_lists*.
  const { error } = await sb.from('dvd_perm_lists').delete().eq('id', listId);
  if (error) throw formatSupabaseError('dvd_perm_lists', error);
}

export async function addDvdItemToPermList(
  listId: string,
  itemId: string,
  addedByMemberId: string | null,
): Promise<void> {
  const now = new Date().toISOString();
  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    const exists = db.dvd_perm_list_items.some(
      (li) => li.list_id === listId && li.item_id === itemId,
    );
    if (exists) return;
    db.dvd_perm_list_items.push({
      id: generateClientId(),
      list_id: listId,
      item_id: itemId,
      added_by_member_id: addedByMemberId,
      created_at: now,
    });
    writeLocalDb(db);
    return;
  }

  const { error } = await sb.from('dvd_perm_list_items').upsert(
    {
      list_id: listId,
      item_id: itemId,
      added_by_member_id: addedByMemberId,
      created_at: now,
    },
    { onConflict: 'list_id,item_id', ignoreDuplicates: true },
  );
  if (error) {
    if (isMissingTableError(error, 'dvd_perm_list_items')) {
      throw new Error(
        'Les tables des listes sont absentes. Exécutez supabase/migrations/20261227_add_dvd_lists.sql dans le SQL Editor de Supabase.',
      );
    }
    throw formatSupabaseError('dvd_perm_list_items', error);
  }
}

export async function removeDvdItemFromPermList(
  listId: string,
  itemId: string,
): Promise<void> {
  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    db.dvd_perm_list_items = db.dvd_perm_list_items.filter(
      (li) => !(li.list_id === listId && li.item_id === itemId),
    );
    writeLocalDb(db);
    return;
  }

  const { error } = await sb
    .from('dvd_perm_list_items')
    .delete()
    .eq('list_id', listId)
    .eq('item_id', itemId);
  if (error) throw formatSupabaseError('dvd_perm_list_items', error);
}

// =============================================================================
// Family Wishlist CRUD (dvd_wishlist)
// =============================================================================

export async function addWishlistItem(
  input: DvdWishlistInput,
): Promise<DvdWishlistItem> {
  const titleFr = input.title_fr.trim();
  if (!titleFr) {
    throw new Error('Le titre français est obligatoire.');
  }
  const now = new Date().toISOString();
  const payload = {
    title_fr: titleFr,
    title_original: normalizeNullableString(input.title_original),
    media_type: (input.media_type === 'series' ? 'series' : 'movie') as 'movie' | 'series',
    year: normalizeNullableInt(input.year),
    director: normalizeNullableString(input.director),
    cast_members: normalizeStringArray(input.cast_members),
    genres: normalizeStringArray(input.genres),
    duration_min:
      input.duration_min !== null && input.duration_min > 0
        ? Math.round(input.duration_min)
        : null,
    languages: normalizeStringArray(input.languages),
    poster_url: normalizeNullableString(input.poster_url),
    synopsis: normalizeNullableString(input.synopsis),
    format_wanted: normalizeWishlistFormat(input.format_wanted),
    priority: normalizeWishlistPriority(input.priority),
    added_by_member_id: normalizeNullableString(input.added_by_member_id),
    is_purchased: false,
    purchased_by_member_id: null,
    purchased_at: null,
    note: normalizeNullableString(input.note),
  };

  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    const created: DvdWishlistItem = {
      id: generateClientId(),
      ...payload,
      created_at: now,
    };
    db.dvd_wishlist.unshift(created);
    writeLocalDb(db);
    return created;
  }

  const { data, error } = await sb
    .from('dvd_wishlist')
    .insert({ ...payload, created_at: now })
    .select('*')
    .single();
  if (error) {
    if (isMissingTableError(error, 'dvd_wishlist')) {
      throw new Error(
        'La table dvd_wishlist est absente. Exécutez supabase/migrations/20261227_add_dvd_wishlist.sql dans le SQL Editor de Supabase.',
      );
    }
    throw formatSupabaseError('dvd_wishlist', error);
  }
  return normalizeWishlistItem(data as Record<string, unknown>);
}

export async function updateWishlistItem(
  id: string,
  patch: Partial<DvdWishlistInput>,
): Promise<DvdWishlistItem> {
  const payload: Record<string, unknown> = {};
  if (patch.title_fr !== undefined) {
    const clean = patch.title_fr.trim();
    if (!clean) throw new Error('Le titre français est obligatoire.');
    payload.title_fr = clean;
  }
  if (patch.title_original !== undefined) {
    payload.title_original = normalizeNullableString(patch.title_original);
  }
  if (patch.media_type !== undefined) {
    payload.media_type = patch.media_type === 'series' ? 'series' : 'movie';
  }
  if (patch.year !== undefined) {
    payload.year = normalizeNullableInt(patch.year);
  }
  if (patch.director !== undefined) {
    payload.director = normalizeNullableString(patch.director);
  }
  if (patch.cast_members !== undefined) {
    payload.cast_members = normalizeStringArray(patch.cast_members);
  }
  if (patch.genres !== undefined) {
    payload.genres = normalizeStringArray(patch.genres);
  }
  if (patch.duration_min !== undefined) {
    payload.duration_min =
      patch.duration_min !== null && patch.duration_min > 0
        ? Math.round(patch.duration_min)
        : null;
  }
  if (patch.languages !== undefined) {
    payload.languages = normalizeStringArray(patch.languages);
  }
  if (patch.poster_url !== undefined) {
    payload.poster_url = normalizeNullableString(patch.poster_url);
  }
  if (patch.synopsis !== undefined) {
    payload.synopsis = normalizeNullableString(patch.synopsis);
  }
  if (patch.format_wanted !== undefined) {
    payload.format_wanted = normalizeWishlistFormat(patch.format_wanted);
  }
  if (patch.priority !== undefined) {
    payload.priority = normalizeWishlistPriority(patch.priority);
  }
  if (patch.note !== undefined) {
    payload.note = normalizeNullableString(patch.note);
  }
  if (patch.added_by_member_id !== undefined) {
    payload.added_by_member_id = normalizeNullableString(
      patch.added_by_member_id,
    );
  }

  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    const target = db.dvd_wishlist.find((w) => w.id === id);
    if (!target) throw new Error('Article de wishlist introuvable.');
    Object.assign(target, payload);
    writeLocalDb(db);
    return { ...target };
  }

  const { data, error } = await sb
    .from('dvd_wishlist')
    .update(payload)
    .eq('id', id)
    .select('*')
    .single();
  if (error) throw formatSupabaseError('dvd_wishlist', error);
  return normalizeWishlistItem(data as Record<string, unknown>);
}

export async function deleteWishlistItem(id: string): Promise<void> {
  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    db.dvd_wishlist = db.dvd_wishlist.filter((w) => w.id !== id);
    writeLocalDb(db);
    return;
  }

  const { error } = await sb.from('dvd_wishlist').delete().eq('id', id);
  if (error) throw formatSupabaseError('dvd_wishlist', error);
}

export async function toggleWishlistPurchased(
  id: string,
  memberId: string,
  purchased: boolean,
): Promise<DvdWishlistItem> {
  const now = new Date().toISOString();
  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    const target = db.dvd_wishlist.find((w) => w.id === id);
    if (!target) throw new Error('Article de wishlist introuvable.');
    if (target.added_by_member_id && target.added_by_member_id === memberId) {
      throw new Error(
        'Vous ne pouvez pas marquer comme acheté un article que vous avez demandé.',
      );
    }
    target.is_purchased = Boolean(purchased);
    target.purchased_by_member_id = purchased ? memberId : null;
    target.purchased_at = purchased ? now : null;
    writeLocalDb(db);
    return { ...target };
  }

  const { data: existingRow, error: fetchErr } = await sb
    .from('dvd_wishlist')
    .select('*')
    .eq('id', id)
    .single();
  if (fetchErr) throw formatSupabaseError('dvd_wishlist', fetchErr);
  const existing = normalizeWishlistItem(existingRow as Record<string, unknown>);
  if (existing.added_by_member_id && existing.added_by_member_id === memberId) {
    throw new Error(
      'Vous ne pouvez pas marquer comme acheté un article que vous avez demandé.',
    );
  }

  const { data, error } = await sb
    .from('dvd_wishlist')
    .update({
      is_purchased: Boolean(purchased),
      purchased_by_member_id: purchased ? memberId : null,
      purchased_at: purchased ? now : null,
    })
    .eq('id', id)
    .select('*')
    .single();
  if (error) throw formatSupabaseError('dvd_wishlist', error);
  return normalizeWishlistItem(data as Record<string, unknown>);
}

// =============================================================================
// Export / Import JSON (all 13 dvd_* tables)
// =============================================================================

export async function exportDvdDataWithWarnings(options?: {
  client?: TransferClientLike;
}): Promise<{
  payload: DvdBackupPayload;
  warnings: string[];
}> {
  const exported_at = new Date().toISOString();
  const warnings: string[] = [];
  const sb = options?.client ?? getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    return {
      payload: {
        version: 1,
        exported_at,
        dvd_members: db.dvd_members,
        dvd_rooms: db.dvd_rooms,
        dvd_locations: db.dvd_locations,
        dvd_boxsets: db.dvd_boxsets,
        dvd_items: db.dvd_items,
        dvd_seasons: db.dvd_seasons,
        dvd_watches: db.dvd_watches,
        dvd_random_pool: db.dvd_random_pool,
        dvd_temp_lists: db.dvd_temp_lists,
        dvd_temp_list_members: db.dvd_temp_list_members,
        dvd_temp_list_items: db.dvd_temp_list_items,
        dvd_perm_lists: db.dvd_perm_lists,
        dvd_perm_list_items: db.dvd_perm_list_items,
        dvd_wishlist: db.dvd_wishlist,
      },
      warnings,
    };
  }

  const fetchOptional = async (
    table:
      | 'dvd_rooms'
      | 'dvd_boxsets'
      | 'dvd_random_pool'
      | 'dvd_temp_lists'
      | 'dvd_temp_list_members'
      | 'dvd_temp_list_items'
      | 'dvd_perm_lists'
      | 'dvd_perm_list_items'
      | 'dvd_wishlist',
    orderCols: readonly string[] = ['id'],
  ) => {
    try {
      return await fetchAllRows<Record<string, unknown>>(table, orderCols, {
        client: sb,
      });
    } catch (err) {
      if (isMissingTableError(err, table)) {
        const message = `Table optionnelle "${table}" absente sur Supabase — ignorée lors de l'export.`;
        console.warn(`[exportDvdData] ${message}`);
        warnings.push(message);
        return [];
      }
      throw formatSupabaseError(table, err);
    }
  };

  const fetchRequired = async (table: string) => {
    try {
      return await fetchAllRows<Record<string, unknown>>(table, ['id'], {
        client: sb,
      });
    } catch (err) {
      throw formatSupabaseError(table, err);
    }
  };

  const [
    membersRows,
    roomsRows,
    locationsRows,
    boxsetsRows,
    itemsRows,
    seasonsRows,
    watchesRows,
    poolRows,
    tempListsRows,
    tempListMembersRows,
    tempListItemsRows,
    permListsRows,
    permListItemsRows,
    wishlistRows,
  ] = await Promise.all([
    fetchRequired('dvd_members'),
    fetchOptional('dvd_rooms'),
    fetchRequired('dvd_locations'),
    fetchOptional('dvd_boxsets'),
    fetchRequired('dvd_items'),
    fetchRequired('dvd_seasons'),
    fetchRequired('dvd_watches'),
    fetchOptional('dvd_random_pool'),
    fetchOptional('dvd_temp_lists'),
    fetchOptional('dvd_temp_list_members', ['list_id', 'member_id']),
    fetchOptional('dvd_temp_list_items'),
    fetchOptional('dvd_perm_lists'),
    fetchOptional('dvd_perm_list_items'),
    fetchOptional('dvd_wishlist'),
  ]);

  return {
    payload: {
      version: 1,
      exported_at,
      dvd_members: membersRows.map(normalizeMember),
      dvd_rooms: roomsRows.map(normalizeRoom),
      dvd_locations: locationsRows.map(normalizeLocation),
      dvd_boxsets: boxsetsRows.map(normalizeBoxset),
      dvd_items: itemsRows.map(normalizeItem),
      dvd_seasons: seasonsRows.map(normalizeSeason),
      dvd_watches: watchesRows.map(normalizeWatch),
      dvd_random_pool: poolRows.map(normalizeRandomPoolEntry),
      dvd_temp_lists: tempListsRows.map(normalizeTempList),
      dvd_temp_list_members: tempListMembersRows.map(normalizeTempListMember),
      dvd_temp_list_items: tempListItemsRows.map(normalizeTempListItem),
      dvd_perm_lists: permListsRows.map(normalizePermList),
      dvd_perm_list_items: permListItemsRows.map(normalizePermListItem),
      dvd_wishlist: wishlistRows.map(normalizeWishlistItem),
    },
    warnings,
  };
}

export async function exportDvdData(): Promise<DvdBackupPayload> {
  const { payload } = await exportDvdDataWithWarnings();
  return payload;
}

export function validateDvdBackupPayload(raw: unknown): DvdBackupPayload {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Fichier JSON DVDthèque invalide.');
  }
  const obj = raw as Record<string, unknown>;
  const requiredArrays = [
    'dvd_members',
    'dvd_locations',
    'dvd_items',
    'dvd_seasons',
    'dvd_watches',
  ] as const;

  for (const key of requiredArrays) {
    if (!Array.isArray(obj[key])) {
      throw new Error(`Section manquante ou invalide : "${key}".`);
    }
  }
  if ((obj.dvd_members as unknown[]).length === 0) {
    throw new Error('La sauvegarde doit contenir au moins un membre.');
  }

  (obj.dvd_seasons as unknown[]).forEach((entry, i) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      throw new Error(
        `Donnée invalide dans "dvd_seasons" (ligne ${i + 1}) : un objet était attendu.`,
      );
    }
    const row = entry as Record<string, unknown>;
    if (
      row.ownership_type !== undefined &&
      row.ownership_type !== null &&
      row.ownership_type !== 'physical' &&
      row.ownership_type !== 'streaming_only'
    ) {
      throw new Error(
        `Champ invalide : dvd_seasons[${i}].ownership_type doit valoir "physical", "streaming_only" ou null.`,
      );
    }
  });

  const dvd_boxsets = Array.isArray(obj.dvd_boxsets)
    ? (obj.dvd_boxsets as Record<string, unknown>[]).map(normalizeBoxset)
    : [];
  const boxsetIds = new Set(dvd_boxsets.map((b) => b.id));
  const dvd_items = (obj.dvd_items as Record<string, unknown>[]).map(
    normalizeItem,
  );
  dvd_items.forEach((it, i) => {
    if (it.boxset_id !== null && !boxsetIds.has(it.boxset_id)) {
      throw new Error(
        `Référence introuvable dans "dvd_items" (ligne ${i + 1}) : "boxset_id" (${it.boxset_id}) absent de "dvd_boxsets".`,
      );
    }
  });

  return {
    version: 1,
    exported_at:
      typeof obj.exported_at === 'string'
        ? obj.exported_at
        : new Date().toISOString(),
    dvd_members: (obj.dvd_members as Record<string, unknown>[]).map(normalizeMember),
    dvd_rooms: Array.isArray(obj.dvd_rooms)
      ? (obj.dvd_rooms as Record<string, unknown>[]).map(normalizeRoom)
      : [],
    dvd_locations: (obj.dvd_locations as Record<string, unknown>[]).map(
      normalizeLocation,
    ),
    dvd_boxsets,
    dvd_items,
    dvd_seasons: (obj.dvd_seasons as Record<string, unknown>[]).map(normalizeSeason),
    dvd_watches: (obj.dvd_watches as Record<string, unknown>[]).map(normalizeWatch),
    dvd_random_pool: Array.isArray(obj.dvd_random_pool)
      ? (obj.dvd_random_pool as Record<string, unknown>[]).map(
          normalizeRandomPoolEntry,
        )
      : [],
    dvd_temp_lists: Array.isArray(obj.dvd_temp_lists)
      ? (obj.dvd_temp_lists as Record<string, unknown>[]).map(normalizeTempList)
      : [],
    dvd_temp_list_members: Array.isArray(obj.dvd_temp_list_members)
      ? (obj.dvd_temp_list_members as Record<string, unknown>[]).map(
          normalizeTempListMember,
        )
      : [],
    dvd_temp_list_items: Array.isArray(obj.dvd_temp_list_items)
      ? (obj.dvd_temp_list_items as Record<string, unknown>[]).map(
          normalizeTempListItem,
        )
      : [],
    dvd_perm_lists: Array.isArray(obj.dvd_perm_lists)
      ? (obj.dvd_perm_lists as Record<string, unknown>[]).map(normalizePermList)
      : [],
    dvd_perm_list_items: Array.isArray(obj.dvd_perm_list_items)
      ? (obj.dvd_perm_list_items as Record<string, unknown>[]).map(
          normalizePermListItem,
        )
      : [],
    dvd_wishlist: Array.isArray(obj.dvd_wishlist)
      ? (obj.dvd_wishlist as Record<string, unknown>[]).map(normalizeWishlistItem)
      : [],
  };
}

export async function importDvdData(rawPayload: unknown): Promise<void> {
  const payload = validateDvdBackupPayload(rawPayload);
  const sb = getSupabaseClient();
  if (!sb) {
    writeLocalDb({
      dvd_members: payload.dvd_members,
      dvd_rooms: payload.dvd_rooms,
      dvd_locations: payload.dvd_locations,
      dvd_boxsets: payload.dvd_boxsets,
      dvd_items: payload.dvd_items,
      dvd_seasons: payload.dvd_seasons,
      dvd_watches: payload.dvd_watches,
      dvd_random_pool: payload.dvd_random_pool,
      dvd_temp_lists: payload.dvd_temp_lists,
      dvd_temp_list_members: payload.dvd_temp_list_members,
      dvd_temp_list_items: payload.dvd_temp_list_items,
      dvd_perm_lists: payload.dvd_perm_lists,
      dvd_perm_list_items: payload.dvd_perm_list_items,
      dvd_wishlist: payload.dvd_wishlist,
    });
    return;
  }

  // Delete child -> parent
  const nilUuid = '00000000-0000-0000-0000-000000000000';
  const deletions: Array<{ table: string; column: string }> = [
    { table: 'dvd_wishlist', column: 'id' },
    { table: 'dvd_perm_list_items', column: 'id' },
    { table: 'dvd_perm_lists', column: 'id' },
    { table: 'dvd_temp_list_items', column: 'id' },
    { table: 'dvd_temp_list_members', column: 'list_id' },
    { table: 'dvd_temp_lists', column: 'id' },
    { table: 'dvd_random_pool', column: 'id' },
    { table: 'dvd_watches', column: 'id' },
    { table: 'dvd_seasons', column: 'id' },
    { table: 'dvd_items', column: 'id' },
    { table: 'dvd_boxsets', column: 'id' },
    { table: 'dvd_locations', column: 'id' },
    { table: 'dvd_rooms', column: 'id' },
    { table: 'dvd_members', column: 'id' },
  ];
  for (const del of deletions) {
    const { error } = await sb.from(del.table).delete().neq(del.column, nilUuid);
    if (error && !isMissingTableError(error, del.table)) {
      throw formatSupabaseError(del.table, error);
    }
  }

  // Insert parent -> child in bounded chunks
  const insertions: Array<{ table: string; rows: object[]; optional?: boolean }> = [
    { table: 'dvd_members', rows: payload.dvd_members },
    { table: 'dvd_rooms', rows: payload.dvd_rooms, optional: true },
    { table: 'dvd_locations', rows: payload.dvd_locations },
    { table: 'dvd_boxsets', rows: payload.dvd_boxsets, optional: true },
    { table: 'dvd_items', rows: payload.dvd_items },
    { table: 'dvd_seasons', rows: payload.dvd_seasons },
    { table: 'dvd_watches', rows: payload.dvd_watches },
    { table: 'dvd_random_pool', rows: payload.dvd_random_pool, optional: true },
    { table: 'dvd_temp_lists', rows: payload.dvd_temp_lists, optional: true },
    {
      table: 'dvd_temp_list_members',
      rows: payload.dvd_temp_list_members,
      optional: true,
    },
    {
      table: 'dvd_temp_list_items',
      rows: payload.dvd_temp_list_items,
      optional: true,
    },
    { table: 'dvd_perm_lists', rows: payload.dvd_perm_lists, optional: true },
    {
      table: 'dvd_perm_list_items',
      rows: payload.dvd_perm_list_items,
      optional: true,
    },
    { table: 'dvd_wishlist', rows: payload.dvd_wishlist, optional: true },
  ];
  for (const step of insertions) {
    if (step.rows.length === 0) continue;
    try {
      await insertInChunks(step.table, step.rows, undefined, { client: sb });
    } catch (err) {
      if (step.optional && isMissingTableError(err, step.table)) {
        console.warn(
          `[importDvdData] Table optionnelle "${step.table}" absente sur Supabase — ignorée.`,
        );
        continue;
      }
      throw formatSupabaseError(step.table, err);
    }
  }
}

// =============================================================================
// Offline Cache / Sync Meta Helpers
// =============================================================================

export async function getDvdSyncMetaUpdatedAt(): Promise<{
  updatedAt: string | null;
  tableMissing: boolean;
}> {
  const sb = getSupabaseClient();
  if (!sb) {
    return { updatedAt: null, tableMissing: false };
  }

  const { data, error } = await sb
    .from('dvd_sync_meta')
    .select('updated_at')
    .eq('id', 1)
    .limit(1)
    .maybeSingle();

  if (error) {
    if (isMissingTableError(error, 'dvd_sync_meta')) {
      console.warn(
        '[DVDthèque] Table dvd_sync_meta absente — exécutez supabase/migrations/20261231_add_dvd_sync_meta.sql pour activer la synchro incrémentale.',
      );
      return { updatedAt: null, tableMissing: true };
    }
    throw formatSupabaseError('dvd_sync_meta', error);
  }

  const updatedAt =
    data && typeof (data as { updated_at?: unknown }).updated_at === 'string'
      ? (data as { updated_at: string }).updated_at
      : null;

  return { updatedAt, tableMissing: false };
}

export async function getDvdWishlist(): Promise<{
  wishlist: DvdWishlistItem[];
  wishlistTableMissing: boolean;
}> {
  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    return {
      wishlist: [...db.dvd_wishlist].sort((a, b) =>
        b.created_at.localeCompare(a.created_at),
      ),
      wishlistTableMissing: false,
    };
  }

  const { data, error } = await sb
    .from('dvd_wishlist')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) {
    if (isMissingTableError(error, 'dvd_wishlist')) {
      return { wishlist: [], wishlistTableMissing: true };
    }
    throw formatSupabaseError('dvd_wishlist', error);
  }

  return {
    wishlist: (data ?? []).map((row) =>
      normalizeWishlistItem(row as Record<string, unknown>),
    ),
    wishlistTableMissing: false,
  };
}

export function buildDvdBackupPayloadFromSnapshot(
  snapshot: DvdSnapshot,
): DvdBackupPayload {
  const items: DvdItem[] = snapshot.items.map(
    ({ seasons: _seasons, watches: _watches, ...rest }) => rest,
  );
  const seasons: DvdSeason[] = snapshot.items.flatMap((it) => it.seasons);
  const watches: DvdWatch[] = snapshot.items.flatMap((it) => it.watches);
  const tempLists: DvdTempList[] = snapshot.tempLists.map(
    ({ member_ids: _memberIds, items: _items, ...rest }) => rest,
  );
  const tempListMembers: DvdTempListMember[] = snapshot.tempLists.flatMap(
    (list) =>
      list.member_ids.map((member_id) => ({
        list_id: list.id,
        member_id,
      })),
  );
  const tempListItems: DvdTempListItem[] = snapshot.tempLists.flatMap(
    (list) => list.items,
  );
  const permLists: DvdPermList[] = snapshot.permLists.map(
    ({ items: _items, ...rest }) => rest,
  );
  const permListItems: DvdPermListItem[] = snapshot.permLists.flatMap(
    (list) => list.items,
  );

  return {
    version: 1,
    exported_at: new Date().toISOString(),
    dvd_members: snapshot.members,
    dvd_rooms: snapshot.rooms,
    dvd_locations: snapshot.locations,
    dvd_boxsets: snapshot.boxsets,
    dvd_items: items,
    dvd_seasons: seasons,
    dvd_watches: watches,
    dvd_random_pool: snapshot.randomPool,
    dvd_temp_lists: tempLists,
    dvd_temp_list_members: tempListMembers,
    dvd_temp_list_items: tempListItems,
    dvd_perm_lists: permLists,
    dvd_perm_list_items: permListItems,
    // Strictement vide hors ligne : la Wishlist n'est jamais mise en cache
    dvd_wishlist: [],
  };
}
