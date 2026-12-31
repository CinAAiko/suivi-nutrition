'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRightLeft,
  Check,
  Edit3,
  Film,
  Gift,
  RefreshCw,
  ShoppingBag,
  Star,
  Trash2,
  Tv,
  X,
} from 'lucide-react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { ToastBanner, type ToastState } from '@/components/ToastBanner';
import {
  createDvdBoxsetWithMovies,
  createDvdItem,
  deleteWishlistItem,
  dvdStorageMode,
  getDvdSnapshot,
  mergeDvdSeriesSeasons,
  toggleWishlistPurchased,
  updateDvdItem,
  updateWishlistItem,
} from '@/lib/dvd/dataStore';
import {
  extractCatalogSuggestions,
  findProbableDuplicate,
  formatDuration,
  formatReadableDvdError,
  getWishlistItemVisibility,
  wishlistItemToDvdPrefill,
} from '@/lib/dvd/domain';
import { isNetworkOrOfflineError } from '@/lib/dvd/offlineCache';
import {
  DVD_STORAGE_KEYS,
  DVD_SUGGESTED_LANGUAGES,
  type DvdBoxsetInput,
  type DvdItemInput,
  type DvdItemWithDetails,
  type DvdLocation,
  type DvdMember,
  type DvdRoom,
  type DvdSeasonInput,
  type DvdWishlistItem,
} from '@/lib/dvd/types';
import { supabaseConfigError } from '@/lib/supabase';
import { DvdAddModal } from './DvdAddModal';
import { DvdWishlistOfflineScreen } from './DvdOfflineUi';
import { DvdPoster } from './DvdPoster';
import {
  PASTEL_AMBER_CLASS,
  WishlistFormFields,
  applyTmdbMappedToForm,
  itemToWishlistForm,
  wishlistFormToDraftData,
  type WishlistFormState,
} from './DvdWishlistFormFields';
import { DvdWishlistPinGate } from './DvdWishlistPinGate';

interface DvdWishlistDetailPageClientProps {
  wishlistId: string;
}

export function DvdWishlistDetailPageClient({
  wishlistId,
}: DvdWishlistDetailPageClientProps) {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [initError, setInitError] = useState<string | null>(null);
  const [isOffline, setIsOffline] = useState(false);

  const [members, setMembers] = useState<DvdMember[]>([]);
  const [rooms, setRooms] = useState<DvdRoom[]>([]);
  const [locations, setLocations] = useState<DvdLocation[]>([]);
  const [items, setItems] = useState<DvdItemWithDetails[]>([]);
  const [wishlist, setWishlist] = useState<DvdWishlistItem[]>([]);
  const [activeMemberId, setActiveMemberId] = useState('');

  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Local Edit modal state
  const [editOpen, setEditOpen] = useState(false);
  const [editForm, setEditForm] = useState<WishlistFormState | null>(null);
  const [editDetailsOpen, setEditDetailsOpen] = useState(false);

  // Transfer modal (DvdAddModal prefilled)
  const [transferOpen, setTransferOpen] = useState(false);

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
    setWishlist(snapshot.wishlist);
    setActiveMemberId((prev) => {
      if (prev && snapshot.members.some((m) => m.id === prev)) return prev;
      if (
        typeof window !== 'undefined' &&
        typeof window.localStorage?.getItem === 'function'
      ) {
        const stored = window.localStorage.getItem(
          DVD_STORAGE_KEYS.activeMemberId,
        );
        if (stored && snapshot.members.some((m) => m.id === stored)) {
          return stored;
        }
      }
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
    if (
      dvdStorageMode === 'supabase' &&
      typeof navigator !== 'undefined' &&
      navigator.onLine === false
    ) {
      setIsOffline(true);
      setLoading(false);
      return;
    }
    try {
      await refreshSnapshot();
      setIsOffline(false);
    } catch (err) {
      if (dvdStorageMode === 'supabase' && isNetworkOrOfflineError(err)) {
        setIsOffline(true);
      } else {
        console.error('[DvdWishlistDetailPageClient] init error:', err);
        setInitError(formatReadableDvdError(err));
      }
    } finally {
      setLoading(false);
    }
  }, [refreshSnapshot]);

  useEffect(() => {
    void runInit();
  }, [runInit]);

  useEffect(() => {
    if (dvdStorageMode !== 'supabase') return;
    if (typeof window === 'undefined') return;

    const handleOffline = () => {
      setIsOffline(true);
    };
    const handleOnline = () => {
      setIsOffline(false);
      void runInit();
    };

    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
    };
  }, [runInit]);

  const activeMember = useMemo(
    () => members.find((m) => m.id === activeMemberId) ?? members[0] ?? null,
    [members, activeMemberId],
  );

  const memberMap = useMemo(
    () => new Map(members.map((m) => [m.id, m])),
    [members],
  );

  const item = useMemo(
    () => wishlist.find((w) => w.id === wishlistId) ?? null,
    [wishlist, wishlistId],
  );

  const suggestions = useMemo(
    () => extractCatalogSuggestions(items),
    [items],
  );

  const mergedLanguages = useMemo(() => {
    const set = new Set([...suggestions.languages, ...DVD_SUGGESTED_LANGUAGES]);
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'fr'));
  }, [suggestions.languages]);

  const editDuplicate = useMemo(() => {
    if (!editForm || !editForm.title_fr.trim()) return null;
    const yr = editForm.year.trim() ? Number.parseInt(editForm.year, 10) : null;
    return findProbableDuplicate(
      {
        title_fr: editForm.title_fr,
        year: yr !== null && Number.isFinite(yr) ? yr : null,
        tmdb_id: editForm.tmdb_id,
      },
      items,
    );
  }, [editForm, items]);

  const handleBack = () => {
    if (typeof window !== 'undefined' && window.history.length > 1) {
      router.back();
    } else {
      router.push('/dvd?section=wishlist');
    }
  };

  const handleOpenEdit = () => {
    if (!item) return;
    setEditForm(itemToWishlistForm(item));
    setEditDetailsOpen(false);
    setEditOpen(true);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!item || !editForm || !editForm.title_fr.trim()) return;
    const data = wishlistFormToDraftData(editForm);
    setBusy(true);
    try {
      await updateWishlistItem(item.id, {
        title_fr: data.title_fr,
        title_original: data.title_original,
        media_type: data.media_type,
        year: data.year,
        director: data.director,
        cast_members: data.cast_members,
        genres: data.genres,
        duration_min: data.duration_min,
        languages: data.languages,
        poster_url: data.poster_url,
        format_wanted: data.format_wanted,
        priority: data.priority,
        synopsis: data.synopsis,
        note: data.note,
        added_by_member_id: editForm.added_by_member_id,
      });
      await refreshSnapshot();
      setEditOpen(false);
      notify('Souhait mis à jour.');
    } catch (err) {
      notify(formatReadableDvdError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!item) return;
    setBusy(true);
    try {
      await deleteWishlistItem(item.id);
      setConfirmDelete(false);
      router.replace('/dvd?section=wishlist');
    } catch (err) {
      notify(formatReadableDvdError(err), 'error');
      setBusy(false);
    }
  };

  const handleTogglePurchased = async () => {
    if (!item || !activeMember) return;
    setBusy(true);
    try {
      await toggleWishlistPurchased(
        item.id,
        activeMember.id,
        !item.is_purchased,
      );
      await refreshSnapshot();
      notify(
        !item.is_purchased
          ? 'Marqué comme acheté (secret préservé).'
          : 'Statut acheté retiré.',
      );
    } catch (err) {
      notify(formatReadableDvdError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleTransferCreate = async (input: DvdItemInput) => {
    if (!item) return;
    await createDvdItem({ ...input, is_exact: true });
    await deleteWishlistItem(item.id);
    setTransferOpen(false);
    router.replace('/dvd');
  };

  const handleTransferConvert = async (
    existingId: string,
    input: DvdItemInput,
  ) => {
    if (!item) return;
    await updateDvdItem(existingId, { ...input, is_exact: true });
    await deleteWishlistItem(item.id);
    setTransferOpen(false);
    router.replace('/dvd');
  };

  const handleTransferMergeSeasons = async (
    existingSeriesId: string,
    seasons: DvdSeasonInput[],
  ) => {
    if (!item) return;
    await mergeDvdSeriesSeasons(existingSeriesId, seasons);
    await deleteWishlistItem(item.id);
    setTransferOpen(false);
    router.replace('/dvd');
  };

  if (isOffline) {
    return (
      <div className="min-h-screen bg-[var(--bg-app)] px-4 text-[var(--text-primary)]">
        <DvdWishlistOfflineScreen
          onBackToLibrary={() => router.push('/dvd')}
        />
      </div>
    );
  }

  if (loading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[var(--bg-app)] px-4 text-center">
        <div className="mb-3 h-10 w-10 animate-spin rounded-full border-2 border-[#f59e0b]/25 border-t-[#f59e0b]" />
        <p className="text-xs font-medium text-[var(--text-secondary)]">
          Chargement du souhait…
        </p>
      </div>
    );
  }

  if (initError) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg-app)] px-4 py-10">
        <div className="w-full max-w-md space-y-4 rounded-3xl border border-red-500/35 bg-[var(--bg-card)] p-6 text-center shadow-2xl">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-red-500/15 text-red-600 dark:text-red-400">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-base font-bold text-[var(--text-primary)]">
              Erreur de chargement
            </h1>
            <p className="mt-1.5 break-words text-xs text-[var(--text-secondary)]">
              {initError}
            </p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Link
              href="/dvd?section=wishlist"
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-2.5 text-xs font-semibold text-zinc-800 dark:text-zinc-200"
            >
              <ArrowLeft className="h-4 w-4" />
              Wishlist
            </Link>
            <button
              type="button"
              onClick={() => void runInit()}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-2xl bg-[#f59e0b] py-2.5 text-xs font-bold text-black"
            >
              <RefreshCw className="h-4 w-4" />
              Réessayer
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!item) {
    return (
      <div className="min-h-screen bg-[var(--bg-app)] text-[var(--text-primary)]">
        <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[#f4f4f5]/85 backdrop-blur-md safe-pt dark:bg-[#09090b]/85">
          <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-3.5 py-2.5 md:px-6">
            <button
              type="button"
              onClick={handleBack}
              aria-label="Retour"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] text-zinc-700 hover:border-[#f59e0b]/50 hover:text-[var(--text-primary)] dark:text-zinc-300"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <h1 className="min-w-0 flex-1 truncate text-center text-sm font-bold text-[var(--text-primary)]">
              Souhait introuvable
            </h1>
            <div className="w-9 shrink-0" />
          </div>
        </header>
        <div className="flex min-h-[70vh] items-center justify-center px-4 py-10">
          <div className="w-full max-w-md space-y-4 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-6 text-center shadow-2xl">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-[var(--border-subtle)] bg-zinc-100 text-amber-700 dark:bg-zinc-900 dark:text-[#f59e0b]">
              <Gift className="h-6 w-6" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[var(--text-primary)]">
                Souhait introuvable
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                Cet article n&apos;existe plus dans la wishlist familiale ou a
                été supprimé.
              </p>
            </div>
            <Link
              href="/dvd?section=wishlist"
              className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-[#f59e0b] py-2.5 text-xs font-bold text-black transition hover:bg-amber-400"
            >
              <ArrowLeft className="h-4 w-4" />
              Retour à la Wishlist
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const requester = item.added_by_member_id
    ? memberMap.get(item.added_by_member_id)
    : null;

  // STRICT ANTI-SPOILER RULE
  const visibility = getWishlistItemVisibility(item, activeMember?.id);
  const buyer = visibility.visiblePurchasedByMemberId
    ? memberMap.get(visibility.visiblePurchasedByMemberId)
    : null;

  const alreadyOwned = findProbableDuplicate(
    { title_fr: item.title_fr, year: item.year },
    items,
  );

  const isSeries = item.media_type === 'series';
  const durationLabel = formatDuration(item.duration_min);

  const detailContent = (
    <div className="min-h-screen bg-[var(--bg-app)] text-[var(--text-primary)]">
      <ToastBanner toast={toast} />

      {/* Header sticky top-0 */}
      <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[#f4f4f5]/85 backdrop-blur-md safe-pt dark:bg-[#09090b]/85">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-3.5 py-2.5 md:px-6">
          <button
            type="button"
            onClick={handleBack}
            aria-label="Retour"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] text-zinc-700 transition hover:border-[#f59e0b]/50 hover:text-[var(--text-primary)] active:scale-95 dark:text-zinc-300"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>

          <h1 className="min-w-0 flex-1 truncate text-center text-sm font-bold text-[var(--text-primary)] md:text-base">
            {item.title_fr}
          </h1>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={handleOpenEdit}
              aria-label="Modifier"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] text-zinc-800 transition hover:border-[#f59e0b]/50 hover:text-[var(--text-primary)] active:scale-95 dark:text-zinc-200 md:w-auto md:gap-1.5 md:px-3"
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
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-red-500/30 bg-red-500/10 text-red-600 transition hover:bg-red-500/20 active:scale-95 dark:text-red-400 md:w-auto md:gap-1.5 md:px-3"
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
          {/* Colonne gauche : affiche 2:3 + actions principales (sticky sur desktop) */}
          <div className="flex flex-col items-center space-y-3 md:sticky md:top-20 md:items-stretch md:self-start">
            <div className="aspect-[2/3] w-48 overflow-hidden rounded-2xl border border-[var(--border-subtle)] shadow-xl shadow-black/25 sm:w-56 md:w-full">
              <DvdPoster
                posterUrl={item.poster_url}
                title={item.title_fr}
                mediaType={item.media_type}
                year={item.year}
                className="h-full w-full"
              />
            </div>

            <div className="w-full max-w-xs space-y-2 md:max-w-none">
              {/* Toujours visible pour tout le monde, sans avertissement anti-spoiler */}
              <button
                type="button"
                disabled={busy}
                onClick={() => setTransferOpen(true)}
                className={`flex w-full items-center justify-center gap-2 rounded-2xl py-2.5 text-xs font-semibold transition active:scale-[0.98] disabled:opacity-40 ${PASTEL_AMBER_CLASS}`}
              >
                <ArrowRightLeft className="h-4 w-4" />
                Transférer
              </button>

              {/* Visible UNIQUEMENT pour les autres membres */}
              {visibility.canSeePurchaseState && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleTogglePurchased()}
                  className={`flex w-full items-center justify-center gap-2 rounded-2xl border py-2.5 text-xs font-bold transition active:scale-[0.98] disabled:opacity-40 ${
                    visibility.showAsPurchased
                      ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-card)] text-zinc-800 hover:border-emerald-500/50 hover:text-emerald-700 dark:text-zinc-200 dark:hover:text-emerald-300'
                  }`}
                >
                  <ShoppingBag className="h-4 w-4" />
                  {visibility.showAsPurchased ? 'Acheté ✓' : 'Déjà acheté'}
                </button>
              )}
            </div>
          </div>

          {/* Colonne droite : fiche épurée (sans barre TMDB) */}
          <div className="min-w-0 space-y-4">
            {/* Avertissement non bloquant Déjà dans la collection */}
            {alreadyOwned && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#f59e0b]/45 bg-[#f59e0b]/12 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-200">
                <div className="flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0 text-amber-700 dark:text-[#f59e0b]" />
                  <span>
                    <strong>Déjà dans la collection</strong> :{' '}
                    {alreadyOwned.title_fr}
                    {alreadyOwned.year ? ` (${alreadyOwned.year})` : ''}
                  </span>
                </div>
                <Link
                  href={`/dvd/${alreadyOwned.id}`}
                  className="shrink-0 rounded-xl border border-[#f59e0b]/50 bg-white/80 px-2.5 py-1 text-[11px] font-semibold text-amber-800 hover:bg-white dark:bg-black/40 dark:text-amber-200"
                >
                  Voir la fiche
                </Link>
              </div>
            )}

            {/* Badge secret anti-spoiler (visible UNIQUEMENT aux autres membres) */}
            {visibility.showAsPurchased && (
              <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-emerald-500/40 bg-emerald-500/12 px-3.5 py-2.5 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                <Check className="h-4 w-4 shrink-0" />
                <span>Acheté · Chut</span>
                {buyer && (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/35 bg-white/70 px-2.5 py-0.5 text-[11px] font-medium text-emerald-900 dark:bg-black/30 dark:text-emerald-200">
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: buyer.color }}
                    />
                    {buyer.name}
                  </span>
                )}
              </div>
            )}

            {/* Badges */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-lg bg-[#f59e0b]/15 px-2.5 py-0.5 text-[10px] font-bold uppercase text-amber-700 dark:text-[#f59e0b]">
                  {isSeries ? (
                    <Tv className="h-3 w-3" />
                  ) : (
                    <Film className="h-3 w-3" />
                  )}
                  {isSeries ? 'Série' : 'Film'}
                </span>

                {item.format_wanted && (
                  <span className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-0.5 text-[10px] font-semibold text-zinc-700 dark:text-zinc-300">
                    {item.format_wanted}
                  </span>
                )}

                {item.priority === 'high' && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-[#f59e0b]/50 bg-[#f59e0b] px-2.5 py-0.5 text-[10px] font-bold text-black">
                    <Star className="h-3 w-3 fill-black" />
                    Prioritaire
                  </span>
                )}

                <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-0.5 text-[10px] font-semibold text-zinc-700 dark:text-zinc-300">
                  {requester && (
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: requester.color }}
                    />
                  )}
                  {requester ? `Demandé par ${requester.name}` : 'Famille'}
                </span>
              </div>

              {/* Titre FR & original */}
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

              {/* Année & Durée */}
              {(item.year || durationLabel) && (
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-700 dark:text-zinc-300">
                  {item.year && (
                    <span className="rounded-lg bg-zinc-100 px-2.5 py-1 dark:bg-zinc-900">
                      {item.year}
                    </span>
                  )}
                  {durationLabel && (
                    <span className="rounded-lg bg-zinc-100 px-2.5 py-1 dark:bg-zinc-900">
                      {durationLabel}
                      {isSeries ? ' / ép.' : ''}
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Réalisateur / Créateur & Langues */}
            {(item.director || item.languages.length > 0) && (
              <section className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4">
                {item.director && (
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                      {isSeries ? 'Créateur' : 'Réalisateur'}
                    </p>
                    <p className="mt-0.5 text-sm font-medium text-[var(--text-primary)]">
                      {item.director}
                    </p>
                  </div>
                )}

                {item.languages.length > 0 && (
                  <div>
                    <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                      Langues
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {item.languages.map((lang) => (
                        <span
                          key={lang}
                          className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-zinc-800 dark:text-zinc-200"
                        >
                          {lang}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </section>
            )}

            {/* Synopsis complet (non tronqué) */}
            {item.synopsis && (
              <section className="space-y-1.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4">
                <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                  Synopsis
                </h3>
                <p className="whitespace-pre-line text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
                  {item.synopsis}
                </p>
              </section>
            )}

            {/* Genres & Casting complet */}
            {(item.genres.length > 0 || item.cast_members.length > 0) && (
              <section className="space-y-3.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4">
                {item.genres.length > 0 && (
                  <div>
                    <h3 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                      Genres
                    </h3>
                    <div className="flex flex-wrap gap-1.5">
                      {item.genres.map((genre) => (
                        <span
                          key={genre}
                          className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-zinc-800 dark:text-zinc-200"
                        >
                          {genre}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {item.cast_members.length > 0 && (
                  <div>
                    <h3 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                      Casting
                    </h3>
                    <div className="flex flex-wrap gap-1.5">
                      {item.cast_members.map((actor) => (
                        <span
                          key={actor}
                          className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-zinc-800 dark:text-zinc-200"
                        >
                          {actor}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </section>
            )}

            {/* Note courte */}
            {item.note && (
              <section className="space-y-1.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4">
                <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                  Note courte
                </h3>
                <p className="whitespace-pre-line text-sm italic text-zinc-700 dark:text-zinc-300">
                  {item.note}
                </p>
              </section>
            )}
          </div>
        </div>
      </main>

      {/* Modale locale Modifier (reste sur /dvd/wishlist/[id]) */}
      {editOpen && editForm && (
        <div
          className="fixed inset-0 z-50 flex items-stretch justify-center bg-black/75 backdrop-blur-sm sm:items-center sm:p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setEditOpen(false);
          }}
        >
          <div className="flex h-[100dvh] w-full flex-col overflow-hidden rounded-none border-0 bg-[var(--bg-card)] shadow-2xl sm:h-auto sm:max-h-[92vh] sm:max-w-lg sm:rounded-3xl sm:border sm:border-[var(--border-subtle)] md:max-w-3xl">
            <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-card)] px-4 py-3 safe-pt sm:pt-3 md:px-6">
              <h2 className="text-base font-bold text-[var(--text-primary)]">
                Modifier l&apos;article wishlist
              </h2>
              <button
                type="button"
                onClick={() => setEditOpen(false)}
                aria-label="Fermer"
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              id="dvd-wishlist-detail-edit-form"
              onSubmit={(e) => void handleSaveEdit(e)}
              className="flex-1 overflow-y-auto px-4 py-4 md:px-6"
            >
              <WishlistFormFields
                form={editForm}
                onChange={setEditForm}
                members={members}
                suggestions={suggestions}
                mergedLanguages={mergedLanguages}
                isEdit={true}
                detailsOpen={editDetailsOpen}
                onToggleDetails={() => setEditDetailsOpen((prev) => !prev)}
                onTmdbApplied={(mapped) => {
                  setEditForm((prev) =>
                    prev ? applyTmdbMappedToForm(prev, mapped) : prev,
                  );
                  setEditDetailsOpen(false);
                }}
                duplicateLabel={
                  editDuplicate
                    ? `${editDuplicate.title_fr}${
                        editDuplicate.year ? ` (${editDuplicate.year})` : ''
                      }`
                    : null
                }
              />
            </form>

            <div className="sticky bottom-0 z-10 border-t border-[var(--border-subtle)] bg-[var(--bg-card)] px-4 pt-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] sm:pb-3 md:px-6">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setEditOpen(false)}
                  className="flex-1 rounded-2xl border border-[var(--border-subtle)] bg-zinc-100 py-3 text-xs font-semibold text-zinc-800 dark:bg-zinc-900 dark:text-zinc-200"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  form="dvd-wishlist-detail-edit-form"
                  disabled={busy || !editForm.title_fr.trim()}
                  className="flex flex-[2] items-center justify-center gap-2 rounded-2xl bg-[#f59e0b] py-3 text-sm font-bold text-black disabled:opacity-40"
                >
                  <Check className="h-4 w-4" />
                  Enregistrer
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Transfert vers DVDthèque via DvdAddModal pré-rempli */}
      <DvdAddModal
        open={transferOpen}
        rooms={rooms}
        locations={locations}
        members={members}
        activeMemberId={activeMember?.id ?? null}
        existingItems={items}
        suggestions={suggestions}
        initialPrefill={wishlistItemToDvdPrefill(item)}
        prefillBannerText={`Pré-rempli depuis la wishlist (« ${item.title_fr} ») — l'article sera retiré de la wishlist à l'enregistrement.`}
        onClose={() => setTransferOpen(false)}
        onCreateItem={handleTransferCreate}
        onConvertStreamingItem={handleTransferConvert}
        onMergeSeriesSeasons={handleTransferMergeSeasons}
        onCreateBatch={async () => {
          // Batch creation is not used during single Wishlist transfer
        }}
        onCreateBoxset={async (boxset: DvdBoxsetInput, movies: DvdItemInput[]) => {
          await createDvdBoxsetWithMovies(boxset, movies);
          setTransferOpen(false);
          router.replace('/dvd');
        }}
        onNotify={notify}
      />

      {/* Confirmation suppression */}
      <ConfirmDialog
        open={confirmDelete}
        title="Supprimer de la wishlist ?"
        description={`« ${item.title_fr} » sera retiré définitivement de la wishlist familiale.`}
        confirmLabel="Supprimer"
        onCancel={() => setConfirmDelete(false)}
        onConfirm={() => void handleConfirmDelete()}
      />
    </div>
  );

  // Only enforce PIN gate if the active member has configured a wishlist PIN
  // (avoids cluttering the dedicated detail page with the "set a PIN" banner).
  if (activeMember?.wishlist_pin) {
    return (
      <DvdWishlistPinGate
        activeMember={activeMember}
        onBackToLibrary={() => router.push('/dvd')}
        onOpenSettings={() => router.push('/dvd')}
      >
        {detailContent}
      </DvdWishlistPinGate>
    );
  }

  return detailContent;
}
