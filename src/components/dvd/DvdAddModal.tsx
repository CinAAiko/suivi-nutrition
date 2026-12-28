'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  ChevronDown,
  ClipboardPaste,
  Copy,
  Edit3,
  Loader2,
  MapPin,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import {
  applyBatchCommonSettings,
  applyTmdbCandidateToDraft,
  createBatchDraftsFromGemini,
  enrichBatchDraftsWithTmdb,
  enrichSingleItemWithTmdb,
  parsedGeminiToDvdItemInput,
  updateBatchDraftItem,
  type DvdBatchCommonSettings,
  type DvdBatchItemDraft,
} from '@/lib/dvd/batchImport';
import {
  findProbableDuplicate,
  formatLocationLabel,
  toggleOwnerMemberId,
  type CatalogSuggestions,
} from '@/lib/dvd/domain';
import { DVD_GEMINI_PROMPT, parseDvdGeminiJson } from '@/lib/dvd/geminiPrompt';
import {
  readLastDvdLocation,
  resolveInitialPhysicalLocation,
  saveLastDvdLocation,
} from '@/lib/dvd/lastLocation';
import type { TmdbSearchCandidate } from '@/lib/tmdb/mapper';
import { useUnsavedChanges } from '@/lib/dvd/useUnsavedChanges';
import type {
  DvdItemInput,
  DvdItemWithDetails,
  DvdLocation,
  DvdMember,
  DvdOwnershipType,
  DvdRoom,
} from '@/lib/dvd/types';
import { DvdItemFormFields } from './DvdItemFormFields';
import { DvdLocationSelect } from './DvdLocationSelect';
import { DvdPoster } from './DvdPoster';

interface DvdAddModalProps {
  open: boolean;
  rooms: DvdRoom[];
  locations: DvdLocation[];
  members?: DvdMember[];
  activeMemberId?: string | null;
  existingItems: DvdItemWithDetails[];
  suggestions: CatalogSuggestions;
  initialPrefill?: Partial<DvdItemInput> | null;
  prefillBannerText?: string | null;
  onClose: () => void;
  onCreateItem: (input: DvdItemInput) => Promise<void>;
  onCreateBatch: (inputs: DvdItemInput[]) => Promise<void>;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

function createEmptyItemInput(
  defaultLocationId: string | null = null,
  defaultShelfLevel: number | null = null,
  defaultOwnerMemberIds: string[] = [],
): DvdItemInput {
  return {
    media_type: 'movie',
    ownership_type: 'physical',
    source_note: null,
    title_fr: '',
    title_original: null,
    year: null,
    director: null,
    cast_members: [],
    genres: [],
    duration_min: null,
    format: 'DVD',
    languages: ['Français'],
    synopsis: null,
    poster_url: null,
    tmdb_id: null,
    barcode: null,
    location_id: defaultLocationId || null,
    shelf_level: defaultLocationId ? defaultShelfLevel : null,
    shelf_order: null,
    presence_status: 'on_shelf',
    loaned_to: null,
    loaned_at: null,
    owner_member_ids: [...defaultOwnerMemberIds],
    is_exact: true,
    note: null,
    seasons: [
      {
        season_number: 1,
        episode_count: 10,
        year: null,
        owner_member_ids: [],
      },
    ],
  };
}

export function DvdAddModal({
  open,
  rooms,
  locations,
  members = [],
  activeMemberId = null,
  existingItems,
  suggestions,
  initialPrefill = null,
  prefillBannerText = null,
  onClose,
  onCreateItem,
  onCreateBatch,
  onNotify,
}: DvdAddModalProps) {
  const [mode, setMode] = useState<'manual' | 'gemini'>('manual');
  const [busy, setBusy] = useState(false);

  // Manual form state
  const [initialFormValue, setInitialFormValue] = useState<DvdItemInput>(() =>
    createEmptyItemInput(null, null, []),
  );
  const [formValue, setFormValue] = useState<DvdItemInput>(() =>
    createEmptyItemInput(null, null, []),
  );
  const [prefilledFromJson, setPrefilledFromJson] = useState(false);
  const wasOpenRef = useRef(false);

  // Gemini batch import state
  const [pasteBoxOpen, setPasteBoxOpen] = useState(false);
  const [rawJsonText, setRawJsonText] = useState('');
  const [jsonError, setJsonError] = useState('');
  const [batchDrafts, setBatchDrafts] = useState<DvdBatchItemDraft[]>([]);
  const [batchSettings, setBatchSettings] = useState<DvdBatchCommonSettings>({
    ownership_type: 'physical',
    source_note: '',
    location_id: '',
    shelf_level: null,
    owner_member_ids: [],
  });

  // TMDB enrichment state
  const [tmdbEnrichingSingle, setTmdbEnrichingSingle] = useState(false);
  const [tmdbProgress, setTmdbProgress] = useState<{
    completed: number;
    total: number;
  } | null>(null);
  const [openCandidateKey, setOpenCandidateKey] = useState<string | null>(null);
  const [switchingCandidateKey, setSwitchingCandidateKey] = useState<
    string | null
  >(null);
  const tmdbAbortRef = useRef<AbortController | null>(null);

  const abortTmdbEnrichment = () => {
    if (tmdbAbortRef.current) {
      tmdbAbortRef.current.abort();
      tmdbAbortRef.current = null;
    }
    setTmdbEnrichingSingle(false);
    setTmdbProgress(null);
  };

  // Individual batch edit sub-modal state
  const [editingBatchKey, setEditingBatchKey] = useState<string | null>(null);
  const [initialBatchEditValue, setInitialBatchEditValue] =
    useState<DvdItemInput | null>(null);
  const [editingBatchValue, setEditingBatchValue] = useState<DvdItemInput | null>(
    null,
  );

  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      abortTmdbEnrichment();
      return;
    }
    if (wasOpenRef.current) return;
    wasOpenRef.current = true;

    const initialLoc = resolveInitialPhysicalLocation(
      readLastDvdLocation(),
      rooms,
      locations,
    );
    const defaultOwners = activeMemberId ? [activeMemberId] : [];
    const empty = createEmptyItemInput(
      initialLoc.location_id,
      initialLoc.shelf_level,
      defaultOwners,
    );
    const merged: DvdItemInput = initialPrefill
      ? {
          ...empty,
          ...initialPrefill,
          owner_member_ids:
            initialPrefill.owner_member_ids !== undefined
              ? [...initialPrefill.owner_member_ids]
              : [...defaultOwners],
          presence_status: 'on_shelf',
          loaned_to: null,
          loaned_at: null,
          is_exact: true,
          cast_members: initialPrefill.cast_members
            ? [...initialPrefill.cast_members]
            : empty.cast_members,
          genres: initialPrefill.genres
            ? [...initialPrefill.genres]
            : empty.genres,
          languages: initialPrefill.languages
            ? [...initialPrefill.languages]
            : empty.languages,
          seasons: initialPrefill.seasons
            ? initialPrefill.seasons.map((s) => ({ ...s }))
            : empty.seasons,
        }
      : empty;
    abortTmdbEnrichment();
    setMode('manual');
    setInitialFormValue(empty);
    setFormValue(merged);
    setPrefilledFromJson(false);
    setBatchDrafts([]);
    setJsonError('');
    setRawJsonText('');
    setPasteBoxOpen(false);
    setOpenCandidateKey(null);
    setSwitchingCandidateKey(null);
    setBatchSettings({
      ownership_type: 'physical',
      source_note: '',
      location_id: initialLoc.location_id ?? '',
      shelf_level: initialLoc.shelf_level,
      owner_member_ids: [...defaultOwners],
    });
    setEditingBatchKey(null);
    setInitialBatchEditValue(null);
    setEditingBatchValue(null);
  }, [open, rooms, locations, initialPrefill, activeMemberId]);

  useEffect(() => {
    return () => {
      if (tmdbAbortRef.current) {
        tmdbAbortRef.current.abort();
        tmdbAbortRef.current = null;
      }
    };
  }, []);

  const mainGuard = useUnsavedChanges({
    open,
    initialValue: initialFormValue,
    currentValue: formValue,
    forceDirty:
      (mode === 'manual' && prefilledFromJson) ||
      (mode === 'gemini' && batchDrafts.length > 0),
    escapeEnabled: !editingBatchKey,
    onClose,
  });

  const subGuard = useUnsavedChanges({
    open: Boolean(open && editingBatchKey && editingBatchValue),
    initialValue: initialBatchEditValue,
    currentValue: editingBatchValue,
    escapeEnabled: true,
    onClose: () => {
      setEditingBatchKey(null);
      setInitialBatchEditValue(null);
      setEditingBatchValue(null);
    },
  });

  const roomMap = useMemo(() => new Map(rooms.map((r) => [r.id, r])), [rooms]);
  const locationMap = useMemo(
    () => new Map(locations.map((l) => [l.id, l])),
    [locations],
  );

  // Live duplicate check for manual form
  const manualDuplicateTitle = useMemo(() => {
    if (!formValue.title_fr.trim()) return null;
    const dup = findProbableDuplicate(
      {
        title_fr: formValue.title_fr,
        year: formValue.year,
        tmdb_id: formValue.tmdb_id,
      },
      existingItems,
    );
    return dup ? `${dup.title_fr}${dup.year ? ` (${dup.year})` : ''}` : null;
  }, [formValue.title_fr, formValue.year, formValue.tmdb_id, existingItems]);

  const batchEditDuplicateTitle = useMemo(() => {
    if (!editingBatchValue || !editingBatchValue.title_fr.trim()) return null;
    const dup = findProbableDuplicate(
      {
        title_fr: editingBatchValue.title_fr,
        year: editingBatchValue.year,
        tmdb_id: editingBatchValue.tmdb_id,
      },
      existingItems,
    );
    return dup ? `${dup.title_fr}${dup.year ? ` (${dup.year})` : ''}` : null;
  }, [editingBatchValue, existingItems]);

  if (!open) return null;

  const handleUpdateBatchCommon = (next: DvdBatchCommonSettings) => {
    setBatchSettings(next);
    setBatchDrafts((prev) => applyBatchCommonSettings(prev, next));
  };

  const handleCancelSingleImport = () => {
    abortTmdbEnrichment();
    const initialLoc = resolveInitialPhysicalLocation(
      readLastDvdLocation(),
      rooms,
      locations,
    );
    setFormValue(
      createEmptyItemInput(
        initialLoc.location_id,
        initialLoc.shelf_level,
        activeMemberId ? [activeMemberId] : [],
      ),
    );
    setPrefilledFromJson(false);
    setRawJsonText('');
    setJsonError('');
  };

  const handleSubmitManual = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formValue.title_fr.trim()) {
      onNotify('Le titre français est obligatoire.', 'error');
      return;
    }

    const payload: DvdItemInput = {
      ...formValue,
      title_fr: formValue.title_fr.trim(),
      presence_status: 'on_shelf',
      loaned_to: null,
      loaned_at: null,
      is_exact: true,
      seasons: formValue.media_type === 'series' ? formValue.seasons : [],
    };

    setBusy(true);
    try {
      await onCreateItem(payload);
      if (payload.ownership_type === 'physical' && payload.location_id) {
        const loc = locations.find((l) => l.id === payload.location_id);
        saveLastDvdLocation({
          room_id: loc?.room_id ?? null,
          location_id: payload.location_id,
          shelf_level: payload.shelf_level,
        });
      }
      onClose();
    } finally {
      setBusy(false);
    }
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
    setOpenCandidateKey(null);
    abortTmdbEnrichment();

    const controller = new AbortController();
    tmdbAbortRef.current = controller;

    // Cas 1 : un seul élément -> enrichissement TMDB puis pré-remplissage de l'onglet Manuel (jamais d'ajout auto)
    if (result.items.length === 1) {
      const prefilled = parsedGeminiToDvdItemInput(
        result.items[0],
        batchSettings,
      );
      setBatchDrafts([]);
      setTmdbEnrichingSingle(true);
      void enrichSingleItemWithTmdb(prefilled, controller.signal)
        .then((enriched) => {
          if (controller.signal.aborted) return;
          setFormValue(enriched.item);
          setPrefilledFromJson(true);
          setMode('manual');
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
          setFormValue(prefilled);
          setPrefilledFromJson(true);
          setMode('manual');
        })
        .finally(() => {
          if (!controller.signal.aborted) {
            setTmdbEnrichingSingle(false);
          }
        });
      return;
    }

    // Cas 2 : plusieurs éléments -> vue Lot avec détection doublons + enrichissement TMDB par lots
    const drafts = createBatchDraftsFromGemini(
      result.items,
      existingItems,
      batchSettings,
    ).map((d) => ({ ...d, tmdbStatus: 'loading' as const }));
    setBatchDrafts(drafts);
    setTmdbProgress({ completed: 0, total: drafts.length });

    void enrichBatchDraftsWithTmdb(drafts, existingItems, {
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

  const handleSelectBatchCandidate = async (
    draft: DvdBatchItemDraft,
    candidate: TmdbSearchCandidate,
  ) => {
    setSwitchingCandidateKey(draft.key);
    try {
      const updated = await applyTmdbCandidateToDraft(
        draft,
        candidate,
        existingItems,
      );
      setBatchDrafts((prev) =>
        prev.map((row) => (row.key === draft.key ? updated : row)),
      );
      setOpenCandidateKey(null);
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

  const handleOpenBatchEdit = (draft: DvdBatchItemDraft) => {
    const cloned: DvdItemInput = {
      ...draft.input,
      cast_members: [...draft.input.cast_members],
      genres: [...draft.input.genres],
      languages: [...draft.input.languages],
      seasons: draft.input.seasons.map((s) => ({ ...s })),
    };
    setEditingBatchKey(draft.key);
    setInitialBatchEditValue({
      ...cloned,
      cast_members: [...cloned.cast_members],
      genres: [...cloned.genres],
      languages: [...cloned.languages],
      seasons: cloned.seasons.map((s) => ({ ...s })),
    });
    setEditingBatchValue(cloned);
  };

  const hasMetadataChanged = (
    before: DvdItemInput | null,
    after: DvdItemInput,
  ): boolean => {
    if (!before) return true;
    const norm = (s: string | null | undefined) => (s ?? '').trim();
    const normArr = (arr: string[]) =>
      JSON.stringify(arr.map((v) => v.trim().toLowerCase()));
    const normSeasons = (s: DvdItemInput['seasons']) =>
      JSON.stringify(
        s.map((x) => [x.season_number, x.episode_count, x.year ?? null]),
      );
    return (
      before.title_fr.trim() !== after.title_fr.trim() ||
      norm(before.title_original) !== norm(after.title_original) ||
      before.year !== after.year ||
      norm(before.director) !== norm(after.director) ||
      normArr(before.cast_members) !== normArr(after.cast_members) ||
      normArr(before.genres) !== normArr(after.genres) ||
      before.duration_min !== after.duration_min ||
      normArr(before.languages) !== normArr(after.languages) ||
      norm(before.synopsis) !== norm(after.synopsis) ||
      norm(before.poster_url) !== norm(after.poster_url) ||
      before.tmdb_id !== after.tmdb_id ||
      normSeasons(before.seasons) !== normSeasons(after.seasons)
    );
  };

  const handleSaveBatchEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingBatchKey || !editingBatchValue) return;
    if (!editingBatchValue.title_fr.trim()) {
      onNotify('Le titre français est obligatoire.', 'error');
      return;
    }
    const nextItem: DvdItemInput = {
      ...editingBatchValue,
      title_fr: editingBatchValue.title_fr.trim(),
      is_exact: true,
      seasons:
        editingBatchValue.media_type === 'series'
          ? editingBatchValue.seasons
          : [],
    };
    const markCustomMetadata = hasMetadataChanged(
      initialBatchEditValue,
      nextItem,
    );
    setBatchDrafts((prev) =>
      updateBatchDraftItem(
        prev,
        editingBatchKey,
        nextItem,
        batchSettings,
        existingItems,
        { markCustomMetadata },
      ),
    );
    setEditingBatchKey(null);
    setInitialBatchEditValue(null);
    setEditingBatchValue(null);
  };

  const handleImportBatch = async () => {
    const chosen = batchDrafts.filter((c) => c.selected);
    if (chosen.length === 0) {
      onNotify('Sélectionnez au moins une œuvre à importer.', 'error');
      return;
    }

    const payloadList: DvdItemInput[] = chosen.map((c) => ({
      ...c.input,
      presence_status: 'on_shelf',
      loaned_to: null,
      loaned_at: null,
      is_exact: true,
    }));

    setBusy(true);
    try {
      await onCreateBatch(payloadList);
      const lastPhysical = [...payloadList]
        .reverse()
        .find((it) => it.ownership_type === 'physical' && it.location_id);
      if (lastPhysical && lastPhysical.location_id) {
        const loc = locations.find((l) => l.id === lastPhysical.location_id);
        saveLastDvdLocation({
          room_id: loc?.room_id ?? null,
          location_id: lastPhysical.location_id,
          shelf_level: lastPhysical.shelf_level,
        });
      }
      onClose();
    } finally {
      setBusy(false);
    }
  };

  const selectedBatchCount = batchDrafts.filter((c) => c.selected).length;

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-sm sm:items-center sm:p-4"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) mainGuard.requestClose();
        }}
      >
        <div className="flex max-h-[94dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-2xl sm:rounded-3xl md:max-w-3xl">
          {/* Header */}
          <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-4 py-3 md:px-6">
            <h2 className="text-base font-bold text-[var(--text-primary)]">
              Ajouter à la DVDthèque
            </h2>
            <button
              type="button"
              onClick={mainGuard.requestClose}
              aria-label="Fermer"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Sélecteur Manuel / JSON Gemini */}
          <div className="border-b border-[var(--border-subtle)] px-4 py-2.5 md:px-6">
            <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-[var(--bg-card)] p-1">
              <button
                type="button"
                onClick={() => setMode('manual')}
                className={`rounded-xl py-2 text-xs font-semibold transition ${
                  mode === 'manual'
                    ? 'bg-[#f59e0b] text-black'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                Manuel
              </button>
              <button
                type="button"
                onClick={() => setMode('gemini')}
                className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition ${
                  mode === 'gemini'
                    ? 'bg-[#f59e0b] text-black'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" />
                JSON Gemini
              </button>
            </div>
          </div>

          {/* Contenu scrollable */}
          <div className="flex-1 overflow-y-auto px-4 py-4 md:px-6">
            {mode === 'manual' ? (
              <form
                id="dvd-manual-form"
                onSubmit={(e) => void handleSubmitManual(e)}
                className="space-y-4"
              >
                {/* Bandeau discret pré-remplissage Wishlist */}
                {prefillBannerText && !prefilledFromJson && (
                  <div className="rounded-2xl border border-[#f59e0b]/45 bg-[#f59e0b]/12 px-3.5 py-2.5">
                    <p className="text-xs font-medium text-amber-800 dark:text-amber-200">
                      {prefillBannerText}
                    </p>
                  </div>
                )}

                {/* Bandeau discret pré-remplissage JSON 1 élément */}
                {prefilledFromJson && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#f59e0b]/45 bg-[#f59e0b]/12 px-3.5 py-2.5">
                    <p className="text-xs font-medium text-amber-800 dark:text-amber-200">
                      Pré-rempli depuis le JSON — vérifie les infos avant
                      d&apos;enregistrer
                    </p>
                    <button
                      type="button"
                      onClick={handleCancelSingleImport}
                      className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-[#f59e0b]/50 bg-white/80 px-2.5 py-1 text-[11px] font-semibold text-amber-800 hover:bg-white dark:bg-black/40 dark:text-amber-200 dark:hover:bg-black/60"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Annuler l&apos;import
                    </button>
                  </div>
                )}

                <DvdItemFormFields
                  value={formValue}
                  onChange={setFormValue}
                  rooms={rooms}
                  locations={locations}
                  members={members}
                  suggestions={suggestions}
                  duplicateTitle={manualDuplicateTitle}
                  mode="create"
                  defaultDetailsCollapsed={Boolean(
                    prefilledFromJson || initialPrefill || formValue.tmdb_id,
                  )}
                  datalistId="dvd-directors-main"
                />
              </form>
            ) : (
              /* Onglet JSON Gemini (1 -> Manuel, >= 2 -> Lot) */
              <div className="space-y-4">
                <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3.5 text-xs leading-relaxed text-zinc-700 dark:text-zinc-300">
                  1. Copiez le prompt strict ci-dessous et envoyez-le à Gemini
                  avec vos titres (ou photo d&apos;étagère).
                  <br />
                  2. Collez le JSON retourné : <strong>1 œuvre</strong> pré-remplit
                  directement l&apos;onglet Manuel ;{' '}
                  <strong>2 œuvres ou plus</strong> ouvrent la vue lot cochable.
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
                      className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5 font-mono text-[16px] text-[var(--text-primary)] placeholder:text-zinc-400 dark:text-zinc-600"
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
                    {/* Réglages communs du lot (ne touchent pas les éléments personnalisés) */}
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
                          className="text-[11px] font-semibold text-amber-700 dark:text-amber-300 hover:underline"
                        >
                          {batchDrafts.every((d) => d.selected)
                            ? 'Tout décocher'
                            : 'Tout cocher'}
                        </button>
                      </div>

                      <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-[var(--bg-surface)] p-1">
                        {(['physical', 'streaming_only'] as const).map(
                          (own: DvdOwnershipType) => (
                            <button
                              key={own}
                              type="button"
                              onClick={() =>
                                handleUpdateBatchCommon({
                                  ...batchSettings,
                                  ownership_type: own,
                                  source_note:
                                    own === 'physical'
                                      ? ''
                                      : batchSettings.source_note,
                                  location_id:
                                    own === 'streaming_only'
                                      ? ''
                                      : batchSettings.location_id,
                                  shelf_level:
                                    own === 'streaming_only'
                                      ? null
                                      : batchSettings.shelf_level,
                                })
                              }
                              className={`rounded-lg py-1.5 text-xs font-semibold ${
                                batchSettings.ownership_type === own
                                  ? own === 'physical'
                                    ? 'bg-[#f59e0b] text-black'
                                    : 'bg-sky-500 text-black'
                                  : 'text-[var(--text-secondary)]'
                              }`}
                            >
                              {own === 'physical' ? 'Physique' : 'Streaming'}
                            </button>
                          ),
                        )}
                      </div>

                      {batchSettings.ownership_type === 'streaming_only' ? (
                        <input
                          type="text"
                          value={batchSettings.source_note}
                          onChange={(e) =>
                            handleUpdateBatchCommon({
                              ...batchSettings,
                              source_note: e.target.value,
                            })
                          }
                          placeholder="Source (ex. Netflix, Prime Video…)"
                          className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-[16px] text-[var(--text-primary)]"
                        />
                      ) : (
                        <DvdLocationSelect
                          rooms={rooms}
                          locations={locations}
                          locationId={batchSettings.location_id || null}
                          shelfLevel={batchSettings.shelf_level}
                          onChange={(next) =>
                            handleUpdateBatchCommon({
                              ...batchSettings,
                              location_id: next.location_id ?? '',
                              shelf_level: next.shelf_level,
                            })
                          }
                          allowInheritLabel="Étagère par défaut…"
                        />
                      )}

                      {batchDrafts.some((d) => d.hasCustomLocation) && (
                        <p className="text-[10px] text-[var(--text-secondary)]">
                          Les éléments avec un emplacement personnalisé
                          conservent leur propre réglage.
                        </p>
                      )}

                      {members.length > 0 && (
                        <div className="space-y-1.5 border-t border-[var(--border-subtle)] pt-2.5">
                          <span className="block text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                            Propriétaire(s) du lot
                          </span>
                          <div className="flex flex-wrap gap-1.5">
                            {members.map((member) => {
                              const currentOwners =
                                batchSettings.owner_member_ids ?? [];
                              const active = currentOwners.includes(member.id);
                              return (
                                <button
                                  key={member.id}
                                  type="button"
                                  aria-pressed={active}
                                  onClick={() =>
                                    handleUpdateBatchCommon({
                                      ...batchSettings,
                                      owner_member_ids: toggleOwnerMemberId(
                                        currentOwners,
                                        member.id,
                                      ),
                                    })
                                  }
                                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                                    active
                                      ? 'border-[#f59e0b] bg-[#f59e0b]/20 text-amber-800 dark:text-amber-200'
                                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-zinc-700 hover:border-[var(--border-strong)] dark:text-zinc-300'
                                  }`}
                                >
                                  <span
                                    className="h-2 w-2 shrink-0 rounded-full"
                                    style={{ backgroundColor: member.color }}
                                  />
                                  {member.name}
                                </button>
                              );
                            })}
                            <button
                              type="button"
                              aria-pressed={
                                (batchSettings.owner_member_ids ?? [])
                                  .length === 0
                              }
                              onClick={() =>
                                handleUpdateBatchCommon({
                                  ...batchSettings,
                                  owner_member_ids: [],
                                })
                              }
                              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                                (batchSettings.owner_member_ids ?? [])
                                  .length === 0
                                  ? 'border-[#f59e0b] bg-[#f59e0b]/20 text-amber-800 dark:text-amber-200'
                                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-zinc-700 hover:border-[var(--border-strong)] dark:text-zinc-300'
                              }`}
                            >
                              <span className="h-2 w-2 shrink-0 rounded-full bg-zinc-400 dark:bg-zinc-500" />
                              Famille / Commun
                            </button>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Liste compacte cochable du lot */}
                    <div className="space-y-2">
                      {batchDrafts.map((draft, idx) => {
                        const candidates = draft.tmdbCandidates ?? [];
                        const isPickerOpen = openCandidateKey === draft.key;
                        const isSwitching = switchingCandidateKey === draft.key;
                        return (
                          <div
                            key={draft.key}
                            className={`rounded-2xl border p-3 transition ${
                              draft.selected
                                ? 'border-[#f59e0b]/50 bg-[#f59e0b]/10'
                                : 'border-[var(--border-subtle)] bg-[var(--bg-card)] opacity-75'
                            }`}
                          >
                            <div className="flex items-start gap-2.5">
                              <input
                                type="checkbox"
                                checked={draft.selected}
                                aria-label={`Sélectionner ${draft.input.title_fr}`}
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
                                  <span className="text-xs font-bold text-[var(--text-primary)]">
                                    {draft.input.title_fr}
                                  </span>
                                  {draft.input.year && (
                                    <span className="text-[11px] text-[var(--text-secondary)]">
                                      ({draft.input.year})
                                    </span>
                                  )}
                                  <span className="rounded-md bg-zinc-100 dark:bg-zinc-900 px-1.5 py-0.5 text-[9px] font-bold uppercase text-amber-700 dark:text-amber-300">
                                    {draft.input.media_type === 'series'
                                      ? `Série · ${draft.input.seasons.length} S`
                                      : 'Film'}
                                  </span>

                                  {/* Badge de statut TMDB */}
                                  {draft.tmdbStatus === 'loading' && (
                                    <span className="inline-flex items-center gap-1 rounded-md bg-zinc-200 dark:bg-zinc-800 px-1.5 py-0.5 text-[9px] font-semibold text-zinc-700 dark:text-zinc-300">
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
                                    <span className="rounded-md bg-zinc-200 dark:bg-zinc-800 px-1.5 py-0.5 text-[9px] font-semibold text-[var(--text-secondary)]">
                                      Non trouvé
                                    </span>
                                  )}
                                  {draft.tmdbStatus === 'error' && (
                                    <span className="rounded-md bg-red-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-red-700 dark:text-red-300">
                                      Erreur
                                    </span>
                                  )}

                                  {draft.input.poster_url && (
                                    <span className="rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-emerald-700 dark:text-emerald-300">
                                      Affiche
                                    </span>
                                  )}
                                </div>

                                {draft.input.director && (
                                  <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                                    {draft.input.director}
                                  </p>
                                )}

                                <div className="mt-1 flex flex-wrap gap-1.5">
                                  {draft.duplicateTitle && (
                                    <span className="inline-flex items-center gap-1 rounded-lg bg-[#f59e0b]/20 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                                      <AlertCircle className="h-3 w-3" />
                                      Déjà dans la collection
                                    </span>
                                  )}
                                  {draft.hasCustomLocation && (
                                    <span className="inline-flex items-center gap-1 rounded-lg border border-sky-500/35 bg-sky-500/10 px-2 py-0.5 text-[10px] font-medium text-sky-800 dark:text-sky-200">
                                      <MapPin className="h-3 w-3" />
                                      {draft.input.ownership_type ===
                                      'streaming_only'
                                        ? `Streaming${
                                            draft.input.source_note
                                              ? ` · ${draft.input.source_note}`
                                              : ''
                                          }`
                                        : formatLocationLabel(
                                            draft.input.location_id,
                                            draft.input.shelf_level,
                                            locationMap,
                                            roomMap,
                                          )}
                                    </span>
                                  )}
                                </div>
                              </div>

                              <div className="flex shrink-0 flex-col items-end gap-1.5 sm:flex-row sm:items-center">
                                {candidates.length > 0 && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setOpenCandidateKey((prev) =>
                                        prev === draft.key ? null : draft.key,
                                      )
                                    }
                                    className={`inline-flex items-center gap-1 rounded-xl border px-2 py-1.5 text-[11px] font-semibold transition ${
                                      isPickerOpen
                                        ? 'border-[#f59e0b]/60 bg-[#f59e0b]/15 text-amber-800 dark:text-amber-200'
                                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-zinc-700 dark:text-zinc-300 hover:border-[var(--border-strong)]'
                                    }`}
                                  >
                                    Changer
                                    <ChevronDown
                                      className={`h-3 w-3 transition ${
                                        isPickerOpen ? 'rotate-180' : ''
                                      }`}
                                    />
                                  </button>
                                )}

                                <button
                                  type="button"
                                  onClick={() => handleOpenBatchEdit(draft)}
                                  aria-label={`Modifier ${draft.input.title_fr}`}
                                  className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[11px] font-semibold text-zinc-800 dark:text-zinc-200 hover:border-[#f59e0b]/60 hover:text-amber-800 dark:text-amber-200"
                                >
                                  <Edit3 className="h-3.5 w-3.5" />
                                  <span className="hidden sm:inline">
                                    Modifier
                                  </span>
                                </button>
                              </div>
                            </div>

                            {/* Sélecteur rapide de candidat TMDB */}
                            {isPickerOpen && candidates.length > 0 && (
                              <div className="mt-2.5 space-y-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2">
                                <p className="px-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                                  Choisir une fiche TMDB
                                </p>
                                {candidates.map((cand) => {
                                  const isCurrent =
                                    draft.input.tmdb_id === cand.tmdb_id;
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
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Footer sticky modale principale */}
          <div className="border-t border-[var(--border-subtle)] bg-[var(--bg-card)] px-4 py-3 md:px-6 safe-pb">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={mainGuard.requestClose}
                className="flex-1 rounded-2xl border border-[var(--border-subtle)] bg-zinc-100 dark:bg-zinc-900 py-3 text-xs font-semibold text-zinc-800 dark:text-zinc-200 hover:border-[var(--border-strong)]"
              >
                Annuler
              </button>

              {mode === 'manual' ? (
                <button
                  type="submit"
                  form="dvd-manual-form"
                  disabled={busy}
                  className="flex flex-[2] items-center justify-center gap-2 rounded-2xl bg-[#f59e0b] py-3 text-sm font-bold text-black transition disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Check className="h-4 w-4" />
                  Ajouter à la collection
                </button>
              ) : (
                <button
                  type="button"
                  disabled={selectedBatchCount === 0 || busy}
                  onClick={() => void handleImportBatch()}
                  className="flex flex-[2] items-center justify-center gap-2 rounded-2xl bg-[#f59e0b] py-3 text-sm font-bold text-black transition disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Check className="h-4 w-4" />
                  Importer la sélection ({selectedBatchCount})
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Sous-modale dédiée d'édition individuelle d'un élément du lot */}
      {editingBatchKey && editingBatchValue && (
        <div
          className="fixed inset-0 z-[60] flex items-end justify-center bg-black/80 backdrop-blur-sm sm:items-center sm:p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) subGuard.requestClose();
          }}
        >
          <div className="flex max-h-[94dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-[#f59e0b]/40 bg-[var(--bg-card)] shadow-2xl sm:rounded-3xl md:max-w-3xl">
            <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-4 py-3 md:px-6">
              <div>
                <h3 className="text-sm font-bold text-[var(--text-primary)]">
                  Modifier l&apos;élément du lot
                </h3>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  La modification reste locale au lot avant l&apos;import final.
                </p>
              </div>
              <button
                type="button"
                aria-label="Fermer la sous-modale"
                onClick={subGuard.requestClose}
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              id="dvd-batch-edit-form"
              onSubmit={handleSaveBatchEdit}
              className="flex-1 overflow-y-auto px-4 py-4 md:px-6"
            >
              <DvdItemFormFields
                value={editingBatchValue}
                onChange={setEditingBatchValue}
                rooms={rooms}
                locations={locations}
                members={members}
                suggestions={suggestions}
                duplicateTitle={batchEditDuplicateTitle}
                mode="edit"
                defaultDetailsCollapsed={true}
                datalistId="dvd-directors-batch"
              />
            </form>

            {/* Footer sticky sous-modale lot */}
            <div className="border-t border-[var(--border-subtle)] bg-[var(--bg-card)] px-4 py-3 md:px-6 safe-pb">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={subGuard.requestClose}
                  className="flex-1 rounded-2xl border border-[var(--border-subtle)] bg-zinc-100 dark:bg-zinc-900 py-3 text-xs font-semibold text-zinc-800 dark:text-zinc-200 hover:border-[var(--border-strong)]"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  form="dvd-batch-edit-form"
                  disabled={!subGuard.isDirty}
                  className="flex flex-[2] items-center justify-center gap-2 rounded-2xl bg-[#f59e0b] py-3 text-xs font-bold text-black transition disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Check className="h-4 w-4" />
                  Enregistrer
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Confirmations d'abandon des modifications non enregistrées */}
      <ConfirmDialog
        open={mainGuard.confirmOpen}
        title="Abandonner les modifications ?"
        description="Les changements non enregistrés seront perdus."
        cancelLabel="Continuer l'édition"
        confirmLabel="Abandonner"
        onCancel={mainGuard.cancelDiscard}
        onConfirm={mainGuard.confirmDiscard}
      />

      <ConfirmDialog
        open={subGuard.confirmOpen}
        title="Abandonner les modifications ?"
        description="Les changements non enregistrés seront perdus."
        cancelLabel="Continuer l'édition"
        confirmLabel="Abandonner"
        onCancel={subGuard.cancelDiscard}
        onConfirm={subGuard.confirmDiscard}
      />
    </>
  );
}
