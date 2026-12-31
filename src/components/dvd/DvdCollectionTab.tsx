'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Dices,
  EyeOff,
  Filter,
  Layers,
  LayoutGrid,
  List,
  Plus,
  RotateCcw,
  Search,
  Star,
  Tv,
  X,
} from 'lucide-react';
import {
  filterDvdItems,
  formatDuration,
  formatFamilyRating,
  getDvdDuplicateCountMap,
  getItemFamilyRating,
  getSeriesMemberProgress,
  hasActiveCollectionFilters,
  hasMemberWatchedMovie,
  isItemOrAnySeasonOut,
  saveCollectionSortMode,
  type CatalogSuggestions,
} from '@/lib/dvd/domain';
import {
  DVD_FORMATS,
  DVD_OWNER_FILTER_FAMILY,
  DVD_STORAGE_KEYS,
  type DvdCollectionFilters,
  type DvdCollectionViewMode,
  type DvdItemWithDetails,
  type DvdLocation,
  type DvdMember,
  type DvdRoom,
  type DvdSortOption,
} from '@/lib/dvd/types';
import { DvdPoster } from './DvdPoster';
import {
  DVD_OFFLINE_DISABLED_CLASS,
  DVD_OFFLINE_WRITE_MESSAGE,
  DvdOfflineNoticeBanner,
} from './DvdOfflineUi';

interface DvdCollectionTabProps {
  items: DvdItemWithDetails[];
  rooms: DvdRoom[];
  locations: DvdLocation[];
  members?: DvdMember[];
  activeMember: DvdMember | null;
  suggestions: CatalogSuggestions;
  filters: DvdCollectionFilters;
  onChangeFilters: (next: DvdCollectionFilters) => void;
  onResetFilters: () => void;
  outItemCount: number;
  activeMemberPoolItemIds: Set<string>;
  poolCountByItemId: Map<string, number>;
  isOffline?: boolean;
  onToggleRandomPool: (itemId: string) => void;
  onOpenDetail: (itemId: string) => void;
  onOpenAdd: () => void;
}

const FOCUS_LABELS: Record<'actor' | 'director' | 'genre', string> = {
  actor: 'Acteur',
  director: 'Réalisateur / Créateur',
  genre: 'Genre',
};

const COLLECTION_PAGE_SIZE = 100;

export function DvdCollectionTab({
  items,
  rooms,
  locations,
  members = [],
  activeMember,
  suggestions,
  filters,
  onChangeFilters,
  onResetFilters,
  outItemCount,
  activeMemberPoolItemIds,
  poolCountByItemId,
  isOffline = false,
  onToggleRandomPool,
  onOpenDetail,
  onOpenAdd,
}: DvdCollectionTabProps) {
  const [showMoreFilters, setShowMoreFilters] = useState(false);
  const [viewMode, setViewMode] = useState<DvdCollectionViewMode>('grid');
  const [visibleCount, setVisibleCount] = useState(COLLECTION_PAGE_SIZE);
  const loadMoreSentinelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (
      typeof window !== 'undefined' &&
      typeof window.localStorage?.getItem === 'function'
    ) {
      const saved = window.localStorage.getItem(
        DVD_STORAGE_KEYS.collectionViewMode,
      );
      if (saved === 'detailed' || saved === 'grid') {
        setViewMode(saved);
      }
    }
  }, []);

  const handleChangeViewMode = (next: DvdCollectionViewMode) => {
    setViewMode(next);
    if (
      typeof window !== 'undefined' &&
      typeof window.localStorage?.setItem === 'function'
    ) {
      window.localStorage.setItem(DVD_STORAGE_KEYS.collectionViewMode, next);
    }
  };

  const filteredItems = useMemo(
    () => filterDvdItems(items, filters, activeMember?.id ?? '', locations),
    [items, filters, activeMember?.id, locations],
  );

  const hiddenStreamingCount = useMemo(() => {
    if (filters.ownershipType !== 'physical' || !filters.query.trim()) {
      return 0;
    }
    return filterDvdItems(
      items,
      { ...filters, ownershipType: 'streaming_only' },
      activeMember?.id ?? '',
      locations,
    ).length;
  }, [items, filters, activeMember?.id, locations]);

  const physicalItems = useMemo(
    () => filteredItems.filter((it) => it.ownership_type === 'physical'),
    [filteredItems],
  );

  const streamingItems = useMemo(
    () => filteredItems.filter((it) => it.ownership_type === 'streaming_only'),
    [filteredItems],
  );

  const memberMap = useMemo(
    () => new Map(members.map((m) => [m.id, m])),
    [members],
  );

  const duplicateCountMap = useMemo(
    () => getDvdDuplicateCountMap(items),
    [items],
  );

  const focusFilterType = filters.focusFilter?.type ?? null;
  const focusFilterValue = filters.focusFilter?.value ?? null;

  useEffect(() => {
    setVisibleCount(COLLECTION_PAGE_SIZE);
  }, [
    filters.query,
    filters.mediaType,
    filters.ownershipType,
    filters.missingOrLoanedOnly,
    filters.unwatchedByActiveMember,
    filters.favoritesOnly,
    filters.genre,
    filters.language,
    filters.format,
    filters.roomId,
    filters.locationId,
    filters.ownerFilter,
    focusFilterType,
    focusFilterValue,
    filters.sortBy,
    activeMember?.id,
  ]);

  const totalFilteredCount = filteredItems.length;
  const shownCount = Math.min(visibleCount, totalFilteredCount);
  const remainingCount = Math.max(0, totalFilteredCount - shownCount);
  const hasMore = remainingCount > 0;

  const visibleItems = useMemo(
    () => filteredItems.slice(0, visibleCount),
    [filteredItems, visibleCount],
  );

  const visiblePhysicalItems = useMemo(
    () => physicalItems.slice(0, visibleCount),
    [physicalItems, visibleCount],
  );

  const remainingForStreaming = Math.max(0, visibleCount - physicalItems.length);

  const visibleStreamingItems = useMemo(
    () => streamingItems.slice(0, remainingForStreaming),
    [streamingItems, remainingForStreaming],
  );

  useEffect(() => {
    if (!hasMore) return;
    const node = loadMoreSentinelRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisibleCount((prev) =>
            Math.min(prev + COLLECTION_PAGE_SIZE, totalFilteredCount),
          );
        }
      },
      { rootMargin: '400px' },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMore, totalFilteredCount]);

  const groupedFilterLocations = useMemo(() => {
    const groups: Array<{ label: string; items: DvdLocation[] }> = [];
    for (const room of rooms) {
      const locs = locations.filter((l) => l.room_id === room.id);
      if (locs.length > 0) groups.push({ label: room.name, items: locs });
    }
    const noRoom = locations.filter((l) => !l.room_id);
    if (noRoom.length > 0) groups.push({ label: 'Sans pièce', items: noRoom });
    return groups;
  }, [rooms, locations]);

  const hasFilters = hasActiveCollectionFilters(filters);
  const extraFilterCount = [
    filters.genre,
    filters.language,
    filters.format,
    filters.roomId,
    filters.locationId,
    filters.ownerFilter,
  ].filter(Boolean).length;

  const renderStreamingBadge = (
    sourceNote: string | null,
    overlay = false,
  ) => (
    <span
      className={
        overlay
          ? 'inline-flex max-w-[140px] items-center gap-0.5 truncate rounded-lg border border-cyan-500/50 bg-cyan-950/90 px-1.5 py-0.5 text-[9px] font-bold text-cyan-300 backdrop-blur-sm'
          : 'inline-flex max-w-[200px] items-center gap-1 truncate rounded-md border border-cyan-500/40 bg-cyan-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-cyan-700 dark:text-cyan-300'
      }
    >
      <Tv className="h-2.5 w-2.5 shrink-0" />
      <span className="truncate">
        Streaming{sourceNote ? ` · ${sourceNote}` : ''}
      </span>
    </span>
  );

  const renderItemsCollection = (list: DvdItemWithDetails[]) => {
    if (viewMode === 'detailed') {
      return (
        <div className="space-y-2.5">
          {list.map((item) => {
            const isStreaming = item.ownership_type === 'streaming_only';
            const isOut = isItemOrAnySeasonOut(item);
            const hasMissing =
              item.ownership_type === 'physical' &&
              (item.presence_status === 'missing' ||
                item.seasons.some((s) => s.presence_status === 'missing'));
            const inActivePool = activeMemberPoolItemIds.has(item.id);
            const totalPoolVotes = poolCountByItemId.get(item.id) ?? 0;
            const totalEpisodes =
              item.media_type === 'series'
                ? item.seasons.reduce((acc, s) => acc + s.episode_count, 0)
                : 0;
            const topCast = item.cast_members.slice(0, 4);
            const itemOwners = item.owner_member_ids
              .map((id) => memberMap.get(id))
              .filter((m): m is DvdMember => Boolean(m));
            const duplicateCount =
              item.tmdb_id !== null
                ? (duplicateCountMap.get(item.tmdb_id) ?? 0)
                : 0;

            return (
              <div
                key={item.id}
                role="link"
                tabIndex={0}
                style={{
                  contentVisibility: 'auto',
                  containIntrinsicSize: 'auto 144px',
                }}
                onClick={() => onOpenDetail(item.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onOpenDetail(item.id);
                  }
                }}
                className={`group flex cursor-pointer gap-3 rounded-2xl border bg-[var(--bg-card)] p-2.5 text-left transition active:scale-[0.99] sm:gap-4 sm:p-3 ${
                  isStreaming
                    ? 'border-cyan-500/60 hover:border-cyan-400/80'
                    : 'border-[var(--border-subtle)] hover:border-[#f59e0b]/50'
                }`}
              >
                {/* Miniature affiche */}
                <div className="aspect-[2/3] w-[74px] shrink-0 self-start overflow-hidden rounded-xl border border-[var(--border-subtle)] sm:w-[88px]">
                  <DvdPoster
                    posterUrl={item.poster_url}
                    title={item.title_fr}
                    mediaType={item.media_type}
                    year={item.year}
                    compact
                    className="h-full w-full"
                  />
                </div>

                {/* Contenu texte */}
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  {/* Ligne titre + badges + bouton tirage */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h3 className="truncate text-sm font-bold text-[var(--text-primary)] group-hover:text-amber-800 dark:text-amber-200">
                          {item.title_fr}
                        </h3>
                        {item.year && (
                          <span className="shrink-0 text-xs text-[var(--text-secondary)]">
                            {item.year}
                          </span>
                        )}
                      </div>

                      <div className="mt-1 flex flex-wrap items-center gap-1">
                        {item.media_type === 'series' && (
                          <span className="inline-flex items-center gap-0.5 rounded-md bg-zinc-100 dark:bg-zinc-900 px-1.5 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                            <Tv className="h-2.5 w-2.5" />
                            Série
                          </span>
                        )}
                        <span className="rounded-md border border-[var(--border-subtle)] bg-zinc-100 dark:bg-zinc-900 px-1.5 py-0.5 text-[10px] font-semibold text-zinc-700 dark:text-zinc-300">
                          {item.format}
                        </span>
                        {item.boxset_id && (
                          <span className="inline-flex items-center gap-0.5 rounded-md border border-[var(--border-subtle)] bg-zinc-100 px-1.5 py-0.5 text-[10px] font-semibold text-zinc-700 dark:bg-zinc-900 dark:text-zinc-300">
                            <Layers className="h-2.5 w-2.5 shrink-0" />
                            Coffret
                          </span>
                        )}
                        {duplicateCount >= 2 && (
                          <span
                            title={`${duplicateCount} exemplaires dans la collection`}
                            className="rounded-md border border-[#f59e0b]/40 bg-[#f59e0b]/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 dark:text-amber-300"
                          >
                            ×{duplicateCount}
                          </span>
                        )}
                        {isStreaming ? (
                          renderStreamingBadge(item.source_note, false)
                        ) : isOut ? (
                          <span
                            className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold text-[var(--text-primary)] ${
                              hasMissing ? 'bg-red-600/90' : 'bg-amber-600/90'
                            }`}
                          >
                            {hasMissing ? 'Manquant' : 'Prêté'}
                          </span>
                        ) : null}
                        <span className="inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-zinc-100 px-1.5 py-0.5 text-[10px] font-medium text-zinc-700 dark:bg-zinc-900 dark:text-zinc-300">
                          {itemOwners.length > 0 ? (
                            <>
                              <span
                                className="inline-flex items-center gap-0.5"
                                aria-hidden="true"
                              >
                                {itemOwners.map((owner) => (
                                  <span
                                    key={owner.id}
                                    className="h-2 w-2 shrink-0 rounded-full"
                                    style={{ backgroundColor: owner.color }}
                                  />
                                ))}
                              </span>
                              <span>
                                {itemOwners.map((o) => o.name).join(', ')}
                              </span>
                            </>
                          ) : (
                            <>
                              <span
                                className="h-2 w-2 shrink-0 rounded-full bg-zinc-400 dark:bg-zinc-500"
                                aria-hidden="true"
                              />
                              <span>Famille</span>
                            </>
                          )}
                        </span>
                      </div>
                    </div>

                    {activeMember && (
                      <button
                        type="button"
                        disabled={isOffline}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (isOffline) return;
                          onToggleRandomPool(item.id);
                        }}
                        aria-label={
                          inActivePool
                            ? `Retirer ${item.title_fr} du tirage`
                            : `Ajouter ${item.title_fr} au tirage`
                        }
                        title={
                          isOffline
                            ? DVD_OFFLINE_WRITE_MESSAGE
                            : inActivePool
                              ? 'Dans votre tirage (cliquer pour retirer)'
                              : 'Ajouter au tirage famille'
                        }
                        className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-1 text-[10px] font-bold transition active:scale-95 ${DVD_OFFLINE_DISABLED_CLASS} ${
                          inActivePool
                            ? 'border-[#f59e0b] bg-[#f59e0b] text-black'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-zinc-700 dark:text-zinc-300 hover:border-[#f59e0b]/70 hover:text-amber-800 dark:text-amber-200'
                        }`}
                      >
                        <Dices className="h-3 w-3" />
                        {totalPoolVotes > 0 && <span>{totalPoolVotes}</span>}
                      </button>
                    )}
                  </div>

                  {/* Résumé (visible mobile et desktop) */}
                  {item.synopsis && (
                    <p className="line-clamp-2 text-[11px] leading-relaxed text-[var(--text-secondary)] md:line-clamp-3">
                      {item.synopsis}
                    </p>
                  )}

                  {/* Durée / saisons + genres */}
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[var(--text-secondary)]">
                    {item.media_type === 'series' && item.seasons.length > 0 ? (
                      <span>
                        {item.seasons.length} saison
                        {item.seasons.length > 1 ? 's' : ''}
                        {totalEpisodes > 0 ? ` · ${totalEpisodes} ép.` : ''}
                      </span>
                    ) : formatDuration(item.duration_min) ? (
                      <span>{formatDuration(item.duration_min)}</span>
                    ) : null}
                    {item.genres.length > 0 && (
                      <span className="text-[var(--text-muted)]">
                        {item.genres.join(', ')}
                      </span>
                    )}
                  </div>

                  {/* Réalisateur & premiers acteurs cliquables (ordre exact de cast_members) */}
                  {(item.director || topCast.length > 0) && (
                    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-[var(--text-secondary)]">
                      {item.director && (
                        <span>
                          {item.media_type === 'series' ? 'Cr.' : 'Réal.'}{' '}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onChangeFilters({
                                ...filters,
                                focusFilter: {
                                  type: 'director',
                                  value: item.director!,
                                },
                              });
                            }}
                            className="font-semibold text-amber-700 dark:text-amber-300 underline decoration-amber-300/35 underline-offset-2 hover:text-amber-800 dark:text-amber-200"
                          >
                            {item.director}
                          </button>
                        </span>
                      )}

                      {item.director && topCast.length > 0 && (
                        <span className="text-zinc-400 dark:text-zinc-600">·</span>
                      )}

                      {topCast.map((actor, idx) => (
                        <span key={`${actor}-${idx}`}>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onChangeFilters({
                                ...filters,
                                focusFilter: { type: 'actor', value: actor },
                              });
                            }}
                            className="font-medium text-zinc-800 dark:text-zinc-200 underline decoration-zinc-500/40 underline-offset-2 hover:text-amber-800 dark:text-amber-200"
                          >
                            {actor}
                          </button>
                          {idx < topCast.length - 1 ? ',' : ''}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      );
    }

    return (
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
        {list.map((item) => {
          const isStreaming = item.ownership_type === 'streaming_only';
          const isOut = isItemOrAnySeasonOut(item);
          const hasMissing =
            item.ownership_type === 'physical' &&
            (item.presence_status === 'missing' ||
              item.seasons.some((s) => s.presence_status === 'missing'));
          const memberId = activeMember?.id ?? '';
          const watchedMovie =
            item.media_type === 'movie' &&
            hasMemberWatchedMovie(item, memberId, items);
          const seriesProgress =
            item.media_type === 'series'
              ? getSeriesMemberProgress(item, memberId, items)
              : null;
          const duplicateCount =
            item.tmdb_id !== null
              ? (duplicateCountMap.get(item.tmdb_id) ?? 0)
              : 0;
          const inActivePool = activeMemberPoolItemIds.has(item.id);
          const totalPoolVotes = poolCountByItemId.get(item.id) ?? 0;
          const familyRating = getItemFamilyRating(item);
          const itemOwners = item.owner_member_ids
            .map((id) => memberMap.get(id))
            .filter((m): m is DvdMember => Boolean(m));
          const ownersTooltip =
            itemOwners.length > 0
              ? `Propriétaire${itemOwners.length > 1 ? 's' : ''} : ${itemOwners
                  .map((o) => o.name)
                  .join(', ')}`
              : 'Propriétaire : Famille / Commun';

          return (
            <div
              key={item.id}
              role="link"
              tabIndex={0}
              style={{
                contentVisibility: 'auto',
                containIntrinsicSize: 'auto 280px',
              }}
              onClick={() => onOpenDetail(item.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onOpenDetail(item.id);
                }
              }}
              className={`group flex cursor-pointer flex-col overflow-hidden rounded-2xl border bg-[var(--bg-card)] text-left transition active:scale-[0.98] ${
                isStreaming
                  ? 'border-cyan-500/60 hover:border-cyan-400/80'
                  : 'border-[var(--border-subtle)] hover:border-[#f59e0b]/50'
              }`}
            >
              <div className="relative">
                <DvdPoster
                  posterUrl={item.poster_url}
                  title={item.title_fr}
                  mediaType={item.media_type}
                  year={item.year}
                  compact
                />

                {/* Badges haut gauche */}
                <div className="absolute left-1.5 top-1.5 flex max-w-[calc(100%-3.5rem)] flex-wrap gap-1">
                  {item.media_type === 'series' && (
                    <span className="inline-flex items-center gap-0.5 rounded-lg bg-black/80 px-1.5 py-0.5 text-[9px] font-bold text-amber-300 backdrop-blur-sm">
                      <Tv className="h-2.5 w-2.5" />
                      Série
                    </span>
                  )}
                  <span className="rounded-lg bg-black/75 px-1.5 py-0.5 text-[9px] font-semibold text-zinc-200 backdrop-blur-sm">
                    {item.format}
                  </span>
                  {item.boxset_id && (
                    <span className="inline-flex items-center gap-0.5 rounded-lg bg-black/75 px-1.5 py-0.5 text-[9px] font-semibold text-zinc-200 backdrop-blur-sm">
                      <Layers className="h-2.5 w-2.5 shrink-0" />
                      Coffret
                    </span>
                  )}
                  {duplicateCount >= 2 && (
                    <span
                      title={`${duplicateCount} exemplaires dans la collection`}
                      className="rounded-lg border border-amber-400/50 bg-black/80 px-1.5 py-0.5 text-[9px] font-bold text-amber-300 backdrop-blur-sm"
                    >
                      ×{duplicateCount}
                    </span>
                  )}
                </div>

                {/* Badge haut droit : statut */}
                {isStreaming ? (
                  <div className="absolute right-1.5 top-1.5">
                    {renderStreamingBadge(item.source_note, true)}
                  </div>
                ) : isOut ? (
                  <span
                    className={`absolute right-1.5 top-1.5 rounded-lg px-1.5 py-0.5 text-[9px] font-bold text-[var(--text-primary)] backdrop-blur-sm ${
                      hasMissing ? 'bg-red-600/95' : 'bg-amber-600/95'
                    }`}
                  >
                    {hasMissing ? 'Manquant' : 'Prêté'}
                  </span>
                ) : null}

                {/* Bouton rapide pool de tirage (bas gauche) */}
                {activeMember && (
                  <button
                    type="button"
                    disabled={isOffline}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (isOffline) return;
                      onToggleRandomPool(item.id);
                    }}
                    aria-label={
                      inActivePool
                        ? `Retirer ${item.title_fr} du tirage`
                        : `Ajouter ${item.title_fr} au tirage`
                    }
                    title={
                      isOffline
                        ? DVD_OFFLINE_WRITE_MESSAGE
                        : inActivePool
                          ? 'Dans votre tirage (cliquer pour retirer)'
                          : 'Ajouter au tirage famille'
                    }
                    className={`absolute bottom-1.5 left-1.5 inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[9px] font-bold shadow backdrop-blur-sm transition active:scale-95 ${DVD_OFFLINE_DISABLED_CLASS} ${
                      inActivePool
                        ? 'border-[#f59e0b] bg-[#f59e0b] text-black'
                        : 'border-white/20 bg-black/75 text-zinc-200 hover:border-[#f59e0b]/70 hover:text-amber-200'
                    }`}
                  >
                    <Dices className="h-2.5 w-2.5" />
                    {totalPoolVotes > 0 && <span>{totalPoolVotes}</span>}
                  </button>
                )}

                {/* Mini indicateur vu / progression */}
                {activeMember && (
                  <div className="absolute bottom-1.5 right-1.5">
                    {item.media_type === 'movie' ? (
                      watchedMovie ? (
                        <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-600/90 px-1.5 py-0.5 text-[9px] font-bold text-white shadow">
                          <CheckCircle2 className="h-2.5 w-2.5" />
                          Vu
                        </span>
                      ) : null
                    ) : seriesProgress && seriesProgress.watched > 0 ? (
                      <span className="inline-flex items-center rounded-full bg-black/85 px-1.5 py-0.5 text-[9px] font-bold text-emerald-700 dark:text-emerald-300 shadow backdrop-blur-sm">
                        {seriesProgress.watched}/{seriesProgress.total}
                      </span>
                    ) : null}
                  </div>
                )}
              </div>

              <div className="flex flex-1 flex-col justify-between p-2">
                <h3 className="line-clamp-2 text-xs font-semibold leading-snug text-[var(--text-primary)] group-hover:text-amber-800 dark:text-amber-200">
                  {item.title_fr}
                </h3>
                <div className="mt-1 flex items-center justify-between gap-1 text-[10px] text-[var(--text-muted)]">
                  <span className="inline-flex min-w-0 items-center gap-1">
                    <span
                      title={ownersTooltip}
                      aria-label={ownersTooltip}
                      className="inline-flex shrink-0 items-center gap-0.5"
                    >
                      {itemOwners.length > 0 ? (
                        itemOwners.map((owner) => (
                          <span
                            key={owner.id}
                            className="h-2 w-2 shrink-0 rounded-full"
                            style={{ backgroundColor: owner.color }}
                          />
                        ))
                      ) : (
                        <span className="h-2 w-2 shrink-0 rounded-full bg-zinc-400 dark:bg-zinc-500" />
                      )}
                    </span>
                    <span>{item.year ?? '—'}</span>
                  </span>
                  {familyRating ? (
                    <span className="inline-flex shrink-0 items-center gap-0.5 font-bold text-amber-700 dark:text-[#f59e0b]">
                      <Star className="h-2.5 w-2.5 fill-[#f59e0b]" />
                      {formatFamilyRating(familyRating.average)}
                    </span>
                  ) : isStreaming && item.source_note ? (
                    <span className="truncate text-cyan-700 dark:text-cyan-400">
                      {item.source_note}
                    </span>
                  ) : item.genres[0] ? (
                    <span className="truncate">{item.genres[0]}</span>
                  ) : null}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div className="space-y-3">
      {isOffline && <DvdOfflineNoticeBanner />}

      {/* Recherche + bouton Manquants / Prêtés */}
      <div className="space-y-2.5 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-sm dark:shadow-none p-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
          <input
            type="search"
            inputMode="search"
            value={filters.query}
            onChange={(e) =>
              onChangeFilters({ ...filters, query: e.target.value })
            }
            placeholder="Titre, réalisateur, acteur, genre, note…"
            className="w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-2.5 pl-9 pr-9 text-[16px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[#f59e0b] focus:outline-none"
          />
          {filters.query && (
            <button
              type="button"
              aria-label="Effacer la recherche"
              onClick={() => onChangeFilters({ ...filters, query: '' })}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Bouton bien visible Manquants / Prêtés */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() =>
              onChangeFilters({
                ...filters,
                missingOrLoanedOnly: !filters.missingOrLoanedOnly,
              })
            }
            className={`flex flex-1 items-center justify-center gap-2 rounded-2xl border px-3 py-2 text-xs font-semibold transition ${
              filters.missingOrLoanedOnly
                ? 'border-red-500/70 bg-red-500/20 text-red-800 dark:text-red-200'
                : outItemCount > 0
                  ? 'border-[#f59e0b]/45 bg-[#f59e0b]/10 text-amber-800 dark:text-amber-200 hover:border-[#f59e0b]/70'
                  : 'border-[var(--border-subtle)] bg-zinc-100 dark:bg-zinc-900/70 text-zinc-700 dark:text-zinc-300 hover:border-[var(--border-strong)]'
            }`}
          >
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            <span>Manquants / Prêtés</span>
            <span
              className={`inline-flex h-5 min-w-[20px] items-center justify-center rounded-full px-1.5 text-[10px] font-bold ${
                filters.missingOrLoanedOnly
                  ? 'bg-red-500 text-white'
                  : outItemCount > 0
                    ? 'bg-[#f59e0b] text-black'
                    : 'bg-zinc-200 dark:bg-zinc-800 text-[var(--text-secondary)]'
              }`}
            >
              {outItemCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setShowMoreFilters((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-2xl border px-3 py-2 text-xs font-semibold transition ${
              showMoreFilters || extraFilterCount > 0
                ? 'border-[#f59e0b]/60 bg-[#f59e0b]/15 text-amber-700 dark:text-[#f59e0b]'
                : 'border-[var(--border-subtle)] bg-zinc-100 dark:bg-zinc-900/70 text-zinc-700 dark:text-zinc-300'
            }`}
          >
            <Filter className="h-3.5 w-3.5" />
            <span>Filtres</span>
            {extraFilterCount > 0 && (
              <span className="flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#f59e0b] px-1 text-[10px] font-bold text-black">
                {extraFilterCount}
              </span>
            )}
          </button>
        </div>

        {/* Filtres rapides en pills */}
        <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {[
            { id: 'all' as const, label: 'Tous' },
            { id: 'movie' as const, label: 'Films' },
            { id: 'series' as const, label: 'Séries' },
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() =>
                onChangeFilters({ ...filters, mediaType: opt.id })
              }
              className={`shrink-0 rounded-full border px-3 py-1 text-[11px] font-semibold transition ${
                filters.mediaType === opt.id
                  ? 'border-[#f59e0b]/60 bg-[#f59e0b] text-black'
                  : 'border-[var(--border-subtle)] bg-zinc-100 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300'
              }`}
            >
              {opt.label}
            </button>
          ))}

          <span className="mx-0.5 h-4 w-px shrink-0 bg-zinc-200 dark:bg-[#27272a]" />

          {/* 3 modes de possession explicites */}
          {(
            [
              { id: 'physical', label: 'Physique' },
              { id: 'all', label: 'Physique + Streaming' },
              { id: 'streaming_only', label: 'Streaming' },
            ] as const
          ).map((opt) => {
            const active = filters.ownershipType === opt.id;
            const isStreamingOpt = opt.id === 'streaming_only';
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={active}
                onClick={() =>
                  onChangeFilters({
                    ...filters,
                    ownershipType: opt.id,
                  })
                }
                className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-3 py-1 text-[11px] font-semibold transition ${
                  active
                    ? isStreamingOpt
                      ? 'border-cyan-500/70 bg-cyan-500/20 text-cyan-800 dark:text-cyan-200'
                      : 'border-[#f59e0b]/60 bg-[#f59e0b]/20 text-amber-800 dark:text-amber-200'
                    : isStreamingOpt
                      ? 'border-[var(--border-subtle)] bg-zinc-100 dark:bg-zinc-900 text-cyan-700 dark:text-cyan-300/80 hover:border-cyan-500/40'
                      : 'border-[var(--border-subtle)] bg-zinc-100 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300'
                }`}
              >
                {isStreamingOpt && <Tv className="h-3 w-3" />}
                {opt.label}
              </button>
            );
          })}

          <span className="mx-0.5 h-4 w-px shrink-0 bg-zinc-200 dark:bg-[#27272a]" />

          {activeMember && (
            <button
              type="button"
              onClick={() =>
                onChangeFilters({
                  ...filters,
                  unwatchedByActiveMember: !filters.unwatchedByActiveMember,
                })
              }
              className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-3 py-1 text-[11px] font-semibold transition ${
                filters.unwatchedByActiveMember
                  ? 'border-[#f59e0b]/60 bg-[#f59e0b]/20 text-amber-800 dark:text-amber-200'
                  : 'border-[var(--border-subtle)] bg-zinc-100 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300'
              }`}
            >
              <EyeOff className="h-3 w-3" />
              Non vu par {activeMember.name}
            </button>
          )}

          <button
            type="button"
            onClick={() =>
              onChangeFilters({
                ...filters,
                favoritesOnly: !filters.favoritesOnly,
              })
            }
            className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-3 py-1 text-[11px] font-semibold transition ${
              filters.favoritesOnly
                ? 'border-[#f59e0b] bg-[#f59e0b] text-black'
                : 'border-[var(--border-subtle)] bg-zinc-100 dark:bg-zinc-900 text-amber-700 dark:text-amber-300'
            }`}
          >
            <Star
              className={`h-3 w-3 ${
                filters.favoritesOnly ? 'fill-black' : 'fill-amber-300'
              }`}
            />
            Coups de cœur (≥ 4★)
          </button>
        </div>

        {/* Filtres avancés (Genre, Langue, Format, Emplacement) */}
        {showMoreFilters && (
          <div className="grid grid-cols-2 gap-2 border-t border-[var(--border-subtle)] pt-2.5">
            <select
              aria-label="Filtrer par genre"
              value={filters.genre}
              onChange={(e) =>
                onChangeFilters({ ...filters, genre: e.target.value })
              }
              className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2 text-[16px] text-zinc-800 dark:text-zinc-200 focus:border-[#f59e0b] focus:outline-none"
            >
              <option value="">Tous genres</option>
              {suggestions.genres.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>

            <select
              aria-label="Filtrer par langue"
              value={filters.language}
              onChange={(e) =>
                onChangeFilters({ ...filters, language: e.target.value })
              }
              className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2 text-[16px] text-zinc-800 dark:text-zinc-200 focus:border-[#f59e0b] focus:outline-none"
            >
              <option value="">Toutes langues</option>
              {suggestions.languages.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>

            <select
              aria-label="Filtrer par format"
              value={filters.format}
              onChange={(e) =>
                onChangeFilters({ ...filters, format: e.target.value })
              }
              className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2 text-[16px] text-zinc-800 dark:text-zinc-200 focus:border-[#f59e0b] focus:outline-none"
            >
              <option value="">Tous formats</option>
              {DVD_FORMATS.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>

            {rooms.length > 0 && (
              <select
                aria-label="Filtrer par pièce"
                value={filters.roomId}
                onChange={(e) => {
                  const nextRoomId = e.target.value;
                  const currentLoc = locations.find(
                    (l) => l.id === filters.locationId,
                  );
                  const resetLoc =
                    nextRoomId && currentLoc && currentLoc.room_id !== nextRoomId;
                  onChangeFilters({
                    ...filters,
                    roomId: nextRoomId,
                    locationId: resetLoc ? '' : filters.locationId,
                  });
                }}
                className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2 text-[16px] text-zinc-800 dark:text-zinc-200 focus:border-[#f59e0b] focus:outline-none"
              >
                <option value="">Toutes pièces</option>
                {rooms.map((room) => (
                  <option key={room.id} value={room.id}>
                    {room.name}
                  </option>
                ))}
              </select>
            )}

            <select
              aria-label="Filtrer par étagère"
              value={filters.locationId}
              onChange={(e) =>
                onChangeFilters({ ...filters, locationId: e.target.value })
              }
              className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2 text-[16px] text-zinc-800 dark:text-zinc-200 focus:border-[#f59e0b] focus:outline-none"
            >
              <option value="">Toutes étagères</option>
              {rooms.length > 0 && !filters.roomId
                ? groupedFilterLocations.map((group) => (
                    <optgroup key={group.label} label={group.label}>
                      {group.items.map((loc) => (
                        <option key={loc.id} value={loc.id}>
                          {loc.name}
                        </option>
                      ))}
                    </optgroup>
                  ))
                : locations
                    .filter(
                      (loc) =>
                        !filters.roomId || loc.room_id === filters.roomId,
                    )
                    .map((loc) => (
                      <option key={loc.id} value={loc.id}>
                        {loc.name}
                      </option>
                    ))}
            </select>

            {members.length > 0 && (
              <div className="col-span-2 space-y-1.5 border-t border-[var(--border-subtle)] pt-2">
                <span className="block text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                  Propriétaire
                </span>
                <div
                  role="group"
                  aria-label="Filtrer par propriétaire"
                  className="flex flex-wrap gap-1.5"
                >
                  <button
                    type="button"
                    aria-pressed={filters.ownerFilter === ''}
                    onClick={() =>
                      onChangeFilters({ ...filters, ownerFilter: '' })
                    }
                    className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                      filters.ownerFilter === ''
                        ? 'border-[#f59e0b]/60 bg-[#f59e0b]/20 text-amber-800 dark:text-amber-200'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-zinc-700 dark:text-zinc-300'
                    }`}
                  >
                    Tous
                  </button>
                  {members.map((m) => {
                    const active = filters.ownerFilter === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() =>
                          onChangeFilters({ ...filters, ownerFilter: m.id })
                        }
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                          active
                            ? 'border-[#f59e0b]/60 bg-[#f59e0b]/20 text-amber-800 dark:text-amber-200'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-zinc-700 dark:text-zinc-300'
                        }`}
                      >
                        <span
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{ backgroundColor: m.color }}
                        />
                        {m.name}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    aria-pressed={
                      filters.ownerFilter === DVD_OWNER_FILTER_FAMILY
                    }
                    onClick={() =>
                      onChangeFilters({
                        ...filters,
                        ownerFilter: DVD_OWNER_FILTER_FAMILY,
                      })
                    }
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                      filters.ownerFilter === DVD_OWNER_FILTER_FAMILY
                        ? 'border-[#f59e0b]/60 bg-[#f59e0b]/20 text-amber-800 dark:text-amber-200'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-zinc-700 dark:text-zinc-300'
                    }`}
                  >
                    <span className="h-2 w-2 shrink-0 rounded-full bg-zinc-400 dark:bg-zinc-500" />
                    Famille / Commun
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bandeau discret si des résultats streaming sont masqués pendant une recherche */}
      {hiddenStreamingCount > 0 && (
        <div className="flex items-center justify-between gap-2 rounded-2xl border border-cyan-600/35 bg-cyan-500/10 dark:border-cyan-500/40 px-3 py-2 text-xs text-cyan-800 dark:text-cyan-200">
          <span className="inline-flex min-w-0 items-center gap-1.5">
            <Tv className="h-3.5 w-3.5 shrink-0 text-cyan-700 dark:text-cyan-400" />
            <span className="truncate">
              {hiddenStreamingCount} résultat
              {hiddenStreamingCount > 1 ? 's' : ''} masqué
              {hiddenStreamingCount > 1 ? 's' : ''} dans Streaming
            </span>
          </span>
          <button
            type="button"
            onClick={() =>
              onChangeFilters({
                ...filters,
                ownershipType:
                  filteredItems.length === 0 ? 'streaming_only' : 'all',
              })
            }
            className="shrink-0 rounded-xl border border-cyan-500/50 bg-cyan-50 dark:bg-cyan-950/80 px-2.5 py-1 text-[11px] font-semibold text-cyan-800 dark:text-cyan-200 hover:bg-cyan-900/80"
          >
            Afficher
          </button>
        </div>
      )}

      {/* Bandeau filtre actif / réinitialisation */}
      {hasFilters && (
        <div className="flex items-center justify-between gap-2 rounded-2xl border border-[#f59e0b]/40 bg-[#f59e0b]/10 px-3 py-2">
          <div className="min-w-0 text-xs font-medium text-amber-800 dark:text-amber-200">
            {filters.focusFilter ? (
              <span className="truncate">
                {FOCUS_LABELS[filters.focusFilter.type]} :{' '}
                <strong className="text-[var(--text-primary)]">{filters.focusFilter.value}</strong>
                {' · '}
                {filteredItems.length} œuvre{filteredItems.length > 1 ? 's' : ''}
              </span>
            ) : filters.genre && !filters.query.trim() ? (
              <span className="truncate">
                Genre : <strong className="text-[var(--text-primary)]">{filters.genre}</strong>
                {' · '}
                {filteredItems.length} œuvre{filteredItems.length > 1 ? 's' : ''}
              </span>
            ) : (
              <span>
                {filteredItems.length} œuvre{filteredItems.length > 1 ? 's' : ''} trouvée
                {filteredItems.length > 1 ? 's' : ''} sur {items.length}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onResetFilters}
            className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-[#f59e0b]/50 bg-white/80 px-2.5 py-1 text-[11px] font-semibold text-amber-800 hover:bg-white dark:bg-black/40 dark:text-amber-200 dark:hover:bg-black/60"
          >
            <RotateCcw className="h-3 w-3" />
            Réinitialiser
          </button>
        </div>
      )}

      {/* Compteur + toggle Grille/Détaillé + tri */}
      {items.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <span className="text-[11px] font-medium text-[var(--text-secondary)]">
            {hasFilters
              ? `${filteredItems.length} sur ${items.length}`
              : `${filteredItems.length} œuvre${filteredItems.length > 1 ? 's' : ''}`}
          </span>

          <div className="flex items-center gap-2">
            <div
              role="group"
              aria-label="Mode d'affichage"
              className="inline-flex items-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-0.5"
            >
              <button
                type="button"
                aria-label="Vue Grille"
                aria-pressed={viewMode === 'grid'}
                onClick={() => handleChangeViewMode('grid')}
                className={`flex h-7 w-7 items-center justify-center rounded-lg transition ${
                  viewMode === 'grid'
                    ? 'bg-[#f59e0b] text-black'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                aria-label="Vue Détaillée"
                aria-pressed={viewMode === 'detailed'}
                onClick={() => handleChangeViewMode('detailed')}
                className={`flex h-7 w-7 items-center justify-center rounded-lg transition ${
                  viewMode === 'detailed'
                    ? 'bg-[#f59e0b] text-black'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <List className="h-3.5 w-3.5" />
              </button>
            </div>

            <select
              aria-label="Trier la collection"
              value={filters.sortBy}
              onChange={(e) => {
                const nextSort = e.target.value as DvdSortOption;
                saveCollectionSortMode(nextSort);
                onChangeFilters({
                  ...filters,
                  sortBy: nextSort,
                });
              }}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1 text-[16px] text-zinc-800 dark:text-zinc-200 focus:border-[#f59e0b] focus:outline-none"
            >
              <option value="title_asc">Titre A → Z</option>
              <option value="rating_desc">Mieux notés ↓</option>
              <option value="rating_asc">Moins bien notés ↑</option>
              <option value="year_desc">Année ↓</option>
              <option value="year_asc">Année ↑</option>
              <option value="created_desc">Date d&apos;ajout ↓</option>
              <option value="created_asc">Date d&apos;ajout ↑</option>
            </select>
          </div>
        </div>
      )}

      {/* Grille d'affiches / Liste détaillée (avec sections séparées en mode Physique + Streaming) */}
      {filteredItems.length === 0 ? (
        <div className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-sm dark:shadow-none px-5 py-10 text-center">
          <p className="text-sm font-semibold text-zinc-800 dark:text-zinc-200">
            {items.length === 0
              ? 'Votre DVDthèque est vide'
              : 'Aucune œuvre ne correspond à vos filtres'}
          </p>
          <p className="mt-1.5 text-xs text-[var(--text-secondary)]">
            {items.length === 0
              ? 'Ajoutez un film ou une série manuellement, ou importez un lot via JSON Gemini.'
              : 'Modifiez votre recherche ou réinitialisez les filtres actifs.'}
          </p>
          {items.length > 0 && filters.unwatchedByActiveMember && activeMember && (
            <p className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-[#f59e0b]/40 bg-[#f59e0b]/10 px-3 py-1 text-[11px] font-medium text-amber-800 dark:text-amber-200">
              <EyeOff className="h-3 w-3" />
              Filtre actif : Non vu par {activeMember.name}
            </p>
          )}
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            {hiddenStreamingCount > 0 && (
              <button
                type="button"
                onClick={() =>
                  onChangeFilters({
                    ...filters,
                    ownershipType: 'streaming_only',
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-2xl border border-cyan-500/60 bg-cyan-500/15 px-4 py-2 text-xs font-semibold text-cyan-800 dark:text-cyan-200 hover:bg-cyan-500/25"
              >
                <Tv className="h-3.5 w-3.5" />
                Afficher Streaming ({hiddenStreamingCount})
              </button>
            )}
            {hasFilters ? (
              <button
                type="button"
                onClick={onResetFilters}
                className="rounded-2xl border border-[var(--border-subtle)] bg-zinc-100 dark:bg-zinc-900 px-4 py-2 text-xs font-semibold text-zinc-800 dark:text-zinc-200 hover:border-[var(--border-strong)]"
              >
                Réinitialiser les filtres
              </button>
            ) : items.length === 0 ? (
              <button
                type="button"
                disabled={isOffline}
                title={isOffline ? DVD_OFFLINE_WRITE_MESSAGE : undefined}
                onClick={onOpenAdd}
                className={`inline-flex items-center gap-1.5 rounded-2xl bg-[#f59e0b] px-4 py-2 text-xs font-bold text-black ${DVD_OFFLINE_DISABLED_CLASS}`}
              >
                <Plus className="h-4 w-4" />
                Ajouter une œuvre
              </button>
            ) : null}
          </div>
        </div>
      ) : filters.ownershipType === 'all' ? (
        <div className="space-y-6">
          <section className="space-y-3">
            <h2 className="px-1 text-xs font-bold uppercase tracking-wider text-zinc-700 dark:text-zinc-300">
              Collection physique ({physicalItems.length})
            </h2>
            {physicalItems.length === 0 ? (
              <p className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-4 py-5 text-center text-xs italic text-[var(--text-muted)]">
                Aucun titre dans cette section
              </p>
            ) : (
              renderItemsCollection(visiblePhysicalItems)
            )}
          </section>

          {(remainingForStreaming > 0 || streamingItems.length === 0) && (
            <>
              <hr className="border-t border-[var(--border-subtle)]" />

              <section className="space-y-3">
                <h2 className="inline-flex items-center gap-1.5 px-1 text-xs font-bold uppercase tracking-wider text-cyan-700 dark:text-cyan-300">
                  <Tv className="h-3.5 w-3.5" />
                  Hors collection / Streaming ({streamingItems.length})
                </h2>
                {streamingItems.length === 0 ? (
                  <p className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-4 py-5 text-center text-xs italic text-[var(--text-muted)]">
                    Aucun titre dans cette section
                  </p>
                ) : (
                  renderItemsCollection(visibleStreamingItems)
                )}
              </section>
            </>
          )}
        </div>
      ) : (
        renderItemsCollection(visibleItems)
      )}

      {totalFilteredCount > COLLECTION_PAGE_SIZE && (
        <div className="flex flex-col items-center gap-2 pt-2 pb-4">
          {hasMore && (
            <div
              ref={loadMoreSentinelRef}
              aria-hidden="true"
              className="h-1 w-full"
            />
          )}
          <p className="text-[11px] font-medium text-[var(--text-muted)]">
            {shownCount} / {totalFilteredCount} affichés
          </p>
          {hasMore && (
            <button
              type="button"
              onClick={() =>
                setVisibleCount((prev) =>
                  Math.min(prev + COLLECTION_PAGE_SIZE, totalFilteredCount),
                )
              }
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3.5 py-1.5 text-xs font-semibold text-zinc-700 transition hover:border-[#f59e0b]/60 hover:text-amber-800 dark:text-zinc-300 dark:hover:text-amber-200"
            >
              Afficher plus ({remainingCount} restant
              {remainingCount > 1 ? 's' : ''})
            </button>
          )}
        </div>
      )}

      {/* Bouton flottant + (mobile uniquement, sidebar sur tablette/desktop) */}
      <button
        type="button"
        disabled={isOffline}
        title={isOffline ? DVD_OFFLINE_WRITE_MESSAGE : undefined}
        onClick={onOpenAdd}
        aria-label="Ajouter un film ou une série"
        className={`fixed bottom-[calc(env(safe-area-inset-bottom)+5.5rem)] right-4 z-30 flex h-14 w-14 items-center justify-center rounded-full bg-[#f59e0b] text-black shadow-2xl shadow-amber-500/30 transition active:scale-95 hover:bg-amber-400 md:hidden ${DVD_OFFLINE_DISABLED_CLASS}`}
      >
        <Plus className="h-6 w-6" strokeWidth={2.5} />
      </button>
    </div>
  );
}
