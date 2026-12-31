export type DvdMediaType = 'movie' | 'series';
export type DvdOwnershipType = 'physical' | 'streaming_only';
export type DvdFormat = 'DVD' | 'Blu-ray' | '4K' | 'Coffret' | 'Numérique';
export type DvdPresenceStatus = 'on_shelf' | 'loaned' | 'missing';
export type DvdTab = 'collection' | 'shelves' | 'random' | 'lists' | 'settings';
export type DvdSection = 'library' | 'wishlist';
export type DvdPoolDrawMode = 'fair' | 'weighted';
export type DvdSortOption =
  | 'title_asc'
  | 'rating_desc'
  | 'rating_asc'
  | 'year_desc'
  | 'year_asc'
  | 'created_desc'
  | 'created_asc';

export const DVD_SORT_OPTIONS: readonly DvdSortOption[] = [
  'title_asc',
  'rating_desc',
  'rating_asc',
  'year_desc',
  'year_asc',
  'created_desc',
  'created_asc',
] as const;
export type DvdCollectionViewMode = 'grid' | 'detailed';
export type DvdListViewMode = 'simple' | 'detailed';
export type DvdWishlistFormat = 'DVD' | 'Blu-ray' | '4K' | 'Peu importe';
export type DvdWishlistPriority = 'normal' | 'high';
export type DvdWishlistSortOption =
  | 'newest'
  | 'oldest'
  | 'title_asc'
  | 'year_desc';

export const DVD_WISHLIST_FORMATS: readonly DvdWishlistFormat[] = [
  'DVD',
  'Blu-ray',
  '4K',
  'Peu importe',
] as const;

export const DVD_FORMATS: readonly DvdFormat[] = [
  'DVD',
  'Blu-ray',
  '4K',
  'Coffret',
  'Numérique',
] as const;

export const DVD_PRESENCE_LABELS: Record<DvdPresenceStatus, string> = {
  on_shelf: "Sur l'étagère",
  loaned: 'Prêté',
  missing: 'Introuvable',
};

export const DVD_MEMBER_COLORS: readonly string[] = [
  '#f59e0b',
  '#38bdf8',
  '#10b981',
  '#f43f5e',
  '#a855f7',
  '#ec4899',
  '#22d3ee',
  '#eab308',
] as const;

export const DVD_SUGGESTED_LANGUAGES: readonly string[] = [
  'Français',
  'Anglais',
  'Espagnol',
  'Italien',
  'Allemand',
  'Japonais',
  'Coréen',
  'VOSTFR',
] as const;

export const DVD_SUGGESTED_SOURCES: readonly string[] = [
  'Netflix',
  'Prime Video',
  'Disney+',
  'Apple TV+',
  'Canal+',
  'Arte',
  'Cinéma',
  'Streaming',
] as const;

export const DVD_OWNER_FILTER_FAMILY = '__family__' as const;

export const DVD_STORAGE_KEYS = {
  localDb: 'dvd_local_db_v1',
  activeMemberId: 'dvd_active_member_id',
  collectionViewMode: 'dvd_collection_view_mode',
  collectionSortMode: 'dvd_collection_sort_mode',
  tempListsViewMode: 'dvd_temp_lists_view_mode',
  permListsViewMode: 'dvd_perm_lists_view_mode',
  wishlistViewMode: 'dvd_wishlist_view_mode',
  lastLocation: 'dvd_last_location',
} as const;

export interface DvdMember {
  id: string;
  name: string;
  color: string;
  wishlist_pin?: string | null;
  created_at: string;
}

export interface DvdRoom {
  id: string;
  name: string;
  sort_order: number;
  created_at: string;
}

export interface DvdLocation {
  id: string;
  room_id: string | null;
  name: string;
  shelf_count: number;
  sort_order: number;
  created_at: string;
}

export interface DvdBoxset {
  id: string;
  name: string | null;
  format: DvdFormat | null;
  barcode: string | null;
  location_id: string | null;
  shelf_level: number | null;
  owner_member_ids: string[];
  note: string | null;
  created_at: string;
}

export interface DvdBoxsetInput {
  name?: string | null;
  format?: DvdFormat | null;
  barcode?: string | null;
  location_id?: string | null;
  shelf_level?: number | null;
  owner_member_ids?: string[];
  note?: string | null;
}

export interface DvdItem {
  id: string;
  media_type: DvdMediaType;
  ownership_type: DvdOwnershipType;
  source_note: string | null;
  title_fr: string;
  title_original: string | null;
  year: number | null;
  director: string | null;
  cast_members: string[];
  genres: string[];
  duration_min: number | null;
  format: DvdFormat;
  languages: string[];
  synopsis: string | null;
  poster_url: string | null;
  tmdb_id: number | null;
  barcode: string | null;
  boxset_id: string | null;
  location_id: string | null;
  shelf_level: number | null;
  shelf_order: number | null;
  presence_status: DvdPresenceStatus;
  loaned_to: string | null;
  loaned_at: string | null;
  owner_member_ids: string[];
  is_exact: boolean;
  note: string | null;
  created_at: string;
  updated_at: string;
}

export interface DvdSeason {
  id: string;
  item_id: string;
  season_number: number;
  episode_count: number;
  year: number | null;
  poster_url: string | null;
  ownership_type: DvdOwnershipType | null;
  location_id: string | null;
  shelf_level: number | null;
  presence_status: DvdPresenceStatus | null;
  loaned_to: string | null;
  loaned_at: string | null;
  owner_member_ids: string[];
}

export interface DvdWatch {
  id: string;
  item_id: string;
  season_id: string | null;
  episode_number: number | null;
  member_id: string;
  watched_date: string | null;
  rating: number | null;
  comment: string | null;
  logged_by_member_id: string | null;
  review_prompt_dismissed: boolean;
  created_at: string;
}

export interface DvdLogWatchPayload {
  item_id: string;
  season_id: string | null;
  episode_number: number | null;
  member_ids: string[];
  active_member_id: string;
  watched_date: string | null;
  rating: number | null;
  comment: string | null;
  remove_from_pool?: boolean;
}

export interface DvdRandomPoolEntry {
  id: string;
  item_id: string;
  member_id: string;
  created_at: string;
}

// =============================================================================
// Temporary Lists (strictly separate from Permanent Lists)
// =============================================================================

export interface DvdTempList {
  id: string;
  name: string;
  owner_member_id: string | null;
  hide_authors: boolean;
  created_at: string;
}

export interface DvdTempListMember {
  list_id: string;
  member_id: string;
}

export interface DvdTempListItem {
  id: string;
  list_id: string;
  item_id: string;
  added_by_member_id: string | null;
  created_at: string;
}

export interface DvdTempListWithDetails extends DvdTempList {
  member_ids: string[];
  items: DvdTempListItem[];
}

// =============================================================================
// Permanent Lists (strictly separate from Temporary Lists)
// =============================================================================

export interface DvdPermList {
  id: string;
  name: string;
  owner_member_id: string | null;
  created_at: string;
}

export interface DvdPermListItem {
  id: string;
  list_id: string;
  item_id: string;
  added_by_member_id: string | null;
  created_at: string;
}

export interface DvdPermListWithDetails extends DvdPermList {
  items: DvdPermListItem[];
}

// =============================================================================
// Family Wishlist (protected by per-member PIN on access only)
// =============================================================================

export interface DvdWishlistItem {
  id: string;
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
  format_wanted: DvdWishlistFormat | null;
  priority: DvdWishlistPriority;
  added_by_member_id: string | null;
  is_purchased: boolean;
  purchased_by_member_id: string | null;
  purchased_at: string | null;
  note: string | null;
  created_at: string;
}

export interface DvdWishlistInput {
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
  format_wanted: DvdWishlistFormat | null;
  priority: DvdWishlistPriority;
  added_by_member_id: string | null;
  note: string | null;
}

export interface DvdItemWithDetails extends DvdItem {
  seasons: DvdSeason[];
  watches: DvdWatch[];
}

export interface DvdFocusFilter {
  type: 'actor' | 'director' | 'genre';
  value: string;
}

export interface DvdCollectionFilters {
  query: string;
  mediaType: 'all' | DvdMediaType;
  ownershipType: 'all' | DvdOwnershipType;
  missingOrLoanedOnly: boolean;
  unwatchedByActiveMember: boolean;
  favoritesOnly: boolean;
  genre: string;
  language: string;
  format: string;
  roomId: string;
  locationId: string;
  ownerFilter: string;
  focusFilter: DvdFocusFilter | null;
  sortBy: DvdSortOption;
}

export interface DvdRandomCriteria {
  mediaType: 'any' | DvdMediaType;
  genres: string[];
  languages: string[];
  format: '' | DvdFormat;
  maxDurationMin: number | null;
  includeStreaming: boolean;
  unwatchedByMemberIds: string[];
}

export interface DvdSeasonInput {
  id?: string;
  season_number: number;
  episode_count: number;
  year: number | null;
  poster_url?: string | null;
  ownership_type?: DvdOwnershipType | null;
  location_id?: string | null;
  shelf_level?: number | null;
  presence_status?: DvdPresenceStatus | null;
  loaned_to?: string | null;
  loaned_at?: string | null;
  owner_member_ids?: string[];
}

export interface DvdItemInput {
  media_type: DvdMediaType;
  ownership_type: DvdOwnershipType;
  source_note: string | null;
  title_fr: string;
  title_original: string | null;
  year: number | null;
  director: string | null;
  cast_members: string[];
  genres: string[];
  duration_min: number | null;
  format: DvdFormat;
  languages: string[];
  synopsis: string | null;
  poster_url: string | null;
  tmdb_id: number | null;
  barcode: string | null;
  boxset_id?: string | null;
  location_id: string | null;
  shelf_level: number | null;
  shelf_order: number | null;
  presence_status: DvdPresenceStatus;
  loaned_to: string | null;
  loaned_at: string | null;
  owner_member_ids?: string[];
  is_exact: boolean;
  note: string | null;
  seasons: DvdSeasonInput[];
}

export interface DvdPresencePatch {
  location_id?: string | null;
  shelf_level?: number | null;
  presence_status: DvdPresenceStatus;
  loaned_to: string | null;
  loaned_at: string | null;
}

export interface DvdSeasonPresencePatch {
  location_id: string | null;
  shelf_level: number | null;
  presence_status: DvdPresenceStatus | null;
  loaned_to: string | null;
  loaned_at: string | null;
}

export interface DvdBackupPayload {
  version: 1;
  exported_at: string;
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

export interface DvdSnapshot {
  members: DvdMember[];
  rooms: DvdRoom[];
  locations: DvdLocation[];
  boxsets: DvdBoxset[];
  items: DvdItemWithDetails[];
  randomPool: DvdRandomPoolEntry[];
  tempLists: DvdTempListWithDetails[];
  permLists: DvdPermListWithDetails[];
  wishlist: DvdWishlistItem[];
  poolTableMissing?: boolean;
  roomsTableMissing?: boolean;
  boxsetsTableMissing?: boolean;
  listsTablesMissing?: boolean;
  wishlistTableMissing?: boolean;
}
