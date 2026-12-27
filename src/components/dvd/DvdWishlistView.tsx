'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRightLeft,
  Check,
  ClipboardPaste,
  Copy,
  Film,
  Gift,
  LayoutGrid,
  List,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  ShoppingBag,
  Sparkles,
  Star,
  Trash2,
  Tv,
  X,
} from 'lucide-react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import {
  filterAndSortWishlistItems,
  findProbableDuplicate,
  formatDuration,
  getWishlistItemVisibility,
  type CatalogSuggestions,
} from '@/lib/dvd/domain';
import {
  DVD_GEMINI_PROMPT,
  parseDvdGeminiJson,
  type ParsedGeminiDvdItem,
} from '@/lib/dvd/geminiPrompt';
import {
  DVD_STORAGE_KEYS,
  DVD_SUGGESTED_LANGUAGES,
  DVD_WISHLIST_FORMATS,
  type DvdItemWithDetails,
  type DvdListViewMode,
  type DvdMediaType,
  type DvdMember,
  type DvdWishlistFormat,
  type DvdWishlistInput,
  type DvdWishlistItem,
  type DvdWishlistPriority,
  type DvdWishlistSortOption,
} from '@/lib/dvd/types';
import { DvdPoster } from './DvdPoster';
import { DvdTagInput } from './DvdTagInput';

interface DvdWishlistViewProps {
  wishlist: DvdWishlistItem[];
  existingItems: DvdItemWithDetails[];
  members: DvdMember[];
  activeMember: DvdMember | null;
  suggestions: CatalogSuggestions;
  onAddWishlistItem: (input: DvdWishlistInput) => Promise<void>;
  onUpdateWishlistItem: (
    id: string,
    patch: Partial<Omit<DvdWishlistInput, 'added_by_member_id'>>,
  ) => Promise<void>;
  onDeleteWishlistItem: (id: string) => Promise<void>;
  onTogglePurchased: (id: string, purchased: boolean) => Promise<void>;
  onConvertToCollection: (item: DvdWishlistItem) => void;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

interface WishlistFormState {
  title_fr: string;
  title_original: string;
  media_type: DvdMediaType;
  year: string;
  director: string;
  cast_members: string[];
  genres: string[];
  duration_min: string;
  languages: string[];
  poster_url: string;
  format_wanted: DvdWishlistFormat;
  priority: DvdWishlistPriority;
  synopsis: string;
  note: string;
}

interface WishlistBatchDraft {
  key: string;
  selected: boolean;
  parsed: ParsedGeminiDvdItem;
  format_wanted: DvdWishlistFormat;
  priority: DvdWishlistPriority;
  duplicateTitle: string | null;
}

function emptyWishlistForm(): WishlistFormState {
  return {
    title_fr: '',
    title_original: '',
    media_type: 'movie',
    year: '',
    director: '',
    cast_members: [],
    genres: [],
    duration_min: '',
    languages: ['Français'],
    poster_url: '',
    format_wanted: 'Peu importe',
    priority: 'normal',
    synopsis: '',
    note: '',
  };
}

function itemToWishlistForm(item: DvdWishlistItem): WishlistFormState {
  return {
    title_fr: item.title_fr,
    title_original: item.title_original ?? '',
    media_type: item.media_type,
    year: item.year ? String(item.year) : '',
    director: item.director ?? '',
    cast_members: [...item.cast_members],
    genres: [...item.genres],
    duration_min: item.duration_min ? String(item.duration_min) : '',
    languages: [...item.languages],
    poster_url: item.poster_url ?? '',
    format_wanted: item.format_wanted ?? 'Peu importe',
    priority: item.priority,
    synopsis: item.synopsis ?? '',
    note: item.note ?? '',
  };
}

function mapGeminiFormatToWishlist(fmt: string): DvdWishlistFormat {
  if (fmt === 'DVD' || fmt === 'Blu-ray' || fmt === '4K') return fmt;
  return 'Peu importe';
}

function parsedGeminiToWishlistForm(
  parsed: ParsedGeminiDvdItem,
): WishlistFormState {
  return {
    title_fr: parsed.title_fr,
    title_original: parsed.title_original ?? '',
    media_type: parsed.media_type,
    year: parsed.year ? String(parsed.year) : '',
    director: parsed.director ?? '',
    cast_members: [...parsed.cast_members],
    genres: [...parsed.genres],
    duration_min: parsed.duration_min ? String(parsed.duration_min) : '',
    languages: [...parsed.languages],
    poster_url: '',
    format_wanted: mapGeminiFormatToWishlist(parsed.format),
    priority: 'normal',
    synopsis: parsed.synopsis ?? '',
    note: '',
  };
}

export function DvdWishlistView({
  wishlist,
  existingItems,
  members,
  activeMember,
  suggestions,
  onAddWishlistItem,
  onUpdateWishlistItem,
  onDeleteWishlistItem,
  onTogglePurchased,
  onConvertToCollection,
  onNotify,
}: DvdWishlistViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<DvdWishlistSortOption>('newest');
  const [filterMemberId, setFilterMemberId] = useState<string>('all');
  const [viewMode, setViewMode] = useState<DvdListViewMode>('simple');

  // Form modal (add or edit)
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<'manual' | 'gemini'>('manual');
  const [editingItem, setEditingItem] = useState<DvdWishlistItem | null>(null);
  const [form, setForm] = useState<WishlistFormState>(emptyWishlistForm);
  const [prefilledFromJson, setPrefilledFromJson] = useState(false);

  // Gemini JSON state
  const [pasteBoxOpen, setPasteBoxOpen] = useState(false);
  const [rawJsonText, setRawJsonText] = useState('');
  const [jsonError, setJsonError] = useState('');
  const [batchDrafts, setBatchDrafts] = useState<WishlistBatchDraft[]>([]);
  const [batchFormat, setBatchFormat] =
    useState<DvdWishlistFormat>('Peu importe');
  const [batchPriority, setBatchPriority] =
    useState<DvdWishlistPriority>('normal');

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
      }),
    [wishlist, searchQuery, filterMemberId, sortBy],
  );

  const formDuplicate = useMemo(() => {
    if (!form.title_fr.trim()) return null;
    const yr = form.year.trim() ? Number.parseInt(form.year, 10) : null;
    return findProbableDuplicate(
      {
        title_fr: form.title_fr,
        year: yr !== null && Number.isFinite(yr) ? yr : null,
      },
      existingItems,
    );
  }, [form.title_fr, form.year, existingItems]);

  const openAddModal = () => {
    setEditingItem(null);
    setModalMode('manual');
    setForm(emptyWishlistForm());
    setPrefilledFromJson(false);
    setPasteBoxOpen(false);
    setRawJsonText('');
    setJsonError('');
    setBatchDrafts([]);
    setBatchFormat('Peu importe');
    setBatchPriority('normal');
    setModalOpen(true);
  };

  const openEditModal = (item: DvdWishlistItem) => {
    setEditingItem(item);
    setModalMode('manual');
    setForm(itemToWishlistForm(item));
    setPrefilledFromJson(false);
    setPasteBoxOpen(false);
    setRawJsonText('');
    setJsonError('');
    setBatchDrafts([]);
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

  const processRawJson = (text: string) => {
    const result = parseDvdGeminiJson(text);
    if (!result.ok) {
      setJsonError(result.error);
      setBatchDrafts([]);
      return;
    }
    setJsonError('');
    setPasteBoxOpen(false);

    if (result.items.length === 1) {
      setForm(parsedGeminiToWishlistForm(result.items[0]));
      setPrefilledFromJson(true);
      setBatchDrafts([]);
      setModalMode('manual');
      return;
    }

    const drafts: WishlistBatchDraft[] = result.items.map((parsed, idx) => {
      const dup = findProbableDuplicate(
        { title_fr: parsed.title_fr, year: parsed.year },
        existingItems,
      );
      return {
        key: `${idx}-${parsed.title_fr}`,
        selected: !dup,
        parsed,
        format_wanted: mapGeminiFormatToWishlist(parsed.format),
        priority: batchPriority,
        duplicateTitle: dup
          ? `${dup.title_fr}${dup.year ? ` (${dup.year})` : ''}`
          : null,
      };
    });
    setBatchDrafts(drafts);
  };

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
        const p = draft.parsed;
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
          poster_url: null,
          synopsis: p.synopsis,
          format_wanted: draft.format_wanted,
          priority: draft.priority,
          added_by_member_id: activeMember?.id ?? null,
          note: null,
        });
      }
      setModalOpen(false);
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title_fr.trim()) return;
    const parsedYear = form.year.trim() ? Number.parseInt(form.year, 10) : null;
    const cleanYear =
      parsedYear !== null && Number.isFinite(parsedYear) ? parsedYear : null;
    const parsedDur = form.duration_min.trim()
      ? Number.parseInt(form.duration_min, 10)
      : null;
    const cleanDur =
      parsedDur !== null && Number.isFinite(parsedDur) && parsedDur > 0
        ? parsedDur
        : null;

    const commonPayload = {
      title_fr: form.title_fr.trim(),
      title_original: form.title_original.trim() || null,
      media_type: form.media_type,
      year: cleanYear,
      director: form.director.trim() || null,
      cast_members: [...form.cast_members],
      genres: [...form.genres],
      duration_min: cleanDur,
      languages: [...form.languages],
      poster_url: form.poster_url.trim() || null,
      format_wanted: form.format_wanted,
      priority: form.priority,
      synopsis: form.synopsis.trim() || null,
      note: form.note.trim() || null,
    };

    setBusy(true);
    try {
      if (editingItem) {
        await onUpdateWishlistItem(editingItem.id, commonPayload);
      } else {
        await onAddWishlistItem({
          ...commonPayload,
          added_by_member_id: activeMember?.id ?? null,
        });
      }
      setModalOpen(false);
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
      ? 'opacity-50 grayscale'
      : '';

    if (viewMode === 'simple') {
      return (
        <div
          key={item.id}
          className={`flex flex-col overflow-hidden rounded-2xl border border-[#27272a] bg-[#121216] transition ${cardOpacityClass}`}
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
              <span className="absolute bottom-1.5 left-1.5 right-1.5 inline-flex items-center justify-center gap-1 rounded-lg bg-emerald-950/90 px-1.5 py-1 text-[9px] font-bold text-emerald-300 backdrop-blur-sm">
                <Check className="h-2.5 w-2.5 shrink-0" />
                <span className="truncate">
                  Acheté · Chut{buyer ? ` (${buyer.name})` : ''}
                </span>
              </span>
            )}
          </div>

          <div className="flex flex-1 flex-col gap-2 p-2.5">
            <div className="min-w-0">
              <h3 className="line-clamp-2 text-xs font-bold leading-snug text-white">
                {item.title_fr}
              </h3>
              <p className="mt-0.5 flex items-center gap-1 text-[10px] text-zinc-400">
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
                <p className="mt-1 inline-flex items-center gap-1 rounded-md bg-[#f59e0b]/15 px-1.5 py-0.5 text-[9px] font-semibold text-amber-300">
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
                  onClick={async () => {
                    setBusy(true);
                    try {
                      await onTogglePurchased(item.id, !item.is_purchased);
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className={`flex w-full items-center justify-center gap-1 rounded-xl border py-1.5 text-[10px] font-bold transition ${
                    visibility.showAsPurchased
                      ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                      : 'border-[#27272a] bg-zinc-950 text-zinc-200 hover:border-emerald-500/50 hover:text-emerald-300'
                  }`}
                >
                  <ShoppingBag className="h-3 w-3" />
                  {visibility.showAsPurchased ? 'Acheté ✓' : 'Déjà acheté'}
                </button>
              )}

              {/* Toujours visible pour tout le monde, sans avertissement anti-spoiler */}
              <button
                type="button"
                onClick={() => onConvertToCollection(item)}
                className="flex w-full items-center justify-center gap-1 rounded-xl bg-[#f59e0b] py-1.5 text-[10px] font-bold text-black hover:bg-amber-400"
              >
                <ArrowRightLeft className="h-3 w-3" />
                Transférer
              </button>

              <div className="flex gap-1.5">
                <button
                  type="button"
                  aria-label={`Modifier ${item.title_fr}`}
                  onClick={() => openEditModal(item)}
                  className="flex flex-1 items-center justify-center rounded-xl border border-[#27272a] bg-zinc-950 py-1.5 text-zinc-400 hover:text-white"
                >
                  <Pencil className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  aria-label={`Supprimer ${item.title_fr}`}
                  onClick={() => setPendingDelete(item)}
                  className="flex flex-1 items-center justify-center rounded-xl border border-red-500/30 bg-red-500/10 py-1.5 text-red-400 hover:bg-red-500/20"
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
        className={`flex gap-3 rounded-2xl border border-[#27272a] bg-[#121216] p-3 transition sm:gap-4 ${cardOpacityClass}`}
      >
        <div className="relative w-[74px] shrink-0 overflow-hidden rounded-xl border border-[#27272a] sm:w-[88px]">
          <DvdPoster
            posterUrl={item.poster_url}
            title={item.title_fr}
            mediaType={item.media_type}
            year={item.year}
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
                <h3 className="truncate text-sm font-bold text-white">
                  {item.title_fr}
                </h3>
                {item.year && (
                  <span className="text-xs text-zinc-400">{item.year}</span>
                )}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px]">
                {item.priority === 'high' && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-[#f59e0b]/50 bg-[#f59e0b]/15 px-2 py-0.5 font-bold text-amber-300">
                    <Star className="h-2.5 w-2.5 fill-[#f59e0b]" />
                    Prioritaire
                  </span>
                )}
                <span className="inline-flex items-center gap-1 rounded-md bg-zinc-900 px-1.5 py-0.5 font-semibold text-amber-300">
                  {item.media_type === 'series' ? (
                    <Tv className="h-2.5 w-2.5" />
                  ) : (
                    <Film className="h-2.5 w-2.5" />
                  )}
                  {item.media_type === 'series' ? 'Série' : 'Film'}
                </span>
                {item.format_wanted && (
                  <span className="rounded-md border border-[#27272a] bg-zinc-900 px-1.5 py-0.5 text-zinc-300">
                    {item.format_wanted}
                  </span>
                )}
                {formatDuration(item.duration_min) && (
                  <span className="text-zinc-400">
                    {formatDuration(item.duration_min)}
                  </span>
                )}
                <span className="inline-flex items-center gap-1 rounded-full border border-[#27272a] bg-zinc-950 px-2 py-0.5 text-zinc-300">
                  {requester && (
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: requester.color }}
                    />
                  )}
                  {requester ? `Demandé par ${requester.name}` : 'Famille'}
                </span>
                {alreadyOwned && (
                  <span className="inline-flex items-center gap-1 rounded-md bg-[#f59e0b]/15 px-1.5 py-0.5 font-semibold text-amber-300">
                    <AlertCircle className="h-2.5 w-2.5" />
                    Déjà dans la collection
                  </span>
                )}
                {visibility.showAsPurchased && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 font-bold text-emerald-300">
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
                onClick={() => openEditModal(item)}
                className="flex h-8 w-8 items-center justify-center rounded-xl border border-[#27272a] bg-zinc-950 text-zinc-400 hover:text-white"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                aria-label={`Supprimer ${item.title_fr}`}
                onClick={() => setPendingDelete(item)}
                className="flex h-8 w-8 items-center justify-center rounded-xl border border-red-500/30 bg-red-500/10 text-red-400 hover:bg-red-500/20"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {item.synopsis && (
            <p className="line-clamp-2 text-[11px] leading-relaxed text-zinc-400">
              {item.synopsis}
            </p>
          )}

          {(item.director || item.cast_members.length > 0 || item.genres.length > 0) && (
            <p className="text-[11px] text-zinc-400">
              {item.director ? (
                <span>
                  {item.media_type === 'series' ? 'Cr.' : 'Réal.'}{' '}
                  <strong className="font-medium text-zinc-200">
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
                <span className="text-zinc-500">{item.genres.join(', ')}</span>
              ) : null}
            </p>
          )}

          {item.note && (
            <p className="rounded-xl border border-[#27272a] bg-zinc-950/70 px-2.5 py-1.5 text-[11px] italic text-zinc-300">
              {item.note}
            </p>
          )}

          <div className="mt-auto flex flex-wrap items-center gap-2 pt-1">
            {visibility.canSeePurchaseState && (
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await onTogglePurchased(item.id, !item.is_purchased);
                  } finally {
                    setBusy(false);
                  }
                }}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-[11px] font-bold transition ${
                  visibility.showAsPurchased
                    ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                    : 'border-[#27272a] bg-zinc-950 text-zinc-200 hover:border-emerald-500/50 hover:text-emerald-300'
                }`}
              >
                <ShoppingBag className="h-3.5 w-3.5" />
                {visibility.showAsPurchased ? 'Acheté ✓' : 'Déjà acheté'}
              </button>
            )}

            {/* Toujours visible pour tout le monde, sans avertissement anti-spoiler */}
            <button
              type="button"
              onClick={() => onConvertToCollection(item)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#f59e0b] px-3 py-1.5 text-[11px] font-bold text-black hover:bg-amber-400"
            >
              <ArrowRightLeft className="h-3.5 w-3.5" />
              Transférer
            </button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* Recherche + Action + Filtres + Tri + Toggle vue */}
      <div className="space-y-3 rounded-3xl border border-[#27272a] bg-[#121216] p-3.5">
        {/* Barre de recherche instantanée */}
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
          <input
            type="search"
            inputMode="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Titre, acteur, réalisateur, genre, note…"
            className="w-full rounded-2xl border border-[#27272a] bg-zinc-950 py-2.5 pl-9 pr-9 text-[16px] text-white placeholder:text-zinc-500 focus:border-[#f59e0b] focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              aria-label="Effacer la recherche"
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-zinc-400 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex items-center gap-1.5 rounded-2xl bg-[#f59e0b] px-4 py-2 text-xs font-bold text-black transition hover:bg-amber-400"
          >
            <Plus className="h-4 w-4" />
            Ajouter à la wishlist
          </button>

          <div className="flex items-center gap-2">
            <div
              role="group"
              aria-label="Mode d'affichage Wishlist"
              className="inline-flex items-center rounded-xl border border-[#27272a] bg-zinc-950 p-0.5"
            >
              <button
                type="button"
                aria-label="Vue Images"
                aria-pressed={viewMode === 'simple'}
                onClick={() => handleChangeViewMode('simple')}
                className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold transition ${
                  viewMode === 'simple'
                    ? 'bg-[#f59e0b] text-black'
                    : 'text-zinc-400 hover:text-white'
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
                className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold transition ${
                  viewMode === 'detailed'
                    ? 'bg-[#f59e0b] text-black'
                    : 'text-zinc-400 hover:text-white'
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
              className="rounded-xl border border-[#27272a] bg-zinc-950 px-2.5 py-1 text-[16px] text-zinc-200 focus:border-[#f59e0b] focus:outline-none"
            >
              <option value="newest">Plus récents</option>
              <option value="oldest">Plus anciens</option>
              <option value="title_asc">Titre A → Z</option>
              <option value="year_desc">Année de sortie ↓</option>
            </select>
          </div>
        </div>

        {/* Filtre rapide Tous / Demandé par [membre] */}
        <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
          <button
            type="button"
            onClick={() => setFilterMemberId('all')}
            className={`shrink-0 rounded-full border px-3 py-1 text-[11px] font-semibold transition ${
              filterMemberId === 'all'
                ? 'border-[#f59e0b]/60 bg-[#f59e0b] text-black'
                : 'border-[#27272a] bg-zinc-900 text-zinc-300'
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
                onClick={() => setFilterMemberId(m.id)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold transition ${
                  active
                    ? 'border-[#f59e0b]/60 bg-[#f59e0b]/20 text-white'
                    : 'border-[#27272a] bg-zinc-900 text-zinc-300'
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

      {/* Liste des articles */}
      {filtered.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-[#27272a] bg-[#121216] px-5 py-12 text-center">
          <Gift className="mx-auto mb-2.5 h-8 w-8 text-zinc-600" />
          <p className="text-sm font-semibold text-zinc-200">
            {wishlist.length === 0
              ? 'La wishlist familiale est vide'
              : 'Aucun article ne correspond à votre recherche'}
          </p>
          <p className="mt-1 text-xs text-zinc-400">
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

      {/* Modale Ajout / Modification avec JSON Gemini identique à DvdAddModal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-stretch justify-center bg-black/75 backdrop-blur-sm sm:items-center sm:p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setModalOpen(false);
          }}
        >
          <div className="flex h-[100dvh] w-full flex-col overflow-hidden rounded-none border-0 bg-[#0e0e12] shadow-2xl sm:h-auto sm:max-h-[92vh] sm:max-w-lg sm:rounded-3xl sm:border sm:border-[#27272a] md:max-w-3xl">
            <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-[#27272a] bg-[#0e0e12] px-4 py-3 safe-pt sm:pt-3 md:px-6">
              <h2 className="text-base font-bold text-white">
                {editingItem
                  ? "Modifier l'article wishlist"
                  : 'Ajouter à la wishlist'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Fermer"
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#27272a] bg-[#121216] text-zinc-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {!editingItem && (
              <div className="border-b border-[#27272a] px-4 py-2.5 md:px-6">
                <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-[#121216] p-1">
                  <button
                    type="button"
                    onClick={() => setModalMode('manual')}
                    className={`rounded-xl py-2 text-xs font-semibold transition ${
                      modalMode === 'manual'
                        ? 'bg-[#f59e0b] text-black'
                        : 'text-zinc-400 hover:text-white'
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
                        : 'text-zinc-400 hover:text-white'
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
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#f59e0b]/45 bg-[#f59e0b]/12 px-3.5 py-2.5">
                      <p className="text-xs font-medium text-amber-200">
                        Pré-rempli depuis le JSON — vérifie les infos avant
                        d&apos;ajouter à la wishlist
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setForm(emptyWishlistForm());
                          setPrefilledFromJson(false);
                          setRawJsonText('');
                          setJsonError('');
                        }}
                        className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-[#f59e0b]/50 bg-black/40 px-2.5 py-1 text-[11px] font-semibold text-amber-200 hover:bg-black/60"
                      >
                        <RotateCcw className="h-3 w-3" />
                        Annuler l&apos;import
                      </button>
                    </div>
                  )}

                  {formDuplicate && (
                    <div className="flex items-start gap-2 rounded-2xl border border-[#f59e0b]/45 bg-[#f59e0b]/12 px-3 py-2.5 text-xs text-amber-200">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#f59e0b]" />
                      <span>
                        <strong>Déjà dans la collection</strong> :{' '}
                        {formDuplicate.title_fr}
                        {formDuplicate.year ? ` (${formDuplicate.year})` : ''}.
                      </span>
                    </div>
                  )}

                  <div className="space-y-4 md:grid md:grid-cols-2 md:items-start md:gap-5 md:space-y-0">
                    {/* Colonne gauche */}
                    <div className="space-y-4">
                      {/* Priorité Normale / Prioritaire */}
                      <div className="space-y-1.5">
                        <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                          Priorité
                        </label>
                        <div className="grid grid-cols-2 gap-1.5 rounded-2xl border border-[#27272a] bg-zinc-950 p-1">
                          <button
                            type="button"
                            onClick={() =>
                              setForm({ ...form, priority: 'normal' })
                            }
                            className={`rounded-xl py-2 text-xs font-semibold transition ${
                              form.priority === 'normal'
                                ? 'bg-zinc-800 text-white'
                                : 'text-zinc-400 hover:text-zinc-200'
                            }`}
                          >
                            Normale
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setForm({ ...form, priority: 'high' })
                            }
                            className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-bold transition ${
                              form.priority === 'high'
                                ? 'bg-[#f59e0b] text-black'
                                : 'text-zinc-400 hover:text-amber-300'
                            }`}
                          >
                            <Star
                              className={`h-3.5 w-3.5 ${
                                form.priority === 'high' ? 'fill-black' : ''
                              }`}
                            />
                            Prioritaire
                          </button>
                        </div>
                      </div>

                      <div>
                        <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                          Titre français *
                        </label>
                        <input
                          type="text"
                          required
                          value={form.title_fr}
                          onChange={(e) =>
                            setForm({ ...form, title_fr: e.target.value })
                          }
                          placeholder="Ex. Dune : Deuxième Partie"
                          className="w-full rounded-2xl border border-[#27272a] bg-zinc-950 px-3 py-2 text-[16px] text-white placeholder:text-zinc-500 focus:border-[#f59e0b] focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                          Titre original
                        </label>
                        <input
                          type="text"
                          value={form.title_original}
                          onChange={(e) =>
                            setForm({ ...form, title_original: e.target.value })
                          }
                          placeholder="Optionnel"
                          className="w-full rounded-2xl border border-[#27272a] bg-zinc-950 px-3 py-2 text-[16px] text-white placeholder:text-zinc-500 focus:border-[#f59e0b] focus:outline-none"
                        />
                      </div>

                      <div className="grid grid-cols-3 gap-2">
                        <div>
                          <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                            Type
                          </label>
                          <select
                            value={form.media_type}
                            onChange={(e) =>
                              setForm({
                                ...form,
                                media_type: e.target.value as DvdMediaType,
                              })
                            }
                            className="w-full rounded-2xl border border-[#27272a] bg-zinc-950 px-2 py-2 text-[16px] text-white"
                          >
                            <option value="movie">Film</option>
                            <option value="series">Série</option>
                          </select>
                        </div>

                        <div>
                          <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                            Année
                          </label>
                          <input
                            type="number"
                            inputMode="numeric"
                            value={form.year}
                            onChange={(e) =>
                              setForm({ ...form, year: e.target.value })
                            }
                            placeholder="2024"
                            className="w-full rounded-2xl border border-[#27272a] bg-zinc-950 px-2.5 py-2 text-[16px] text-white"
                          />
                        </div>

                        <div>
                          <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                            Durée (min)
                          </label>
                          <input
                            type="number"
                            inputMode="numeric"
                            min={1}
                            value={form.duration_min}
                            onChange={(e) =>
                              setForm({ ...form, duration_min: e.target.value })
                            }
                            placeholder="120"
                            className="w-full rounded-2xl border border-[#27272a] bg-zinc-950 px-2.5 py-2 text-[16px] text-white"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                            Format souhaité
                          </label>
                          <select
                            value={form.format_wanted}
                            onChange={(e) =>
                              setForm({
                                ...form,
                                format_wanted: e.target
                                  .value as DvdWishlistFormat,
                              })
                            }
                            className="w-full rounded-2xl border border-[#27272a] bg-zinc-950 px-2.5 py-2 text-[16px] text-white"
                          >
                            {DVD_WISHLIST_FORMATS.map((fmt) => (
                              <option key={fmt} value={fmt}>
                                {fmt}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                            {form.media_type === 'series'
                              ? 'Créateur'
                              : 'Réalisateur'}
                          </label>
                          <input
                            type="text"
                            value={form.director}
                            onChange={(e) =>
                              setForm({ ...form, director: e.target.value })
                            }
                            placeholder="Nom…"
                            className="w-full rounded-2xl border border-[#27272a] bg-zinc-950 px-2.5 py-2 text-[16px] text-white placeholder:text-zinc-500"
                          />
                        </div>
                      </div>

                      <div className="space-y-2 rounded-2xl border border-[#27272a] bg-[#121216] p-3">
                        <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                          URL de l&apos;affiche
                        </label>
                        <div className="flex gap-3">
                          <div className="w-16 shrink-0 overflow-hidden rounded-xl border border-[#27272a]">
                            <DvdPoster
                              posterUrl={form.poster_url || null}
                              title={form.title_fr || 'Aperçu'}
                              mediaType={form.media_type}
                              compact
                            />
                          </div>
                          <input
                            type="url"
                            inputMode="url"
                            value={form.poster_url}
                            onChange={(e) =>
                              setForm({ ...form, poster_url: e.target.value })
                            }
                            placeholder="https://…/affiche.jpg"
                            className="h-[42px] min-w-0 flex-1 self-center rounded-2xl border border-[#27272a] bg-zinc-950 px-3 text-[16px] text-white placeholder:text-zinc-500"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Colonne droite */}
                    <div className="space-y-4">
                      <DvdTagInput
                        label="Acteurs"
                        values={form.cast_members}
                        onChange={(next) =>
                          setForm({ ...form, cast_members: next })
                        }
                        suggestions={suggestions.actors}
                        placeholder="Ex. Timothée Chalamet…"
                        reorderable
                        helperText="Ordre d'affiche (← →)"
                      />

                      <DvdTagInput
                        label="Genres"
                        values={form.genres}
                        onChange={(next) => setForm({ ...form, genres: next })}
                        suggestions={suggestions.genres}
                        placeholder="Ex. Science-fiction, Drame…"
                      />

                      <DvdTagInput
                        label="Langues"
                        values={form.languages}
                        onChange={(next) =>
                          setForm({ ...form, languages: next })
                        }
                        suggestions={mergedLanguages}
                        placeholder="Ex. Français, Anglais…"
                      />

                      <div>
                        <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                          Synopsis
                        </label>
                        <textarea
                          rows={3}
                          value={form.synopsis}
                          onChange={(e) =>
                            setForm({ ...form, synopsis: e.target.value })
                          }
                          placeholder="Résumé court (optionnel)…"
                          className="w-full rounded-2xl border border-[#27272a] bg-zinc-950 px-3 py-2 text-[16px] text-white placeholder:text-zinc-500"
                        />
                      </div>

                      <div>
                        <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                          Note courte
                        </label>
                        <input
                          type="text"
                          value={form.note}
                          onChange={(e) =>
                            setForm({ ...form, note: e.target.value })
                          }
                          placeholder="Édition collector, vu en occase…"
                          className="w-full rounded-2xl border border-[#27272a] bg-zinc-950 px-3 py-2 text-[16px] text-white placeholder:text-zinc-500"
                        />
                      </div>
                    </div>
                  </div>
                </form>
              ) : (
                /* Onglet JSON Gemini (identique à DvdAddModal) */
                <div className="space-y-4">
                  <div className="rounded-2xl border border-[#27272a] bg-[#121216] p-3.5 text-xs leading-relaxed text-zinc-300">
                    1. Copiez le prompt strict ci-dessous et envoyez-le à Gemini
                    avec vos titres.
                    <br />
                    2. Collez le JSON retourné : <strong>1 œuvre</strong>{' '}
                    pré-remplit directement l&apos;onglet Manuel ;{' '}
                    <strong>2 œuvres ou plus</strong> ouvrent la liste cochable.
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCopyPrompt()}
                      className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-[#f59e0b]/45 bg-[#f59e0b]/15 py-2.5 text-xs font-semibold text-amber-200"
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
                    <div className="space-y-2 rounded-2xl border border-[#27272a] bg-[#121216] p-3">
                      <label className="block text-[11px] font-semibold text-zinc-400">
                        Collez manuellement la réponse JSON de Gemini :
                      </label>
                      <textarea
                        rows={6}
                        value={rawJsonText}
                        onChange={(e) => setRawJsonText(e.target.value)}
                        placeholder='{ "items": [ ... ] }'
                        className="w-full rounded-xl border border-[#27272a] bg-zinc-950 p-2.5 font-mono text-[16px] text-white placeholder:text-zinc-600"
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
                    <div className="flex items-start gap-2 rounded-2xl border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-300">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                      <span>{jsonError}</span>
                    </div>
                  )}

                  {batchDrafts.length > 0 && (
                    <div className="space-y-3">
                      <div className="grid grid-cols-2 gap-2 rounded-2xl border border-[#27272a] bg-[#121216] p-3">
                        <div>
                          <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                            Format commun
                          </label>
                          <select
                            value={batchFormat}
                            onChange={(e) => {
                              const next = e.target.value as DvdWishlistFormat;
                              setBatchFormat(next);
                              setBatchDrafts((prev) =>
                                prev.map((d) => ({ ...d, format_wanted: next })),
                              );
                            }}
                            className="w-full rounded-xl border border-[#27272a] bg-zinc-950 px-2.5 py-1.5 text-[16px] text-white"
                          >
                            {DVD_WISHLIST_FORMATS.map((fmt) => (
                              <option key={fmt} value={fmt}>
                                {fmt}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                            Priorité commune
                          </label>
                          <select
                            value={batchPriority}
                            onChange={(e) => {
                              const next = e.target
                                .value as DvdWishlistPriority;
                              setBatchPriority(next);
                              setBatchDrafts((prev) =>
                                prev.map((d) => ({ ...d, priority: next })),
                              );
                            }}
                            className="w-full rounded-xl border border-[#27272a] bg-zinc-950 px-2.5 py-1.5 text-[16px] text-white"
                          >
                            <option value="normal">Normale</option>
                            <option value="high">Prioritaire</option>
                          </select>
                        </div>
                      </div>

                      <div className="space-y-2">
                        {batchDrafts.map((draft, idx) => (
                          <div
                            key={draft.key}
                            className={`flex items-start gap-2.5 rounded-2xl border p-3 transition ${
                              draft.selected
                                ? 'border-[#f59e0b]/50 bg-[#f59e0b]/10'
                                : 'border-[#27272a] bg-[#121216] opacity-75'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={draft.selected}
                              onChange={(e) =>
                                setBatchDrafts((prev) =>
                                  prev.map((row, i) =>
                                    i === idx
                                      ? { ...row, selected: e.target.checked }
                                      : row,
                                  ),
                                )
                              }
                              className="mt-1 h-4 w-4 shrink-0 accent-[#f59e0b]"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-xs font-bold text-white">
                                  {draft.parsed.title_fr}
                                </span>
                                {draft.parsed.year && (
                                  <span className="text-[11px] text-zinc-400">
                                    ({draft.parsed.year})
                                  </span>
                                )}
                              </div>
                              {draft.parsed.director && (
                                <p className="text-[11px] text-zinc-400">
                                  {draft.parsed.director}
                                </p>
                              )}
                              {draft.duplicateTitle && (
                                <span className="mt-1 inline-flex items-center gap-1 rounded-lg bg-[#f59e0b]/20 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                                  <AlertCircle className="h-3 w-3" />
                                  Déjà dans la collection
                                </span>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="sticky bottom-0 z-10 border-t border-[#27272a] bg-[#0e0e12] px-4 pt-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] sm:pb-3 md:px-6">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="flex-1 rounded-2xl border border-[#27272a] bg-zinc-900 py-3 text-xs font-semibold text-zinc-200"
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
                    Ajouter la sélection ({selectedBatchCount})
                  </button>
                )}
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
    </div>
  );
}
