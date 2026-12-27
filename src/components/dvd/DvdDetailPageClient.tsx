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
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Cloud,
  Dices,
  Edit3,
  Eye,
  Film,
  ListPlus,
  MapPin,
  Pencil,
  RefreshCw,
  Star,
  Trash2,
} from 'lucide-react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { ToastBanner, type ToastState } from '@/components/ToastBanner';
import { getTodayLocalDate } from '@/lib/dates';
import {
  addDvdItemToPermList,
  addDvdItemToTempList,
  deleteDvdItem,
  deleteDvdWatch,
  deleteDvdWatches,
  getDvdSnapshot,
  logDvdWatches,
  markSeasonWatched,
  removeDvdItemFromPermList,
  removeDvdItemFromTempList,
  toggleEpisodeWatch,
  toggleRandomPoolItem,
  unmarkSeasonWatched,
  updateDvdItem,
  updateDvdItemPresence,
  updateDvdSeasonPresence,
  updateDvdWatchReview,
} from '@/lib/dvd/dataStore';
import {
  buildWatchHistoryEntries,
  extractCatalogSuggestions,
  formatDuration,
  formatFamilyRating,
  formatFrenchDateShort,
  formatLocationLabel,
  formatReadableDvdError,
  getEffectiveSeasonLocation,
  getEffectiveSeasonPresence,
  getEpisodeWatches,
  getItemFamilyRating,
  getMovieWatches,
  getSeasonMemberProgress,
  getSeasonReviewWatches,
  getTodayWatchSession,
} from '@/lib/dvd/domain';
import {
  DVD_PRESENCE_LABELS,
  DVD_STORAGE_KEYS,
  type DvdItemInput,
  type DvdItemWithDetails,
  type DvdLocation,
  type DvdLogWatchPayload,
  type DvdMember,
  type DvdPermListWithDetails,
  type DvdPresenceStatus,
  type DvdRandomPoolEntry,
  type DvdRoom,
  type DvdSeason,
  type DvdTempListWithDetails,
  type DvdWatch,
} from '@/lib/dvd/types';
import { supabaseConfigError } from '@/lib/supabase';
import { DvdEditModal } from './DvdEditModal';
import { DvdEditWatchModal } from './DvdEditWatchModal';
import { DvdInlineWatchLogger } from './DvdInlineWatchLogger';
import { DvdLocationSelect } from './DvdLocationSelect';
import { DvdPoster } from './DvdPoster';
import { DvdStarRating } from './DvdStarRating';

interface DvdDetailPageClientProps {
  itemId: string;
}

export function DvdDetailPageClient({ itemId }: DvdDetailPageClientProps) {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [initError, setInitError] = useState<string | null>(null);

  const [members, setMembers] = useState<DvdMember[]>([]);
  const [rooms, setRooms] = useState<DvdRoom[]>([]);
  const [locations, setLocations] = useState<DvdLocation[]>([]);
  const [items, setItems] = useState<DvdItemWithDetails[]>([]);
  const [randomPool, setRandomPool] = useState<DvdRandomPoolEntry[]>([]);
  const [tempLists, setTempLists] = useState<DvdTempListWithDetails[]>([]);
  const [permLists, setPermLists] = useState<DvdPermListWithDetails[]>([]);
  const [activeMemberId, setActiveMemberId] = useState('');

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

  // Presence inline editor
  const [editingPresence, setEditingPresence] = useState(false);
  const [presLocId, setPresLocId] = useState('');
  const [presLevel, setPresLevel] = useState('');
  const [presStatus, setPresStatus] = useState<DvdPresenceStatus>('on_shelf');
  const [presLoanedTo, setPresLoanedTo] = useState('');
  const [presLoanedAt, setPresLoanedAt] = useState('');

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
    const snapshot = await getDvdSnapshot();
    setMembers(snapshot.members);
    setRooms(snapshot.rooms);
    setLocations(snapshot.locations);
    setItems(snapshot.items);
    setRandomPool(snapshot.randomPool);
    setTempLists(snapshot.tempLists);
    setPermLists(snapshot.permLists);
    setActiveMemberId((prev) => {
      if (prev && snapshot.members.some((m) => m.id === prev)) return prev;
      return snapshot.members[0]?.id ?? '';
    });
  }, []);

  const runInit = useCallback(async () => {
    setLoading(true);
    setInitError(null);
    if (supabaseConfigError) {
      setInitError(supabaseConfigError);
      setLoading(false);
      return;
    }
    try {
      const snapshot = await getDvdSnapshot();
      setMembers(snapshot.members);
      setRooms(snapshot.rooms);
      setLocations(snapshot.locations);
      setItems(snapshot.items);
      setRandomPool(snapshot.randomPool);
      setTempLists(snapshot.tempLists);
      setPermLists(snapshot.permLists);

      const storedMemberId =
        typeof window !== 'undefined' &&
        typeof window.localStorage?.getItem === 'function'
          ? window.localStorage.getItem(DVD_STORAGE_KEYS.activeMemberId)
          : null;
      const match = snapshot.members.find((m) => m.id === storedMemberId);
      setActiveMemberId(match?.id ?? snapshot.members[0]?.id ?? '');
    } catch (err) {
      const readable = formatReadableDvdError(err);
      console.warn('[DVDthèque] Detail init error:', readable);
      setInitError(readable);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void runInit();
  }, [runInit]);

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

  // Handlers
  const handleSaveItem = useCallback(
    async (id: string, input: DvdItemInput) => {
      try {
        await updateDvdItem(id, input);
        await refreshSnapshot();
        notify(`« ${input.title_fr} » mis à jour.`);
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

  const openPresenceEditor = () => {
    if (!item) return;
    setPresLocId(item.location_id ?? '');
    setPresLevel(item.shelf_level ? String(item.shelf_level) : '');
    setPresStatus(item.presence_status);
    setPresLoanedTo(item.loaned_to ?? '');
    setPresLoanedAt(item.loaned_at ?? getTodayLocalDate());
    setEditingPresence(true);
  };

  const handleSavePresence = async () => {
    if (!item) return;
    setBusy(true);
    try {
      await updateDvdItemPresence(item.id, {
        location_id: presLocId || null,
        shelf_level:
          presLocId && presLevel ? Number.parseInt(presLevel, 10) : null,
        presence_status: presStatus,
        loaned_to: presStatus === 'loaned' ? presLoanedTo.trim() || null : null,
        loaned_at: presStatus === 'loaned' ? presLoanedAt || null : null,
      });
      await refreshSnapshot();
      setEditingPresence(false);
      notify('Présence mise à jour.');
    } catch (err) {
      notify(formatReadableDvdError(err), 'error');
    } finally {
      setBusy(false);
    }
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
    setSeasonOverrideEnabled(hasAny);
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
        className="rounded-xl border border-[#27272a] bg-zinc-950/70 px-3 py-2.5"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: member?.color ?? '#f59e0b' }}
              />
              <strong className="text-white">
                {member?.name ?? 'Membre'}
              </strong>
              <span className="text-zinc-500">
                · {formatFrenchDateShort(w.watched_date)}
              </span>
              {entry.isRewatch && (
                <span className="rounded-full border border-sky-500/35 bg-sky-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-sky-300">
                  Re-visionnage
                </span>
              )}
              {w.rating !== null && (
                <DvdStarRating value={w.rating} readOnly size="sm" />
              )}
            </div>
            {w.comment && (
              <p className="mt-1.5 text-xs leading-relaxed text-zinc-300">
                {w.comment}
              </p>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              aria-label="Modifier ce visionnage"
              title="Modifier"
              onClick={() => setEditingWatchState({ watch: w, subtitle })}
              className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-zinc-900 hover:text-white"
            >
              <Pencil className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              aria-label="Supprimer ce visionnage"
              title="Supprimer"
              onClick={() => setPendingDeleteWatch(w)}
              className="rounded-lg p-1.5 text-zinc-500 transition hover:bg-red-500/10 hover:text-red-400"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
    );
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#09090b] text-zinc-100">
        <header className="sticky top-0 z-30 border-b border-[#27272a]/80 bg-[#09090b]/85 backdrop-blur-md safe-pt">
          <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-3.5 py-2.5 md:px-6">
            <button
              type="button"
              onClick={handleBack}
              aria-label="Retour"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#27272a] bg-[#121216] text-zinc-300 hover:border-[#f59e0b]/50 hover:text-white"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <h1 className="min-w-0 flex-1 truncate text-center text-sm font-bold text-zinc-400">
              Chargement…
            </h1>
            <div className="w-9 shrink-0" />
          </div>
        </header>
        <div className="flex min-h-[60vh] items-center justify-center px-4 text-xs text-zinc-400">
          Chargement de la fiche…
        </div>
      </div>
    );
  }

  if (initError) {
    return (
      <div className="min-h-screen bg-[#09090b] text-zinc-100">
        <header className="sticky top-0 z-30 border-b border-[#27272a]/80 bg-[#09090b]/85 backdrop-blur-md safe-pt">
          <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-3.5 py-2.5 md:px-6">
            <button
              type="button"
              onClick={handleBack}
              aria-label="Retour"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#27272a] bg-[#121216] text-zinc-300 hover:border-[#f59e0b]/50 hover:text-white"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <h1 className="min-w-0 flex-1 truncate text-center text-sm font-bold text-white">
              DVDthèque
            </h1>
            <div className="w-9 shrink-0" />
          </div>
        </header>
        <div className="flex min-h-[70vh] items-center justify-center px-4 py-10">
          <div className="w-full max-w-md space-y-4 rounded-3xl border border-red-500/40 bg-[#121216] p-5 shadow-2xl">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-red-500/15 text-red-400">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-white">
                  Connexion Supabase impossible
                </h2>
                <p className="text-[11px] text-zinc-400">
                  Impossible de charger cette fiche.
                </p>
              </div>
            </div>
            <div className="break-words rounded-2xl border border-[#27272a] bg-zinc-950 p-3 font-mono text-[11px] leading-relaxed text-red-300">
              {initError}
            </div>
            <div className="flex gap-2">
              <Link
                href="/dvd"
                className="flex flex-1 items-center justify-center rounded-2xl border border-[#27272a] bg-zinc-900 py-2.5 text-xs font-semibold text-zinc-200 hover:border-zinc-600"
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

  if (!item) {
    return (
      <div className="min-h-screen bg-[#09090b] text-zinc-100">
        <header className="sticky top-0 z-30 border-b border-[#27272a]/80 bg-[#09090b]/85 backdrop-blur-md safe-pt">
          <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-3.5 py-2.5 md:px-6">
            <button
              type="button"
              onClick={handleBack}
              aria-label="Retour"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#27272a] bg-[#121216] text-zinc-300 hover:border-[#f59e0b]/50 hover:text-white"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <h1 className="min-w-0 flex-1 truncate text-center text-sm font-bold text-white">
              Titre introuvable
            </h1>
            <div className="w-9 shrink-0" />
          </div>
        </header>
        <div className="flex min-h-[70vh] items-center justify-center px-4 py-10">
          <div className="w-full max-w-md space-y-4 rounded-3xl border border-[#27272a] bg-[#121216] p-6 text-center shadow-2xl">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-[#27272a] bg-zinc-900 text-[#f59e0b]">
              <Film className="h-6 w-6" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">
                Titre introuvable
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">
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

  const familyRating = getItemFamilyRating(item);
  const todayDate = getTodayLocalDate();
  const movieWatches = item.media_type === 'movie' ? getMovieWatches(item) : [];
  const movieWatchHistory =
    item.media_type === 'movie' ? buildWatchHistoryEntries(movieWatches) : [];
  const todayMovieSession = getTodayWatchSession(
    movieWatches,
    activeMember?.id ?? '',
    todayDate,
  );

  return (
    <div className="min-h-screen bg-[#09090b] text-zinc-100">
      <ToastBanner toast={toast} />

      {/* Header sticky top-0 */}
      <header className="sticky top-0 z-30 border-b border-[#27272a]/80 bg-[#09090b]/85 backdrop-blur-md safe-pt">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-3.5 py-2.5 md:px-6">
          <button
            type="button"
            onClick={handleBack}
            aria-label="Retour"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#27272a] bg-[#121216] text-zinc-300 transition hover:border-[#f59e0b]/50 hover:text-white active:scale-95"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>

          <h1 className="min-w-0 flex-1 truncate text-center text-sm font-bold text-white md:text-base">
            {item.title_fr}
          </h1>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => setIsEditOpen(true)}
              aria-label="Modifier"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#27272a] bg-[#121216] text-zinc-200 transition hover:border-[#f59e0b]/50 hover:text-white active:scale-95 md:w-auto md:gap-1.5 md:px-3"
            >
              <Edit3 className="h-4 w-4" />
              <span className="hidden text-xs font-semibold md:inline">
                Modifier
              </span>
            </button>
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              aria-label="Supprimer"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-red-500/30 bg-red-500/10 text-red-400 transition hover:bg-red-500/20 active:scale-95 md:w-auto md:gap-1.5 md:px-3"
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
        <div className="grid grid-cols-1 gap-5 md:grid-cols-[280px_1fr] md:items-start md:gap-8">
          {/* Colonne gauche : affiche + bouton tirage (sticky sur desktop) */}
          <div className="flex flex-col items-center space-y-3 md:sticky md:top-20 md:self-start md:items-stretch">
            <div className="w-48 overflow-hidden rounded-2xl border border-[#27272a] shadow-xl shadow-black/40 sm:w-56 md:w-full">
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
                disabled={busy}
                onClick={() => void handleToggleRandomPool()}
                className={`flex w-full max-w-xs items-center justify-center gap-2 rounded-2xl border py-2.5 text-xs font-bold transition active:scale-[0.98] disabled:opacity-40 md:max-w-none ${
                  inActivePool
                    ? 'border-[#f59e0b] bg-[#f59e0b]/20 text-amber-200 hover:bg-[#f59e0b]/30'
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
                    aria-expanded={listsSelectorOpen}
                    onClick={() => setListsSelectorOpen((v) => !v)}
                    className={`flex w-full items-center justify-center gap-2 rounded-2xl border py-2.5 text-xs font-semibold transition active:scale-[0.98] ${
                      listsSelectorOpen
                        ? 'border-zinc-500 bg-zinc-900 text-white'
                        : 'border-[#27272a] bg-[#121216] text-zinc-300 hover:border-zinc-600 hover:text-white'
                    }`}
                  >
                    <ListPlus className="h-4 w-4" />
                    <span>
                      Listes{totalLists > 0 ? ` (${totalLists})` : ''}
                    </span>
                  </button>

                  {listsSelectorOpen && (
                    <div className="space-y-3 rounded-2xl border border-[#27272a] bg-[#121216] p-3">
                      {/* Bloc 1 : Listes temporaires */}
                      <div className="space-y-1.5">
                        <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-amber-300">
                          <Clock className="h-3 w-3" />
                          Listes temporaires
                        </p>
                        {tempLists.length === 0 ? (
                          <p className="text-[11px] italic text-zinc-500">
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
                                  className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-[#27272a] bg-zinc-950/80 px-2.5 py-2 text-xs text-zinc-200 hover:border-[#f59e0b]/40"
                                >
                                  <span className="truncate">{list.name}</span>
                                  <input
                                    type="checkbox"
                                    disabled={busy}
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

                      <div className="h-px bg-[#27272a]" />

                      {/* Bloc 2 : Listes permanentes */}
                      <div className="space-y-1.5">
                        <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-zinc-300">
                          <Bookmark className="h-3 w-3" />
                          Listes permanentes
                        </p>
                        {permLists.length === 0 ? (
                          <p className="text-[11px] italic text-zinc-500">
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
                                  className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-[#27272a] bg-zinc-950/80 px-2.5 py-2 text-xs text-zinc-200 hover:border-zinc-500"
                                >
                                  <span className="truncate">{list.name}</span>
                                  <input
                                    type="checkbox"
                                    disabled={busy}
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
              <div className="w-full max-w-xs rounded-2xl border border-[#27272a] bg-[#121216] p-3 md:max-w-none">
                <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                  Proposé pour le tirage
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {poolMembers.map((m) => (
                    <span
                      key={m.id}
                      className="inline-flex items-center gap-1 rounded-full border border-[#27272a] bg-zinc-950 px-2 py-0.5 text-[10px] font-medium text-zinc-200"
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
            {/* Badges type + précision + titre + métadonnées clés */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-lg bg-[#f59e0b]/15 px-2.5 py-0.5 text-[10px] font-bold uppercase text-[#f59e0b]">
                  {item.media_type === 'series' ? 'Série' : 'Film'}
                </span>
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${
                    item.is_exact
                      ? 'border-[#10b981]/40 bg-[#10b981]/15 text-[#6ee7b7]'
                      : 'border-[#9333ea]/50 bg-[#9333ea]/15 text-purple-300'
                  }`}
                >
                  {item.is_exact ? '✓ Sûr' : 'Estimation'}
                </span>
              </div>

              <div>
                <h2 className="text-xl font-bold leading-snug text-white md:text-2xl">
                  {item.title_fr}
                </h2>
                {item.title_original && item.title_original !== item.title_fr && (
                  <p className="mt-0.5 text-sm italic text-zinc-400">
                    {item.title_original}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-300">
                {item.year && (
                  <span className="rounded-lg bg-zinc-900 px-2.5 py-1">
                    {item.year}
                  </span>
                )}
                {formatDuration(item.duration_min) && (
                  <span className="rounded-lg bg-zinc-900 px-2.5 py-1">
                    {formatDuration(item.duration_min)}
                    {item.media_type === 'series' ? ' / ép.' : ''}
                  </span>
                )}
                <span className="rounded-lg border border-[#27272a] bg-zinc-900 px-2.5 py-1 font-semibold text-amber-300">
                  {item.format}
                </span>
                {familyRating && (
                  <span className="inline-flex items-center gap-1 rounded-lg border border-[#f59e0b]/40 bg-[#f59e0b]/15 px-2.5 py-1 font-bold text-amber-200">
                    <Star className="h-3.5 w-3.5 fill-[#f59e0b] text-[#f59e0b]" />
                    {formatFamilyRating(familyRating.average)}
                    <span className="font-normal text-amber-300/80">
                      ({familyRating.count})
                    </span>
                  </span>
                )}
              </div>

              {item.languages.length > 0 && (
                <p className="text-xs text-zinc-400">
                  Langues :{' '}
                  <span className="text-zinc-200">
                    {item.languages.join(', ')}
                  </span>
                </p>
              )}

              {item.director && (
                <p className="text-xs text-zinc-400">
                  {item.media_type === 'series' ? 'Créateur' : 'Réalisateur'} :{' '}
                  <Link
                    href={`/dvd?search=${encodeURIComponent(item.director)}`}
                    className="font-semibold text-amber-300 underline decoration-amber-300/40 underline-offset-2 hover:text-amber-200"
                  >
                    {item.director}
                  </Link>
                </p>
              )}
            </div>

            {/* Genres cliquables */}
            {item.genres.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {item.genres.map((genre) => (
                  <Link
                    key={genre}
                    href={`/dvd?genre=${encodeURIComponent(genre)}`}
                    className="rounded-full border border-[#f59e0b]/35 bg-[#f59e0b]/10 px-2.5 py-1 text-[11px] font-medium text-amber-200 hover:bg-[#f59e0b]/20"
                  >
                    {genre}
                  </Link>
                ))}
              </div>
            )}

            {/* Synopsis */}
            {item.synopsis && (
              <div className="rounded-2xl border border-[#27272a] bg-[#121216] p-3.5">
                <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                  Synopsis
                </p>
                <p className="text-xs leading-relaxed text-zinc-300 md:text-sm">
                  {item.synopsis}
                </p>
              </div>
            )}

            {/* Acteurs cliquables */}
            {item.cast_members.length > 0 && (
              <div className="rounded-2xl border border-[#27272a] bg-[#121216] p-3.5">
                <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                  Casting (cliquer pour filtrer)
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {item.cast_members.map((actor) => (
                    <Link
                      key={actor}
                      href={`/dvd?search=${encodeURIComponent(actor)}`}
                      className="rounded-full border border-[#27272a] bg-zinc-950 px-2.5 py-1 text-[11px] font-medium text-zinc-200 hover:border-[#f59e0b]/50 hover:text-amber-200"
                    >
                      {actor}
                    </Link>
                  ))}
                </div>
              </div>
            )}

            {/* Note perso */}
            {item.note && (
              <div className="rounded-2xl border border-[#27272a] bg-[#121216] p-3.5">
                <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                  Note
                </p>
                <p className="text-xs text-zinc-300">{item.note}</p>
              </div>
            )}

            {/* Localisation & Présence */}
            <div className="rounded-2xl border border-[#27272a] bg-[#121216] p-3.5">
              <div className="mb-2 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-white">
                  {item.ownership_type === 'streaming_only' ? (
                    <>
                      <Cloud className="h-4 w-4 text-sky-400" />
                      <span>Hors collection physique</span>
                    </>
                  ) : (
                    <>
                      <MapPin className="h-4 w-4 text-[#f59e0b]" />
                      <span>Localisation &amp; Présence</span>
                    </>
                  )}
                </div>

                {item.ownership_type === 'physical' && !editingPresence && (
                  <button
                    type="button"
                    onClick={openPresenceEditor}
                    className="text-[11px] font-semibold text-[#f59e0b] hover:underline"
                  >
                    Modifier
                  </button>
                )}
              </div>

              {item.ownership_type === 'streaming_only' ? (
                <div className="inline-flex items-center gap-2 rounded-xl border border-sky-500/35 bg-sky-500/10 px-3 py-2 text-xs text-sky-200">
                  <span>Vu hors collection physique</span>
                  {item.source_note && (
                    <strong className="rounded-md bg-sky-500/20 px-1.5 py-0.5 text-[11px]">
                      {item.source_note}
                    </strong>
                  )}
                </div>
              ) : !editingPresence ? (
                <div className="space-y-1.5">
                  <p className="text-xs text-zinc-300">
                    {formatLocationLabel(
                      item.location_id,
                      item.shelf_level,
                      locationMap,
                      roomMap,
                    )}
                  </p>
                  <div className="flex items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                        item.presence_status === 'missing'
                          ? 'bg-red-500/20 text-red-300'
                          : item.presence_status === 'loaned'
                            ? 'bg-amber-500/20 text-amber-300'
                            : 'bg-[#10b981]/15 text-[#6ee7b7]'
                      }`}
                    >
                      {item.presence_status === 'on_shelf' ? (
                        <CheckCircle2 className="h-3 w-3" />
                      ) : (
                        <AlertTriangle className="h-3 w-3" />
                      )}
                      {item.presence_status === 'loaned'
                        ? `Prêté à ${item.loaned_to || 'non précisé'}${
                            item.loaned_at
                              ? ` depuis ${formatFrenchDateShort(item.loaned_at)}`
                              : ''
                          }`
                        : DVD_PRESENCE_LABELS[item.presence_status]}
                    </span>
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5 pt-1">
                  <DvdLocationSelect
                    rooms={rooms}
                    locations={locations}
                    locationId={presLocId || null}
                    shelfLevel={
                      presLevel ? Number.parseInt(presLevel, 10) || null : null
                    }
                    onChange={(next) => {
                      setPresLocId(next.location_id ?? '');
                      setPresLevel(
                        next.shelf_level ? String(next.shelf_level) : '',
                      );
                    }}
                    allowInheritLabel="Étagère non définie"
                  />

                  <div className="grid grid-cols-3 gap-1.5">
                    {(['on_shelf', 'loaned', 'missing'] as const).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setPresStatus(st)}
                        className={`rounded-xl border py-2 text-[11px] font-semibold ${
                          presStatus === st
                            ? 'border-[#f59e0b]/60 bg-[#f59e0b]/20 text-amber-200'
                            : 'border-[#27272a] bg-zinc-950 text-zinc-400'
                        }`}
                      >
                        {st === 'on_shelf'
                          ? 'Étagère'
                          : st === 'loaned'
                            ? 'Prêté'
                            : 'Manquant'}
                      </button>
                    ))}
                  </div>

                  {presStatus === 'loaned' && (
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={presLoanedTo}
                        onChange={(e) => setPresLoanedTo(e.target.value)}
                        placeholder="Prêté à qui ?"
                        className="rounded-xl border border-[#27272a] bg-zinc-950 px-2.5 py-2 text-[16px] text-white placeholder:text-zinc-500"
                      />
                      <input
                        type="date"
                        value={presLoanedAt}
                        onChange={(e) => setPresLoanedAt(e.target.value)}
                        className="rounded-xl border border-[#27272a] bg-zinc-950 px-2.5 py-2 text-[16px] text-white"
                      />
                    </div>
                  )}

                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingPresence(false)}
                      className="flex-1 rounded-xl border border-[#27272a] bg-zinc-900 py-2 text-xs font-semibold text-zinc-300"
                    >
                      Annuler
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleSavePresence()}
                      className="flex-1 rounded-xl bg-[#f59e0b] py-2 text-xs font-bold text-black disabled:opacity-40"
                    >
                      Enregistrer
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Visionnage : FILM */}
            {item.media_type === 'movie' && (
              <div className="space-y-3">
                {/* Barre d'action principale : Vu / Vu ✓ + icône neutre ancien visionnage */}
                {activeMember && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={busy}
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
                      className={`inline-flex flex-1 items-center justify-center gap-2 rounded-2xl border py-3 text-sm font-bold transition active:scale-[0.98] disabled:opacity-40 ${
                        todayMovieSession.activeMemberHasTodayWatch
                          ? 'border-[#f59e0b] bg-[#f59e0b]/20 text-amber-200 hover:bg-[#f59e0b]/30'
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
                      aria-label="Ajouter un ancien visionnage"
                      title="Ajouter un ancien visionnage"
                      aria-expanded={movieLoggerMode === 'past'}
                      onClick={() =>
                        setMovieLoggerMode((prev) =>
                          prev === 'past' ? null : 'past',
                        )
                      }
                      className={`flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-2xl border transition active:scale-95 ${
                        movieLoggerMode === 'past'
                          ? 'border-zinc-600 bg-zinc-900 text-zinc-100'
                          : 'border-[#27272a] bg-[#121216] text-zinc-400 hover:text-zinc-100'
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
                <div className="space-y-2.5 rounded-2xl border border-[#27272a] bg-[#121216] p-3.5">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-white">
                    <Eye className="h-4 w-4 text-[#f59e0b]" />
                    <span>Visionnages ({movieWatchHistory.length})</span>
                  </div>

                  {movieWatchHistory.length === 0 ? (
                    <p className="text-center text-xs italic text-zinc-500">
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
              <div className="space-y-3 rounded-2xl border border-[#27272a] bg-[#121216] p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-white">
                    <Eye className="h-4 w-4 text-[#f59e0b]" />
                    <span>
                      Saisons {activeMember ? `· ${activeMember.name}` : ''}
                    </span>
                  </div>
                </div>

                {item.seasons.length === 0 ? (
                  <p className="text-center text-xs italic text-zinc-500">
                    Aucune saison renseignée. Modifiez la fiche pour en ajouter.
                  </p>
                ) : (
                  <>
                    <div className="flex items-center gap-2">
                      <label className="shrink-0 text-[11px] text-zinc-400">
                        Date optionnelle :
                      </label>
                      <input
                        type="date"
                        value={episodeDate}
                        onChange={(e) => setEpisodeDate(e.target.value)}
                        className="min-w-0 flex-1 rounded-xl border border-[#27272a] bg-zinc-950 px-2.5 py-1.5 text-[16px] text-white"
                      />
                    </div>

                    <div className="space-y-2">
                      {item.seasons.map((season) => {
                        const progress = getSeasonMemberProgress(
                          season,
                          item.watches,
                          activeMember?.id ?? '',
                        );
                        const pct =
                          progress.total > 0
                            ? Math.round((progress.watched / progress.total) * 100)
                            : 0;
                        const expanded = expandedSeasonId === season.id;
                        const effLoc = getEffectiveSeasonLocation(item, season);
                        const effPres = getEffectiveSeasonPresence(item, season);

                        const watchedEpSet = new Set<number>();
                        if (activeMember) {
                          for (const w of item.watches) {
                            if (
                              w.member_id === activeMember.id &&
                              w.season_id === season.id &&
                              w.episode_number !== null
                            ) {
                              watchedEpSet.add(w.episode_number);
                            }
                          }
                        }

                        return (
                          <div
                            key={season.id}
                            className="overflow-hidden rounded-2xl border border-[#27272a] bg-zinc-950/70"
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
                                  <span className="text-xs font-bold text-white">
                                    Saison {season.season_number}
                                  </span>
                                  {season.year && (
                                    <span className="text-[10px] text-zinc-500">
                                      ({season.year})
                                    </span>
                                  )}
                                  {effPres.presence_status !== 'on_shelf' && (
                                    <span
                                      className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold ${
                                        effPres.presence_status === 'missing'
                                          ? 'bg-red-500/20 text-red-300'
                                          : 'bg-amber-500/20 text-amber-300'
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
                                </div>
                                <div className="mt-1.5 flex items-center gap-2">
                                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-zinc-800">
                                    <div
                                      className="h-full rounded-full bg-[#f59e0b] transition-all"
                                      style={{ width: `${pct}%` }}
                                    />
                                  </div>
                                  <span className="shrink-0 text-[10px] font-semibold text-zinc-400">
                                    {progress.watched} / {progress.total} ép.
                                  </span>
                                </div>
                              </div>
                              {expanded ? (
                                <ChevronUp className="h-4 w-4 shrink-0 text-zinc-400" />
                              ) : (
                                <ChevronDown className="h-4 w-4 shrink-0 text-zinc-400" />
                              )}
                            </button>

                            {expanded && (
                              <div className="space-y-3 border-t border-[#27272a] p-3">
                                {activeMember && (
                                  <div className="flex flex-wrap items-center gap-2">
                                    <button
                                      type="button"
                                      disabled={
                                        busy || progress.watched >= progress.total
                                      }
                                      onClick={() =>
                                        void handleMarkSeasonWatched(
                                          season.id,
                                          season.episode_count,
                                        )
                                      }
                                      className="flex-1 rounded-xl bg-[#f59e0b] py-1.5 text-[11px] font-bold text-black disabled:opacity-40"
                                    >
                                      Tout marquer vu
                                    </button>
                                    <button
                                      type="button"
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
                                      className="inline-flex items-center gap-1 rounded-xl border border-[#f59e0b]/45 bg-[#f59e0b]/15 px-3 py-1.5 text-[11px] font-semibold text-amber-200"
                                    >
                                      <Star className="h-3 w-3" />
                                      Noter la saison
                                    </button>
                                    <button
                                      type="button"
                                      aria-label="Ajouter un ancien visionnage"
                                      title="Ajouter un ancien visionnage"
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
                                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border transition ${
                                        seasonLogger?.seasonId === season.id &&
                                        seasonLogger.mode === 'past'
                                          ? 'border-zinc-600 bg-zinc-900 text-zinc-100'
                                          : 'border-[#27272a] bg-[#121216] text-zinc-400 hover:text-zinc-100'
                                      }`}
                                    >
                                      <CalendarPlus className="h-3.5 w-3.5" />
                                    </button>
                                    {progress.watched > 0 && (
                                      <button
                                        type="button"
                                        disabled={busy}
                                        onClick={() =>
                                          void handleUnmarkSeasonWatched(
                                            season.id,
                                          )
                                        }
                                        className="rounded-xl border border-[#27272a] bg-zinc-900 px-3 py-1.5 text-[11px] font-semibold text-zinc-300"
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
                                    getSeasonReviewWatches(item, season.id),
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
                                    const epWatches = getEpisodeWatches(
                                      item,
                                      season.id,
                                      epNum,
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
                                            ? 'border-[#f59e0b] bg-[#f59e0b]/20 text-white'
                                            : isWatched
                                              ? 'border-[#10b981]/60 bg-[#10b981]/20 text-[#6ee7b7]'
                                              : 'border-[#27272a] bg-[#121216] text-zinc-400 hover:border-zinc-600'
                                        }`}
                                      >
                                        Ép. {epNum}
                                        {hasEpRating && (
                                          <Star className="absolute right-1 top-1 h-2.5 w-2.5 fill-[#f59e0b] text-[#f59e0b]" />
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
                                      getEpisodeWatches(item, season.id, epNum),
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
                                      <div className="space-y-2.5 rounded-2xl border border-[#f59e0b]/35 bg-[#121216] p-2.5">
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                          <span className="text-xs font-bold text-white">
                                            Saison {season.season_number} · Ép.{' '}
                                            {epNum}
                                          </span>
                                          <div className="flex items-center gap-1.5">
                                            <button
                                              type="button"
                                              disabled={busy}
                                              onClick={() =>
                                                void handleToggleEpisodeWatch(
                                                  season.id,
                                                  epNum,
                                                )
                                              }
                                              className={`rounded-xl border px-2.5 py-1 text-[10px] font-bold ${
                                                isWatched
                                                  ? 'border-red-500/35 bg-red-500/10 text-red-300'
                                                  : 'border-[#10b981]/50 bg-[#10b981]/15 text-[#6ee7b7]'
                                              }`}
                                            >
                                              {isWatched
                                                ? 'Retirer vu'
                                                : 'Vu aujourd’hui'}
                                            </button>
                                            {activeLatestEpWatch ? (
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  setEditingWatchState({
                                                    watch: activeLatestEpWatch,
                                                    subtitle: epSubtitle,
                                                  })
                                                }
                                                className="inline-flex items-center gap-1 rounded-xl bg-[#f59e0b] px-2.5 py-1 text-[10px] font-bold text-black"
                                              >
                                                <Pencil className="h-3 w-3" />
                                                Modifier note
                                              </button>
                                            ) : (
                                              <button
                                                type="button"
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
                                                className="inline-flex items-center gap-1 rounded-xl bg-[#f59e0b] px-2.5 py-1 text-[10px] font-bold text-black"
                                              >
                                                <Star className="h-3 w-3" />
                                                Noter
                                              </button>
                                            )}
                                            <button
                                              type="button"
                                              aria-label="Ajouter un visionnage"
                                              title="Ajouter un ancien visionnage"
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
                                              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-xl border transition ${
                                                isEpLoggerOpen &&
                                                episodeLogger.mode === 'past'
                                                  ? 'border-zinc-600 bg-zinc-900 text-zinc-100'
                                                  : 'border-[#27272a] bg-zinc-950 text-zinc-400 hover:text-zinc-100'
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

                                {item.ownership_type === 'physical' && (
                                  <div className="border-t border-[#27272a] pt-2.5">
                                    {editingSeasonLocId !== season.id ? (
                                      <div className="flex items-center justify-between gap-2 text-[11px]">
                                        <span className="text-zinc-400">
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
                                          onClick={() =>
                                            openSeasonOverrideEditor(season)
                                          }
                                          className="font-semibold text-[#f59e0b]"
                                        >
                                          Lieu / prêt saison
                                        </button>
                                      </div>
                                    ) : (
                                      <div className="space-y-2">
                                        <label className="flex items-center justify-between text-[11px] text-zinc-300">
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
                                              className="w-full rounded-xl border border-[#27272a] bg-[#121216] px-2.5 py-1.5 text-[16px] text-white"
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
                                                  className="rounded-xl border border-[#27272a] bg-[#121216] px-2.5 py-1.5 text-[16px] text-white"
                                                />
                                                <input
                                                  type="date"
                                                  value={seasonLoanedAt}
                                                  onChange={(e) =>
                                                    setSeasonLoanedAt(
                                                      e.target.value,
                                                    )
                                                  }
                                                  className="rounded-xl border border-[#27272a] bg-[#121216] px-2.5 py-1.5 text-[16px] text-white"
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
                                            className="flex-1 rounded-xl border border-[#27272a] bg-zinc-900 py-1.5 text-[11px] font-semibold text-zinc-300"
                                          >
                                            Annuler
                                          </button>
                                          <button
                                            type="button"
                                            disabled={busy}
                                            onClick={() =>
                                              void handleSaveSeasonOverride(
                                                season.id,
                                              )
                                            }
                                            className="flex-1 rounded-xl bg-[#f59e0b] py-1.5 text-[11px] font-bold text-black"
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
        existingItems={items}
        suggestions={suggestions}
        onClose={() => setIsEditOpen(false)}
        onSave={handleSaveItem}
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
