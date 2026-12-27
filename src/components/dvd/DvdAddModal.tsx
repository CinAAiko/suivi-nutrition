'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  ClipboardPaste,
  Copy,
  Edit3,
  MapPin,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import {
  applyBatchCommonSettings,
  createBatchDraftsFromGemini,
  parsedGeminiToDvdItemInput,
  updateBatchDraftItem,
  type DvdBatchCommonSettings,
  type DvdBatchItemDraft,
} from '@/lib/dvd/batchImport';
import {
  findProbableDuplicate,
  formatLocationLabel,
  type CatalogSuggestions,
} from '@/lib/dvd/domain';
import { DVD_GEMINI_PROMPT, parseDvdGeminiJson } from '@/lib/dvd/geminiPrompt';
import { useUnsavedChanges } from '@/lib/dvd/useUnsavedChanges';
import type {
  DvdItemInput,
  DvdItemWithDetails,
  DvdLocation,
  DvdOwnershipType,
  DvdRoom,
} from '@/lib/dvd/types';
import { DvdItemFormFields } from './DvdItemFormFields';
import { DvdLocationSelect } from './DvdLocationSelect';

interface DvdAddModalProps {
  open: boolean;
  rooms: DvdRoom[];
  locations: DvdLocation[];
  existingItems: DvdItemWithDetails[];
  suggestions: CatalogSuggestions;
  initialPrefill?: Partial<DvdItemInput> | null;
  prefillBannerText?: string | null;
  onClose: () => void;
  onCreateItem: (input: DvdItemInput) => Promise<void>;
  onCreateBatch: (inputs: DvdItemInput[]) => Promise<void>;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

function createEmptyItemInput(defaultLocationId = ''): DvdItemInput {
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
    shelf_level: defaultLocationId ? 1 : null,
    shelf_order: null,
    presence_status: 'on_shelf',
    loaned_to: null,
    loaned_at: null,
    is_exact: true,
    note: null,
    seasons: [{ season_number: 1, episode_count: 10, year: null }],
  };
}

export function DvdAddModal({
  open,
  rooms,
  locations,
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
    createEmptyItemInput(''),
  );
  const [formValue, setFormValue] = useState<DvdItemInput>(() =>
    createEmptyItemInput(''),
  );
  const [prefilledFromJson, setPrefilledFromJson] = useState(false);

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
  });

  // Individual batch edit sub-modal state
  const [editingBatchKey, setEditingBatchKey] = useState<string | null>(null);
  const [initialBatchEditValue, setInitialBatchEditValue] =
    useState<DvdItemInput | null>(null);
  const [editingBatchValue, setEditingBatchValue] = useState<DvdItemInput | null>(
    null,
  );

  useEffect(() => {
    if (!open) return;
    const defaultLocId = locations[0]?.id ?? '';
    const empty = createEmptyItemInput(defaultLocId);
    const merged: DvdItemInput = initialPrefill
      ? {
          ...empty,
          ...initialPrefill,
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
    setMode('manual');
    setInitialFormValue(empty);
    setFormValue(merged);
    setPrefilledFromJson(false);
    setBatchDrafts([]);
    setJsonError('');
    setRawJsonText('');
    setPasteBoxOpen(false);
    setBatchSettings({
      ownership_type: 'physical',
      source_note: '',
      location_id: defaultLocId,
      shelf_level: defaultLocId ? 1 : null,
    });
    setEditingBatchKey(null);
    setInitialBatchEditValue(null);
    setEditingBatchValue(null);
  }, [open, locations, initialPrefill]);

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
      { title_fr: formValue.title_fr, year: formValue.year },
      existingItems,
    );
    return dup ? `${dup.title_fr}${dup.year ? ` (${dup.year})` : ''}` : null;
  }, [formValue.title_fr, formValue.year, existingItems]);

  const batchEditDuplicateTitle = useMemo(() => {
    if (!editingBatchValue || !editingBatchValue.title_fr.trim()) return null;
    const dup = findProbableDuplicate(
      { title_fr: editingBatchValue.title_fr, year: editingBatchValue.year },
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
    setFormValue(createEmptyItemInput(locations[0]?.id ?? ''));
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
      seasons: formValue.media_type === 'series' ? formValue.seasons : [],
    };

    setBusy(true);
    try {
      await onCreateItem(payload);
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

    // Cas 1 : un seul élément -> pré-remplissage direct de l'onglet Manuel (jamais d'ajout auto)
    if (result.items.length === 1) {
      const prefilled = parsedGeminiToDvdItemInput(
        result.items[0],
        batchSettings,
      );
      setFormValue(prefilled);
      setPrefilledFromJson(true);
      setBatchDrafts([]);
      setMode('manual');
      return;
    }

    // Cas 2 : plusieurs éléments -> vue Lot avec détection doublons et décochage auto
    const drafts = createBatchDraftsFromGemini(
      result.items,
      existingItems,
      batchSettings,
    );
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

  const handleSaveBatchEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingBatchKey || !editingBatchValue) return;
    if (!editingBatchValue.title_fr.trim()) {
      onNotify('Le titre français est obligatoire.', 'error');
      return;
    }
    setBatchDrafts((prev) =>
      updateBatchDraftItem(
        prev,
        editingBatchKey,
        {
          ...editingBatchValue,
          title_fr: editingBatchValue.title_fr.trim(),
          seasons:
            editingBatchValue.media_type === 'series'
              ? editingBatchValue.seasons
              : [],
        },
        batchSettings,
        existingItems,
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

    setBusy(true);
    try {
      await onCreateBatch(chosen.map((c) => c.input));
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
        <div className="flex max-h-[94dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-[#27272a] bg-[#0e0e12] shadow-2xl sm:rounded-3xl md:max-w-3xl">
          {/* Header */}
          <div className="flex items-center justify-between gap-2 border-b border-[#27272a] px-4 py-3 md:px-6">
            <h2 className="text-base font-bold text-white">
              Ajouter à la DVDthèque
            </h2>
            <button
              type="button"
              onClick={mainGuard.requestClose}
              aria-label="Fermer"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#27272a] bg-[#121216] text-zinc-400 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Sélecteur Manuel / JSON Gemini */}
          <div className="border-b border-[#27272a] px-4 py-2.5 md:px-6">
            <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-[#121216] p-1">
              <button
                type="button"
                onClick={() => setMode('manual')}
                className={`rounded-xl py-2 text-xs font-semibold transition ${
                  mode === 'manual'
                    ? 'bg-[#f59e0b] text-black'
                    : 'text-zinc-400 hover:text-white'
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
                    : 'text-zinc-400 hover:text-white'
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
                    <p className="text-xs font-medium text-amber-200">
                      {prefillBannerText}
                    </p>
                  </div>
                )}

                {/* Bandeau discret pré-remplissage JSON 1 élément */}
                {prefilledFromJson && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#f59e0b]/45 bg-[#f59e0b]/12 px-3.5 py-2.5">
                    <p className="text-xs font-medium text-amber-200">
                      Pré-rempli depuis le JSON — vérifie les infos avant
                      d&apos;enregistrer
                    </p>
                    <button
                      type="button"
                      onClick={handleCancelSingleImport}
                      className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-[#f59e0b]/50 bg-black/40 px-2.5 py-1 text-[11px] font-semibold text-amber-200 hover:bg-black/60"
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
                  suggestions={suggestions}
                  duplicateTitle={manualDuplicateTitle}
                  showPresenceControls
                  datalistId="dvd-directors-main"
                />
              </form>
            ) : (
              /* Onglet JSON Gemini (1 -> Manuel, >= 2 -> Lot) */
              <div className="space-y-4">
                <div className="rounded-2xl border border-[#27272a] bg-[#121216] p-3.5 text-xs leading-relaxed text-zinc-300">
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
                    {/* Réglages communs du lot (ne touchent pas les éléments personnalisés) */}
                    <div className="space-y-2.5 rounded-2xl border border-[#27272a] bg-[#121216] p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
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
                          className="text-[11px] font-semibold text-amber-300 hover:underline"
                        >
                          {batchDrafts.every((d) => d.selected)
                            ? 'Tout décocher'
                            : 'Tout cocher'}
                        </button>
                      </div>

                      <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-zinc-950 p-1">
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
                                  : 'text-zinc-400'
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
                          className="w-full rounded-xl border border-[#27272a] bg-zinc-950 px-3 py-2 text-[16px] text-white"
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
                        <p className="text-[10px] text-zinc-400">
                          Les éléments avec un emplacement personnalisé
                          conservent leur propre réglage.
                        </p>
                      )}
                    </div>

                    {/* Liste compacte cochable du lot */}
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
                              <span className="text-xs font-bold text-white">
                                {draft.input.title_fr}
                              </span>
                              {draft.input.year && (
                                <span className="text-[11px] text-zinc-400">
                                  ({draft.input.year})
                                </span>
                              )}
                              <span className="rounded-md bg-zinc-900 px-1.5 py-0.5 text-[9px] font-bold uppercase text-amber-300">
                                {draft.input.media_type === 'series'
                                  ? `Série · ${draft.input.seasons.length} S`
                                  : 'Film'}
                              </span>
                              {draft.input.poster_url && (
                                <span className="rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-emerald-300">
                                  Affiche
                                </span>
                              )}
                            </div>

                            {draft.input.director && (
                              <p className="mt-0.5 text-[11px] text-zinc-400">
                                {draft.input.director}
                              </p>
                            )}

                            <div className="mt-1 flex flex-wrap gap-1.5">
                              {draft.duplicateTitle && (
                                <span className="inline-flex items-center gap-1 rounded-lg bg-[#f59e0b]/20 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                                  <AlertCircle className="h-3 w-3" />
                                  Déjà dans la collection
                                </span>
                              )}
                              {draft.hasCustomLocation && (
                                <span className="inline-flex items-center gap-1 rounded-lg border border-sky-500/35 bg-sky-500/10 px-2 py-0.5 text-[10px] font-medium text-sky-200">
                                  <MapPin className="h-3 w-3" />
                                  {draft.input.ownership_type === 'streaming_only'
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

                          <button
                            type="button"
                            onClick={() => handleOpenBatchEdit(draft)}
                            aria-label={`Modifier ${draft.input.title_fr}`}
                            className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-[#27272a] bg-zinc-950 px-2.5 py-1.5 text-[11px] font-semibold text-zinc-200 hover:border-[#f59e0b]/60 hover:text-amber-200"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                            <span className="hidden sm:inline">Modifier</span>
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Footer sticky modale principale */}
          <div className="border-t border-[#27272a] bg-[#0e0e12] px-4 py-3 md:px-6 safe-pb">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={mainGuard.requestClose}
                className="flex-1 rounded-2xl border border-[#27272a] bg-zinc-900 py-3 text-xs font-semibold text-zinc-200 hover:border-zinc-600"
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
          <div className="flex max-h-[94dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-[#f59e0b]/40 bg-[#0e0e12] shadow-2xl sm:rounded-3xl md:max-w-3xl">
            <div className="flex items-center justify-between gap-2 border-b border-[#27272a] px-4 py-3 md:px-6">
              <div>
                <h3 className="text-sm font-bold text-white">
                  Modifier l&apos;élément du lot
                </h3>
                <p className="text-[11px] text-zinc-400">
                  La modification reste locale au lot avant l&apos;import final.
                </p>
              </div>
              <button
                type="button"
                aria-label="Fermer la sous-modale"
                onClick={subGuard.requestClose}
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#27272a] bg-[#121216] text-zinc-400 hover:text-white"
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
                suggestions={suggestions}
                duplicateTitle={batchEditDuplicateTitle}
                showPresenceControls={false}
                datalistId="dvd-directors-batch"
              />
            </form>

            {/* Footer sticky sous-modale lot */}
            <div className="border-t border-[#27272a] bg-[#0e0e12] px-4 py-3 md:px-6 safe-pb">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={subGuard.requestClose}
                  className="flex-1 rounded-2xl border border-[#27272a] bg-zinc-900 py-3 text-xs font-semibold text-zinc-200 hover:border-zinc-600"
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
