'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Gift, Loader2, Menu, RefreshCw, User } from 'lucide-react';
import { ToastBanner, type ToastState } from '@/components/ToastBanner';
import {
  addDvdItemToPermList,
  addDvdItemToTempList,
  addRandomPoolItem,
  addWishlistItem,
  clearAllRandomPool,
  clearMemberRandomPool,
  createDvdBoxsetWithMovies,
  createDvdItem,
  createDvdItemsBatch,
  createDvdLocation,
  createDvdRoom,
  createPermList,
  createTempList,
  deleteDvdLocation,
  deleteDvdRoom,
  deletePermList,
  deleteTempList,
  deleteWishlistItem,
  dismissDvdWatchReviewPrompt,
  dvdStorageMode,
  importDvdData,
  logDvdWatches,
  mergeDvdSeriesSeasons,
  quickLogDvdWatch,
  removeDvdItemFromPermList,
  removeDvdItemFromTempList,
  removeRandomPoolItem,
  reorderDvdLocations,
  reorderDvdRooms,
  toggleRandomPoolItem,
  toggleWishlistPurchased,
  updateDvdItem,
  updateDvdLocation,
  updateDvdMember,
  updateDvdRoom,
  updateDvdWatchReview,
  updateMemberWishlistPin,
  updatePermList,
  updateTempListSettings,
  updateWishlistItem,
} from '@/lib/dvd/dataStore';
import { getTodayLocalDate } from '@/lib/dates';
import {
  buildFamilyPoolSummary,
  createCollectionFiltersFromSearchParams,
  createDefaultCollectionFilters,
  extractCatalogSuggestions,
  formatReadableDvdError,
  getWishlistSessionKey,
  isItemOrAnySeasonOut,
  readCollectionSortMode,
  wishlistItemToDvdPrefill,
} from '@/lib/dvd/domain';
import {
  DVD_STORAGE_KEYS,
  type DvdBackupPayload,
  type DvdBoxsetInput,
  type DvdCollectionFilters,
  type DvdItemInput,
  type DvdItemWithDetails,
  type DvdLogWatchPayload,
  type DvdMember,
  type DvdSeasonInput,
  type DvdSection,
  type DvdTab,
  type DvdWishlistInput,
  type DvdWishlistItem,
} from '@/lib/dvd/types';
import { useDvdSync } from '@/lib/dvd/useDvdSync';
import { DvdAddModal } from './DvdAddModal';
import { DvdBottomNav } from './DvdBottomNav';
import { DvdCollectionTab } from './DvdCollectionTab';
import { DvdListsTab } from './DvdListsTab';
import {
  DvdLogWatchModal,
  type DvdLogWatchTarget,
} from './DvdLogWatchModal';
import { DvdMenuDrawer } from './DvdMenuDrawer';
import {
  DVD_OFFLINE_WRITE_MESSAGE,
  DvdOfflineBadge,
  DvdOfflineNoCacheScreen,
} from './DvdOfflineUi';
import { DvdRandomTab } from './DvdRandomTab';
import { DvdReviewPromptBanner } from './DvdReviewPromptBanner';
import { DvdSettingsTab } from './DvdSettingsTab';
import { DvdShelvesTab } from './DvdShelvesTab';
import { DvdSidebar } from './DvdSidebar';
import { DvdCollectionPageSkeleton } from './DvdSkeletons';
import { DvdWishlistPinGate } from './DvdWishlistPinGate';
import { DvdWishlistView } from './DvdWishlistView';

function clearWishlistUnlockedSession(members: DvdMember[]): void {
  if (
    typeof window === 'undefined' ||
    typeof window.sessionStorage?.removeItem !== 'function'
  ) {
    return;
  }
  for (const m of members) {
    window.sessionStorage.removeItem(getWishlistSessionKey(m.id));
  }
}

export function DvdShell() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const searchParam = searchParams.get('search')?.trim() ?? '';
  const genreParam = searchParams.get('genre')?.trim() ?? '';
  const sectionParam = searchParams.get('section')?.trim() ?? '';

  const [activeSection, setActiveSection] = useState<DvdSection>(() =>
    sectionParam === 'wishlist' ? 'wishlist' : 'library',
  );
  const [menuOpen, setMenuOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<DvdTab>('collection');

  useEffect(() => {
    if (sectionParam === 'wishlist') {
      setActiveSection('wishlist');
    }
  }, [sectionParam]);

  const navigateSection = useCallback(
    (next: DvdSection) => {
      setActiveSection(next);
      if (next === 'wishlist') {
        router.replace('/dvd?section=wishlist', { scroll: false });
      } else if (sectionParam === 'wishlist') {
        router.replace('/dvd', { scroll: false });
      }
    },
    [router, sectionParam],
  );

  const {
    snapshot,
    loading,
    initError,
    isOffline,
    browserOnline,
    isSyncing,
    lastSyncedAt,
    wishlistLoaded,
    runInit,
    revalidate,
    refreshAfterMutation,
    refreshWishlist,
    forceSync,
  } = useDvdSync();

  const [dismissedPoolWarning, setDismissedPoolWarning] = useState(false);
  const [activeMemberId, setActiveMemberId] = useState<string>(() => {
    if (!snapshot || snapshot.members.length === 0) return '';
    const storedMemberId =
      typeof window !== 'undefined' &&
      typeof window.localStorage?.getItem === 'function'
        ? window.localStorage.getItem(DVD_STORAGE_KEYS.activeMemberId)
        : null;
    const match = snapshot.members.find((m) => m.id === storedMemberId);
    return match?.id ?? snapshot.members[0]?.id ?? '';
  });
  const [convertingWishlistItem, setConvertingWishlistItem] =
    useState<DvdWishlistItem | null>(null);

  const members = useMemo(() => snapshot?.members ?? [], [snapshot]);
  const rooms = useMemo(() => snapshot?.rooms ?? [], [snapshot]);
  const locations = useMemo(() => snapshot?.locations ?? [], [snapshot]);
  const items = useMemo(() => snapshot?.items ?? [], [snapshot]);
  const randomPool = useMemo(() => snapshot?.randomPool ?? [], [snapshot]);
  const tempLists = useMemo(() => snapshot?.tempLists ?? [], [snapshot]);
  const permLists = useMemo(() => snapshot?.permLists ?? [], [snapshot]);
  const wishlist = useMemo(() => snapshot?.wishlist ?? [], [snapshot]);

  const poolTableMissing = Boolean(snapshot?.poolTableMissing);
  const roomsTableMissing = Boolean(snapshot?.roomsTableMissing);
  const boxsetsTableMissing = Boolean(snapshot?.boxsetsTableMissing);
  const listsTablesMissing = Boolean(snapshot?.listsTablesMissing);
  const wishlistTableMissing = Boolean(snapshot?.wishlistTableMissing);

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

  // Charger la Wishlist fraîchement depuis Supabase uniquement en ligne (jamais cachée)
  useEffect(() => {
    if (
      activeSection === 'wishlist' &&
      dvdStorageMode === 'supabase' &&
      !isOffline &&
      snapshot
    ) {
      void refreshWishlist();
    }
  }, [activeSection, isOffline, snapshot, refreshWishlist]);

  const [filters, setFilters] = useState<DvdCollectionFilters>(() =>
    createCollectionFiltersFromSearchParams({
      search: searchParam,
      genre: genreParam,
    }),
  );

  useEffect(() => {
    const savedSort = readCollectionSortMode();
    if (savedSort !== 'title_asc') {
      setFilters((prev) =>
        prev.sortBy === savedSort ? prev : { ...prev, sortBy: savedSort },
      );
    }
  }, []);

  useEffect(() => {
    if (!searchParam && !genreParam) return;
    setFilters((prev) => ({
      ...createCollectionFiltersFromSearchParams({
        search: searchParam,
        genre: genreParam,
      }),
      sortBy: prev.sortBy,
    }));
    setActiveTab('collection');
  }, [searchParam, genreParam]);

  // Modals
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [logWatchTarget, setLogWatchTarget] =
    useState<DvdLogWatchTarget | null>(null);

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

  const refreshSnapshot = useCallback(async () => {
    await refreshAfterMutation();
  }, [refreshAfterMutation]);

  const handleSelectMemberFromSettings = useCallback(
    (id: string) => {
      // Never ask for a PIN when switching member in DVDthèque,
      // but always re-lock Wishlist access for the new member.
      clearWishlistUnlockedSession(members);
      setActiveMemberId(id);
      if (
        typeof window !== 'undefined' &&
        typeof window.localStorage?.setItem === 'function'
      ) {
        window.localStorage.setItem(DVD_STORAGE_KEYS.activeMemberId, id);
      }
      navigateSection('library');
      setActiveTab('collection');
    },
    [members, navigateSection],
  );

  const activeMember = useMemo(
    () => members.find((m) => m.id === activeMemberId) ?? members[0] ?? null,
    [members, activeMemberId],
  );

  const suggestions = useMemo(
    () => extractCatalogSuggestions(items),
    [items],
  );

  const outItemCount = useMemo(
    () => items.filter(isItemOrAnySeasonOut).length,
    [items],
  );

  const activeMemberPoolItemIds = useMemo(() => {
    const set = new Set<string>();
    if (!activeMember) return set;
    for (const p of randomPool) {
      if (p.member_id === activeMember.id) set.add(p.item_id);
    }
    return set;
  }, [randomPool, activeMember]);

  const poolCountByItemId = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of randomPool) {
      map.set(p.item_id, (map.get(p.item_id) ?? 0) + 1);
    }
    return map;
  }, [randomPool]);

  const poolUniqueItemCount = useMemo(
    () => buildFamilyPoolSummary(randomPool, items, members).entries.length,
    [randomPool, items, members],
  );

  // Handlers
  const handleResetFilters = useCallback(() => {
    setFilters((prev) => ({
      ...createDefaultCollectionFilters(),
      sortBy: prev.sortBy,
    }));
    if (searchParam || genreParam) {
      router.replace('/dvd', { scroll: false });
    }
  }, [router, searchParam, genreParam]);

  const handleOpenDetail = useCallback(
    (itemId: string) => {
      router.push(`/dvd/${encodeURIComponent(itemId)}`);
    },
    [router],
  );

  const handleCreateItem = useCallback(
    async (input: DvdItemInput) => {
      try {
        await createDvdItem(input);
        if (convertingWishlistItem) {
          await deleteWishlistItem(convertingWishlistItem.id);
          setConvertingWishlistItem(null);
        }
        await refreshSnapshot();
        notify(`« ${input.title_fr} » ajouté.`);
      } catch (err) {
        notify(formatReadableDvdError(err), 'error');
        throw err;
      }
    },
    [convertingWishlistItem, refreshSnapshot, notify],
  );

  const handleConvertStreamingItem = useCallback(
    async (existingId: string, input: DvdItemInput) => {
      try {
        await updateDvdItem(existingId, input);
        if (convertingWishlistItem) {
          await deleteWishlistItem(convertingWishlistItem.id);
          setConvertingWishlistItem(null);
        }
        await refreshSnapshot();
        notify(`« ${input.title_fr} » converti en physique.`);
      } catch (err) {
        notify(formatReadableDvdError(err), 'error');
        throw err;
      }
    },
    [convertingWishlistItem, refreshSnapshot, notify],
  );

  const handleMergeSeriesSeasons = useCallback(
    async (existingSeriesId: string, seasons: DvdSeasonInput[]) => {
      try {
        const updated = await mergeDvdSeriesSeasons(existingSeriesId, seasons);
        if (convertingWishlistItem) {
          await deleteWishlistItem(convertingWishlistItem.id);
          setConvertingWishlistItem(null);
        }
        await refreshSnapshot();
        notify(
          `${seasons.length} saison${seasons.length > 1 ? 's' : ''} fusionnée${seasons.length > 1 ? 's' : ''} sur « ${updated.title_fr} ».`,
        );
      } catch (err) {
        notify(formatReadableDvdError(err), 'error');
        throw err;
      }
    },
    [convertingWishlistItem, refreshSnapshot, notify],
  );

  const handleCreateBatch = useCallback(
    async (inputs: DvdItemInput[]) => {
      try {
        await createDvdItemsBatch(inputs);
        await refreshSnapshot();
        notify(
          `${inputs.length} œuvre${inputs.length > 1 ? 's' : ''} importée${
            inputs.length > 1 ? 's' : ''
          }.`,
        );
      } catch (err) {
        notify(formatReadableDvdError(err), 'error');
        throw err;
      }
    },
    [refreshSnapshot, notify],
  );

  const handleCreateBoxset = useCallback(
    async (boxset: DvdBoxsetInput, movies: DvdItemInput[]) => {
      try {
        await createDvdBoxsetWithMovies(boxset, movies);
        await refreshSnapshot();
        notify(
          `Coffret créé avec ${movies.length} film${movies.length > 1 ? 's' : ''}.`,
        );
      } catch (err) {
        notify(formatReadableDvdError(err), 'error');
        throw err;
      }
    },
    [refreshSnapshot, notify],
  );

  const handleUpdateMember = useCallback(
    async (id: string, patch: { name: string; color: string }) => {
      try {
        await updateDvdMember(id, patch);
        await refreshSnapshot();
        notify('Profil membre mis à jour.');
      } catch (err) {
        notify(formatReadableDvdError(err), 'error');
      }
    },
    [refreshSnapshot, notify],
  );

  const handleUpdateMemberWishlistPin = useCallback(
    async (memberId: string, pin: string | null) => {
      try {
        await updateMemberWishlistPin(memberId, pin);
        if (
          typeof window !== 'undefined' &&
          typeof window.sessionStorage?.removeItem === 'function'
        ) {
          window.sessionStorage.removeItem(getWishlistSessionKey(memberId));
        }
        await refreshSnapshot();
        notify(
          pin ? 'PIN Wishlist enregistré.' : 'PIN Wishlist retiré.',
        );
      } catch (err) {
        notify(formatReadableDvdError(err), 'error');
      }
    },
    [refreshSnapshot, notify],
  );

  // Wishlist handlers
  const handleAddWishlistItem = useCallback(
    async (input: DvdWishlistInput) => {
      try {
        await addWishlistItem(input);
        await refreshWishlist();
        notify(`« ${input.title_fr} » ajouté à la wishlist.`);
      } catch (err) {
        notify(formatReadableDvdError(err), 'error');
        throw err;
      }
    },
    [refreshWishlist, notify],
  );

  const handleUpdateWishlistItem = useCallback(
    async (id: string, patch: Partial<DvdWishlistInput>) => {
      try {
        await updateWishlistItem(id, patch);
        await refreshWishlist();
        notify('Article wishlist mis à jour.');
      } catch (err) {
        notify(formatReadableDvdError(err), 'error');
        throw err;
      }
    },
    [refreshWishlist, notify],
  );

  const handleDeleteWishlistItem = useCallback(
    async (id: string) => {
      try {
        await deleteWishlistItem(id);
        await refreshWishlist();
        notify('Article retiré de la wishlist.');
      } catch (err) {
        notify(formatReadableDvdError(err), 'error');
      }
    },
    [refreshWishlist, notify],
  );

  const handleToggleWishlistPurchased = useCallback(
    async (id: string, purchased: boolean) => {
      if (!activeMember) return;
      try {
        await toggleWishlistPurchased(id, activeMember.id, purchased);
        await refreshWishlist();
        notify(
          purchased ? 'Marqué acheté · Chut !' : 'Statut acheté retiré.',
        );
      } catch (err) {
        notify(formatReadableDvdError(err), 'error');
      }
    },
    [activeMember, refreshWishlist, notify],
  );

  const handleConvertWishlistToCollection = useCallback(
    (wishItem: DvdWishlistItem) => {
      setConvertingWishlistItem(wishItem);
      setAddModalOpen(true);
    },
    [],
  );

  const handleCreateRoom = useCallback(
    async (input: { name: string }) => {
      try {
        await createDvdRoom(input);
        await refreshSnapshot();
        notify(`Pièce « ${input.name} » ajoutée.`);
      } catch (err) {
        notify(formatReadableDvdError(err), 'error');
      }
    },
    [refreshSnapshot, notify],
  );

  const handleUpdateRoom = useCallback(
    async (id: string, patch: { name?: string }) => {
      try {
        await updateDvdRoom(id, patch);
        await refreshSnapshot();
        notify('Pièce mise à jour.');
      } catch (err) {
        notify(formatReadableDvdError(err), 'error');
      }
    },
    [refreshSnapshot, notify],
  );

  const handleReorderRooms = useCallback(
    async (orderedIds: string[]) => {
      try {
        await reorderDvdRooms(orderedIds);
        await refreshSnapshot();
      } catch (err) {
        notify(formatReadableDvdError(err), 'error');
      }
    },
    [refreshSnapshot, notify],
  );

  const handleDeleteRoom = useCallback(
    async (id: string) => {
      try {
        await deleteDvdRoom(id);
        await refreshSnapshot();
        notify('Pièce supprimée.');
      } catch (err) {
        notify(formatReadableDvdError(err), 'error');
      }
    },
    [refreshSnapshot, notify],
  );

  const handleCreateLocation = useCallback(
    async (input: {
      name: string;
      shelf_count: number;
      room_id: string | null;
    }) => {
      try {
        await createDvdLocation(input);
        await refreshSnapshot();
        notify(`Étagère « ${input.name} » ajoutée.`);
      } catch (err) {
        notify(formatReadableDvdError(err), 'error');
      }
    },
    [refreshSnapshot, notify],
  );

  const handleUpdateLocation = useCallback(
    async (
      id: string,
      patch: { name?: string; shelf_count?: number; room_id?: string | null },
    ) => {
      try {
        await updateDvdLocation(id, patch);
        await refreshSnapshot();
        notify('Étagère mise à jour.');
      } catch (err) {
        notify(formatReadableDvdError(err), 'error');
      }
    },
    [refreshSnapshot, notify],
  );

  const handleReorderLocations = useCallback(
    async (orderedIds: string[]) => {
      try {
        await reorderDvdLocations(orderedIds);
        await refreshSnapshot();
      } catch (err) {
        notify(formatReadableDvdError(err), 'error');
      }
    },
    [refreshSnapshot, notify],
  );

  const handleDeleteLocation = useCallback(
    async (id: string) => {
      try {
        await deleteDvdLocation(id);
        await refreshSnapshot();
        notify('Étagère supprimée.');
      } catch (err) {
        notify(formatReadableDvdError(err), 'error');
      }
    },
    [refreshSnapshot, notify],
  );

  const handleImportBackup = useCallback(
    async (payload: DvdBackupPayload) => {
      try {
        await importDvdData(payload);
        await refreshSnapshot();
        notify('Sauvegarde JSON restaurée.');
      } catch (err) {
        notify(formatReadableDvdError(err), 'error');
      }
    },
    [refreshSnapshot, notify],
  );

  const handleToggleRandomPool = useCallback(
    async (itemId: string) => {
      if (!activeMember) return;
      try {
        const res = await toggleRandomPoolItem(itemId, activeMember.id);
        await refreshSnapshot();
        notify(
          res.inPool
            ? `Ajouté au tirage de ${activeMember.name}.`
            : `Retiré du tirage de ${activeMember.name}.`,
        );
      } catch (err) {
        notify(formatReadableDvdError(err), 'error');
      }
    },
    [activeMember, refreshSnapshot, notify],
  );

  const handleAddRandomPool = useCallback(
    async (itemId: string) => {
      if (!activeMember) return;
      try {
        await addRandomPoolItem(itemId, activeMember.id);
        await refreshSnapshot();
        notify(`Ajouté au tirage de ${activeMember.name}.`);
      } catch (err) {
        notify(formatReadableDvdError(err), 'error');
      }
    },
    [activeMember, refreshSnapshot, notify],
  );

  const handleRemoveRandomPool = useCallback(
    async (itemId: string) => {
      if (!activeMember) return;
      try {
        await removeRandomPoolItem(itemId, activeMember.id);
        await refreshSnapshot();
        notify(`Retiré du tirage de ${activeMember.name}.`);
      } catch (err) {
        notify(formatReadableDvdError(err), 'error');
      }
    },
    [activeMember, refreshSnapshot, notify],
  );

  const handleClearMemberPool = useCallback(async () => {
    if (!activeMember) return;
    try {
      await clearMemberRandomPool(activeMember.id);
      await refreshSnapshot();
      notify(`Sélection de ${activeMember.name} vidée.`);
    } catch (err) {
      notify(formatReadableDvdError(err), 'error');
    }
  }, [activeMember, refreshSnapshot, notify]);

  const handleClearAllPool = useCallback(async () => {
    try {
      await clearAllRandomPool();
      await refreshSnapshot();
      notify('Sélection famille entièrement vidée.');
    } catch (err) {
      notify(formatReadableDvdError(err), 'error');
    }
  }, [refreshSnapshot, notify]);

  // Temporary lists handlers (strictly separate from permanent lists)
  const handleCreateTempList = useCallback(
    async (input: {
      name: string;
      member_ids: string[];
      hide_authors: boolean;
    }) => {
      try {
        await createTempList({
          name: input.name,
          owner_member_id: activeMember?.id ?? null,
          member_ids: input.member_ids,
          hide_authors: input.hide_authors,
        });
        await refreshSnapshot();
        notify(`Liste temporaire « ${input.name} » créée.`);
      } catch (err) {
        notify(formatReadableDvdError(err), 'error');
        throw err;
      }
    },
    [activeMember, refreshSnapshot, notify],
  );

  const handleUpdateTempListSettings = useCallback(
    async (
      listId: string,
      patch: { name?: string; hide_authors?: boolean; member_ids?: string[] },
    ) => {
      if (!activeMember) return;
      try {
        await updateTempListSettings(listId, activeMember.id, patch);
        await refreshSnapshot();
        notify('Paramètres de la liste mis à jour.');
      } catch (err) {
        notify(formatReadableDvdError(err), 'error');
        throw err;
      }
    },
    [activeMember, refreshSnapshot, notify],
  );

  const handleDeleteTempList = useCallback(
    async (listId: string) => {
      try {
        await deleteTempList(listId);
        await refreshSnapshot();
        notify('Liste temporaire supprimée.');
      } catch (err) {
        notify(formatReadableDvdError(err), 'error');
      }
    },
    [refreshSnapshot, notify],
  );

  const handleAddItemToTempList = useCallback(
    async (listId: string, itemId: string) => {
      try {
        await addDvdItemToTempList(listId, itemId, activeMember?.id ?? null);
        await refreshSnapshot();
        notify('Ajouté à la liste temporaire.');
      } catch (err) {
        notify(formatReadableDvdError(err), 'error');
      }
    },
    [activeMember, refreshSnapshot, notify],
  );

  const handleRemoveItemFromTempList = useCallback(
    async (listId: string, itemId: string) => {
      try {
        await removeDvdItemFromTempList(listId, itemId);
        await refreshSnapshot();
        notify('Retiré de la liste temporaire.');
      } catch (err) {
        notify(formatReadableDvdError(err), 'error');
      }
    },
    [refreshSnapshot, notify],
  );

  // Permanent lists handlers (strictly separate from temporary lists)
  const handleCreatePermList = useCallback(
    async (input: { name: string }) => {
      try {
        await createPermList({
          name: input.name,
          owner_member_id: activeMember?.id ?? null,
        });
        await refreshSnapshot();
        notify(`Liste permanente « ${input.name} » créée.`);
      } catch (err) {
        notify(formatReadableDvdError(err), 'error');
        throw err;
      }
    },
    [activeMember, refreshSnapshot, notify],
  );

  const handleUpdatePermList = useCallback(
    async (listId: string, patch: { name: string }) => {
      try {
        await updatePermList(listId, patch);
        await refreshSnapshot();
        notify('Liste permanente renommée.');
      } catch (err) {
        notify(formatReadableDvdError(err), 'error');
        throw err;
      }
    },
    [refreshSnapshot, notify],
  );

  const handleDeletePermList = useCallback(
    async (listId: string) => {
      try {
        await deletePermList(listId);
        await refreshSnapshot();
        notify('Liste permanente supprimée.');
      } catch (err) {
        notify(formatReadableDvdError(err), 'error');
      }
    },
    [refreshSnapshot, notify],
  );

  const handleAddItemToPermList = useCallback(
    async (listId: string, itemId: string) => {
      try {
        await addDvdItemToPermList(listId, itemId, activeMember?.id ?? null);
        await refreshSnapshot();
        notify('Ajouté à la liste permanente.');
      } catch (err) {
        notify(formatReadableDvdError(err), 'error');
      }
    },
    [activeMember, refreshSnapshot, notify],
  );

  const handleRemoveItemFromPermList = useCallback(
    async (listId: string, itemId: string) => {
      try {
        await removeDvdItemFromPermList(listId, itemId);
        await refreshSnapshot();
        notify('Retiré de la liste permanente.');
      } catch (err) {
        notify(formatReadableDvdError(err), 'error');
      }
    },
    [refreshSnapshot, notify],
  );

  const handleQuickLogWatch = useCallback(
    async (
      itemId: string,
      seasonId: string | null = null,
      episodeNumber: number | null = null,
    ) => {
      if (!activeMember) return;
      try {
        await quickLogDvdWatch(
          itemId,
          activeMember.id,
          getTodayLocalDate(),
          seasonId,
          episodeNumber,
        );
        await refreshSnapshot();
        notify(`Visionnage enregistré pour ${activeMember.name}.`);
      } catch (err) {
        notify(formatReadableDvdError(err), 'error');
      }
    },
    [activeMember, refreshSnapshot, notify],
  );

  const handleLogWatches = useCallback(
    async (payload: DvdLogWatchPayload) => {
      try {
        await logDvdWatches(payload);
        await refreshSnapshot();
        notify(
          payload.member_ids.length > 1
            ? `Visionnage enregistré pour ${payload.member_ids.length} membres.`
            : 'Visionnage enregistré.',
        );
      } catch (err) {
        notify(formatReadableDvdError(err), 'error');
        throw err;
      }
    },
    [refreshSnapshot, notify],
  );

  const handleSaveWatchReview = useCallback(
    async (
      watchId: string,
      patch: { rating: number | null; comment: string | null },
    ) => {
      try {
        await updateDvdWatchReview(watchId, patch);
        await refreshSnapshot();
        notify('Note / commentaire enregistré.');
      } catch (err) {
        notify(formatReadableDvdError(err), 'error');
      }
    },
    [refreshSnapshot, notify],
  );

  const handleDismissReviewPrompt = useCallback(
    async (watchId: string) => {
      try {
        await dismissDvdWatchReviewPrompt(watchId);
        await refreshSnapshot();
      } catch (err) {
        notify(formatReadableDvdError(err), 'error');
      }
    },
    [refreshSnapshot, notify],
  );

  const openLogWatchForTarget = useCallback(
    (
      item: DvdItemWithDetails,
      options?: {
        seasonId?: string | null;
        episodeNumber?: number | null;
        subtitle?: string;
        isRewatch?: boolean;
      },
    ) => {
      if (isOffline) {
        notify(DVD_OFFLINE_WRITE_MESSAGE, 'error');
        return;
      }
      setLogWatchTarget({
        itemId: item.id,
        title: item.title_fr,
        subtitle: options?.subtitle,
        seasonId: options?.seasonId ?? null,
        episodeNumber: options?.episodeNumber ?? null,
        isRewatch: options?.isRewatch,
        isInRandomPool: (poolCountByItemId.get(item.id) ?? 0) > 0,
      });
    },
    [isOffline, notify, poolCountByItemId],
  );

  const handleOpenAdd = useCallback(() => {
    if (isOffline) {
      notify(DVD_OFFLINE_WRITE_MESSAGE, 'error');
      return;
    }
    setConvertingWishlistItem(null);
    setAddModalOpen(true);
  }, [isOffline, notify]);

  if (initError) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg-app)] px-4 py-10 text-[var(--text-primary)]">
        <div className="w-full max-w-md space-y-4 rounded-3xl border border-red-500/40 bg-[var(--bg-card)] p-5 shadow-2xl">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-red-500/15 text-red-600 dark:text-red-400">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-sm font-bold text-[var(--text-primary)]">
                Connexion Supabase impossible
              </h1>
              <p className="text-[11px] text-[var(--text-secondary)]">
                Impossible d&apos;initialiser DVDthèque Famille.
              </p>
            </div>
          </div>

          <div className="break-words rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 font-mono text-[11px] leading-relaxed text-red-700 dark:text-red-300">
            {initError}
          </div>

          <p className="text-[11px] leading-relaxed text-[var(--text-secondary)]">
            Exécutez{' '}
            <code className="text-zinc-800 dark:text-zinc-200">
              supabase/migrations/20261226_create_dvd_tables.sql
            </code>{' '}
            (et si besoin{' '}
            <code className="text-zinc-800 dark:text-zinc-200">
              supabase/migrations/20261226_add_dvd_random_pool.sql
            </code>
            ) dans le SQL Editor de Supabase si les tables{' '}
            <code className="text-zinc-800 dark:text-zinc-200">dvd_*</code> n&apos;existent pas
            encore.
          </p>

          <button
            type="button"
            onClick={() => void runInit()}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#f59e0b] py-2.5 text-xs font-bold text-black transition active:scale-[0.99]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Réessayer
          </button>
        </div>
      </div>
    );
  }

  if (loading && !snapshot) {
    return <DvdCollectionPageSkeleton />;
  }

  if (isOffline && !snapshot) {
    return (
      <DvdOfflineNoCacheScreen
        isSyncing={isSyncing}
        onRetry={() => void runInit()}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[var(--bg-app)] text-[var(--text-primary)] md:flex">
      <ToastBanner toast={toast} />

      <DvdMenuDrawer
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        activeSection={activeSection}
        onSelectSection={(sec) => {
          navigateSection(sec);
        }}
        activeMember={activeMember}
        onOpenSettings={() => {
          navigateSection('library');
          setActiveTab('settings');
        }}
        itemCount={items.length}
        wishlistCount={wishlist.length}
        isOffline={isOffline}
        wishlistLoaded={wishlistLoaded}
      />

      {activeSection === 'wishlist' ? (
        <div className="min-w-0 flex-1">
          <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[#f4f4f5]/85 dark:bg-[#09090b]/85 px-3.5 py-2.5 backdrop-blur-md safe-pt md:px-6">
            <div className="mx-auto flex max-w-5xl items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setMenuOpen(true)}
                  aria-label="Ouvrir le menu"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] text-zinc-800 dark:text-zinc-200 transition hover:border-[#f59e0b]/60 hover:text-[var(--text-primary)]"
                >
                  <Menu className="h-4 w-4" />
                </button>
                <div className="flex min-w-0 items-center gap-2">
                  <Gift className="h-4 w-4 shrink-0 text-amber-700 dark:text-[#f59e0b]" />
                  <h1 className="truncate text-sm font-bold text-[var(--text-primary)] md:text-base">
                    Wishlist famille
                  </h1>
                </div>
                {isOffline && (
                  <DvdOfflineBadge
                    compact
                    lastSyncedAt={lastSyncedAt}
                    isSyncing={isSyncing}
                    onRetrySync={revalidate}
                  />
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  navigateSection('library');
                  setActiveTab('settings');
                }}
                aria-label="Ouvrir Réglages pour changer de membre"
                className="inline-flex max-w-[150px] items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1.5 text-[11px] font-semibold text-zinc-800 dark:text-zinc-200 transition active:scale-95 hover:border-[#f59e0b]/60"
              >
                {activeMember ? (
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: activeMember.color }}
                  />
                ) : (
                  <User className="h-3 w-3 shrink-0 text-[var(--text-secondary)]" />
                )}
                <span className="truncate">
                  {activeMember?.name ?? 'Membre'}
                </span>
              </button>
            </div>
          </header>

          <main className="mx-auto w-full max-w-5xl px-3.5 pt-4 pb-[calc(env(safe-area-inset-bottom)+1rem)] md:px-6 md:pt-6">
            {wishlistTableMissing && (
              <div className="mb-4 flex items-start gap-2 rounded-2xl border border-[#f59e0b]/40 bg-[#f59e0b]/10 px-3.5 py-2.5 text-[11px] leading-relaxed text-amber-800 dark:text-amber-200">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-[#f59e0b]" />
                <span>
                  Migration Supabase en attente :{' '}
                  <code className="text-[var(--text-primary)]">
                    supabase/migrations/20261227_add_dvd_wishlist.sql
                  </code>
                </span>
              </div>
            )}

            <DvdWishlistPinGate
              activeMember={activeMember}
              isOffline={isOffline}
              onBackToLibrary={() => navigateSection('library')}
              onOpenSettings={() => {
                navigateSection('library');
                setActiveTab('settings');
              }}
            >
              <DvdWishlistView
                wishlist={wishlist}
                existingItems={items}
                members={members}
                activeMember={activeMember}
                suggestions={suggestions}
                isOffline={isOffline}
                onAddWishlistItem={handleAddWishlistItem}
                onUpdateWishlistItem={handleUpdateWishlistItem}
                onDeleteWishlistItem={handleDeleteWishlistItem}
                onTogglePurchased={handleToggleWishlistPurchased}
                onConvertToCollection={handleConvertWishlistToCollection}
                onNotify={notify}
              />
            </DvdWishlistPinGate>
          </main>
        </div>
      ) : (
        <>
          {/* Barre latérale gauche compacte (Tablette & Desktop >= md) */}
          <DvdSidebar
            activeTab={activeTab}
            onSelectTab={setActiveTab}
            activeMember={activeMember}
            itemCount={items.length}
            outCount={outItemCount}
            poolItemCount={poolUniqueItemCount}
            isOffline={isOffline}
            isSyncing={isSyncing}
            lastSyncedAt={lastSyncedAt}
            onRetrySync={revalidate}
            onOpenAdd={handleOpenAdd}
            onOpenMenu={() => setMenuOpen(true)}
          />

          <div className="min-w-0 flex-1">
            {/* Header sticky mobile (< md) */}
            <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[#f4f4f5]/85 dark:bg-[#09090b]/85 px-3.5 py-2.5 backdrop-blur-md safe-pt md:hidden">
              <div className="mx-auto flex max-w-4xl items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setMenuOpen(true)}
                    aria-label="Ouvrir le menu"
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] text-zinc-800 dark:text-zinc-200 transition hover:border-[#f59e0b]/60 hover:text-[var(--text-primary)]"
                  >
                    <Menu className="h-4 w-4" />
                  </button>
                  <h1 className="truncate text-sm font-bold text-[var(--text-primary)]">
                    {activeTab === 'collection'
                      ? 'DVDthèque'
                      : activeTab === 'shelves'
                        ? 'Étagères'
                        : activeTab === 'random'
                          ? 'Au hasard'
                          : activeTab === 'lists'
                            ? 'Listes'
                            : 'Réglages'}
                  </h1>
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
                </div>

                <button
                  type="button"
                  onClick={() => setActiveTab('settings')}
                  aria-label="Ouvrir Réglages pour changer de membre"
                  className="inline-flex max-w-[150px] items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1.5 text-[11px] font-semibold text-zinc-800 dark:text-zinc-200 transition active:scale-95 hover:border-[#f59e0b]/60"
                >
                  {activeMember ? (
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: activeMember.color }}
                    />
                  ) : (
                    <User className="h-3 w-3 shrink-0 text-[var(--text-secondary)]" />
                  )}
                  <span className="truncate">
                    {activeMember?.name ?? 'Membre'}
                  </span>
                </button>
              </div>
            </header>

            {/* Main content */}
            <main className="mx-auto w-full max-w-7xl px-3.5 pb-28 pt-4 md:px-6 md:pb-10 md:pt-6 lg:px-8">
              {activeTab === 'collection' && (
                <DvdReviewPromptBanner
                  items={items}
                  members={members}
                  activeMember={activeMember}
                  isOffline={isOffline}
                  onSaveReview={handleSaveWatchReview}
                  onDismiss={handleDismissReviewPrompt}
                />
              )}

              {(poolTableMissing ||
                roomsTableMissing ||
                boxsetsTableMissing ||
                listsTablesMissing ||
                wishlistTableMissing) &&
                !dismissedPoolWarning && (
                  <div className="mb-4 flex items-start justify-between gap-3 rounded-2xl border border-[#f59e0b]/40 bg-[#f59e0b]/10 px-3.5 py-2.5 text-[11px] leading-relaxed text-amber-800 dark:text-amber-200">
                    <div className="flex items-start gap-2">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-[#f59e0b]" />
                      <span>
                        Migration Supabase en attente :{' '}
                        {boxsetsTableMissing && (
                          <>
                            <code className="text-[var(--text-primary)]">
                              20261231_add_dvd_boxsets.sql
                            </code>{' '}
                          </>
                        )}
                        {roomsTableMissing && (
                          <>
                            <code className="text-[var(--text-primary)]">
                              20261226_add_dvd_rooms.sql
                            </code>{' '}
                          </>
                        )}
                        {poolTableMissing && (
                          <>
                            <code className="text-[var(--text-primary)]">
                              20261226_add_dvd_random_pool.sql
                            </code>{' '}
                          </>
                        )}
                        {listsTablesMissing && (
                          <>
                            <code className="text-[var(--text-primary)]">
                              20261227_add_dvd_lists.sql
                            </code>{' '}
                          </>
                        )}
                        {wishlistTableMissing && (
                          <>
                            <code className="text-[var(--text-primary)]">
                              20261227_add_dvd_wishlist.sql
                            </code>
                          </>
                        )}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setDismissedPoolWarning(true)}
                      className="shrink-0 rounded-lg px-2 py-0.5 text-[10px] font-semibold text-amber-700 hover:bg-amber-500/15 dark:text-amber-300 dark:hover:bg-black/30"
                    >
                      Fermer
                    </button>
                  </div>
                )}

              {activeTab === 'collection' && (
                <DvdCollectionTab
                  items={items}
                  rooms={rooms}
                  locations={locations}
                  members={members}
                  activeMember={activeMember}
                  suggestions={suggestions}
                  filters={filters}
                  onChangeFilters={setFilters}
                  onResetFilters={handleResetFilters}
                  outItemCount={outItemCount}
                  activeMemberPoolItemIds={activeMemberPoolItemIds}
                  poolCountByItemId={poolCountByItemId}
                  isOffline={isOffline}
                  onToggleRandomPool={(id) => void handleToggleRandomPool(id)}
                  onOpenDetail={handleOpenDetail}
                  onOpenAdd={handleOpenAdd}
                />
              )}

              {activeTab === 'shelves' && (
                <DvdShelvesTab
                  items={items}
                  rooms={rooms}
                  locations={locations}
                  onOpenSettings={() => setActiveTab('settings')}
                />
              )}

              {activeTab === 'random' && (
                <DvdRandomTab
                  items={items}
                  rooms={rooms}
                  locations={locations}
                  members={members}
                  activeMember={activeMember}
                  randomPool={randomPool}
                  suggestions={suggestions}
                  isOffline={isOffline}
                  onAddToPool={handleAddRandomPool}
                  onRemoveFromPool={handleRemoveRandomPool}
                  onClearMemberPool={handleClearMemberPool}
                  onClearAllPool={handleClearAllPool}
                  onQuickLogWatch={(itemId) => handleQuickLogWatch(itemId)}
                  onOpenLogWatchModal={(it) => openLogWatchForTarget(it)}
                />
              )}

              {activeTab === 'lists' && (
                <DvdListsTab
                  items={items}
                  members={members}
                  activeMember={activeMember}
                  tempLists={tempLists}
                  permLists={permLists}
                  activeMemberPoolItemIds={activeMemberPoolItemIds}
                  poolCountByItemId={poolCountByItemId}
                  isOffline={isOffline}
                  onToggleRandomPool={(id) => void handleToggleRandomPool(id)}
                  onCreateTempList={handleCreateTempList}
                  onUpdateTempListSettings={handleUpdateTempListSettings}
                  onDeleteTempList={handleDeleteTempList}
                  onAddItemToTempList={handleAddItemToTempList}
                  onRemoveItemFromTempList={handleRemoveItemFromTempList}
                  onCreatePermList={handleCreatePermList}
                  onUpdatePermList={handleUpdatePermList}
                  onDeletePermList={handleDeletePermList}
                  onAddItemToPermList={handleAddItemToPermList}
                  onRemoveItemFromPermList={handleRemoveItemFromPermList}
                />
              )}

              {activeTab === 'settings' && (
                <div className="mx-auto max-w-2xl">
                  <DvdSettingsTab
                    items={items}
                    members={members}
                    activeMemberId={activeMember?.id ?? ''}
                    onSelectActiveMember={handleSelectMemberFromSettings}
                    rooms={rooms}
                    locations={locations}
                    isOffline={isOffline}
                    browserOnline={browserOnline}
                    isSyncing={isSyncing}
                    lastSyncedAt={lastSyncedAt}
                    onForceSync={forceSync}
                    cachedSnapshot={snapshot}
                    onUpdateMember={handleUpdateMember}
                    onUpdateMemberWishlistPin={handleUpdateMemberWishlistPin}
                    onCreateRoom={handleCreateRoom}
                    onUpdateRoom={handleUpdateRoom}
                    onReorderRooms={handleReorderRooms}
                    onDeleteRoom={handleDeleteRoom}
                    onCreateLocation={handleCreateLocation}
                    onUpdateLocation={handleUpdateLocation}
                    onReorderLocations={handleReorderLocations}
                    onDeleteLocation={handleDeleteLocation}
                    onImportBackup={handleImportBackup}
                    onNotify={notify}
                  />
                </div>
              )}
            </main>
          </div>

          <DvdBottomNav
            activeTab={activeTab}
            onSelectTab={setActiveTab}
            outCount={outItemCount}
            poolItemCount={poolUniqueItemCount}
          />
        </>
      )}

      <DvdLogWatchModal
        target={logWatchTarget}
        members={members}
        activeMember={activeMember}
        onClose={() => setLogWatchTarget(null)}
        onSubmit={handleLogWatches}
      />

      <DvdAddModal
        open={addModalOpen}
        rooms={rooms}
        locations={locations}
        members={members}
        activeMemberId={activeMember?.id ?? null}
        existingItems={items}
        suggestions={suggestions}
        initialPrefill={
          convertingWishlistItem
            ? wishlistItemToDvdPrefill(convertingWishlistItem)
            : null
        }
        prefillBannerText={
          convertingWishlistItem
            ? `Pré-rempli depuis la wishlist (« ${convertingWishlistItem.title_fr} ») — l'article sera retiré de la wishlist à l'enregistrement.`
            : null
        }
        onClose={() => {
          setAddModalOpen(false);
          setConvertingWishlistItem(null);
        }}
        onCreateItem={handleCreateItem}
        onConvertStreamingItem={handleConvertStreamingItem}
        onMergeSeriesSeasons={handleMergeSeriesSeasons}
        onCreateBatch={handleCreateBatch}
        onCreateBoxset={handleCreateBoxset}
        onNotify={notify}
      />
    </div>
  );
}
