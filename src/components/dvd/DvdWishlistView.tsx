'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRightLeft,
  Check,
  ChevronDown,
  ClipboardPaste,
  Copy,
  Edit3,
  Film,
  Gift,
  LayoutGrid,
  List,
  Loader2,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  Star,
  Trash2,
  Tv,
  X,
} from 'lucide-react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import {
  applyTmdbCandidateToWishlistData,
  applyTmdbCandidateToWishlistDraft,
  createWishlistBatchDraftsFromGemini,
  enrichSingleWishlistWithTmdb,
  enrichWishlistBatchDraftsWithTmdb,
  findWishlistOrCollectionDuplicate,
  mapGeminiFormatToWishlistFormat,
  searchTmdbApi,
  type DvdWishlistBatchDraft,
  type WishlistDraftData,
} from '@/lib/dvd/batchImport';
import {
  filterAndSortWishlistItems,
  findProbableDuplicate,
  formatDuration,
  getWishlistItemVisibility,
  type CatalogSuggestions,
} from '@/lib/dvd/domain';
import { DVD_GEMINI_PROMPT, parseDvdGeminiJson } from '@/lib/dvd/geminiPrompt';
import type { TmdbMatchStatus, TmdbSearchCandidate } from '@/lib/tmdb/mapper';
import {
  DVD_STORAGE_KEYS,
  DVD_SUGGESTED_LANGUAGES,
  DVD_WISHLIST_FORMATS,
  type DvdItemWithDetails,
  type DvdListViewMode,
  type DvdMember,
  type DvdWishlistFormat,
  type DvdWishlistInput,
  type DvdWishlistItem,
  type DvdWishlistPriority,
  type DvdWishlistSortOption,
} from '@/lib/dvd/types';
import { DvdBatchPosterThumbnail } from './DvdBatchPosterThumbnail';
import { DvdPosterPickerModal } from './DvdPosterPickerModal';
import { DvdPoster } from './DvdPoster';
import { DvdWishlistOfflineScreen } from './DvdOfflineUi';
import {
  PASTEL_AMBER_CLASS,
  WishlistFormFields,
  applyTmdbMappedToForm,
  emptyWishlistForm,
  hasWishlistMetadataChanged,
  itemToWishlistForm,
  wishlistDraftDataToForm,
  wishlistFormToDraftData,
  type WishlistFormState,
} from './DvdWishlistFormFields';

interface DvdWishlistViewProps {
  wishlist: DvdWishlistItem[];
  existingItems: DvdItemWithDetails[];
  members: DvdMember[];
  activeMember: DvdMember | null;
  suggestions: CatalogSuggestions;
  isOffline?: boolean;
  onAddWishlistItem: (input: DvdWishlistInput) => Promise<void>;
  onUpdateWishlistItem: (
    id: string,
    patch: Partial<DvdWishlistInput>,
  ) => Promise<void>;
  onDeleteWishlistItem: (id: string) => Promise<void>;
  onTogglePurchased: (id: string, purchased: boolean) => Promise<void>;
  onConvertToCollection: (item: DvdWishlistItem) => void;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}


export function DvdWishlistView({
  wishlist,
  existingItems,
  members,
  activeMember,
  suggestions,
  isOffline = false,
  onAddWishlistItem,
  onUpdateWishlistItem,
  onDeleteWishlistItem,
  onTogglePurchased,
  onConvertToCollection,
  onNotify,
}: DvdWishlistViewProps) {
  const router = useRouter();
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<DvdWishlistSortOption>('newest');
  const [filterMemberId, setFilterMemberId] = useState<string>('all');
  const [hidePurchased, setHidePurchased] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [viewMode, setViewMode] = useState<DvdListViewMode>('simple');

  // Form modal (add or edit)
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<'manual' | 'gemini'>('manual');
  const [editingItem, setEditingItem] = useState<DvdWishlistItem | null>(null);
  const [form, setForm] = useState<WishlistFormState>(emptyWishlistForm);
  const [prefilledFromJson, setPrefilledFromJson] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(true);

  // Gemini JSON state
  const [pasteBoxOpen, setPasteBoxOpen] = useState(false);
  const [rawJsonText, setRawJsonText] = useState('');
  const [jsonError, setJsonError] = useState('');
  const [batchDrafts, setBatchDrafts] = useState<DvdWishlistBatchDraft[]>([]);
  const [batchFormat, setBatchFormat] =
    useState<DvdWishlistFormat>('Peu importe');
  const [batchPriority, setBatchPriority] =
    useState<DvdWishlistPriority>('normal');

  // TMDB enrichment state (single & batch)
  const [tmdbEnrichingSingle, setTmdbEnrichingSingle] = useState(false);
  const [singleTmdbStatus, setSingleTmdbStatus] =
    useState<TmdbMatchStatus>('idle');
  const [singleTmdbCandidates, setSingleTmdbCandidates] = useState<
    TmdbSearchCandidate[]
  >([]);
  const [singlePickerOpen, setSinglePickerOpen] = useState(false);
  const [switchingSingleCandidate, setSwitchingSingleCandidate] =
    useState(false);
  const [tmdbProgress, setTmdbProgress] = useState<{
    completed: number;
    total: number;
  } | null>(null);
  const [openCandidateKey, setOpenCandidateKey] = useState<string | null>(null);
  const [candidateSearchQuery, setCandidateSearchQuery] = useState('');
  const [candidateSearchResults, setCandidateSearchResults] = useState<
    TmdbSearchCandidate[]
  >([]);
  const [candidateSearchLoading, setCandidateSearchLoading] = useState(false);
  const [switchingCandidateKey, setSwitchingCandidateKey] = useState<
    string | null
  >(null);
  const [posterPickerKey, setPosterPickerKey] = useState<string | null>(null);
  const tmdbAbortRef = useRef<AbortController | null>(null);

  // Batch edit sub-modal state
  const [editingBatchKey, setEditingBatchKey] = useState<string | null>(null);
  const [initialBatchEditForm, setInitialBatchEditForm] =
    useState<WishlistFormState | null>(null);
  const [editingBatchForm, setEditingBatchForm] =
    useState<WishlistFormState | null>(null);
  const [batchEditDetailsOpen, setBatchEditDetailsOpen] = useState(false);

  const abortTmdbEnrichment = () => {
    if (tmdbAbortRef.current) {
      tmdbAbortRef.current.abort();
      tmdbAbortRef.current = null;
    }
    setTmdbEnrichingSingle(false);
    setTmdbProgress(null);
  };

  useEffect(() => {
    return () => {
      if (tmdbAbortRef.current) {
        tmdbAbortRef.current.abort();
        tmdbAbortRef.current = null;
      }
    };
  }, []);

  const [busy, setBusy] = useState(false);

  // Delete confirm (open to everyone)
  const [pendingDelete, setPendingDelete] = useState<DvdWishlistItem | null>(
    null,
  );

  useEffect(() => {
    if (
      typeof window !== 'undefined' &&
      typeof window.localStorage?.getItem === 'function'
    ) {
      const saved = window.localStorage.getItem(DVD_STORAGE_KEYS.wishlistViewMode);
      if (saved === 'simple' || saved === 'detailed') {
        setViewMode(saved);
      }
    }
  }, []);

  const handleChangeViewMode = (next: DvdListViewMode) => {
    setViewMode(next);
    if (
      typeof window !== 'undefined' &&
      typeof window.localStorage?.setItem === 'function'
    ) {
      window.localStorage.setItem(DVD_STORAGE_KEYS.wishlistViewMode, next);
    }
  };

  const mergedLanguages = useMemo(() => {
    const set = new Set([...suggestions.languages, ...DVD_SUGGESTED_LANGUAGES]);
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'fr'));
  }, [suggestions.languages]);

  const memberMap = useMemo(
    () => new Map(members.map((m) => [m.id, m])),
    [members],
  );

  const filtered = useMemo(
    () =>
      filterAndSortWishlistItems(wishlist, {
        query: searchQuery,
        memberId: filterMemberId,
        sortBy,
        hidePurchased,
        activeMemberId: activeMember?.id ?? null,
      }),
    [wishlist, searchQuery, filterMemberId, sortBy, hidePurchased, activeMember?.id],
  );

  const activeFilterCount =
    (filterMemberId !== 'all' ? 1 : 0) + (hidePurchased ? 1 : 0);

  const formDuplicate = useMemo(() => {
    if (!form.title_fr.trim()) return null;
    const yr = form.year.trim() ? Number.parseInt(form.year, 10) : null;
    return findProbableDuplicate(
      {
        title_fr: form.title_fr,
        year: yr !== null && Number.isFinite(yr) ? yr : null,
        tmdb_id: form.tmdb_id,
      },
      existingItems,
    );
  }, [form.title_fr, form.year, form.tmdb_id, existingItems]);

  const batchEditDuplicate = useMemo(() => {
    if (!editingBatchForm || !editingBatchForm.title_fr.trim()) return null;
    const yr = editingBatchForm.year.trim()
      ? Number.parseInt(editingBatchForm.year, 10)
      : null;
    return findProbableDuplicate(
      {
        title_fr: editingBatchForm.title_fr,
        year: yr !== null && Number.isFinite(yr) ? yr : null,
        tmdb_id: editingBatchForm.tmdb_id,
      },
      existingItems,
    );
  }, [editingBatchForm, existingItems]);

  const closeModal = () => {
    abortTmdbEnrichment();
    setPosterPickerKey(null);
    setOpenCandidateKey(null);
    setSinglePickerOpen(false);
    setEditingBatchKey(null);
    setInitialBatchEditForm(null);
    setEditingBatchForm(null);
    setModalOpen(false);
  };

  const openAddModal = () => {
    abortTmdbEnrichment();
    setPosterPickerKey(null);
    setEditingItem(null);
    setModalMode('manual');
    setForm(emptyWishlistForm(activeMember?.id ?? null));
    setPrefilledFromJson(false);
    setSingleTmdbStatus('idle');
    setSingleTmdbCandidates([]);
    setSinglePickerOpen(false);
    setDetailsOpen(true);
    setPasteBoxOpen(false);
    setRawJsonText('');
    setJsonError('');
    setBatchDrafts([]);
    setBatchFormat('Peu importe');
    setBatchPriority('normal');
    setOpenCandidateKey(null);
    setCandidateSearchQuery('');
    setCandidateSearchResults([]);
    setEditingBatchKey(null);
    setInitialBatchEditForm(null);
    setEditingBatchForm(null);
    setModalOpen(true);
  };

  const openEditModal = (item: DvdWishlistItem) => {
    abortTmdbEnrichment();
    setPosterPickerKey(null);
    setEditingItem(item);
    setModalMode('manual');
    setForm(itemToWishlistForm(item));
    setPrefilledFromJson(false);
    setSingleTmdbStatus('idle');
    setSingleTmdbCandidates([]);
    setSinglePickerOpen(false);
    setDetailsOpen(false);
    setPasteBoxOpen(false);
    setRawJsonText('');
    setJsonError('');
    setBatchDrafts([]);
    setOpenCandidateKey(null);
    setEditingBatchKey(null);
    setInitialBatchEditForm(null);
    setEditingBatchForm(null);
    setModalOpen(true);
  };

  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(DVD_GEMINI_PROMPT);
      onNotify('Prompt Gemini copié !');
    } catch {
      onNotify('Impossible d’accéder au presse-papiers.', 'error');
    }
  };

  const handleCancelSingleImport = () => {
    abortTmdbEnrichment();
    setForm(emptyWishlistForm(activeMember?.id ?? null));
    setPrefilledFromJson(false);
    setSingleTmdbStatus('idle');
    setSingleTmdbCandidates([]);
    setSinglePickerOpen(false);
    setDetailsOpen(true);
    setRawJsonText('');
    setJsonError('');
  };

  const processRawJson = (text: string) => {
    const result = parseDvdGeminiJson(text);
    if (!result.ok) {
      setJsonError(result.error);
      setBatchDrafts([]);
      return;
    }
    setJsonError('');
    setPasteBoxOpen(false);
    setOpenCandidateKey(null);
    setSinglePickerOpen(false);
    abortTmdbEnrichment();

    const controller = new AbortController();
    tmdbAbortRef.current = controller;

    // Cas 1 : 1 seul élément -> enrichissement TMDB puis bascule vers Manuel
    if (result.items.length === 1) {
      const baseDraft: WishlistDraftData = {
        ...wishlistFormToDraftData(emptyWishlistForm()),
        title_fr: result.items[0].title_fr,
        title_original: result.items[0].title_original,
        media_type: result.items[0].media_type,
        year: result.items[0].year,
        director: result.items[0].director,
        cast_members: [...result.items[0].cast_members],
        genres: [...result.items[0].genres],
        duration_min: result.items[0].duration_min,
        languages:
          result.items[0].languages.length > 0
            ? [...result.items[0].languages]
            : ['Français'],
        poster_url: null,
        synopsis: result.items[0].synopsis,
        tmdb_id: null,
        format_wanted: mapGeminiFormatToWishlistFormat(result.items[0].format),
        priority: 'normal',
        note: result.items[0].note ?? null,
      };
      setBatchDrafts([]);
      setTmdbEnrichingSingle(true);
      void enrichSingleWishlistWithTmdb(baseDraft, controller.signal)
        .then((enriched) => {
          if (controller.signal.aborted) return;
          setForm(
            wishlistDraftDataToForm(enriched.data, activeMember?.id ?? null),
          );
          setSingleTmdbStatus(enriched.status);
          setSingleTmdbCandidates(enriched.candidates);
          setPrefilledFromJson(true);
          setDetailsOpen(false);
          setModalMode('manual');
          if (enriched.status === 'error' && enriched.errorMessage) {
            onNotify(
              `TMDB indisponible — import Gemini chargé (${enriched.errorMessage}).`,
              'error',
            );
          } else if (enriched.status === 'not_found') {
            onNotify(
              'Aucun résultat TMDB trouvé — vérifie les infos manuellement.',
            );
          }
        })
        .catch(() => {
          if (controller.signal.aborted) return;
          setForm(wishlistDraftDataToForm(baseDraft, activeMember?.id ?? null));
          setSingleTmdbStatus('error');
          setSingleTmdbCandidates([]);
          setPrefilledFromJson(true);
          setDetailsOpen(false);
          setModalMode('manual');
        })
        .finally(() => {
          if (!controller.signal.aborted) {
            setTmdbEnrichingSingle(false);
          }
        });
      return;
    }

    // Cas 2 : lot (>= 2 éléments) -> file d'enrichissement TMDB (3 max) + doublons
    const drafts = createWishlistBatchDraftsFromGemini(
      result.items,
      existingItems,
      wishlist,
      { format_wanted: batchFormat, priority: batchPriority },
    ).map((d) => ({ ...d, tmdbStatus: 'loading' as const }));
    setBatchDrafts(drafts);
    setTmdbProgress({ completed: 0, total: drafts.length });

    void enrichWishlistBatchDraftsWithTmdb(drafts, existingItems, wishlist, {
      concurrency: 3,
      signal: controller.signal,
      onProgress: (completed, total) => {
        if (controller.signal.aborted) return;
        setTmdbProgress(completed >= total ? null : { completed, total });
      },
      onDraftUpdated: (key, updater) => {
        if (controller.signal.aborted) return;
        setBatchDrafts((prev) =>
          prev.map((row) => (row.key === key ? updater(row) : row)),
        );
      },
    }).finally(() => {
      if (!controller.signal.aborted) {
        setTmdbProgress(null);
      }
    });
  };

  const handleSelectSingleCandidate = async (
    candidate: TmdbSearchCandidate,
  ) => {
    setSwitchingSingleCandidate(true);
    try {
      const updated = await applyTmdbCandidateToWishlistData(
        wishlistFormToDraftData(form),
        candidate,
      );
      setForm(wishlistDraftDataToForm(updated));
      setSingleTmdbStatus('matched');
      setSinglePickerOpen(false);
    } catch (err) {
      onNotify(
        err instanceof Error
          ? err.message
          : 'Impossible de charger les détails TMDB.',
        'error',
      );
    } finally {
      setSwitchingSingleCandidate(false);
    }
  };

  const handleSelectBatchCandidate = async (
    draft: DvdWishlistBatchDraft,
    candidate: TmdbSearchCandidate,
  ) => {
    setSwitchingCandidateKey(draft.key);
    try {
      const updated = await applyTmdbCandidateToWishlistDraft(
        draft,
        candidate,
        existingItems,
        wishlist,
      );
      setBatchDrafts((prev) =>
        prev.map((row) => (row.key === draft.key ? updated : row)),
      );
      setOpenCandidateKey(null);
      setCandidateSearchQuery('');
      setCandidateSearchResults([]);
    } catch (err) {
      onNotify(
        err instanceof Error
          ? err.message
          : 'Impossible de charger les détails TMDB.',
        'error',
      );
    } finally {
      setSwitchingCandidateKey(null);
    }
  };

  // Inline TMDB quick search inside batch "Changer" picker
  useEffect(() => {
    if (!openCandidateKey) {
      setCandidateSearchResults([]);
      setCandidateSearchLoading(false);
      return;
    }
    const draft = batchDrafts.find((d) => d.key === openCandidateKey);
    const trimmed = candidateSearchQuery.trim();
    if (!draft || trimmed.length < 2) {
      setCandidateSearchResults([]);
      setCandidateSearchLoading(false);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setCandidateSearchLoading(true);
      try {
        const res = await searchTmdbApi(
          trimmed,
          draft.data.media_type === 'series' ? 'tv' : 'movie',
          null,
          controller.signal,
        );
        if (!controller.signal.aborted) {
          setCandidateSearchResults(res);
        }
      } catch {
        if (!controller.signal.aborted) {
          setCandidateSearchResults([]);
        }
      } finally {
        if (!controller.signal.aborted) {
          setCandidateSearchLoading(false);
        }
      }
    }, 300);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [openCandidateKey, candidateSearchQuery, batchDrafts]);

  const handleOpenBatchEdit = (draft: DvdWishlistBatchDraft) => {
    const asForm = wishlistDraftDataToForm(draft.data);
    setEditingBatchKey(draft.key);
    setInitialBatchEditForm(wishlistDraftDataToForm(draft.data));
    setEditingBatchForm(asForm);
    setBatchEditDetailsOpen(false);
  };

  const handleSaveBatchEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingBatchKey || !editingBatchForm) return;
    if (!editingBatchForm.title_fr.trim()) {
      onNotify('Le titre français est obligatoire.', 'error');
      return;
    }
    const nextData = wishlistFormToDraftData(editingBatchForm);
    const dup = findWishlistOrCollectionDuplicate(
      {
        title_fr: nextData.title_fr,
        year: nextData.year,
        tmdb_id: nextData.tmdb_id,
      },
      existingItems,
      wishlist,
    );
    const markCustom = hasWishlistMetadataChanged(
      initialBatchEditForm,
      editingBatchForm,
    );
    setBatchDrafts((prev) =>
      prev.map((row) =>
        row.key === editingBatchKey
          ? {
              ...row,
              data: nextData,
              duplicateSource: dup.source,
              duplicateTitle: dup.label,
              hasCustomMetadata: row.hasCustomMetadata || markCustom,
            }
          : row,
      ),
    );
    setEditingBatchKey(null);
    setInitialBatchEditForm(null);
    setEditingBatchForm(null);
  };

  const handleBatchPosterClick = (draft: DvdWishlistBatchDraft) => {
    setPosterPickerKey(draft.key);
  };

  const handleConfirmPickedPoster = (newPosterUrl: string) => {
    if (!posterPickerKey) return;
    setBatchDrafts((prev) =>
      prev.map((row) =>
        row.key === posterPickerKey
          ? {
              ...row,
              data: { ...row.data, poster_url: newPosterUrl },
              hasCustomMetadata: true,
            }
          : row,
      ),
    );
  };

  const activePosterDraft = useMemo(() => {
    if (!posterPickerKey) return null;
    return batchDrafts.find((d) => d.key === posterPickerKey) ?? null;
  }, [posterPickerKey, batchDrafts]);

  const handlePasteFromClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) {
        setPasteBoxOpen(true);
        return;
      }
      setRawJsonText(text);
      processRawJson(text);
    } catch {
      setPasteBoxOpen(true);
    }
  };

  const handleImportBatch = async () => {
    const chosen = batchDrafts.filter((d) => d.selected);
    if (chosen.length === 0) {
      onNotify('Sélectionnez au moins une œuvre à ajouter.', 'error');
      return;
    }
    setBusy(true);
    try {
      for (const draft of chosen) {
        const p = draft.data;
        await onAddWishlistItem({
          title_fr: p.title_fr,
          title_original: p.title_original,
          media_type: p.media_type,
          year: p.year,
          director: p.director,
          cast_members: [...p.cast_members],
          genres: [...p.genres],
          duration_min: p.duration_min,
          languages: [...p.languages],
          poster_url: p.poster_url,
          synopsis: p.synopsis,
          format_wanted: p.format_wanted,
          priority: p.priority,
          added_by_member_id: activeMember?.id ?? null,
          note: p.note,
        });
      }
      closeModal();
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title_fr.trim()) return;
    const data = wishlistFormToDraftData(form);
    const commonPayload = {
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
    };

    setBusy(true);
    try {
      if (editingItem) {
        await onUpdateWishlistItem(editingItem.id, {
          ...commonPayload,
          added_by_member_id: form.added_by_member_id,
        });
      } else {
        await onAddWishlistItem({
          ...commonPayload,
          added_by_member_id: form.added_by_member_id ?? activeMember?.id ?? null,
        });
      }
      closeModal();
    } finally {
      setBusy(false);
    }
  };

  const selectedBatchCount = batchDrafts.filter((d) => d.selected).length;

  const renderCard = (item: DvdWishlistItem) => {
    const requester = item.added_by_member_id
      ? memberMap.get(item.added_by_member_id)
      : null;

    // STRICT SECRET RULE:
    // If activeMember is the requester: NO opacity/grayscale, NO badge, NO buyer, NO button.
    const visibility = getWishlistItemVisibility(item, activeMember?.id);
    const buyer = visibility.visiblePurchasedByMemberId
      ? memberMap.get(visibility.visiblePurchasedByMemberId)
      : null;

    const alreadyOwned = findProbableDuplicate(
      { title_fr: item.title_fr, year: item.year },
      existingItems,
    );

    const cardOpacityClass = visibility.showAsPurchased
      ? 'opacity-60 grayscale'
      : '';

    if (viewMode === 'simple') {
      return (
        <div
          key={item.id}
          onClick={() => router.push(`/dvd/wishlist/${item.id}`)}
          className={`flex cursor-pointer flex-col overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] transition hover:border-[#f59e0b]/45 ${cardOpacityClass}`}
        >
          <div className="relative aspect-[2/3] w-full overflow-hidden">
            <DvdPoster
              posterUrl={item.poster_url}
              title={item.title_fr}
              mediaType={item.media_type}
              year={item.year}
              className="h-full w-full"
              compact
            />

            {/* Badges haut gauche */}
            <div className="absolute left-1.5 top-1.5 flex flex-wrap gap-1">
              {item.media_type === 'series' && (
                <span className="inline-flex items-center gap-0.5 rounded-lg bg-black/80 px-1.5 py-0.5 text-[9px] font-bold text-amber-300 backdrop-blur-sm">
                  <Tv className="h-2.5 w-2.5" />
                  Série
                </span>
              )}
              {item.format_wanted && item.format_wanted !== 'Peu importe' && (
                <span className="rounded-lg bg-black/75 px-1.5 py-0.5 text-[9px] font-semibold text-zinc-200 backdrop-blur-sm">
                  {item.format_wanted}
                </span>
              )}
            </div>

            {/* Pastille étoile discrète si prioritaire */}
            {item.priority === 'high' && (
              <span
                title="Prioritaire"
                aria-label="Prioritaire"
                className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full border border-[#f59e0b]/60 bg-black/80 text-[#f59e0b] backdrop-blur-sm"
              >
                <Star className="h-3.5 w-3.5 fill-[#f59e0b]" />
              </span>
            )}

            {/* Badge secret visible UNIQUEMENT aux autres membres */}
            {visibility.showAsPurchased && (
              <span className="absolute bottom-1.5 left-1.5 right-1.5 inline-flex items-center justify-center gap-1 rounded-lg bg-emerald-950/90 px-1.5 py-1 text-[9px] font-bold text-emerald-200 backdrop-blur-sm">
                <Check className="h-2.5 w-2.5 shrink-0" />
                {buyer && (
                  <span
                    className="inline-block h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: buyer.color }}
                  />
                )}
                <span className="truncate">
                  Acheté · Chut{buyer ? ` (${buyer.name})` : ''}
                </span>
              </span>
            )}
          </div>

          <div className="flex flex-1 flex-col gap-2 p-2.5">
            <div className="min-w-0">
              <h3 className="line-clamp-2 text-xs font-bold leading-snug text-[var(--text-primary)]">
                {item.title_fr}
              </h3>
              <p className="mt-0.5 flex items-center gap-1 text-[10px] text-[var(--text-secondary)]">
                {requester && (
                  <span
                    className="inline-block h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: requester.color }}
                  />
                )}
                <span className="truncate">
                  {requester ? `Demandé par ${requester.name}` : 'Famille'}
                </span>
              </p>
              {alreadyOwned && (
                <p className="mt-1 inline-flex items-center gap-1 rounded-md bg-amber-50 px-1.5 py-0.5 text-[9px] font-semibold text-amber-800 dark:bg-amber-500/15 dark:text-amber-300">
                  <AlertCircle className="h-2.5 w-2.5 shrink-0" />
                  Déjà en collection
                </p>
              )}
            </div>

            <div className="mt-auto space-y-1.5">
              {visibility.canSeePurchaseState && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={async (e) => {
                    e.stopPropagation();
                    setBusy(true);
                    try {
                      await onTogglePurchased(item.id, !item.is_purchased);
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className={`flex w-full items-center justify-center gap-1 rounded-xl border py-1.5 text-[10px] font-bold transition ${
                    visibility.showAsPurchased
                      ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-zinc-800 dark:text-zinc-200 hover:border-emerald-500/50 hover:text-emerald-700 dark:hover:text-emerald-300'
                  }`}
                >
                  <ShoppingBag className="h-3 w-3" />
                  {visibility.showAsPurchased ? 'Acheté ✓' : 'Acheté ?'}
                </button>
              )}

              {/* Toujours visible pour tout le monde, sans avertissement anti-spoiler */}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onConvertToCollection(item);
                }}
                className={`flex w-full items-center justify-center gap-1 rounded-xl py-1.5 text-[10px] font-semibold transition ${PASTEL_AMBER_CLASS}`}
              >
                <ArrowRightLeft className="h-3 w-3" />
                Transférer
              </button>

              <div className="flex gap-1.5">
                <button
                  type="button"
                  aria-label={`Modifier ${item.title_fr}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    openEditModal(item);
                  }}
                  className="flex flex-1 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-1.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  <Pencil className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  aria-label={`Supprimer ${item.title_fr}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    setPendingDelete(item);
                  }}
                  className="flex flex-1 items-center justify-center rounded-xl border border-red-500/30 bg-red-500/10 py-1.5 text-red-600 dark:text-red-400 hover:bg-red-500/20"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            </div>
          </div>
        </div>
      );
    }

    // Detailed list view
    return (
      <div
        key={item.id}
        onClick={() => router.push(`/dvd/wishlist/${item.id}`)}
        className={`flex cursor-pointer gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3 transition hover:border-[#f59e0b]/45 sm:gap-4 ${cardOpacityClass}`}
      >
        <div className="relative aspect-[2/3] w-20 shrink-0 self-start overflow-hidden rounded-xl border border-[var(--border-subtle)] sm:w-24">
          <DvdPoster
            posterUrl={item.poster_url}
            title={item.title_fr}
            mediaType={item.media_type}
            year={item.year}
            className="h-full w-full"
            compact
          />
          {item.priority === 'high' && (
            <span
              title="Prioritaire"
              aria-label="Prioritaire"
              className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full border border-[#f59e0b]/60 bg-black/80 text-[#f59e0b]"
            >
              <Star className="h-3 w-3 fill-[#f59e0b]" />
            </span>
          )}
        </div>

        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <h3 className="truncate text-sm font-bold text-[var(--text-primary)]">
                  {item.title_fr}
                </h3>
                {item.year && (
                  <span className="text-xs text-[var(--text-secondary)]">{item.year}</span>
                )}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px]">
                {item.priority === 'high' && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-[#f59e0b]/50 bg-[#f59e0b]/15 px-2 py-0.5 font-bold text-amber-700 dark:text-amber-300">
                    <Star className="h-2.5 w-2.5 fill-[#f59e0b]" />
                    Prioritaire
                  </span>
                )}
                <span className="inline-flex items-center gap-1 rounded-md bg-zinc-100 dark:bg-zinc-900 px-1.5 py-0.5 font-semibold text-amber-700 dark:text-amber-300">
                  {item.media_type === 'series' ? (
                    <Tv className="h-2.5 w-2.5" />
                  ) : (
                    <Film className="h-2.5 w-2.5" />
                  )}
                  {item.media_type === 'series' ? 'Série' : 'Film'}
                </span>
                {item.format_wanted && (
                  <span className="rounded-md border border-[var(--border-subtle)] bg-zinc-100 dark:bg-zinc-900 px-1.5 py-0.5 text-zinc-700 dark:text-zinc-300">
                    {item.format_wanted}
                  </span>
                )}
                {formatDuration(item.duration_min) && (
                  <span className="text-[var(--text-secondary)]">
                    {formatDuration(item.duration_min)}
                  </span>
                )}
                <span className="inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 text-zinc-700 dark:text-zinc-300">
                  {requester && (
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: requester.color }}
                    />
                  )}
                  {requester ? `Demandé par ${requester.name}` : 'Famille'}
                </span>
                {alreadyOwned && (
                  <span className="inline-flex items-center gap-1 rounded-md bg-[#f59e0b]/15 px-1.5 py-0.5 font-semibold text-amber-700 dark:text-amber-300">
                    <AlertCircle className="h-2.5 w-2.5" />
                    Déjà dans la collection
                  </span>
                )}
                {visibility.showAsPurchased && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 font-bold text-emerald-700 dark:text-emerald-300">
                    <Check className="h-2.5 w-2.5" />
                    Acheté · Chut
                    {buyer && (
                      <span className="inline-flex items-center gap-1 font-normal">
                        ·
                        <span
                          className="inline-block h-2 w-2 rounded-full"
                          style={{ backgroundColor: buyer.color }}
                        />
                        {buyer.name}
                      </span>
                    )}
                  </span>
                )}
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                aria-label={`Modifier ${item.title_fr}`}
                onClick={(e) => {
                  e.stopPropagation();
                  openEditModal(item);
                }}
                className="flex h-8 w-8 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                aria-label={`Supprimer ${item.title_fr}`}
                onClick={(e) => {
                  e.stopPropagation();
                  setPendingDelete(item);
                }}
                className="flex h-8 w-8 items-center justify-center rounded-xl border border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-400 hover:bg-red-500/20"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {item.synopsis && (
            <p className="line-clamp-2 text-[11px] leading-relaxed text-[var(--text-secondary)]">
              {item.synopsis}
            </p>
          )}

          {(item.director || item.cast_members.length > 0 || item.genres.length > 0) && (
            <p className="text-[11px] text-[var(--text-secondary)]">
              {item.director ? (
                <span>
                  {item.media_type === 'series' ? 'Cr.' : 'Réal.'}{' '}
                  <strong className="font-medium text-zinc-800 dark:text-zinc-200">
                    {item.director}
                  </strong>
                </span>
              ) : null}
              {item.director && item.cast_members.length > 0 ? ' · ' : ''}
              {item.cast_members.length > 0
                ? item.cast_members.slice(0, 4).join(', ')
                : ''}
              {(item.director || item.cast_members.length > 0) &&
              item.genres.length > 0
                ? ' · '
                : ''}
              {item.genres.length > 0 ? (
                <span className="text-[var(--text-muted)]">{item.genres.join(', ')}</span>
              ) : null}
            </p>
          )}

          {item.note && (
            <p className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[11px] italic text-zinc-700 dark:text-zinc-300">
              {item.note}
            </p>
          )}

          <div className="mt-auto flex flex-wrap items-center gap-2 pt-1">
            {visibility.canSeePurchaseState && (
              <button
                type="button"
                disabled={busy}
                onClick={async (e) => {
                  e.stopPropagation();
                  setBusy(true);
                  try {
                    await onTogglePurchased(item.id, !item.is_purchased);
                  } finally {
                    setBusy(false);
                  }
                }}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-[11px] font-bold transition ${
                  visibility.showAsPurchased
                    ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-zinc-800 dark:text-zinc-200 hover:border-emerald-500/50 hover:text-emerald-700 dark:hover:text-emerald-300'
                }`}
              >
                <ShoppingBag className="h-3.5 w-3.5" />
                {visibility.showAsPurchased ? 'Acheté ✓' : 'Déjà acheté'}
              </button>
            )}

            {/* Toujours visible pour tout le monde, sans avertissement anti-spoiler */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onConvertToCollection(item);
              }}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[11px] font-semibold transition ${PASTEL_AMBER_CLASS}`}
            >
              <ArrowRightLeft className="h-3.5 w-3.5" />
              Transférer
            </button>
          </div>
        </div>
      </div>
    );
  };

  if (isOffline) {
    return (
      <DvdWishlistOfflineScreen
        onBackToLibrary={() => router.push('/dvd')}
      />
    );
  }

  return (
    <div className="space-y-4">
      {/* Action principale + Recherche + Contrôles compacts + Panneau Filtres */}
      <div className="space-y-3 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3.5 shadow-sm dark:shadow-none">
        {/* 1. Bouton principal plein largeur tout en haut */}
        <button
          type="button"
          onClick={openAddModal}
          className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-[#f59e0b] px-4 py-3 text-base font-semibold text-black shadow-sm transition hover:bg-amber-400"
        >
          <Plus className="h-5 w-5" />
          Ajouter à la wishlist
        </button>

        {/* 2. Barre de recherche instantanée */}
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
          <input
            type="search"
            inputMode="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Titre, acteur, réalisateur, genre, note…"
            className="w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-2.5 pl-9 pr-9 text-[16px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[#f59e0b] focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              aria-label="Effacer la recherche"
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* 3. Rangée compacte : Toggle Images/Liste + Tri + Bouton Filtres */}
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Mode d'affichage Wishlist"
            className="inline-flex shrink-0 items-center gap-0.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5"
          >
            <button
              type="button"
              aria-label="Vue Images"
              aria-pressed={viewMode === 'simple'}
              onClick={() => handleChangeViewMode('simple')}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition ${
                viewMode === 'simple'
                  ? PASTEL_AMBER_CLASS
                  : 'border border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              Images
            </button>
            <button
              type="button"
              aria-label="Vue Liste détaillée"
              aria-pressed={viewMode === 'detailed'}
              onClick={() => handleChangeViewMode('detailed')}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition ${
                viewMode === 'detailed'
                  ? PASTEL_AMBER_CLASS
                  : 'border border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <List className="h-3.5 w-3.5" />
              Liste détaillée
            </button>
          </div>

          <select
            aria-label="Trier la wishlist"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as DvdWishlistSortOption)}
            className="ml-auto min-w-0 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[16px] text-zinc-800 focus:border-[#f59e0b] focus:outline-none dark:text-zinc-200"
          >
            <option value="newest">Plus récents</option>
            <option value="oldest">Plus anciens</option>
            <option value="title_asc">Titre A → Z</option>
            <option value="year_desc">Année de sortie ↓</option>
          </select>

          <button
            type="button"
            aria-label="Filtres"
            aria-expanded={filtersOpen}
            onClick={() => setFiltersOpen((prev) => !prev)}
            className={`relative inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl px-2.5 text-xs font-semibold transition ${
              activeFilterCount > 0 || filtersOpen
                ? PASTEL_AMBER_CLASS
                : 'border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <SlidersHorizontal className="h-4 w-4" />
            <span className="hidden sm:inline">Filtres</span>
            {activeFilterCount > 0 && (
              <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-amber-600 px-1 text-[10px] font-bold text-white dark:bg-amber-400 dark:text-black">
                {activeFilterCount}
              </span>
            )}
          </button>
        </div>

        {/* 4. Panneau Filtres repliable (fermé par défaut) */}
        {filtersOpen && (
          <div className="space-y-3 border-t border-[var(--border-subtle)] pt-3">
            {/* Toggle Masquer les achetés (anti-spoiler strict) */}
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                Masquer les achetés
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={hidePurchased}
                onClick={() => setHidePurchased((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-semibold transition ${
                  hidePurchased
                    ? PASTEL_AMBER_CLASS
                    : 'border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`h-2 w-2 rounded-full ${
                    hidePurchased
                      ? 'bg-amber-600 dark:bg-amber-400'
                      : 'bg-zinc-400 dark:bg-zinc-600'
                  }`}
                />
                {hidePurchased ? 'Masqués' : 'Affichés'}
              </button>
            </div>

            {/* Pills Demandé par */}
            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                Demandé par
              </p>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  aria-pressed={filterMemberId === 'all'}
                  onClick={() => setFilterMemberId('all')}
                  className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-semibold transition ${
                    filterMemberId === 'all'
                      ? PASTEL_AMBER_CLASS
                      : 'border border-[var(--border-subtle)] bg-zinc-100 text-zinc-700 hover:border-[var(--border-strong)] dark:bg-zinc-900 dark:text-zinc-300'
                  }`}
                >
                  Tous ({wishlist.length})
                </button>
                {members.map((m) => {
                  const count = wishlist.filter(
                    (w) => w.added_by_member_id === m.id,
                  ).length;
                  const active = filterMemberId === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setFilterMemberId(m.id)}
                      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold transition ${
                        active
                          ? PASTEL_AMBER_CLASS
                          : 'border border-[var(--border-subtle)] bg-zinc-100 text-zinc-700 hover:border-[var(--border-strong)] dark:bg-zinc-900 dark:text-zinc-300'
                      }`}
                    >
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: m.color }}
                      />
                      Demandé par {m.name} ({count})
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Liste des articles */}
      {filtered.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-card)] px-5 py-12 text-center">
          <Gift className="mx-auto mb-2.5 h-8 w-8 text-zinc-400 dark:text-zinc-600" />
          <p className="text-sm font-semibold text-zinc-800 dark:text-zinc-200">
            {wishlist.length === 0
              ? 'La wishlist familiale est vide'
              : 'Aucun article ne correspond à votre recherche'}
          </p>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            {wishlist.length === 0
              ? 'Ajoutez vos envies de films ou de séries manuellement ou via JSON Gemini.'
              : 'Modifiez votre recherche ou réinitialisez les filtres.'}
          </p>
        </div>
      ) : viewMode === 'simple' ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
          {filtered.map(renderCard)}
        </div>
      ) : (
        <div className="space-y-2.5">{filtered.map(renderCard)}</div>
      )}

      {/* Modale Ajout / Modification avec TMDB & JSON Gemini identique à DvdAddModal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-stretch justify-center bg-black/75 backdrop-blur-sm sm:items-center sm:p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) closeModal();
          }}
        >
          <div className="flex h-[100dvh] w-full flex-col overflow-hidden rounded-none border-0 bg-[var(--bg-card)] shadow-2xl sm:h-auto sm:max-h-[92vh] sm:max-w-lg sm:rounded-3xl sm:border sm:border-[var(--border-subtle)] md:max-w-3xl">
            <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-card)] px-4 py-3 safe-pt sm:pt-3 md:px-6">
              <h2 className="text-base font-bold text-[var(--text-primary)]">
                {editingItem
                  ? "Modifier l'article wishlist"
                  : 'Ajouter à la wishlist'}
              </h2>
              <button
                type="button"
                onClick={closeModal}
                aria-label="Fermer"
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {!editingItem && (
              <div className="border-b border-[var(--border-subtle)] px-4 py-2.5 md:px-6">
                <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-[var(--bg-card)] p-1">
                  <button
                    type="button"
                    onClick={() => setModalMode('manual')}
                    className={`rounded-xl py-2 text-xs font-semibold transition ${
                      modalMode === 'manual'
                        ? 'bg-[#f59e0b] text-black'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    Manuel
                  </button>
                  <button
                    type="button"
                    onClick={() => setModalMode('gemini')}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition ${
                      modalMode === 'gemini'
                        ? 'bg-[#f59e0b] text-black'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    JSON Gemini
                  </button>
                </div>
              </div>
            )}

            <div className="flex-1 overflow-y-auto px-4 py-4 md:px-6">
              {modalMode === 'manual' ? (
                <form
                  id="dvd-wishlist-form"
                  onSubmit={(e) => void handleSubmitForm(e)}
                  className="space-y-4"
                >
                  {prefilledFromJson && !editingItem && (
                    <div className="space-y-2 rounded-2xl border border-[#f59e0b]/45 bg-[#f59e0b]/12 px-3.5 py-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="text-xs font-medium text-amber-800 dark:text-amber-200">
                            Pré-rempli depuis le JSON — vérifie les infos avant
                            d&apos;enregistrer
                          </p>
                          {singleTmdbStatus === 'matched' && (
                            <span className="rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                              ✓ TMDB
                            </span>
                          )}
                          {singleTmdbStatus === 'ambiguous' && (
                            <span className="rounded-md bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:text-amber-200">
                              Vérifier
                            </span>
                          )}
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          {singleTmdbCandidates.length > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                setSinglePickerOpen((prev) => !prev)
                              }
                              className="inline-flex items-center gap-1 rounded-xl border border-[#f59e0b]/50 bg-white/80 px-2.5 py-1 text-[11px] font-semibold text-amber-800 hover:bg-white dark:bg-black/40 dark:text-amber-200 dark:hover:bg-black/60"
                            >
                              Changer
                              <ChevronDown
                                className={`h-3 w-3 transition ${
                                  singlePickerOpen ? 'rotate-180' : ''
                                }`}
                              />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={handleCancelSingleImport}
                            className="inline-flex items-center gap-1 rounded-xl border border-[#f59e0b]/50 bg-white/80 px-2.5 py-1 text-[11px] font-semibold text-amber-800 hover:bg-white dark:bg-black/40 dark:text-amber-200 dark:hover:bg-black/60"
                          >
                            <RotateCcw className="h-3 w-3" />
                            Annuler l&apos;import
                          </button>
                        </div>
                      </div>

                      {singlePickerOpen && singleTmdbCandidates.length > 0 && (
                        <div className="space-y-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2">
                          <p className="px-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                            Choisir une autre fiche TMDB
                          </p>
                          {singleTmdbCandidates.map((cand) => {
                            const isCurrent = form.tmdb_id === cand.tmdb_id;
                            return (
                              <button
                                key={`${cand.media_type}-${cand.tmdb_id}`}
                                type="button"
                                disabled={switchingSingleCandidate}
                                onClick={() =>
                                  void handleSelectSingleCandidate(cand)
                                }
                                className={`flex w-full items-center gap-2 rounded-lg border px-2 py-1.5 text-left transition ${
                                  isCurrent
                                    ? 'border-emerald-500/50 bg-emerald-500/10'
                                    : 'border-transparent hover:border-[var(--border-subtle)] hover:bg-[var(--bg-card)]'
                                }`}
                              >
                                <div className="h-10 w-7 shrink-0 overflow-hidden rounded bg-zinc-100 dark:bg-zinc-900">
                                  <DvdPoster
                                    posterUrl={cand.poster_url}
                                    title={cand.title_fr}
                                    mediaType={
                                      cand.media_type === 'tv'
                                        ? 'series'
                                        : 'movie'
                                    }
                                    className="h-full w-full"
                                  />
                                </div>
                                <div className="min-w-0 flex-1">
                                  <p className="truncate text-[11px] font-semibold text-[var(--text-primary)]">
                                    {cand.title_fr}
                                    {cand.year ? (
                                      <span className="ml-1 font-normal text-[var(--text-secondary)]">
                                        ({cand.year})
                                      </span>
                                    ) : null}
                                  </p>
                                  {cand.title_original &&
                                    cand.title_original.toLowerCase() !==
                                      cand.title_fr.toLowerCase() && (
                                      <p className="truncate text-[10px] text-[var(--text-muted)]">
                                        {cand.title_original}
                                      </p>
                                    )}
                                </div>
                                {switchingSingleCandidate ? (
                                  <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-amber-700 dark:text-[#f59e0b]" />
                                ) : isCurrent ? (
                                  <Check className="h-3.5 w-3.5 shrink-0 text-emerald-700 dark:text-emerald-400" />
                                ) : null}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  <WishlistFormFields
                    form={form}
                    onChange={setForm}
                    members={members}
                    suggestions={suggestions}
                    mergedLanguages={mergedLanguages}
                    isEdit={Boolean(editingItem)}
                    detailsOpen={detailsOpen}
                    onToggleDetails={() => setDetailsOpen((prev) => !prev)}
                    onTmdbApplied={(mapped) => {
                      setForm((prev) => applyTmdbMappedToForm(prev, mapped));
                      setDetailsOpen(false);
                    }}
                    duplicateLabel={
                      formDuplicate
                        ? `${formDuplicate.title_fr}${
                            formDuplicate.year ? ` (${formDuplicate.year})` : ''
                          }`
                        : null
                    }
                  />
                </form>
              ) : (
                /* Onglet JSON Gemini (identique à DvdAddModal avec enrichissement TMDB) */
                <div className="space-y-4">
                  <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3.5 text-xs leading-relaxed text-zinc-700 dark:text-zinc-300">
                    1. Copiez le prompt strict ci-dessous et envoyez-le à Gemini
                    avec vos titres.
                    <br />
                    2. Collez le JSON retourné : <strong>1 œuvre</strong>{' '}
                    pré-remplit directement l&apos;onglet Manuel (enrichi via
                    TMDB) ; <strong>2 œuvres ou plus</strong> ouvrent la liste
                    cochable.
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCopyPrompt()}
                      className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-[#f59e0b]/45 bg-[#f59e0b]/15 py-2.5 text-xs font-semibold text-amber-800 dark:text-amber-200"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      Copier prompt
                    </button>
                    <button
                      type="button"
                      onClick={() => void handlePasteFromClipboard()}
                      className="inline-flex items-center justify-center gap-1.5 rounded-2xl bg-[#f59e0b] py-2.5 text-xs font-bold text-black"
                    >
                      <ClipboardPaste className="h-3.5 w-3.5" />
                      Coller JSON
                    </button>
                  </div>

                  {pasteBoxOpen && (
                    <div className="space-y-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3">
                      <label className="block text-[11px] font-semibold text-[var(--text-secondary)]">
                        Collez manuellement la réponse JSON de Gemini :
                      </label>
                      <textarea
                        rows={6}
                        value={rawJsonText}
                        onChange={(e) => setRawJsonText(e.target.value)}
                        placeholder='{ "items": [ ... ] }'
                        className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5 font-mono text-[16px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
                      />
                      <button
                        type="button"
                        onClick={() => processRawJson(rawJsonText)}
                        className="w-full rounded-xl bg-[#f59e0b] py-2 text-xs font-bold text-black"
                      >
                        Analyser le JSON
                      </button>
                    </div>
                  )}

                  {jsonError && (
                    <div className="flex items-start gap-2 rounded-2xl border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-700 dark:text-red-300">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                      <span>{jsonError}</span>
                    </div>
                  )}

                  {tmdbEnrichingSingle && (
                    <div className="flex items-center gap-2 rounded-2xl border border-[#f59e0b]/40 bg-[#f59e0b]/10 px-3.5 py-3 text-xs text-amber-800 dark:text-amber-200">
                      <Loader2 className="h-4 w-4 shrink-0 animate-spin text-amber-700 dark:text-[#f59e0b]" />
                      <span>Enrichissement TMDB en cours…</span>
                    </div>
                  )}

                  {tmdbProgress && tmdbProgress.total > 0 && (
                    <div className="space-y-1.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3.5 py-2.5">
                      <div className="flex items-center justify-between text-[11px] font-medium text-zinc-700 dark:text-zinc-300">
                        <span className="inline-flex items-center gap-1.5">
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-700 dark:text-[#f59e0b]" />
                          Enrichissement TMDB : {tmdbProgress.completed} /{' '}
                          {tmdbProgress.total}…
                        </span>
                        <span className="tabular-nums text-[var(--text-secondary)]">
                          {Math.round(
                            (tmdbProgress.completed / tmdbProgress.total) * 100,
                          )}
                          %
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
                        <div
                          className="h-full rounded-full bg-[#f59e0b] transition-all duration-300"
                          style={{
                            width: `${Math.min(
                              100,
                              Math.round(
                                (tmdbProgress.completed / tmdbProgress.total) *
                                  100,
                              ),
                            )}%`,
                          }}
                        />
                      </div>
                    </div>
                  )}

                  {batchDrafts.length > 0 && (
                    <div className="space-y-3">
                      <div className="space-y-2.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                            Réglages communs du lot ({batchDrafts.length})
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              const allSelected = batchDrafts.every(
                                (d) => d.selected,
                              );
                              setBatchDrafts((prev) =>
                                prev.map((d) => ({
                                  ...d,
                                  selected: !allSelected,
                                })),
                              );
                            }}
                            className="text-[11px] font-semibold text-amber-700 hover:underline dark:text-amber-300"
                          >
                            {batchDrafts.every((d) => d.selected)
                              ? 'Tout décocher'
                              : 'Tout cocher'}
                          </button>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                              Format souhaité
                            </label>
                            <select
                              value={batchFormat}
                              onChange={(e) => {
                                const next = e.target
                                  .value as DvdWishlistFormat;
                                setBatchFormat(next);
                                setBatchDrafts((prev) =>
                                  prev.map((d) => ({
                                    ...d,
                                    data: { ...d.data, format_wanted: next },
                                  })),
                                );
                              }}
                              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[16px] text-[var(--text-primary)]"
                            >
                              {DVD_WISHLIST_FORMATS.map((fmt) => (
                                <option key={fmt} value={fmt}>
                                  {fmt}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div>
                            <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                              Priorité
                            </label>
                            <select
                              value={batchPriority}
                              onChange={(e) => {
                                const next = e.target
                                  .value as DvdWishlistPriority;
                                setBatchPriority(next);
                                setBatchDrafts((prev) =>
                                  prev.map((d) => ({
                                    ...d,
                                    data: { ...d.data, priority: next },
                                  })),
                                );
                              }}
                              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[16px] text-[var(--text-primary)]"
                            >
                              <option value="normal">Normale</option>
                              <option value="high">Prioritaire</option>
                            </select>
                          </div>
                        </div>
                      </div>

                      <div className="space-y-2">
                        {batchDrafts.map((draft, idx) => {
                          const isPickerOpen = openCandidateKey === draft.key;
                          const isSwitching =
                            switchingCandidateKey === draft.key;
                          const displayCandidates =
                            candidateSearchQuery.trim().length >= 2 &&
                            isPickerOpen
                              ? candidateSearchResults
                              : draft.tmdbCandidates;

                          return (
                            <div
                              key={draft.key}
                              className={`rounded-2xl border p-3 transition ${
                                draft.selected
                                  ? 'border-[#f59e0b]/50 bg-[#f59e0b]/10'
                                  : 'border-[var(--border-subtle)] bg-[var(--bg-card)] opacity-75'
                              }`}
                            >
                              <div className="flex items-center gap-2.5">
                                <input
                                  type="checkbox"
                                  checked={draft.selected}
                                  aria-label={`Sélectionner ${draft.data.title_fr}`}
                                  onChange={(e) =>
                                    setBatchDrafts((prev) =>
                                      prev.map((row, i) =>
                                        i === idx
                                          ? {
                                              ...row,
                                              selected: e.target.checked,
                                            }
                                          : row,
                                      ),
                                    )
                                  }
                                  className="h-4 w-4 shrink-0 cursor-pointer accent-[#f59e0b]"
                                />

                                <DvdBatchPosterThumbnail
                                  posterUrl={draft.data.poster_url}
                                  title={draft.data.title_fr}
                                  mediaType={draft.data.media_type}
                                  loading={draft.tmdbStatus === 'loading'}
                                  allowEmptyClick={Boolean(draft.data.tmdb_id)}
                                  onPosterClick={() =>
                                    handleBatchPosterClick(draft)
                                  }
                                />

                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="text-xs font-bold text-[var(--text-primary)]">
                                      {draft.data.title_fr}
                                    </span>
                                    {draft.data.year && (
                                      <span className="text-[11px] text-[var(--text-secondary)]">
                                        ({draft.data.year})
                                      </span>
                                    )}
                                    <span className="rounded-md bg-zinc-100 px-1.5 py-0.5 text-[9px] font-bold uppercase text-amber-700 dark:bg-zinc-900 dark:text-amber-300">
                                      {draft.data.media_type === 'series'
                                        ? 'Série'
                                        : 'Film'}
                                    </span>

                                    {/* Badge de statut TMDB */}
                                    {draft.tmdbStatus === 'loading' && (
                                      <span className="inline-flex items-center gap-1 rounded-md bg-zinc-200 px-1.5 py-0.5 text-[9px] font-semibold text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                                        <Loader2 className="h-2.5 w-2.5 animate-spin text-amber-700 dark:text-[#f59e0b]" />
                                        TMDB…
                                      </span>
                                    )}
                                    {draft.tmdbStatus === 'matched' && (
                                      <span className="rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-emerald-700 dark:text-emerald-300">
                                        ✓ TMDB
                                      </span>
                                    )}
                                    {draft.tmdbStatus === 'ambiguous' && (
                                      <span className="rounded-md bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-semibold text-amber-700 dark:text-amber-300">
                                        Vérifier
                                      </span>
                                    )}
                                    {draft.tmdbStatus === 'not_found' && (
                                      <span className="rounded-md bg-zinc-200 px-1.5 py-0.5 text-[9px] font-semibold text-[var(--text-secondary)] dark:bg-zinc-800">
                                        Non trouvé
                                      </span>
                                    )}
                                    {draft.tmdbStatus === 'error' && (
                                      <span className="rounded-md bg-red-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-red-700 dark:text-red-300">
                                        Erreur
                                      </span>
                                    )}
                                  </div>

                                  {draft.data.director && (
                                    <p className="mt-0.5 line-clamp-1 text-[11px] text-[var(--text-secondary)]">
                                      {draft.data.director}
                                    </p>
                                  )}

                                  {draft.duplicateSource && (
                                    <span className="mt-1 inline-flex items-center gap-1 rounded-lg bg-[#f59e0b]/20 px-2 py-0.5 text-[10px] font-semibold text-amber-800 dark:text-amber-300">
                                      <AlertCircle className="h-3 w-3" />
                                      {draft.duplicateSource === 'collection'
                                        ? 'Déjà dans la collection'
                                        : 'Déjà dans la wishlist'}
                                    </span>
                                  )}
                                </div>

                                <div className="flex shrink-0 flex-col items-end gap-1.5 sm:flex-row sm:items-center">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (isPickerOpen) {
                                        setOpenCandidateKey(null);
                                        setCandidateSearchQuery('');
                                        setCandidateSearchResults([]);
                                      } else {
                                        setOpenCandidateKey(draft.key);
                                        setCandidateSearchQuery('');
                                        setCandidateSearchResults([]);
                                      }
                                    }}
                                    className={`inline-flex items-center gap-1 rounded-xl border px-2 py-1.5 text-[11px] font-semibold transition ${
                                      isPickerOpen
                                        ? 'border-[#f59e0b]/60 bg-[#f59e0b]/15 text-amber-800 dark:text-amber-200'
                                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-zinc-700 hover:border-[var(--border-strong)] dark:text-zinc-300'
                                    }`}
                                  >
                                    Changer
                                    <ChevronDown
                                      className={`h-3 w-3 transition ${
                                        isPickerOpen ? 'rotate-180' : ''
                                      }`}
                                    />
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => handleOpenBatchEdit(draft)}
                                    aria-label={`Modifier ${draft.data.title_fr}`}
                                    className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[11px] font-semibold text-zinc-800 hover:border-[#f59e0b]/60 hover:text-amber-800 dark:text-zinc-200 dark:hover:text-amber-200"
                                  >
                                    <Edit3 className="h-3.5 w-3.5" />
                                    <span className="hidden sm:inline">
                                      Modifier
                                    </span>
                                  </button>
                                </div>
                              </div>

                              {/* Sélecteur rapide de candidat TMDB (avec recherche inline) */}
                              {isPickerOpen && (
                                <div className="mt-2.5 space-y-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2">
                                  <div className="relative flex items-center">
                                    <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[var(--text-muted)]" />
                                    <input
                                      type="text"
                                      value={candidateSearchQuery}
                                      onChange={(e) =>
                                        setCandidateSearchQuery(e.target.value)
                                      }
                                      placeholder="Chercher un autre titre TMDB…"
                                      className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] py-1.5 pr-8 pl-8 text-[16px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[#f59e0b]/60 focus:outline-none"
                                    />
                                    {candidateSearchLoading && (
                                      <Loader2 className="absolute right-2.5 h-3.5 w-3.5 animate-spin text-amber-700 dark:text-[#f59e0b]" />
                                    )}
                                  </div>

                                  {displayCandidates.length === 0 ? (
                                    <p className="px-2 py-2 text-center text-[11px] text-[var(--text-muted)]">
                                      {candidateSearchQuery.trim().length >= 2
                                        ? candidateSearchLoading
                                          ? 'Recherche TMDB en cours…'
                                          : 'Aucun résultat TMDB.'
                                        : 'Tape un titre ci-dessus pour rechercher sur TMDB.'}
                                    </p>
                                  ) : (
                                    <div className="space-y-1">
                                      {displayCandidates.map((cand) => {
                                        const isCurrent =
                                          draft.data.tmdb_id === cand.tmdb_id;
                                        return (
                                          <button
                                            key={`${cand.media_type}-${cand.tmdb_id}`}
                                            type="button"
                                            disabled={isSwitching}
                                            onClick={() =>
                                              void handleSelectBatchCandidate(
                                                draft,
                                                cand,
                                              )
                                            }
                                            className={`flex w-full items-center gap-2 rounded-lg border px-2 py-1.5 text-left transition ${
                                              isCurrent
                                                ? 'border-emerald-500/50 bg-emerald-500/10'
                                                : 'border-transparent hover:border-[var(--border-subtle)] hover:bg-[var(--bg-card)]'
                                            }`}
                                          >
                                            <div className="h-10 w-7 shrink-0 overflow-hidden rounded bg-zinc-100 dark:bg-zinc-900">
                                              <DvdPoster
                                                posterUrl={cand.poster_url}
                                                title={cand.title_fr}
                                                mediaType={
                                                  cand.media_type === 'tv'
                                                    ? 'series'
                                                    : 'movie'
                                                }
                                                className="h-full w-full"
                                              />
                                            </div>
                                            <div className="min-w-0 flex-1">
                                              <p className="truncate text-[11px] font-semibold text-[var(--text-primary)]">
                                                {cand.title_fr}
                                                {cand.year ? (
                                                  <span className="ml-1 font-normal text-[var(--text-secondary)]">
                                                    ({cand.year})
                                                  </span>
                                                ) : null}
                                              </p>
                                              {cand.title_original &&
                                                cand.title_original.toLowerCase() !==
                                                  cand.title_fr.toLowerCase() && (
                                                  <p className="truncate text-[10px] text-[var(--text-muted)]">
                                                    {cand.title_original}
                                                  </p>
                                                )}
                                            </div>
                                            {isSwitching ? (
                                              <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-amber-700 dark:text-[#f59e0b]" />
                                            ) : isCurrent ? (
                                              <Check className="h-3.5 w-3.5 shrink-0 text-emerald-700 dark:text-emerald-400" />
                                            ) : null}
                                          </button>
                                        );
                                      })}
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="sticky bottom-0 z-10 border-t border-[var(--border-subtle)] bg-[var(--bg-card)] px-4 pt-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] sm:pb-3 md:px-6">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={closeModal}
                  className="flex-1 rounded-2xl border border-[var(--border-subtle)] bg-zinc-100 py-3 text-xs font-semibold text-zinc-800 dark:bg-zinc-900 dark:text-zinc-200"
                >
                  Annuler
                </button>
                {modalMode === 'manual' ? (
                  <button
                    type="submit"
                    form="dvd-wishlist-form"
                    disabled={busy || !form.title_fr.trim()}
                    className="flex flex-[2] items-center justify-center gap-2 rounded-2xl bg-[#f59e0b] py-3 text-sm font-bold text-black disabled:opacity-40"
                  >
                    <Check className="h-4 w-4" />
                    {editingItem ? 'Enregistrer' : 'Ajouter'}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={selectedBatchCount === 0 || busy}
                    onClick={() => void handleImportBatch()}
                    className="flex flex-[2] items-center justify-center gap-2 rounded-2xl bg-[#f59e0b] py-3 text-sm font-bold text-black disabled:opacity-40"
                  >
                    <Check className="h-4 w-4" />
                    Ajouter la sélection à la wishlist ({selectedBatchCount})
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Sous-modale dédiée d'édition individuelle d'un élément du lot Wishlist */}
      {editingBatchKey && editingBatchForm && (
        <div
          className="fixed inset-0 z-[60] flex items-end justify-center bg-black/80 backdrop-blur-sm sm:items-center sm:p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) {
              setEditingBatchKey(null);
              setInitialBatchEditForm(null);
              setEditingBatchForm(null);
            }
          }}
        >
          <div className="flex max-h-[94dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-[#f59e0b]/40 bg-[var(--bg-card)] shadow-2xl sm:rounded-3xl md:max-w-3xl">
            <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-4 py-3 md:px-6">
              <div>
                <h3 className="text-sm font-bold text-[var(--text-primary)]">
                  Modifier l&apos;élément du lot
                </h3>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  La modification reste locale au lot avant l&apos;ajout final.
                </p>
              </div>
              <button
                type="button"
                aria-label="Fermer la sous-modale"
                onClick={() => {
                  setEditingBatchKey(null);
                  setInitialBatchEditForm(null);
                  setEditingBatchForm(null);
                }}
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              id="dvd-wishlist-batch-edit-form"
              onSubmit={handleSaveBatchEdit}
              className="flex-1 overflow-y-auto px-4 py-4 md:px-6"
            >
              <WishlistFormFields
                form={editingBatchForm}
                onChange={setEditingBatchForm}
                members={members}
                showRequesterField={false}
                suggestions={suggestions}
                mergedLanguages={mergedLanguages}
                isEdit={true}
                detailsOpen={batchEditDetailsOpen}
                onToggleDetails={() =>
                  setBatchEditDetailsOpen((prev) => !prev)
                }
                onTmdbApplied={(mapped) => {
                  setEditingBatchForm((prev) =>
                    prev ? applyTmdbMappedToForm(prev, mapped) : prev,
                  );
                  setBatchEditDetailsOpen(false);
                }}
                duplicateLabel={
                  batchEditDuplicate
                    ? `${batchEditDuplicate.title_fr}${
                        batchEditDuplicate.year
                          ? ` (${batchEditDuplicate.year})`
                          : ''
                      }`
                    : null
                }
              />
            </form>

            <div className="border-t border-[var(--border-subtle)] bg-[var(--bg-card)] px-4 pt-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] sm:pb-3 md:px-6">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditingBatchKey(null);
                    setInitialBatchEditForm(null);
                    setEditingBatchForm(null);
                  }}
                  className="flex-1 rounded-2xl border border-[var(--border-subtle)] bg-zinc-100 py-3 text-xs font-semibold text-zinc-800 dark:bg-zinc-900 dark:text-zinc-200"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  form="dvd-wishlist-batch-edit-form"
                  disabled={!editingBatchForm.title_fr.trim()}
                  className="flex flex-[2] items-center justify-center gap-2 rounded-2xl bg-[#f59e0b] py-3 text-xs font-bold text-black disabled:opacity-40"
                >
                  <Check className="h-4 w-4" />
                  Enregistrer
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation suppression obligatoire (ouverte à tous) */}
      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="Supprimer de la wishlist ?"
        description={
          pendingDelete
            ? `« ${pendingDelete.title_fr} » sera retiré définitivement de la wishlist familiale.`
            : ''
        }
        confirmLabel="Supprimer"
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          if (!pendingDelete) return;
          const id = pendingDelete.id;
          setPendingDelete(null);
          void onDeleteWishlistItem(id);
        }}
      />

      <DvdPosterPickerModal
        isOpen={Boolean(posterPickerKey && activePosterDraft)}
        title={activePosterDraft?.data.title_fr || 'Affiche'}
        currentPosterUrl={activePosterDraft?.data.poster_url}
        tmdbId={activePosterDraft?.data.tmdb_id}
        mediaType={
          activePosterDraft?.data.media_type === 'series' ? 'tv' : 'movie'
        }
        onConfirm={handleConfirmPickedPoster}
        onClose={() => setPosterPickerKey(null)}
      />
    </div>
  );
}
