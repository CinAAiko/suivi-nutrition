'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Bookmark,
  CalendarPlus,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock,
  Dices,
  Edit3,
  Eye,
  Film,
  Layers,
  ListPlus,
  Loader2,
  MapPin,
  Pencil,
  RefreshCw,
  Star,
  Trash2,
  Tv,
} from 'lucide-react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { ToastBanner, type ToastState } from '@/components/ToastBanner';
import { getTodayLocalDate } from '@/lib/dates';
import {
  addDvdItemToPermList,
  addDvdItemToTempList,
  addMovieToDvdBoxset,
  createDvdBoxsetFromExistingMovies,
  deleteDvdItem,
  deleteDvdWatch,
  deleteDvdWatches,
  detachMovieFromDvdBoxset,
  logDvdWatches,
  markSeasonWatched,
  removeDvdItemFromPermList,
  removeDvdItemFromTempList,
  syncDvdBoxset,
  toggleEpisodeWatch,
  toggleRandomPoolItem,
  unmarkSeasonWatched,
  updateDvdItem,
  updateDvdItemOwnership,
  updateDvdSeasonOwners,
  updateDvdSeasonOwnership,
  updateDvdSeasonPresence,
  updateDvdWatchReview,
} from '@/lib/dvd/dataStore';
import {
  areOwnerListsEqual,
  buildWatchHistoryEntries,
  extractCatalogSuggestions,
  findDvdItemsByTmdbId,
  formatDuration,
  formatFamilyRating,
  formatFrenchDateShort,
  formatLocationLabel,
  formatReadableDvdError,
  getEffectiveSeasonLocation,
  getEffectiveSeasonOwnership,
  getEffectiveSeasonPresence,
  getItemFamilyRating,
  getSeasonMemberProgress,
  getTodayWatchSession,
  getWatchesForItemOrTmdb,
  hasPhysicalDataToResetOnStreamingSwitch,
  rankDvdQuality,
  toggleOwnerMemberId,
} from '@/lib/dvd/domain';
import {
  DVD_PRESENCE_LABELS,
  DVD_STORAGE_KEYS,
  type DvdBoxsetInput,
  type DvdItemInput,
  type DvdLogWatchPayload,
  type DvdMember,
  type DvdOwnershipType,
  type DvdPresenceStatus,
  type DvdSeason,
  type DvdWatch,
} from '@/lib/dvd/types';
import { useDvdSync } from '@/lib/dvd/useDvdSync';
import { DvdEditModal } from './DvdEditModal';
import { DvdEditWatchModal } from './DvdEditWatchModal';
import { DvdInlineWatchLogger } from './DvdInlineWatchLogger';
import { DvdLocationSelect } from './DvdLocationSelect';
import {
  DVD_OFFLINE_DISABLED_CLASS,
  DVD_OFFLINE_WRITE_MESSAGE,
  DvdOfflineBadge,
  DvdOfflineNoCacheScreen,
  DvdOfflineNoticeBanner,
} from './DvdOfflineUi';
import { DvdPoster } from './DvdPoster';
import { DvdDetailPageSkeleton } from './DvdSkeletons';
import { DvdStarRating } from './DvdStarRating';
import { DvdVisualLocationPicker } from './DvdVisualLocationPicker';

const STREAMING_QUICK_SOURCES = [
  'Netflix',
  'Disney+',
  'Prime Video',
  'Apple TV+',
  'Canal+',
  'Arte',
] as const;

interface DvdDetailPageClientProps {
  itemId: string;
}

export function DvdDetailPageClient({ itemId }: DvdDetailPageClientProps) {
  const router = useRouter();

  const {
    snapshot,
    loading,
    initError,
    isOffline,
    isSyncing,
    lastSyncedAt,
    runInit,
    revalidate,
    refreshAfterMutation,
  } = useDvdSync();

  const [activeMemberId, setActiveMemberId] = useState(() => {
    if (!snapshot || snapshot.members.length === 0) return '';
    const storedMemberId =
      typeof window !== 'undefined' &&
      typeof window.localStorage?.getItem === 'function'
        ? window.localStorage.getItem(DVD_STORAGE_KEYS.activeMemberId)
        : null;
    const match = snapshot.members.find((m) => m.id === storedMemberId);
    return match?.id ?? snapshot.members[0]?.id ?? '';
  });

  const members = useMemo(() => snapshot?.members ?? [], [snapshot]);
  const rooms = useMemo(() => snapshot?.rooms ?? [], [snapshot]);
  const locations = useMemo(() => snapshot?.locations ?? [], [snapshot]);
  const boxsets = useMemo(() => snapshot?.boxsets ?? [], [snapshot]);
  const items = useMemo(() => snapshot?.items ?? [], [snapshot]);
  const randomPool = useMemo(() => snapshot?.randomPool ?? [], [snapshot]);
  const tempLists = useMemo(() => snapshot?.tempLists ?? [], [snapshot]);
  const permLists = useMemo(() => snapshot?.permLists ?? [], [snapshot]);

  useEffect(() => {
    if (!snapshot || snapshot.members.length === 0) return;
    setActiveMemberId((prev) => {
      if (prev && snapshot.members.some((m) => m.id === prev)) return prev;
      const storedMemberId =
        typeof window !== 'undefined' &&
        typeof window.localStorage?.getItem === 'function'
          ? window.localStorage.getItem(DVD_STORAGE_KEYS.activeMemberId)
          : null;
      const match = snapshot.members.find((m) => m.id === storedMemberId);
      return match?.id ?? snapshot.members[0]?.id ?? '';
    });
  }, [snapshot]);

  // UI state
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [listsSelectorOpen, setListsSelectorOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmDeleteTodaySession, setConfirmDeleteTodaySession] =
    useState(false);
  const [pendingDeleteWatch, setPendingDeleteWatch] = useState<DvdWatch | null>(
    null,
  );
  const [busy, setBusy] = useState(false);

  // Localisation inline editor (draft state — no auto-save)
  const [editingLocation, setEditingLocation] = useState(false);
  const [locDraftOwnership, setLocDraftOwnership] =
    useState<DvdOwnershipType>('physical');
  const [locDraftLocationId, setLocDraftLocationId] = useState<string | null>(
    null,
  );
  const [locDraftShelfLevel, setLocDraftShelfLevel] = useState<number | null>(
    null,
  );
  const [locDraftSourceNote, setLocDraftSourceNote] = useState('');
  const [confirmSwitchToStreaming, setConfirmSwitchToStreaming] =
    useState(false);
  const [confirmBoxsetLocationSync, setConfirmBoxsetLocationSync] =
    useState(false);

  // Inline watch loggers (movies, seasons, episodes)
  const [movieLoggerMode, setMovieLoggerMode] = useState<
    'today' | 'past' | null
  >(null);
  const [seasonLogger, setSeasonLogger] = useState<{
    seasonId: string;
    mode: 'today' | 'past';
  } | null>(null);
  const [episodeLogger, setEpisodeLogger] = useState<{
    seasonId: string;
    episodeNumber: number;
    mode: 'today' | 'past';
  } | null>(null);

  // Dedicated modal to edit an existing watch row
  const [editingWatchState, setEditingWatchState] = useState<{
    watch: DvdWatch;
    subtitle?: string;
  } | null>(null);

  // Series expanded season + optional episode date + selected episode panel
  const [expandedSeasonId, setExpandedSeasonId] = useState<string | null>(null);
  const [selectedEpisode, setSelectedEpisode] = useState<{
    seasonId: string;
    episodeNumber: number;
  } | null>(null);
  const [episodeDate, setEpisodeDate] = useState('');
  const [editingSeasonLocId, setEditingSeasonLocId] = useState<string | null>(
    null,
  );
  const [seasonOverrideEnabled, setSeasonOverrideEnabled] = useState(false);
  const [seasonLocId, setSeasonLocId] = useState('');
  const [seasonLevel, setSeasonLevel] = useState('');
  const [seasonStatus, setSeasonStatus] = useState<DvdPresenceStatus | ''>('');
  const [seasonLoanedTo, setSeasonLoanedTo] = useState('');
  const [seasonLoanedAt, setSeasonLoanedAt] = useState('');

  // Toast
  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const notify = useCallback(
    (message: string, tone: 'success' | 'error' = 'success') => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      setToast({ id: Date.now(), message, tone });
      toastTimerRef.current = setTimeout(() => setToast(null), 2600);
    },
    [],
  );

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const refreshSnapshot = useCallback(async () => {
    await refreshAfterMutation();
  }, [refreshAfterMutation]);

  const handleBack = useCallback(() => {
    if (
      typeof window !== 'undefined' &&
      window.history.length > 1 &&
      (!document.referrer || document.referrer.startsWith(window.location.origin))
    ) {
      router.back();
    } else {
      router.push('/dvd');
    }
  }, [router]);

  const activeMember = useMemo(
    () => members.find((m) => m.id === activeMemberId) ?? members[0] ?? null,
    [members, activeMemberId],
  );

  const item = useMemo(
    () => items.find((it) => it.id === itemId) ?? null,
    [items, itemId],
  );

  const suggestions = useMemo(() => extractCatalogSuggestions(items), [items]);

  const roomMap = useMemo(() => new Map(rooms.map((r) => [r.id, r])), [rooms]);
  const locationMap = useMemo(
    () => new Map(locations.map((l) => [l.id, l])),
    [locations],
  );
  const memberMap = useMemo(
    () => new Map(members.map((m) => [m.id, m])),
    [members],
  );

  const poolMemberIds = useMemo(() => {
    if (!item) return [];
    return randomPool
      .filter((p) => p.item_id === item.id)
      .map((p) => p.member_id);
  }, [randomPool, item]);

  const poolMembers = useMemo(
    () =>
      poolMemberIds
        .map((id) => memberMap.get(id))
        .filter((m): m is DvdMember => Boolean(m)),
    [poolMemberIds, memberMap],
  );

  const inActivePool = Boolean(
    activeMember && poolMemberIds.includes(activeMember.id),
  );

  const otherCopies = useMemo(() => {
    if (!item) return [];
    return [...findDvdItemsByTmdbId(items, item.tmdb_id, item.id)].sort(
      (a, b) =>
        rankDvdQuality(b) - rankDvdQuality(a) ||
        a.title_fr.localeCompare(b.title_fr, 'fr'),
    );
  }, [item, items]);

  const currentBoxset = useMemo(() => {
    if (!item?.boxset_id) return null;
    return boxsets.find((b) => b.id === item.boxset_id) ?? null;
  }, [item?.boxset_id, boxsets]);

  const boxsetMovies = useMemo(() => {
    if (!item?.boxset_id) return [];
    return items.filter(
      (it) => it.media_type === 'movie' && it.boxset_id === item.boxset_id,
    );
  }, [item?.boxset_id, items]);

  const otherBoxsetMovies = useMemo(() => {
    if (!item?.boxset_id) return [];
    return boxsetMovies
      .filter((it) => it.id !== item.id)
      .sort(
        (a, b) =>
          (a.year ?? 9999) - (b.year ?? 9999) ||
          a.title_fr.localeCompare(b.title_fr, 'fr'),
      );
  }, [item?.boxset_id, item?.id, boxsetMovies]);

  const allWatches = useMemo(
    () => items.flatMap((it) => it.watches),
    [items],
  );

  const sharedWatches = useMemo(
    () => (item ? getWatchesForItemOrTmdb(item, items, allWatches) : []),
    [item, items, allWatches],
  );

  const seasonNumberById = useMemo(() => {
    const map = new Map<string, number>();
    if (!item) return map;
    for (const s of item.seasons) {
      map.set(s.id, s.season_number);
    }
    for (const other of otherCopies) {
      for (const s of other.seasons) {
        map.set(s.id, s.season_number);
      }
    }
    return map;
  }, [item, otherCopies]);

  // Handlers
  const handleSaveItem = useCallback(
    async (
      id: string,
      input: DvdItemInput,
      options?: {
        syncBoxset?: boolean;
        boxsetName?: string | null;
        boxsetToAdd?: string[];
        boxsetToRemove?: string[];
        detachCurrentFromBoxset?: boolean;
      },
    ) => {
      try {
        await updateDvdItem(id, input);
        if (item?.boxset_id && !options?.detachCurrentFromBoxset) {
          const patch: Partial<DvdBoxsetInput> = {};
          if (options?.syncBoxset) {
            patch.format = input.format;
            patch.barcode = input.barcode ?? null;
            patch.location_id = input.location_id ?? null;
            patch.shelf_level = input.location_id
              ? (input.shelf_level ?? null)
              : null;
            patch.owner_member_ids = input.owner_member_ids ?? [];
          }
          if (options?.boxsetName !== undefined) {
            patch.name = options.boxsetName;
          }
          if (Object.keys(patch).length > 0) {
            await syncDvdBoxset(item.boxset_id, patch);
          }
          // Ordre critique : toAdd avant toRemove pour éviter la dissolution prématurée
          // lors d'un remplacement de film dans un coffret de 2 films.
          for (const movieId of options?.boxsetToAdd ?? []) {
            await addMovieToDvdBoxset(item.boxset_id, movieId);
          }
          for (const movieId of options?.boxsetToRemove ?? []) {
            await detachMovieFromDvdBoxset(movieId);
          }
        }
        await refreshSnapshot();
        notify(`« ${input.title_fr} » mis à jour.`);
      } catch (err) {
        notify(formatReadableDvdError(err), 'error');
        throw err;
      }
    },
    [item?.boxset_id, refreshSnapshot, notify],
  );

  const handleCreateBoxsetFromMovies = useCallback(
    async (boxsetInput: DvdBoxsetInput, movieIds: string[]) => {
      try {
        await createDvdBoxsetFromExistingMovies(boxsetInput, movieIds);
        await refreshSnapshot();
        notify('Coffret créé.');
      } catch (err) {
        notify(formatReadableDvdError(err), 'error');
        throw err;
      }
    },
    [refreshSnapshot, notify],
  );

  const handleDeleteItem = useCallback(async () => {
    if (!item) return;
    setBusy(true);
    try {
      await deleteDvdItem(item.id);
      router.replace('/dvd');
    } catch (err) {
      notify(formatReadableDvdError(err), 'error');
      setBusy(false);
    }
  }, [item, router, notify]);

  const handleToggleRandomPool = useCallback(async () => {
    if (!item || !activeMember) return;
    setBusy(true);
    try {
      const res = await toggleRandomPoolItem(item.id, activeMember.id);
      await refreshSnapshot();
      notify(
        res.inPool
          ? `Ajouté au tirage de ${activeMember.name}.`
          : `Retiré du tirage de ${activeMember.name}.`,
      );
    } catch (err) {
      notify(formatReadableDvdError(err), 'error');
    } finally {
      setBusy(false);
    }
  }, [item, activeMember, refreshSnapshot, notify]);

  const handleToggleTempListMembership = useCallback(
    async (listId: string, isCurrentlyMember: boolean) => {
      if (!item) return;
      setBusy(true);
      try {
        if (isCurrentlyMember) {
          await removeDvdItemFromTempList(listId, item.id);
          await refreshSnapshot();
          notify('Retiré de la liste temporaire.');
        } else {
          await addDvdItemToTempList(listId, item.id, activeMember?.id ?? null);
          await refreshSnapshot();
          notify('Ajouté à la liste temporaire.');
        }
      } catch (err) {
        notify(formatReadableDvdError(err), 'error');
      } finally {
        setBusy(false);
      }
    },
    [item, activeMember, refreshSnapshot, notify],
  );

  const handleTogglePermListMembership = useCallback(
    async (listId: string, isCurrentlyMember: boolean) => {
      if (!item) return;
      setBusy(true);
      try {
        if (isCurrentlyMember) {
          await removeDvdItemFromPermList(listId, item.id);
          await refreshSnapshot();
          notify('Retiré de la liste permanente.');
        } else {
          await addDvdItemToPermList(listId, item.id, activeMember?.id ?? null);
          await refreshSnapshot();
          notify('Ajouté à la liste permanente.');
        }
      } catch (err) {
        notify(formatReadableDvdError(err), 'error');
      } finally {
        setBusy(false);
      }
    },
    [item, activeMember, refreshSnapshot, notify],
  );

  const isLocationDraftDirty = useMemo(() => {
    if (!item || !editingLocation) return false;
    if (locDraftOwnership !== item.ownership_type) return true;
    if (locDraftOwnership === 'streaming_only') {
      return locDraftSourceNote.trim() !== (item.source_note ?? '').trim();
    }
    const nextLoc = locDraftLocationId || null;
    const nextLevel = nextLoc ? locDraftShelfLevel : null;
    return (
      nextLoc !== (item.location_id ?? null) ||
      nextLevel !== (item.shelf_level ?? null)
    );
  }, [
    item,
    editingLocation,
    locDraftOwnership,
    locDraftLocationId,
    locDraftShelfLevel,
    locDraftSourceNote,
  ]);

  const openLocationEditor = () => {
    if (!item) return;
    setLocDraftOwnership(item.ownership_type);
    setLocDraftLocationId(item.location_id ?? null);
    setLocDraftShelfLevel(item.shelf_level ?? null);
    setLocDraftSourceNote(item.source_note ?? '');
    setEditingLocation(true);
  };

  const cancelLocationEditor = () => {
    setEditingLocation(false);
    setConfirmSwitchToStreaming(false);
    setConfirmBoxsetLocationSync(false);
  };

  const performSaveLocation = async (syncBoxsetLocation = false) => {
    if (!item) return;
    setBusy(true);
    try {
      if (locDraftOwnership === 'streaming_only') {
        const switchingFromPhysical = item.ownership_type === 'physical';
        if (switchingFromPhysical && item.boxset_id) {
          await detachMovieFromDvdBoxset(item.id);
        }
        await updateDvdItemOwnership(item.id, {
          ownership_type: 'streaming_only',
          source_note: locDraftSourceNote.trim() || null,
          reset_seasons_presence: switchingFromPhysical,
        });
        if (switchingFromPhysical) {
          setEditingSeasonLocId(null);
        }
      } else {
        const wasPhysical = item.ownership_type === 'physical';
        if (syncBoxsetLocation && item.boxset_id) {
          await syncDvdBoxset(item.boxset_id, {
            location_id: locDraftLocationId || null,
            shelf_level: locDraftLocationId ? locDraftShelfLevel : null,
          });
        } else {
          await updateDvdItemOwnership(item.id, {
            ownership_type: 'physical',
            source_note: null,
            location_id: locDraftLocationId || null,
            shelf_level: locDraftLocationId ? locDraftShelfLevel : null,
            preserve_presence: wasPhysical,
          });
        }
      }
      await refreshSnapshot();
      setEditingLocation(false);
      notify(
        syncBoxsetLocation
          ? 'Localisation appliquée à tout le coffret.'
          : 'Localisation enregistrée.',
      );
    } catch (err) {
      notify(formatReadableDvdError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleRequestSaveLocation = () => {
    if (!item) return;
    if (
      item.ownership_type === 'physical' &&
      locDraftOwnership === 'streaming_only' &&
      (hasPhysicalDataToResetOnStreamingSwitch(item) || Boolean(item.boxset_id))
    ) {
      setConfirmSwitchToStreaming(true);
      return;
    }
    if (
      item.boxset_id &&
      locDraftOwnership === 'physical' &&
      ((locDraftLocationId || null) !== (item.location_id ?? null) ||
        (locDraftLocationId ? locDraftShelfLevel : null) !==
          (item.shelf_level ?? null))
    ) {
      setConfirmBoxsetLocationSync(true);
      return;
    }
    void performSaveLocation();
  };

  const handleSaveWatchEdit = async (
    watchId: string,
    patch: {
      watched_date: string | null;
      rating: number | null;
      comment: string | null;
    },
  ) => {
    try {
      await updateDvdWatchReview(watchId, patch);
      await refreshSnapshot();
      notify('Visionnage mis à jour.');
    } catch (err) {
      notify(formatReadableDvdError(err), 'error');
      throw err;
    }
  };

  const handleConfirmDeleteWatch = async () => {
    if (!pendingDeleteWatch) return;
    const targetId = pendingDeleteWatch.id;
    setPendingDeleteWatch(null);
    setBusy(true);
    try {
      await deleteDvdWatch(targetId);
      await refreshSnapshot();
      notify('Visionnage supprimé.');
    } catch (err) {
      notify(formatReadableDvdError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteTodayMovieSession = async (watchIds: string[]) => {
    if (watchIds.length === 0) return;
    setBusy(true);
    try {
      await deleteDvdWatches(watchIds);
      await refreshSnapshot();
      setMovieLoggerMode(null);
      notify(
        watchIds.length > 1
          ? "Séance d'aujourd'hui supprimée."
          : "Visionnage d'aujourd'hui retiré.",
      );
    } catch (err) {
      notify(formatReadableDvdError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleLogWatches = async (payload: DvdLogWatchPayload) => {
    try {
      await logDvdWatches(payload);
      await refreshSnapshot();
      setMovieLoggerMode(null);
      setSeasonLogger(null);
      setEpisodeLogger(null);
      notify(
        payload.member_ids.length > 1
          ? `Visionnage enregistré pour ${payload.member_ids.length} membres.`
          : 'Visionnage enregistré.',
      );
    } catch (err) {
      notify(formatReadableDvdError(err), 'error');
      throw err;
    }
  };

  const handleToggleEpisodeWatch = async (
    seasonId: string,
    episodeNumber: number,
  ) => {
    if (!item || !activeMember) return;
    setBusy(true);
    try {
      await toggleEpisodeWatch(
        item.id,
        seasonId,
        episodeNumber,
        activeMember.id,
        episodeDate || getTodayLocalDate(),
      );
      await refreshSnapshot();
    } catch (err) {
      notify(formatReadableDvdError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleMarkSeasonWatched = async (
    seasonId: string,
    episodeCount: number,
  ) => {
    if (!item || !activeMember) return;
    setBusy(true);
    try {
      await markSeasonWatched(
        item.id,
        seasonId,
        episodeCount,
        activeMember.id,
        episodeDate || getTodayLocalDate(),
      );
      await refreshSnapshot();
      notify('Saison entière marquée comme vue.');
    } catch (err) {
      notify(formatReadableDvdError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleUnmarkSeasonWatched = async (seasonId: string) => {
    if (!activeMember) return;
    setBusy(true);
    try {
      await unmarkSeasonWatched(seasonId, activeMember.id);
      await refreshSnapshot();
      notify('Saison décochée.');
    } catch (err) {
      notify(formatReadableDvdError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const openSeasonOverrideEditor = (season: DvdSeason) => {
    const hasAny =
      season.location_id !== null ||
      season.shelf_level !== null ||
      season.presence_status !== null;
    setSeasonOverrideEnabled(
      hasAny || item?.ownership_type === 'streaming_only',
    );
    setSeasonLocId(season.location_id ?? '');
    setSeasonLevel(season.shelf_level ? String(season.shelf_level) : '');
    setSeasonStatus(season.presence_status ?? '');
    setSeasonLoanedTo(season.loaned_to ?? '');
    setSeasonLoanedAt(season.loaned_at ?? getTodayLocalDate());
    setEditingSeasonLocId(season.id);
  };

  const handleSaveSeasonOverride = async (seasonId: string) => {
    setBusy(true);
    try {
      if (!seasonOverrideEnabled) {
        await updateDvdSeasonPresence(seasonId, {
          location_id: null,
          shelf_level: null,
          presence_status: null,
          loaned_to: null,
          loaned_at: null,
        });
      } else {
        await updateDvdSeasonPresence(seasonId, {
          location_id: seasonLocId || null,
          shelf_level:
            seasonLocId && seasonLevel ? Number.parseInt(seasonLevel, 10) : null,
          presence_status: seasonStatus || null,
          loaned_to:
            seasonStatus === 'loaned' ? seasonLoanedTo.trim() || null : null,
          loaned_at: seasonStatus === 'loaned' ? seasonLoanedAt || null : null,
        });
      }
      await refreshSnapshot();
      setEditingSeasonLocId(null);
      notify('Statut saison mis à jour.');
    } catch (err) {
      notify(formatReadableDvdError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const renderWatchHistoryRow = (
    entry: { watch: DvdWatch; isRewatch: boolean },
    keyPrefix = '',
    subtitle?: string,
  ) => {
    const w = entry.watch;
    const member = memberMap.get(w.member_id);

    return (
      <div
        key={`${keyPrefix}${w.id}`}
        className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2.5"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: member?.color ?? '#f59e0b' }}
              />
              <strong className="text-[var(--text-primary)]">
                {member?.name ?? 'Membre'}
              </strong>
              <span className="text-[var(--text-muted)]">
                · {formatFrenchDateShort(w.watched_date)}
              </span>
              {entry.isRewatch && (
                <span className="rounded-full border border-sky-500/35 bg-sky-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-sky-700 dark:text-sky-300">
                  Re-visionnage
                </span>
              )}
              {w.rating !== null && (
                <DvdStarRating value={w.rating} readOnly size="sm" />
              )}
            </div>
            {w.comment && (
              <p className="mt-1.5 text-xs leading-relaxed text-zinc-700 dark:text-zinc-300">
                {w.comment}
              </p>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              disabled={isOffline}
              aria-label="Modifier ce visionnage"
              title={isOffline ? DVD_OFFLINE_WRITE_MESSAGE : 'Modifier'}
              onClick={() => setEditingWatchState({ watch: w, subtitle })}
              className={`rounded-lg p-1.5 text-[var(--text-secondary)] transition hover:bg-zinc-200 dark:hover:bg-zinc-100 dark:bg-zinc-900 hover:text-[var(--text-primary)] ${DVD_OFFLINE_DISABLED_CLASS}`}
            >
              <Pencil className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={isOffline}
              aria-label="Supprimer ce visionnage"
              title={isOffline ? DVD_OFFLINE_WRITE_MESSAGE : 'Supprimer'}
              onClick={() => setPendingDeleteWatch(w)}
              className={`rounded-lg p-1.5 text-[var(--text-muted)] transition hover:bg-red-500/10 hover:text-red-600 dark:text-red-400 ${DVD_OFFLINE_DISABLED_CLASS}`}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
    );
  };

  if (loading && !snapshot) {
    return <DvdDetailPageSkeleton />;
  }

  if (initError) {
    return (
      <div className="min-h-screen bg-[var(--bg-app)] text-[var(--text-primary)]">
        <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[#f4f4f5]/85 dark:bg-[#09090b]/85 backdrop-blur-md safe-pt">
          <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-3.5 py-2.5 md:px-6">
            <button
              type="button"
              onClick={handleBack}
              aria-label="Retour"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] text-zinc-700 dark:text-zinc-300 hover:border-[#f59e0b]/50 hover:text-[var(--text-primary)]"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <h1 className="min-w-0 flex-1 truncate text-center text-sm font-bold text-[var(--text-primary)]">
              DVDthèque
            </h1>
            <div className="w-9 shrink-0" />
          </div>
        </header>
        <div className="flex min-h-[70vh] items-center justify-center px-4 py-10">
          <div className="w-full max-w-md space-y-4 rounded-3xl border border-red-500/40 bg-[var(--bg-card)] p-5 shadow-2xl">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-red-500/15 text-red-600 dark:text-red-400">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-[var(--text-primary)]">
                  Connexion Supabase impossible
                </h2>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  Impossible de charger cette fiche.
                </p>
              </div>
            </div>
            <div className="break-words rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 font-mono text-[11px] leading-relaxed text-red-700 dark:text-red-300">
              {initError}
            </div>
            <div className="flex gap-2">
              <Link
                href="/dvd"
                className="flex flex-1 items-center justify-center rounded-2xl border border-[var(--border-subtle)] bg-zinc-100 dark:bg-zinc-900 py-2.5 text-xs font-semibold text-zinc-800 dark:text-zinc-200 hover:border-[var(--border-strong)]"
              >
                Retour
              </Link>
              <button
                type="button"
                onClick={() => void runInit()}
                className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-[#f59e0b] py-2.5 text-xs font-bold text-black transition active:scale-[0.99]"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Réessayer
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (isOffline && !snapshot) {
    return (
      <DvdOfflineNoCacheScreen
        isSyncing={isSyncing}
        onRetry={() => void runInit()}
        onBack={() => router.push('/dvd')}
      />
    );
  }

  if (!item) {
    return (
      <div className="min-h-screen bg-[var(--bg-app)] text-[var(--text-primary)]">
        <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[#f4f4f5]/85 dark:bg-[#09090b]/85 backdrop-blur-md safe-pt">
          <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-3.5 py-2.5 md:px-6">
            <button
              type="button"
              onClick={handleBack}
              aria-label="Retour"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] text-zinc-700 dark:text-zinc-300 hover:border-[#f59e0b]/50 hover:text-[var(--text-primary)]"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <h1 className="min-w-0 flex-1 truncate text-center text-sm font-bold text-[var(--text-primary)]">
              Titre introuvable
            </h1>
            <div className="w-9 shrink-0" />
          </div>
        </header>
        <div className="flex min-h-[70vh] items-center justify-center px-4 py-10">
          <div className="w-full max-w-md space-y-4 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-6 text-center shadow-2xl">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-[var(--border-subtle)] bg-zinc-100 dark:bg-zinc-900 text-amber-700 dark:text-[#f59e0b]">
              <Film className="h-6 w-6" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[var(--text-primary)]">
                Titre introuvable
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                Ce film ou cette série n&apos;existe plus dans la DVDthèque ou
                a été supprimé.
              </p>
            </div>
            <Link
              href="/dvd"
              className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-[#f59e0b] py-2.5 text-xs font-bold text-black transition hover:bg-amber-400"
            >
              <ArrowLeft className="h-4 w-4" />
              Retour à la collection
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const familyRating = getItemFamilyRating({ watches: sharedWatches });
  const todayDate = getTodayLocalDate();
  const movieWatches =
    item.media_type === 'movie'
      ? sharedWatches.filter(
          (w) => w.season_id === null && w.episode_number === null,
        )
      : [];
  const movieWatchHistory =
    item.media_type === 'movie' ? buildWatchHistoryEntries(movieWatches) : [];
  const todayMovieSession = getTodayWatchSession(
    movieWatches,
    activeMember?.id ?? '',
    todayDate,
  );

  return (
    <div className="min-h-screen bg-[var(--bg-app)] text-[var(--text-primary)]">
      <ToastBanner toast={toast} />

      {/* Header sticky top-0 */}
      <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[#f4f4f5]/85 dark:bg-[#09090b]/85 backdrop-blur-md safe-pt">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-3.5 py-2.5 md:px-6">
          <button
            type="button"
            onClick={handleBack}
            aria-label="Retour"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] text-zinc-700 dark:text-zinc-300 transition hover:border-[#f59e0b]/50 hover:text-[var(--text-primary)] active:scale-95"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>

          <h1 className="min-w-0 flex-1 truncate text-center text-sm font-bold text-[var(--text-primary)] md:text-base">
            {item.title_fr}
          </h1>

          <div className="flex shrink-0 items-center gap-1.5">
            {isOffline && (
              <DvdOfflineBadge
                compact
                lastSyncedAt={lastSyncedAt}
                isSyncing={isSyncing}
                onRetrySync={revalidate}
              />
            )}
            {!isOffline && isSyncing && snapshot && (
              <Loader2
                aria-label="Synchronisation en cours"
                className="h-3.5 w-3.5 shrink-0 animate-spin text-[var(--text-muted)]"
              />
            )}
            <button
              type="button"
              disabled={isOffline}
              title={isOffline ? DVD_OFFLINE_WRITE_MESSAGE : undefined}
              onClick={() => setIsEditOpen(true)}
              aria-label="Modifier"
              className={`flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] text-zinc-800 dark:text-zinc-200 transition hover:border-[#f59e0b]/50 hover:text-[var(--text-primary)] active:scale-95 md:w-auto md:gap-1.5 md:px-3 ${DVD_OFFLINE_DISABLED_CLASS}`}
            >
              <Edit3 className="h-4 w-4" />
              <span className="hidden text-xs font-semibold md:inline">
                Modifier
              </span>
            </button>
            <button
              type="button"
              disabled={isOffline}
              title={isOffline ? DVD_OFFLINE_WRITE_MESSAGE : undefined}
              onClick={() => setConfirmDelete(true)}
              aria-label="Supprimer"
              className={`flex h-9 w-9 items-center justify-center rounded-xl border border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-400 transition hover:bg-red-500/20 active:scale-95 md:w-auto md:gap-1.5 md:px-3 ${DVD_OFFLINE_DISABLED_CLASS}`}
            >
              <Trash2 className="h-4 w-4" />
              <span className="hidden text-xs font-semibold md:inline">
                Supprimer
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Contenu principal responsive (1 col mobile / 2 cols desktop >= md) */}
      <main className="mx-auto w-full max-w-5xl px-4 pt-5 pb-[calc(env(safe-area-inset-bottom)+1rem)] md:px-6 md:pt-6">
        {isOffline && <DvdOfflineNoticeBanner className="mb-4" />}
        <div className="grid grid-cols-1 gap-5 md:grid-cols-[280px_1fr] md:items-start md:gap-8">
          {/* Colonne gauche : affiche + bouton tirage (sticky sur desktop) */}
          <div className="flex flex-col items-center space-y-3 md:sticky md:top-20 md:self-start md:items-stretch">
            <div className="w-48 overflow-hidden rounded-2xl border border-[var(--border-subtle)] shadow-xl shadow-black/40 sm:w-56 md:w-full">
              <DvdPoster
                posterUrl={item.poster_url}
                title={item.title_fr}
                mediaType={item.media_type}
                year={item.year}
              />
            </div>

            {activeMember && (
              <button
                type="button"
                disabled={busy || isOffline}
                title={isOffline ? DVD_OFFLINE_WRITE_MESSAGE : undefined}
                onClick={() => void handleToggleRandomPool()}
                className={`flex w-full max-w-xs items-center justify-center gap-2 rounded-2xl border py-2.5 text-xs font-bold transition active:scale-[0.98] md:max-w-none ${DVD_OFFLINE_DISABLED_CLASS} ${
                  inActivePool
                    ? 'border-[#f59e0b] bg-[#f59e0b]/20 text-amber-800 dark:text-amber-200 hover:bg-[#f59e0b]/30'
                    : 'border-[#f59e0b]/60 bg-[#f59e0b] text-black hover:bg-amber-400'
                }`}
              >
                <Dices className="h-4 w-4" />
                {inActivePool ? 'Dans le tirage' : '+ Ajouter au tirage'}
              </button>
            )}

            {/* Bouton discret Listes + sélecteur compact à 2 blocs strictement séparés */}
            {(() => {
              const tempCount = tempLists.filter((l) =>
                l.items.some((li) => li.item_id === item.id),
              ).length;
              const permCount = permLists.filter((l) =>
                l.items.some((li) => li.item_id === item.id),
              ).length;
              const totalLists = tempCount + permCount;

              return (
                <div className="w-full max-w-xs space-y-2 md:max-w-none">
                  <button
                    type="button"
                    disabled={isOffline}
                    title={isOffline ? DVD_OFFLINE_WRITE_MESSAGE : undefined}
                    aria-expanded={listsSelectorOpen}
                    onClick={() => setListsSelectorOpen((v) => !v)}
                    className={`flex w-full items-center justify-center gap-2 rounded-2xl border py-2.5 text-xs font-semibold transition active:scale-[0.98] ${DVD_OFFLINE_DISABLED_CLASS} ${
                      listsSelectorOpen
                        ? 'border-zinc-500 bg-zinc-100 dark:bg-zinc-900 text-[var(--text-primary)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-card)] text-zinc-700 dark:text-zinc-300 hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <ListPlus className="h-4 w-4" />
                    <span>
                      Listes{totalLists > 0 ? ` (${totalLists})` : ''}
                    </span>
                  </button>

                  {listsSelectorOpen && (
                    <div className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3">
                      {/* Bloc 1 : Listes temporaires */}
                      <div className="space-y-1.5">
                        <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                          <Clock className="h-3 w-3" />
                          Listes temporaires
                        </p>
                        {tempLists.length === 0 ? (
                          <p className="text-[11px] italic text-[var(--text-muted)]">
                            Aucune liste temporaire.
                          </p>
                        ) : (
                          <div className="space-y-1">
                            {tempLists.map((list) => {
                              const checked = list.items.some(
                                (li) => li.item_id === item.id,
                              );
                              return (
                                <label
                                  key={list.id}
                                  className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2 text-xs text-zinc-800 dark:text-zinc-200 hover:border-[#f59e0b]/40"
                                >
                                  <span className="truncate">{list.name}</span>
                                  <input
                                    type="checkbox"
                                    disabled={busy || isOffline}
                                    checked={checked}
                                    onChange={() =>
                                      void handleToggleTempListMembership(
                                        list.id,
                                        checked,
                                      )
                                    }
                                    className="h-4 w-4 shrink-0 accent-[#f59e0b]"
                                  />
                                </label>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      <div className="h-px bg-zinc-200 dark:bg-[#27272a]" />

                      {/* Bloc 2 : Listes permanentes */}
                      <div className="space-y-1.5">
                        <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-zinc-700 dark:text-zinc-300">
                          <Bookmark className="h-3 w-3" />
                          Listes permanentes
                        </p>
                        {permLists.length === 0 ? (
                          <p className="text-[11px] italic text-[var(--text-muted)]">
                            Aucune liste permanente.
                          </p>
                        ) : (
                          <div className="space-y-1">
                            {permLists.map((list) => {
                              const checked = list.items.some(
                                (li) => li.item_id === item.id,
                              );
                              return (
                                <label
                                  key={list.id}
                                  className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2 text-xs text-zinc-800 dark:text-zinc-200 hover:border-zinc-500"
                                >
                                  <span className="truncate">{list.name}</span>
                                  <input
                                    type="checkbox"
                                    disabled={busy || isOffline}
                                    checked={checked}
                                    onChange={() =>
                                      void handleTogglePermListMembership(
                                        list.id,
                                        checked,
                                      )
                                    }
                                    className="h-4 w-4 shrink-0 accent-zinc-200"
                                  />
                                </label>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}

            {poolMembers.length > 0 && (
              <div className="w-full max-w-xs rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3 md:max-w-none">
                <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Proposé pour le tirage
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {poolMembers.map((m) => (
                    <span
                      key={m.id}
                      className="inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 text-[10px] font-medium text-zinc-800 dark:text-zinc-200"
                    >
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: m.color }}
                      />
                      {m.name}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Colonne droite : métadonnées, localisation, visionnages */}
          <div className="min-w-0 space-y-4">
            {/* Badges type + titre + métadonnées clés */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-lg bg-[#f59e0b]/15 px-2.5 py-0.5 text-[10px] font-bold uppercase text-amber-700 dark:text-[#f59e0b]">
                  {item.media_type === 'series' ? 'Série' : 'Film'}
                </span>
                {item.ownership_type === 'streaming_only' && (
                  <span className="inline-flex items-center gap-1 rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-2.5 py-0.5 text-[10px] font-bold text-cyan-700 dark:text-cyan-300">
                    <Tv className="h-3 w-3 shrink-0" />
                    Streaming
                    {item.source_note ? ` · ${item.source_note}` : ''}
                  </span>
                )}
              </div>

              <div>
                <h2 className="text-xl font-bold leading-snug text-[var(--text-primary)] md:text-2xl">
                  {item.title_fr}
                </h2>
                {item.title_original && item.title_original !== item.title_fr && (
                  <p className="mt-0.5 text-sm italic text-[var(--text-secondary)]">
                    {item.title_original}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-700 dark:text-zinc-300">
                {item.year && (
                  <span className="rounded-lg bg-zinc-100 dark:bg-zinc-900 px-2.5 py-1">
                    {item.year}
                  </span>
                )}
                {formatDuration(item.duration_min) && (
                  <span className="rounded-lg bg-zinc-100 dark:bg-zinc-900 px-2.5 py-1">
                    {formatDuration(item.duration_min)}
                    {item.media_type === 'series' ? ' / ép.' : ''}
                  </span>
                )}
                <span className="rounded-lg border border-[var(--border-subtle)] bg-zinc-100 dark:bg-zinc-900 px-2.5 py-1 font-semibold text-amber-700 dark:text-amber-300">
                  {item.format}
                </span>
                {familyRating && (
                  <span className="inline-flex items-center gap-1 rounded-lg border border-[#f59e0b]/40 bg-[#f59e0b]/15 px-2.5 py-1 font-bold text-amber-800 dark:text-amber-200">
                    <Star className="h-3.5 w-3.5 fill-[#f59e0b] text-amber-700 dark:text-[#f59e0b]" />
                    {formatFamilyRating(familyRating.average)}
                    <span className="font-normal text-amber-700 dark:text-amber-300/80">
                      ({familyRating.count})
                    </span>
                  </span>
                )}
              </div>

              {item.languages.length > 0 && (
                <p className="text-xs text-[var(--text-secondary)]">
                  Langues :{' '}
                  <span className="text-zinc-800 dark:text-zinc-200">
                    {item.languages.join(', ')}
                  </span>
                </p>
              )}

              {item.director && (
                <p className="text-xs text-[var(--text-secondary)]">
                  {item.media_type === 'series' ? 'Créateur' : 'Réalisateur'} :{' '}
                  <Link
                    href={`/dvd?search=${encodeURIComponent(item.director)}`}
                    className="font-semibold text-amber-700 dark:text-amber-300 underline decoration-amber-300/40 underline-offset-2 hover:text-amber-800 dark:text-amber-200"
                  >
                    {item.director}
                  </Link>
                </p>
              )}

              {(() => {
                const owners = item.owner_member_ids
                  .map((id) => memberMap.get(id))
                  .filter((m): m is DvdMember => Boolean(m));
                return (
                  <div className="flex flex-wrap items-center gap-1.5 text-xs text-[var(--text-secondary)]">
                    <span>
                      Propriétaire{owners.length > 1 ? 's' : ''} :
                    </span>
                    {owners.length > 0 ? (
                      owners.map((owner) => (
                        <span
                          key={owner.id}
                          className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-zinc-100 px-2.5 py-0.5 text-[11px] font-semibold text-[var(--text-primary)] dark:bg-zinc-900"
                        >
                          <span
                            className="h-2 w-2 shrink-0 rounded-full"
                            style={{ backgroundColor: owner.color }}
                          />
                          {owner.name}
                        </span>
                      ))
                    ) : (
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-zinc-100 px-2.5 py-0.5 text-[11px] font-semibold text-[var(--text-primary)] dark:bg-zinc-900">
                        <span className="h-2 w-2 shrink-0 rounded-full bg-zinc-400 dark:bg-zinc-500" />
                        Famille / Commun
                      </span>
                    )}
                  </div>
                );
              })()}
            </div>

            {/* Genres cliquables */}
            {item.genres.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {item.genres.map((genre) => (
                  <Link
                    key={genre}
                    href={`/dvd?genre=${encodeURIComponent(genre)}`}
                    className="rounded-full border border-[#f59e0b]/35 bg-[#f59e0b]/10 px-2.5 py-1 text-[11px] font-medium text-amber-800 dark:text-amber-200 hover:bg-[#f59e0b]/20"
                  >
                    {genre}
                  </Link>
                ))}
              </div>
            )}

            {/* Synopsis */}
            {item.synopsis && (
              <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3.5">
                <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Synopsis
                </p>
                <p className="text-xs leading-relaxed text-zinc-700 dark:text-zinc-300 md:text-sm">
                  {item.synopsis}
                </p>
              </div>
            )}

            {/* Acteurs cliquables */}
            {item.cast_members.length > 0 && (
              <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3.5">
                <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Casting (cliquer pour filtrer)
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {item.cast_members.map((actor) => (
                    <Link
                      key={actor}
                      href={`/dvd?search=${encodeURIComponent(actor)}`}
                      className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-medium text-zinc-800 dark:text-zinc-200 hover:border-[#f59e0b]/50 hover:text-amber-800 dark:text-amber-200"
                    >
                      {actor}
                    </Link>
                  ))}
                </div>
              </div>
            )}

            {/* Note perso */}
            {item.note && (
              <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3.5">
                <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Note
                </p>
                <p className="text-xs text-zinc-700 dark:text-zinc-300">{item.note}</p>
              </div>
            )}

            {/* Localisation (carte harmonisée avec Synopsis / Casting + édition inline) */}
            {(() => {
              const isStreamingView = editingLocation
                ? locDraftOwnership === 'streaming_only'
                : item.ownership_type === 'streaming_only';
              const currentLoc = item.location_id
                ? (locationMap.get(item.location_id) ?? null)
                : null;
              const currentRoom =
                currentLoc?.room_id ? (roomMap.get(currentLoc.room_id) ?? null) : null;

              return (
                <section
                  className={`rounded-2xl border p-4 ${
                    isStreamingView
                      ? 'border-cyan-500/30 bg-cyan-500/5'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-card)]'
                  }`}
                >
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      Localisation
                    </p>
                    {!editingLocation && (
                      <button
                        type="button"
                        disabled={isOffline}
                        title={isOffline ? DVD_OFFLINE_WRITE_MESSAGE : undefined}
                        onClick={openLocationEditor}
                        className={`inline-flex items-center gap-1 rounded-lg px-1.5 py-0.5 text-[11px] font-semibold text-amber-700 transition hover:bg-amber-500/10 dark:text-amber-400 ${DVD_OFFLINE_DISABLED_CLASS}`}
                      >
                        <Pencil className="h-3 w-3" />
                        Modifier
                      </button>
                    )}
                  </div>

                  {!editingLocation ? (
                    item.ownership_type === 'streaming_only' ? (
                      <div className="flex items-center gap-3">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-cyan-500/15 text-cyan-600 dark:text-cyan-400">
                          <Tv className="h-4 w-4" />
                        </span>
                        <div className="flex min-w-0 flex-wrap items-center gap-2">
                          <span className="text-sm font-medium text-[var(--text-primary)]">
                            Streaming
                          </span>
                          {item.source_note && (
                            <span className="rounded-full border border-cyan-500/30 bg-cyan-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-cyan-700 dark:text-cyan-300">
                              {item.source_note}
                            </span>
                          )}
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center gap-3">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400">
                          <MapPin className="h-4 w-4" />
                        </span>
                        {currentLoc ? (
                          <div className="flex min-w-0 flex-col gap-1">
                            {currentRoom && (
                              <span className="text-base font-semibold leading-tight text-[var(--text-primary)]">
                                {currentRoom.name}
                              </span>
                            )}
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={
                                  currentRoom
                                    ? 'inline-flex items-center gap-1.5 text-sm text-zinc-600 dark:text-zinc-400'
                                    : 'inline-flex items-center gap-1.5 text-base font-semibold leading-tight text-[var(--text-primary)]'
                                }
                              >
                                <Layers className="h-3.5 w-3.5 shrink-0" />
                                {currentLoc.name}
                              </span>
                              {item.shelf_level && (
                                <span className="rounded-full border border-amber-500/20 bg-amber-500/10 px-2 py-0.5 text-xs font-medium text-amber-700 dark:text-amber-300">
                                  Étage {item.shelf_level}
                                </span>
                              )}
                            </div>
                          </div>
                        ) : (
                          <span className="text-sm text-[var(--text-muted)]">
                            Emplacement non défini
                          </span>
                        )}
                      </div>
                    )
                  ) : (
                    <div className="space-y-3.5">
                      <div
                        role="group"
                        aria-label="Mode de possession"
                        className="grid grid-cols-2 gap-1.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1"
                      >
                        <button
                          type="button"
                          aria-pressed={locDraftOwnership === 'physical'}
                          onClick={() => setLocDraftOwnership('physical')}
                          className={`rounded-xl py-2 text-xs font-bold transition ${
                            locDraftOwnership === 'physical'
                              ? 'bg-[#f59e0b]/25 text-amber-800 dark:text-amber-200'
                              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          Physique
                        </button>
                        <button
                          type="button"
                          aria-pressed={locDraftOwnership === 'streaming_only'}
                          onClick={() => setLocDraftOwnership('streaming_only')}
                          className={`rounded-xl py-2 text-xs font-bold transition ${
                            locDraftOwnership === 'streaming_only'
                              ? 'bg-cyan-500/20 text-cyan-800 dark:text-cyan-200'
                              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          Streaming
                        </button>
                      </div>

                      {locDraftOwnership === 'physical' ? (
                        <DvdVisualLocationPicker
                          rooms={rooms}
                          locations={locations}
                          locationId={locDraftLocationId}
                          shelfLevel={locDraftShelfLevel}
                          onChange={(next) => {
                            setLocDraftLocationId(next.location_id);
                            setLocDraftShelfLevel(next.shelf_level);
                          }}
                        />
                      ) : (
                        <div className="space-y-2.5">
                          <div>
                            <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                              Plateforme / Source
                            </label>
                            <input
                              type="text"
                              value={locDraftSourceNote}
                              onChange={(e) =>
                                setLocDraftSourceNote(e.target.value)
                              }
                              placeholder="Ex. Netflix, Disney+, Prime Video…"
                              className="w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-[16px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-cyan-500 focus:outline-none"
                            />
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {STREAMING_QUICK_SOURCES.map((src) => {
                              const active =
                                locDraftSourceNote.trim().toLowerCase() ===
                                src.toLowerCase();
                              return (
                                <button
                                  key={src}
                                  type="button"
                                  aria-pressed={active}
                                  onClick={() => setLocDraftSourceNote(src)}
                                  className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                                    active
                                      ? 'border-cyan-500/60 bg-cyan-500/20 text-cyan-800 dark:text-cyan-200'
                                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-zinc-700 hover:border-cyan-400/50 dark:text-zinc-300'
                                  }`}
                                >
                                  {src}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      <div className="flex gap-2 border-t border-[var(--border-subtle)] pt-3">
                        <button
                          type="button"
                          onClick={cancelLocationEditor}
                          className="flex-1 rounded-2xl border border-[var(--border-subtle)] bg-zinc-100 py-2.5 text-xs font-semibold text-zinc-800 hover:border-[var(--border-strong)] dark:bg-zinc-900 dark:text-zinc-200"
                        >
                          Annuler
                        </button>
                        <button
                          type="button"
                          disabled={busy || !isLocationDraftDirty || isOffline}
                          title={isOffline ? DVD_OFFLINE_WRITE_MESSAGE : undefined}
                          onClick={handleRequestSaveLocation}
                          className="flex flex-1 items-center justify-center gap-1.5 rounded-2xl bg-[#f59e0b] py-2.5 text-xs font-bold text-black transition disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <Check className="h-3.5 w-3.5" />
                          Enregistrer
                        </button>
                      </div>
                    </div>
                  )}
                </section>
              );
            })()}

            {/* Autre(s) exemplaire(s) dans la collection (même tmdb_id) */}
            {otherCopies.length > 0 && (
              <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4">
                <p className="mb-2.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Autre(s) exemplaire(s) dans la collection ({otherCopies.length})
                </p>
                <div className="space-y-2">
                  {otherCopies.map((other) => {
                    const isOtherStreaming =
                      other.ownership_type === 'streaming_only';
                    const otherOwners = other.owner_member_ids
                      .map((id) => memberMap.get(id))
                      .filter((m): m is DvdMember => Boolean(m));
                    const otherLocLabel = isOtherStreaming
                      ? null
                      : formatLocationLabel(
                          other.location_id,
                          other.shelf_level,
                          locationMap,
                          roomMap,
                        );

                    return (
                      <Link
                        key={other.id}
                        href={`/dvd/${encodeURIComponent(other.id)}`}
                        className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 transition hover:bg-zinc-50 dark:hover:bg-zinc-900/60 ${
                          isOtherStreaming
                            ? 'border-cyan-500/35 bg-cyan-500/5'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]'
                        }`}
                      >
                        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5 text-xs">
                          {isOtherStreaming ? (
                            <span className="inline-flex items-center gap-1 rounded-md border border-cyan-500/40 bg-cyan-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-cyan-800 dark:text-cyan-300">
                              <Tv className="h-2.5 w-2.5 shrink-0" />
                              Streaming
                              {other.source_note ? ` · ${other.source_note}` : ''}
                            </span>
                          ) : (
                            <span className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-card)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--text-primary)]">
                              {other.format}
                            </span>
                          )}

                          <span className="inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2 py-0.5 text-[10px] font-medium text-zinc-800 dark:text-zinc-200">
                            {otherOwners.length > 0 ? (
                              <>
                                {otherOwners.map((owner) => (
                                  <span
                                    key={owner.id}
                                    className="h-2 w-2 shrink-0 rounded-full"
                                    style={{ backgroundColor: owner.color }}
                                  />
                                ))}
                                <span>
                                  {otherOwners.map((o) => o.name).join(', ')}
                                </span>
                              </>
                            ) : (
                              <>
                                <span className="h-2 w-2 shrink-0 rounded-full bg-zinc-400 dark:bg-zinc-500" />
                                <span>Famille / Commun</span>
                              </>
                            )}
                          </span>

                          {otherLocLabel && (
                            <span className="inline-flex min-w-0 items-center gap-1 text-[11px] text-[var(--text-secondary)]">
                              <MapPin className="h-3 w-3 shrink-0 text-amber-600 dark:text-amber-400" />
                              <span className="truncate">{otherLocLabel}</span>
                            </span>
                          )}
                        </div>

                        <ChevronRight className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
                      </Link>
                    );
                  })}
                </div>
              </section>
            )}

            {/* COFFRET (autres films liés au même coffret) */}
            {item.boxset_id && otherBoxsetMovies.length > 0 && (
              <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <p className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    <Layers className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                    Coffret
                  </p>
                  <span className="text-xs font-semibold text-[var(--text-primary)]">
                    {currentBoxset?.name?.trim()
                      ? currentBoxset.name.trim()
                      : `Coffret · ${boxsetMovies.length} films`}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4">
                  {otherBoxsetMovies.map((other) => (
                    <Link
                      key={other.id}
                      href={`/dvd/${encodeURIComponent(other.id)}`}
                      className="group flex flex-col overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] transition hover:border-[#f59e0b]/60"
                    >
                      <div className="overflow-hidden">
                        <DvdPoster
                          posterUrl={other.poster_url}
                          title={other.title_fr}
                          mediaType="movie"
                          year={other.year}
                          compact
                        />
                      </div>
                      <div className="p-2">
                        <p className="line-clamp-2 text-[11px] font-semibold leading-tight text-[var(--text-primary)] group-hover:text-amber-800 dark:group-hover:text-amber-200">
                          {other.title_fr}
                        </p>
                        {other.year && (
                          <p className="mt-0.5 text-[10px] text-[var(--text-muted)]">
                            {other.year}
                          </p>
                        )}
                      </div>
                    </Link>
                  ))}
                </div>
              </section>
            )}

            {/* Visionnage : FILM */}
            {item.media_type === 'movie' && (
              <div className="space-y-3">
                {/* Barre d'action principale : Vu / Vu ✓ + icône neutre ancien visionnage */}
                {activeMember && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={busy || isOffline}
                      title={isOffline ? DVD_OFFLINE_WRITE_MESSAGE : undefined}
                      aria-expanded={
                        !todayMovieSession.activeMemberHasTodayWatch &&
                        movieLoggerMode === 'today'
                      }
                      onClick={() => {
                        if (todayMovieSession.activeMemberHasTodayWatch) {
                          if (todayMovieSession.needsDeleteConfirmation) {
                            setConfirmDeleteTodaySession(true);
                          } else {
                            void handleDeleteTodayMovieSession(
                              todayMovieSession.sessionWatches.map((w) => w.id),
                            );
                          }
                        } else {
                          setMovieLoggerMode((prev) =>
                            prev === 'today' ? null : 'today',
                          );
                        }
                      }}
                      className={`inline-flex flex-1 items-center justify-center gap-2 rounded-2xl border py-3 text-sm font-bold transition active:scale-[0.98] ${DVD_OFFLINE_DISABLED_CLASS} ${
                        todayMovieSession.activeMemberHasTodayWatch
                          ? 'border-[#f59e0b] bg-[#f59e0b]/20 text-amber-800 dark:text-amber-200 hover:bg-[#f59e0b]/30'
                          : 'border-[#f59e0b] bg-[#f59e0b] text-black hover:bg-amber-400'
                      }`}
                    >
                      {todayMovieSession.activeMemberHasTodayWatch ? (
                        <>
                          <Check className="h-4 w-4" strokeWidth={2.5} />
                          Vu ✓
                        </>
                      ) : (
                        <>
                          <Eye className="h-4 w-4" />
                          Vu
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      disabled={isOffline}
                      aria-label="Ajouter un ancien visionnage"
                      title={
                        isOffline
                          ? DVD_OFFLINE_WRITE_MESSAGE
                          : 'Ajouter un ancien visionnage'
                      }
                      aria-expanded={movieLoggerMode === 'past'}
                      onClick={() =>
                        setMovieLoggerMode((prev) =>
                          prev === 'past' ? null : 'past',
                        )
                      }
                      className={`flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-2xl border transition active:scale-95 ${DVD_OFFLINE_DISABLED_CLASS} ${
                        movieLoggerMode === 'past'
                          ? 'border-[var(--border-strong)] bg-zinc-100 dark:bg-zinc-900 text-[var(--text-primary)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <CalendarPlus className="h-4 w-4" />
                    </button>
                  </div>
                )}

                {/* Enregistreur inline extensible */}
                {movieLoggerMode && (
                  <DvdInlineWatchLogger
                    mode={movieLoggerMode}
                    itemId={item.id}
                    members={members}
                    activeMember={activeMember}
                    isInRandomPool={poolMemberIds.length > 0}
                    onCancel={() => setMovieLoggerMode(null)}
                    onSubmit={handleLogWatches}
                  />
                )}

                {/* Historique des visionnages */}
                <div className="space-y-2.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3.5">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--text-primary)]">
                    <Eye className="h-4 w-4 text-amber-700 dark:text-[#f59e0b]" />
                    <span>Visionnages ({movieWatchHistory.length})</span>
                  </div>

                  {movieWatchHistory.length === 0 ? (
                    <p className="text-center text-xs italic text-[var(--text-muted)]">
                      Personne n&apos;a encore marqué ce film comme vu.
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {movieWatchHistory.map((entry) =>
                        renderWatchHistoryRow(entry, 'movie-'),
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Visionnage : SÉRIE */}
            {item.media_type === 'series' && (
              <div className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--text-primary)]">
                    <Eye className="h-4 w-4 text-amber-700 dark:text-[#f59e0b]" />
                    <span>
                      Saisons {activeMember ? `· ${activeMember.name}` : ''}
                    </span>
                  </div>
                </div>

                {item.seasons.length === 0 ? (
                  <p className="text-center text-xs italic text-[var(--text-muted)]">
                    Aucune saison renseignée. Modifiez la fiche pour en ajouter.
                  </p>
                ) : (
                  <>
                    <div className="flex items-center gap-2">
                      <label className="shrink-0 text-[11px] text-[var(--text-secondary)]">
                        Date optionnelle :
                      </label>
                      <input
                        type="date"
                        value={episodeDate}
                        onChange={(e) => setEpisodeDate(e.target.value)}
                        className="min-w-0 flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[16px] text-[var(--text-primary)]"
                      />
                    </div>

                    <div className="space-y-2">
                      {item.seasons.map((season) => {
                        const progress = getSeasonMemberProgress(
                          season,
                          sharedWatches,
                          activeMember?.id ?? '',
                          seasonNumberById,
                        );
                        const pct =
                          progress.total > 0
                            ? Math.round((progress.watched / progress.total) * 100)
                            : 0;
                        const expanded = expandedSeasonId === season.id;
                        const effLoc = getEffectiveSeasonLocation(item, season);
                        const effPres = getEffectiveSeasonPresence(item, season);
                        const effOwnership = getEffectiveSeasonOwnership(
                          item,
                          season,
                        );
                        const isSeasonStreaming =
                          effOwnership === 'streaming_only';
                        const mainOwners = item.owner_member_ids
                          .map((id) => memberMap.get(id))
                          .filter((m): m is DvdMember => Boolean(m));
                        const mainOwnerLabel =
                          mainOwners.length > 0
                            ? mainOwners.map((m) => m.name).join(', ')
                            : 'Famille / Commun';
                        const seasonOwners = season.owner_member_ids
                          .map((id) => memberMap.get(id))
                          .filter((m): m is DvdMember => Boolean(m));
                        const showSeasonOwnerBadge =
                          season.owner_member_ids.length > 0 &&
                          !areOwnerListsEqual(
                            season.owner_member_ids,
                            item.owner_member_ids,
                          ) &&
                          seasonOwners.length > 0;

                        const watchedEpSet = new Set<number>();
                        if (activeMember) {
                          for (const w of sharedWatches) {
                            const matchesSeason =
                              w.season_id === season.id ||
                              (w.season_id !== null &&
                                seasonNumberById.get(w.season_id) ===
                                  season.season_number);
                            if (
                              w.member_id === activeMember.id &&
                              matchesSeason &&
                              w.episode_number !== null
                            ) {
                              watchedEpSet.add(w.episode_number);
                            }
                          }
                        }

                        return (
                          <div
                            key={season.id}
                            className="overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
                          >
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedSeasonId(expanded ? null : season.id)
                              }
                              className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left"
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="text-xs font-bold text-[var(--text-primary)]">
                                    Saison {season.season_number}
                                  </span>
                                  {season.year && (
                                    <span className="text-[10px] text-[var(--text-muted)]">
                                      ({season.year})
                                    </span>
                                  )}
                                  {showSeasonOwnerBadge && (
                                    <span className="inline-flex items-center gap-1 rounded-full border border-[#f59e0b]/40 bg-[#f59e0b]/12 px-1.5 py-0.5 text-[9px] font-semibold text-amber-800 dark:text-amber-200">
                                      <span className="inline-flex items-center gap-0.5">
                                        {seasonOwners.map((o) => (
                                          <span
                                            key={o.id}
                                            className="h-1.5 w-1.5 rounded-full"
                                            style={{ backgroundColor: o.color }}
                                          />
                                        ))}
                                      </span>
                                      {seasonOwners
                                        .map((o) => o.name)
                                        .join(', ')}
                                    </span>
                                  )}
                                  {isSeasonStreaming ? (
                                    <span className="inline-flex items-center gap-1 rounded-md border border-cyan-500/40 bg-cyan-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-cyan-800 dark:text-cyan-300">
                                      <Tv className="h-2.5 w-2.5 shrink-0" />
                                      Streaming
                                    </span>
                                  ) : (
                                    <>
                                      <span className="inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-card)] px-1.5 py-0.5 text-[9px] font-medium text-[var(--text-secondary)]">
                                        <MapPin className="h-2.5 w-2.5 shrink-0 text-amber-600 dark:text-amber-400" />
                                        {formatLocationLabel(
                                          effLoc.location_id,
                                          effLoc.shelf_level,
                                          locationMap,
                                          roomMap,
                                        )}
                                      </span>
                                      {effPres.presence_status !== 'on_shelf' && (
                                        <span
                                          className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold ${
                                            effPres.presence_status === 'missing'
                                              ? 'bg-red-500/20 text-red-700 dark:text-red-300'
                                              : 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                                          }`}
                                        >
                                          {effPres.presence_status === 'missing'
                                            ? 'Manquante'
                                            : `Prêtée${
                                                effPres.loaned_to
                                                  ? ` · ${effPres.loaned_to}`
                                                  : ''
                                              }`}
                                        </span>
                                      )}
                                    </>
                                  )}
                                </div>
                                <div className="mt-1.5 flex items-center gap-2">
                                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
                                    <div
                                      className="h-full rounded-full bg-[#f59e0b] transition-all"
                                      style={{ width: `${pct}%` }}
                                    />
                                  </div>
                                  <span className="shrink-0 text-[10px] font-semibold text-[var(--text-secondary)]">
                                    {progress.watched} / {progress.total} ép.
                                  </span>
                                </div>
                              </div>
                              {expanded ? (
                                <ChevronUp className="h-4 w-4 shrink-0 text-[var(--text-secondary)]" />
                              ) : (
                                <ChevronDown className="h-4 w-4 shrink-0 text-[var(--text-secondary)]" />
                              )}
                            </button>

                            {expanded && (
                              <div className="space-y-3 border-t border-[var(--border-subtle)] p-3">
                                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-2">
                                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                                    Possession S{season.season_number}
                                  </span>
                                  <div
                                    role="group"
                                    aria-label={`Possession de la saison ${season.season_number}`}
                                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5"
                                  >
                                    <button
                                      type="button"
                                      disabled={busy || isOffline}
                                      title={
                                        isOffline
                                          ? DVD_OFFLINE_WRITE_MESSAGE
                                          : undefined
                                      }
                                      aria-pressed={!isSeasonStreaming}
                                      onClick={() => {
                                        if (!isSeasonStreaming || isOffline) return;
                                        void (async () => {
                                          setBusy(true);
                                          try {
                                            await updateDvdSeasonOwnership(
                                              season.id,
                                              { ownership_type: 'physical' },
                                            );
                                            await refreshSnapshot();
                                            notify(
                                              `Saison ${season.season_number} passée en physique.`,
                                            );
                                          } catch (err) {
                                            notify(
                                              formatReadableDvdError(err),
                                              'error',
                                            );
                                          } finally {
                                            setBusy(false);
                                          }
                                        })();
                                      }}
                                      className={`rounded-md px-2.5 py-1 text-[10px] font-semibold transition disabled:opacity-50 ${
                                        !isSeasonStreaming
                                          ? 'bg-[#f59e0b]/25 text-amber-800 dark:text-amber-200'
                                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                                      }`}
                                    >
                                      Physique
                                    </button>
                                    <button
                                      type="button"
                                      disabled={busy || isOffline}
                                      title={
                                        isOffline
                                          ? DVD_OFFLINE_WRITE_MESSAGE
                                          : undefined
                                      }
                                      aria-pressed={isSeasonStreaming}
                                      onClick={() => {
                                        if (isSeasonStreaming || isOffline) return;
                                        void (async () => {
                                          setBusy(true);
                                          try {
                                            await updateDvdSeasonOwnership(
                                              season.id,
                                              {
                                                ownership_type:
                                                  'streaming_only',
                                              },
                                            );
                                            if (
                                              editingSeasonLocId === season.id
                                            ) {
                                              setEditingSeasonLocId(null);
                                            }
                                            await refreshSnapshot();
                                            notify(
                                              `Saison ${season.season_number} passée en streaming.`,
                                            );
                                          } catch (err) {
                                            notify(
                                              formatReadableDvdError(err),
                                              'error',
                                            );
                                          } finally {
                                            setBusy(false);
                                          }
                                        })();
                                      }}
                                      className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[10px] font-semibold transition disabled:opacity-50 ${
                                        isSeasonStreaming
                                          ? 'bg-cyan-500/20 text-cyan-800 dark:text-cyan-200'
                                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                                      }`}
                                    >
                                      <Tv className="h-2.5 w-2.5 shrink-0" />
                                      Streaming
                                    </button>
                                  </div>
                                </div>

                                {members.length > 0 && (
                                  <div className="w-full min-w-0 space-y-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-2">
                                    <span className="block text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                                      Propriétaire(s) S{season.season_number}
                                    </span>
                                    <div
                                      role="group"
                                      aria-label={`Propriétaires de la saison ${season.season_number}`}
                                      className="flex w-full min-w-0 flex-wrap items-center gap-1.5"
                                    >
                                      <button
                                        type="button"
                                        disabled={busy || isOffline}
                                        title={
                                          isOffline
                                            ? DVD_OFFLINE_WRITE_MESSAGE
                                            : undefined
                                        }
                                        aria-pressed={
                                          season.owner_member_ids.length === 0
                                        }
                                        onClick={() => {
                                          if (
                                            season.owner_member_ids.length === 0 ||
                                            isOffline
                                          )
                                            return;
                                          void (async () => {
                                            setBusy(true);
                                            try {
                                              await updateDvdSeasonOwners(
                                                season.id,
                                                [],
                                              );
                                              await refreshSnapshot();
                                              notify(
                                                `Propriétaire(s) de la saison ${season.season_number} mis à jour.`,
                                              );
                                            } catch (err) {
                                              notify(
                                                formatReadableDvdError(err),
                                                'error',
                                              );
                                            } finally {
                                              setBusy(false);
                                            }
                                          })();
                                        }}
                                        className={`max-w-full truncate rounded-full border px-2 py-1 text-[10px] font-semibold transition ${
                                          season.owner_member_ids.length === 0
                                            ? 'border-[#f59e0b] bg-[#f59e0b]/20 text-amber-800 dark:text-amber-200'
                                            : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                                        }`}
                                      >
                                        Par défaut ({mainOwnerLabel})
                                      </button>
                                      {members.map((m) => {
                                        const active =
                                          season.owner_member_ids.includes(
                                            m.id,
                                          );
                                        return (
                                          <button
                                            key={m.id}
                                            type="button"
                                            disabled={busy || isOffline}
                                            title={
                                              isOffline
                                                ? DVD_OFFLINE_WRITE_MESSAGE
                                                : undefined
                                            }
                                            aria-pressed={active}
                                            onClick={() => {
                                              if (isOffline) return;
                                              const toggled =
                                                toggleOwnerMemberId(
                                                  season.owner_member_ids,
                                                  m.id,
                                                );
                                              const nextOwners =
                                                toggled.length === 0 ||
                                                areOwnerListsEqual(
                                                  toggled,
                                                  item.owner_member_ids,
                                                )
                                                  ? []
                                                  : toggled;
                                              void (async () => {
                                                setBusy(true);
                                                try {
                                                  await updateDvdSeasonOwners(
                                                    season.id,
                                                    nextOwners,
                                                  );
                                                  await refreshSnapshot();
                                                  notify(
                                                    `Propriétaire(s) de la saison ${season.season_number} mis à jour.`,
                                                  );
                                                } catch (err) {
                                                  notify(
                                                    formatReadableDvdError(err),
                                                    'error',
                                                  );
                                                } finally {
                                                  setBusy(false);
                                                }
                                              })();
                                            }}
                                            className={`inline-flex items-center gap-1 rounded-full border px-2 py-1 text-[10px] font-semibold transition ${
                                              active
                                                ? 'border-[#f59e0b] bg-[#f59e0b]/20 text-amber-800 dark:text-amber-200'
                                                : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-zinc-700 hover:border-[var(--border-strong)] dark:text-zinc-300'
                                            }`}
                                          >
                                            <span
                                              className="h-2 w-2 rounded-full"
                                              style={{
                                                backgroundColor: m.color,
                                              }}
                                            />
                                            {m.name}
                                          </button>
                                        );
                                      })}
                                    </div>
                                  </div>
                                )}

                                {activeMember && (
                                  <div className="flex flex-wrap items-center gap-2">
                                    <button
                                      type="button"
                                      disabled={
                                        busy ||
                                        isOffline ||
                                        progress.watched >= progress.total
                                      }
                                      title={
                                        isOffline
                                          ? DVD_OFFLINE_WRITE_MESSAGE
                                          : undefined
                                      }
                                      onClick={() =>
                                        void handleMarkSeasonWatched(
                                          season.id,
                                          season.episode_count,
                                        )
                                      }
                                      className={`flex-1 rounded-xl bg-[#f59e0b] py-1.5 text-[11px] font-bold text-black ${DVD_OFFLINE_DISABLED_CLASS}`}
                                    >
                                      Tout marquer vu
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isOffline}
                                      title={
                                        isOffline
                                          ? DVD_OFFLINE_WRITE_MESSAGE
                                          : undefined
                                      }
                                      aria-expanded={
                                        seasonLogger?.seasonId === season.id &&
                                        seasonLogger.mode === 'today'
                                      }
                                      onClick={() =>
                                        setSeasonLogger((prev) =>
                                          prev?.seasonId === season.id &&
                                          prev.mode === 'today'
                                            ? null
                                            : {
                                                seasonId: season.id,
                                                mode: 'today',
                                              },
                                        )
                                      }
                                      className={`inline-flex items-center gap-1 rounded-xl border border-[#f59e0b]/45 bg-[#f59e0b]/15 px-3 py-1.5 text-[11px] font-semibold text-amber-800 dark:text-amber-200 ${DVD_OFFLINE_DISABLED_CLASS}`}
                                    >
                                      <Star className="h-3 w-3" />
                                      Noter la saison
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isOffline}
                                      aria-label="Ajouter un ancien visionnage"
                                      title={
                                        isOffline
                                          ? DVD_OFFLINE_WRITE_MESSAGE
                                          : 'Ajouter un ancien visionnage'
                                      }
                                      aria-expanded={
                                        seasonLogger?.seasonId === season.id &&
                                        seasonLogger.mode === 'past'
                                      }
                                      onClick={() =>
                                        setSeasonLogger((prev) =>
                                          prev?.seasonId === season.id &&
                                          prev.mode === 'past'
                                            ? null
                                            : {
                                                seasonId: season.id,
                                                mode: 'past',
                                              },
                                        )
                                      }
                                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border transition ${DVD_OFFLINE_DISABLED_CLASS} ${
                                        seasonLogger?.seasonId === season.id &&
                                        seasonLogger.mode === 'past'
                                          ? 'border-[var(--border-strong)] bg-zinc-100 dark:bg-zinc-900 text-[var(--text-primary)]'
                                          : 'border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                                      }`}
                                    >
                                      <CalendarPlus className="h-3.5 w-3.5" />
                                    </button>
                                    {progress.watched > 0 && (
                                      <button
                                        type="button"
                                        disabled={busy || isOffline}
                                        title={
                                          isOffline
                                            ? DVD_OFFLINE_WRITE_MESSAGE
                                            : undefined
                                        }
                                        onClick={() =>
                                          void handleUnmarkSeasonWatched(
                                            season.id,
                                          )
                                        }
                                        className={`rounded-xl border border-[var(--border-subtle)] bg-zinc-100 dark:bg-zinc-900 px-3 py-1.5 text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 ${DVD_OFFLINE_DISABLED_CLASS}`}
                                      >
                                        Tout décocher
                                      </button>
                                    )}
                                  </div>
                                )}

                                {seasonLogger?.seasonId === season.id && (
                                  <DvdInlineWatchLogger
                                    mode={seasonLogger.mode}
                                    itemId={item.id}
                                    seasonId={season.id}
                                    episodeNumber={null}
                                    subtitle={`Saison ${season.season_number}`}
                                    members={members}
                                    activeMember={activeMember}
                                    isInRandomPool={poolMemberIds.length > 0}
                                    onCancel={() => setSeasonLogger(null)}
                                    onSubmit={handleLogWatches}
                                  />
                                )}

                                {(() => {
                                  const seasonReviews = buildWatchHistoryEntries(
                                    sharedWatches.filter((w) => {
                                      const matchesSeason =
                                        w.season_id === season.id ||
                                        (w.season_id !== null &&
                                          seasonNumberById.get(w.season_id) ===
                                            season.season_number);
                                      return (
                                        matchesSeason &&
                                        w.episode_number === null
                                      );
                                    }),
                                  );
                                  if (seasonReviews.length === 0) return null;
                                  return (
                                    <div className="space-y-1.5">
                                      {seasonReviews.map((entry) =>
                                        renderWatchHistoryRow(
                                          entry,
                                          `s-${season.id}-`,
                                          `Saison ${season.season_number}`,
                                        ),
                                      )}
                                    </div>
                                  );
                                })()}

                                <div className="grid grid-cols-5 gap-1.5">
                                  {Array.from(
                                    { length: season.episode_count },
                                    (_, i) => i + 1,
                                  ).map((epNum) => {
                                    const isWatched = watchedEpSet.has(epNum);
                                    const epWatches = sharedWatches.filter(
                                      (w) => {
                                        const matchesSeason =
                                          w.season_id === season.id ||
                                          (w.season_id !== null &&
                                            seasonNumberById.get(w.season_id) ===
                                              season.season_number);
                                        return (
                                          matchesSeason &&
                                          w.episode_number === epNum
                                        );
                                      },
                                    );
                                    const hasEpRating = epWatches.some(
                                      (w) => w.rating !== null,
                                    );
                                    const isSelected =
                                      selectedEpisode?.seasonId === season.id &&
                                      selectedEpisode?.episodeNumber === epNum;
                                    return (
                                      <button
                                        key={epNum}
                                        type="button"
                                        disabled={!activeMember || busy}
                                        onClick={() =>
                                          setSelectedEpisode(
                                            isSelected
                                              ? null
                                              : {
                                                  seasonId: season.id,
                                                  episodeNumber: epNum,
                                                },
                                          )
                                        }
                                        className={`relative rounded-xl border py-2 text-[11px] font-semibold transition ${
                                          isSelected
                                            ? 'border-[#f59e0b] bg-[#f59e0b]/20 text-[var(--text-primary)]'
                                            : isWatched
                                              ? 'border-[#10b981]/60 bg-[#10b981]/20 text-emerald-700 dark:text-[#6ee7b7]'
                                              : 'border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                                        }`}
                                      >
                                        Ép. {epNum}
                                        {hasEpRating && (
                                          <Star className="absolute right-1 top-1 h-2.5 w-2.5 fill-[#f59e0b] text-amber-700 dark:text-[#f59e0b]" />
                                        )}
                                      </button>
                                    );
                                  })}
                                </div>

                                {selectedEpisode?.seasonId === season.id &&
                                  activeMember &&
                                  (() => {
                                    const epNum = selectedEpisode.episodeNumber;
                                    const epEntries = buildWatchHistoryEntries(
                                      sharedWatches.filter((w) => {
                                        const matchesSeason =
                                          w.season_id === season.id ||
                                          (w.season_id !== null &&
                                            seasonNumberById.get(w.season_id) ===
                                              season.season_number);
                                        return (
                                          matchesSeason &&
                                          w.episode_number === epNum
                                        );
                                      }),
                                    );
                                    const isWatched = watchedEpSet.has(epNum);
                                    const activeLatestEpWatch =
                                      epEntries.find(
                                        (e) =>
                                          e.watch.member_id === activeMember.id,
                                      )?.watch ?? null;
                                    const epSubtitle = `S${season.season_number} · Ép. ${epNum}`;
                                    const isEpLoggerOpen =
                                      episodeLogger?.seasonId === season.id &&
                                      episodeLogger.episodeNumber === epNum;

                                    return (
                                      <div className="space-y-2.5 rounded-2xl border border-[#f59e0b]/35 bg-[var(--bg-card)] p-2.5">
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                          <span className="text-xs font-bold text-[var(--text-primary)]">
                                            Saison {season.season_number} · Ép.{' '}
                                            {epNum}
                                          </span>
                                          <div className="flex items-center gap-1.5">
                                            <button
                                              type="button"
                                              disabled={busy || isOffline}
                                              title={
                                                isOffline
                                                  ? DVD_OFFLINE_WRITE_MESSAGE
                                                  : undefined
                                              }
                                              onClick={() =>
                                                void handleToggleEpisodeWatch(
                                                  season.id,
                                                  epNum,
                                                )
                                              }
                                              className={`rounded-xl border px-2.5 py-1 text-[10px] font-bold ${DVD_OFFLINE_DISABLED_CLASS} ${
                                                isWatched
                                                  ? 'border-red-500/35 bg-red-500/10 text-red-700 dark:text-red-300'
                                                  : 'border-[#10b981]/50 bg-[#10b981]/15 text-emerald-700 dark:text-[#6ee7b7]'
                                              }`}
                                            >
                                              {isWatched
                                                ? 'Retirer vu'
                                                : 'Vu aujourd’hui'}
                                            </button>
                                            {activeLatestEpWatch ? (
                                              <button
                                                type="button"
                                                disabled={isOffline}
                                                title={
                                                  isOffline
                                                    ? DVD_OFFLINE_WRITE_MESSAGE
                                                    : undefined
                                                }
                                                onClick={() =>
                                                  setEditingWatchState({
                                                    watch: activeLatestEpWatch,
                                                    subtitle: epSubtitle,
                                                  })
                                                }
                                                className={`inline-flex items-center gap-1 rounded-xl bg-[#f59e0b] px-2.5 py-1 text-[10px] font-bold text-black ${DVD_OFFLINE_DISABLED_CLASS}`}
                                              >
                                                <Pencil className="h-3 w-3" />
                                                Modifier note
                                              </button>
                                            ) : (
                                              <button
                                                type="button"
                                                disabled={isOffline}
                                                title={
                                                  isOffline
                                                    ? DVD_OFFLINE_WRITE_MESSAGE
                                                    : undefined
                                                }
                                                onClick={() =>
                                                  setEpisodeLogger((prev) =>
                                                    prev?.seasonId ===
                                                      season.id &&
                                                    prev.episodeNumber ===
                                                      epNum &&
                                                    prev.mode === 'today'
                                                      ? null
                                                      : {
                                                          seasonId: season.id,
                                                          episodeNumber: epNum,
                                                          mode: 'today',
                                                        },
                                                  )
                                                }
                                                className={`inline-flex items-center gap-1 rounded-xl bg-[#f59e0b] px-2.5 py-1 text-[10px] font-bold text-black ${DVD_OFFLINE_DISABLED_CLASS}`}
                                              >
                                                <Star className="h-3 w-3" />
                                                Noter
                                              </button>
                                            )}
                                            <button
                                              type="button"
                                              disabled={isOffline}
                                              aria-label="Ajouter un visionnage"
                                              title={
                                                isOffline
                                                  ? DVD_OFFLINE_WRITE_MESSAGE
                                                  : 'Ajouter un ancien visionnage'
                                              }
                                              onClick={() =>
                                                setEpisodeLogger((prev) =>
                                                  prev?.seasonId ===
                                                    season.id &&
                                                  prev.episodeNumber ===
                                                    epNum &&
                                                  prev.mode === 'past'
                                                    ? null
                                                    : {
                                                        seasonId: season.id,
                                                        episodeNumber: epNum,
                                                        mode: 'past',
                                                      },
                                                )
                                              }
                                              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-xl border transition ${DVD_OFFLINE_DISABLED_CLASS} ${
                                                isEpLoggerOpen &&
                                                episodeLogger.mode === 'past'
                                                  ? 'border-[var(--border-strong)] bg-zinc-100 dark:bg-zinc-900 text-[var(--text-primary)]'
                                                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                                              }`}
                                            >
                                              <CalendarPlus className="h-3.5 w-3.5" />
                                            </button>
                                          </div>
                                        </div>

                                        {isEpLoggerOpen && (
                                          <DvdInlineWatchLogger
                                            mode={episodeLogger.mode}
                                            itemId={item.id}
                                            seasonId={season.id}
                                            episodeNumber={epNum}
                                            subtitle={epSubtitle}
                                            members={members}
                                            activeMember={activeMember}
                                            isInRandomPool={
                                              poolMemberIds.length > 0
                                            }
                                            onCancel={() =>
                                              setEpisodeLogger(null)
                                            }
                                            onSubmit={handleLogWatches}
                                          />
                                        )}

                                        {epEntries.length > 0 && (
                                          <div className="space-y-1.5">
                                            {epEntries.map((entry) =>
                                              renderWatchHistoryRow(
                                                entry,
                                                `ep-${season.id}-${epNum}-`,
                                                epSubtitle,
                                              ),
                                            )}
                                          </div>
                                        )}
                                      </div>
                                    );
                                  })()}

                                {!isSeasonStreaming && (
                                  <div className="border-t border-[var(--border-subtle)] pt-2.5">
                                    {editingSeasonLocId !== season.id ? (
                                      <div className="flex items-center justify-between gap-2 text-[11px]">
                                        <span className="text-[var(--text-secondary)]">
                                          {effLoc.isOverride || effPres.isOverride
                                            ? `Propre : ${formatLocationLabel(
                                                effLoc.location_id,
                                                effLoc.shelf_level,
                                                locationMap,
                                                roomMap,
                                              )} · ${DVD_PRESENCE_LABELS[effPres.presence_status]}`
                                            : 'Hérite de la série'}
                                        </span>
                                        <button
                                          type="button"
                                          disabled={isOffline}
                                          title={
                                            isOffline
                                              ? DVD_OFFLINE_WRITE_MESSAGE
                                              : undefined
                                          }
                                          onClick={() =>
                                            openSeasonOverrideEditor(season)
                                          }
                                          className={`font-semibold text-amber-700 dark:text-[#f59e0b] ${DVD_OFFLINE_DISABLED_CLASS}`}
                                        >
                                          Lieu / prêt saison
                                        </button>
                                      </div>
                                    ) : (
                                      <div className="space-y-2">
                                        <label className="flex items-center justify-between text-[11px] text-zinc-700 dark:text-zinc-300">
                                          <span>
                                            Emplacement / statut propre
                                          </span>
                                          <input
                                            type="checkbox"
                                            checked={seasonOverrideEnabled}
                                            onChange={(e) =>
                                              setSeasonOverrideEnabled(
                                                e.target.checked,
                                              )
                                            }
                                            className="h-4 w-4 accent-[#f59e0b]"
                                          />
                                        </label>

                                        {seasonOverrideEnabled && (
                                          <>
                                            <DvdLocationSelect
                                              rooms={rooms}
                                              locations={locations}
                                              locationId={seasonLocId || null}
                                              shelfLevel={
                                                seasonLevel
                                                  ? Number.parseInt(
                                                      seasonLevel,
                                                      10,
                                                    ) || null
                                                  : null
                                              }
                                              onChange={(next) => {
                                                setSeasonLocId(
                                                  next.location_id ?? '',
                                                );
                                                setSeasonLevel(
                                                  next.shelf_level
                                                    ? String(next.shelf_level)
                                                    : '',
                                                );
                                              }}
                                              allowInheritLabel="Hériter l'étagère"
                                            />

                                            <select
                                              value={seasonStatus}
                                              onChange={(e) =>
                                                setSeasonStatus(
                                                  e.target.value as
                                                    | DvdPresenceStatus
                                                    | '',
                                                )
                                              }
                                              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1.5 text-[16px] text-[var(--text-primary)]"
                                            >
                                              <option value="">
                                                Hériter du statut série
                                              </option>
                                              <option value="on_shelf">
                                                Sur l&apos;étagère
                                              </option>
                                              <option value="loaned">
                                                Prêtée
                                              </option>
                                              <option value="missing">
                                                Introuvable
                                              </option>
                                            </select>

                                            {seasonStatus === 'loaned' && (
                                              <div className="grid grid-cols-2 gap-2">
                                                <input
                                                  type="text"
                                                  value={seasonLoanedTo}
                                                  onChange={(e) =>
                                                    setSeasonLoanedTo(
                                                      e.target.value,
                                                    )
                                                  }
                                                  placeholder="Prêtée à…"
                                                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1.5 text-[16px] text-[var(--text-primary)]"
                                                />
                                                <input
                                                  type="date"
                                                  value={seasonLoanedAt}
                                                  onChange={(e) =>
                                                    setSeasonLoanedAt(
                                                      e.target.value,
                                                    )
                                                  }
                                                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1.5 text-[16px] text-[var(--text-primary)]"
                                                />
                                              </div>
                                            )}
                                          </>
                                        )}

                                        <div className="flex gap-2">
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setEditingSeasonLocId(null)
                                            }
                                            className="flex-1 rounded-xl border border-[var(--border-subtle)] bg-zinc-100 dark:bg-zinc-900 py-1.5 text-[11px] font-semibold text-zinc-700 dark:text-zinc-300"
                                          >
                                            Annuler
                                          </button>
                                          <button
                                            type="button"
                                            disabled={busy || isOffline}
                                            title={
                                              isOffline
                                                ? DVD_OFFLINE_WRITE_MESSAGE
                                                : undefined
                                            }
                                            onClick={() =>
                                              void handleSaveSeasonOverride(
                                                season.id,
                                              )
                                            }
                                            className={`flex-1 rounded-xl bg-[#f59e0b] py-1.5 text-[11px] font-bold text-black ${DVD_OFFLINE_DISABLED_CLASS}`}
                                          >
                                            OK
                                          </button>
                                        </div>
                                      </div>
                                    )}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </main>

      {/* Modale de modification locale (ferme sans quitter /dvd/[id]) */}
      <DvdEditModal
        open={isEditOpen}
        item={item}
        rooms={rooms}
        locations={locations}
        members={members}
        existingItems={items}
        boxsets={boxsets}
        suggestions={suggestions}
        onClose={() => setIsEditOpen(false)}
        onSave={handleSaveItem}
        onCreateBoxsetFromMovies={handleCreateBoxsetFromMovies}
        onNotify={notify}
      />

      <DvdEditWatchModal
        watch={editingWatchState?.watch ?? null}
        member={
          editingWatchState
            ? (memberMap.get(editingWatchState.watch.member_id) ?? null)
            : null
        }
        title={item.title_fr}
        subtitle={editingWatchState?.subtitle}
        onClose={() => setEditingWatchState(null)}
        onSave={handleSaveWatchEdit}
      />

      <ConfirmDialog
        open={confirmDeleteTodaySession}
        title="Supprimer la séance du jour ?"
        description={
          todayMovieSession.distinctMemberCount > 1
            ? `Cette action supprimera les ${todayMovieSession.sessionWatches.length} visionnages enregistrés aujourd'hui (${todayMovieSession.distinctMemberCount} membres), y compris les notes et commentaires associés.`
            : "Ce visionnage d'aujourd'hui ainsi que sa note et son commentaire seront supprimés."
        }
        confirmLabel="Supprimer la séance"
        onCancel={() => setConfirmDeleteTodaySession(false)}
        onConfirm={() => {
          setConfirmDeleteTodaySession(false);
          void handleDeleteTodayMovieSession(
            todayMovieSession.sessionWatches.map((w) => w.id),
          );
        }}
      />

      <ConfirmDialog
        open={Boolean(pendingDeleteWatch)}
        title="Supprimer ce visionnage ?"
        description={
          pendingDeleteWatch
            ? `Le visionnage du ${formatFrenchDateShort(pendingDeleteWatch.watched_date)} pour ${memberMap.get(pendingDeleteWatch.member_id)?.name ?? 'ce membre'} sera supprimé définitivement.`
            : ''
        }
        confirmLabel="Supprimer"
        onCancel={() => setPendingDeleteWatch(null)}
        onConfirm={() => void handleConfirmDeleteWatch()}
      />

      <ConfirmDialog
        open={confirmSwitchToStreaming}
        title="Passer cette œuvre en Streaming ?"
        description={
          item.media_type === 'series'
            ? "L'emplacement, le statut de prêt/absence et les surcharges d'emplacement de toutes les saisons seront réinitialisés. L'historique des visionnages, les notes et les commentaires restent intacts."
            : item.boxset_id
              ? `Ce film sera détaché de son coffret${boxsetMovies.length <= 2 ? ' (qui sera automatiquement dissous)' : ''}. L'emplacement et le statut de prêt/absence seront réinitialisés. L'historique des visionnages, les notes et les commentaires restent intacts.`
              : "L'emplacement et le statut de prêt/absence seront réinitialisés. L'historique des visionnages, les notes et les commentaires restent intacts."
        }
        confirmLabel="Passer en Streaming"
        onCancel={() => setConfirmSwitchToStreaming(false)}
        onConfirm={() => {
          setConfirmSwitchToStreaming(false);
          void performSaveLocation();
        }}
      />

      <ConfirmDialog
        open={confirmBoxsetLocationSync}
        tone="amber"
        title="Appliquer à tout le coffret ?"
        description={`Ce film fait partie d'un coffret de ${boxsetMovies.length} film${boxsetMovies.length > 1 ? 's' : ''}. Appliquer cette modification d'emplacement à tout le coffret ?`}
        confirmLabel="Appliquer au coffret"
        cancelLabel="Annuler"
        onCancel={() => setConfirmBoxsetLocationSync(false)}
        onConfirm={() => {
          setConfirmBoxsetLocationSync(false);
          void performSaveLocation(true);
        }}
      />

      <ConfirmDialog
        open={confirmDelete}
        title="Supprimer cette œuvre ?"
        description={`« ${item.title_fr} » ainsi que ses saisons et son historique de visionnage seront supprimés définitivement.`}
        confirmLabel="Supprimer"
        onCancel={() => setConfirmDelete(false)}
        onConfirm={() => {
          setConfirmDelete(false);
          void handleDeleteItem();
        }}
      />
    </div>
  );
}
