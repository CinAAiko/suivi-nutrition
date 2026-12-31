'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Check, X } from 'lucide-react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import {
  analyzeBoxsetDraftChanges,
  dvdItemToInput,
  evaluateBoxsetMovieLink,
  findDvdItemsByTmdbId,
  findProbableDuplicate,
  formatLocationLabel,
  hasBoxsetCommonFieldsChanged,
  rankDvdQuality,
  type BoxsetDraftAnalysis,
  type CatalogSuggestions,
} from '@/lib/dvd/domain';
import { isDvdItemFormDirty } from '@/lib/dvd/unsavedChanges';
import { useUnsavedChanges } from '@/lib/dvd/useUnsavedChanges';
import type {
  DvdBoxset,
  DvdBoxsetInput,
  DvdItemInput,
  DvdItemWithDetails,
  DvdLocation,
  DvdMember,
  DvdRoom,
} from '@/lib/dvd/types';
import { DvdItemFormFields } from './DvdItemFormFields';

interface DvdEditModalProps {
  open: boolean;
  item: DvdItemWithDetails | null;
  rooms: DvdRoom[];
  locations: DvdLocation[];
  members?: DvdMember[];
  existingItems: DvdItemWithDetails[];
  boxsets?: DvdBoxset[];
  suggestions: CatalogSuggestions;
  onClose: () => void;
  onSave: (
    id: string,
    input: DvdItemInput,
    options?: {
      syncBoxset?: boolean;
      boxsetName?: string | null;
      boxsetToAdd?: string[];
      boxsetToRemove?: string[];
      detachCurrentFromBoxset?: boolean;
    },
  ) => Promise<void>;
  onCreateBoxsetFromMovies?: (
    boxset: DvdBoxsetInput,
    movieIds: string[],
  ) => Promise<void>;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

export function DvdEditModal({
  open,
  item,
  rooms,
  locations,
  members = [],
  existingItems,
  boxsets = [],
  suggestions,
  onClose,
  onSave,
  onCreateBoxsetFromMovies,
  onNotify,
}: DvdEditModalProps) {
  const [busy, setBusy] = useState(false);
  const [initialFormValue, setInitialFormValue] = useState<DvdItemInput | null>(
    null,
  );
  const [formValue, setFormValue] = useState<DvdItemInput | null>(null);
  const [pendingDuplicatePayload, setPendingDuplicatePayload] =
    useState<DvdItemInput | null>(null);

  // Boxset state (local draft until Save)
  const initializedForKeyRef = useRef<string | null>(null);
  const [boxsetEnabled, setBoxsetEnabled] = useState(false);
  const [boxsetName, setBoxsetName] = useState('');
  const [initialBoxsetName, setInitialBoxsetName] = useState('');
  const [initialBoxsetMovieIds, setInitialBoxsetMovieIds] = useState<string[]>(
    [],
  );
  const [draftBoxsetMovieIds, setDraftBoxsetMovieIds] = useState<string[]>([]);
  const [pendingLinkMovie, setPendingLinkMovie] = useState<{
    movie: DvdItemWithDetails;
    inOtherBoxset: boolean;
    ownersDiffer: boolean;
  } | null>(null);
  const [pendingDissolutionState, setPendingDissolutionState] = useState<{
    payload: DvdItemInput;
    analysis: BoxsetDraftAnalysis;
    dissolvedLabels: string[];
  } | null>(null);
  const [pendingBoxsetSyncState, setPendingBoxsetSyncState] = useState<{
    payload: DvdItemInput;
    analysis: BoxsetDraftAnalysis;
  } | null>(null);

  const boxsetMap = useMemo(
    () => new Map(boxsets.map((b) => [b.id, b])),
    [boxsets],
  );

  const currentBoxset = useMemo(
    () => (item?.boxset_id ? (boxsetMap.get(item.boxset_id) ?? null) : null),
    [item?.boxset_id, boxsetMap],
  );

  useEffect(() => {
    if (!open || !item) {
      initializedForKeyRef.current = null;
      setInitialFormValue(null);
      setFormValue(null);
      setInitialBoxsetMovieIds([]);
      setDraftBoxsetMovieIds([]);
      return;
    }
    const key = `${open}-${item.id}`;
    if (initializedForKeyRef.current === key) return;
    initializedForKeyRef.current = key;
    const initial = dvdItemToInput(item);
    const current = dvdItemToInput(item);
    setInitialFormValue(initial);
    setFormValue(current);
    const linked = Boolean(item.boxset_id);
    const existingBoxsetName = item.boxset_id
      ? (boxsetMap.get(item.boxset_id)?.name ?? '')
      : '';
    const initialOthers = item.boxset_id
      ? existingItems
          .filter(
            (it) =>
              it.media_type === 'movie' &&
              it.boxset_id === item.boxset_id &&
              it.id !== item.id,
          )
          .map((it) => it.id)
      : [];
    setBoxsetEnabled(linked);
    setBoxsetName(existingBoxsetName);
    setInitialBoxsetName(existingBoxsetName);
    setInitialBoxsetMovieIds(initialOthers);
    setDraftBoxsetMovieIds(initialOthers);
    setPendingDuplicatePayload(null);
    setPendingLinkMovie(null);
    setPendingDissolutionState(null);
    setPendingBoxsetSyncState(null);
  }, [open, item, boxsetMap, existingItems]);

  const moviesChanged = useMemo(
    () =>
      initialBoxsetMovieIds.slice().sort().join(',') !==
      draftBoxsetMovieIds.slice().sort().join(','),
    [initialBoxsetMovieIds, draftBoxsetMovieIds],
  );

  const boxsetForceDirty = Boolean(
    item?.boxset_id
      ? !boxsetEnabled ||
          boxsetName.trim() !== initialBoxsetName.trim() ||
          moviesChanged
      : boxsetEnabled && (moviesChanged || boxsetName.trim().length > 0),
  );

  const hasAnyConfirmOpen = Boolean(
    pendingDuplicatePayload ||
      pendingLinkMovie ||
      pendingDissolutionState ||
      pendingBoxsetSyncState,
  );

  const guard = useUnsavedChanges({
    open: Boolean(open && item),
    initialValue: initialFormValue,
    currentValue: formValue,
    forceDirty: boxsetForceDirty,
    escapeEnabled: !hasAnyConfirmOpen,
    isDirtyCheck: isDvdItemFormDirty,
    onClose,
  });

  const roomMap = useMemo(() => new Map(rooms.map((r) => [r.id, r])), [rooms]);
  const locationMap = useMemo(
    () => new Map(locations.map((l) => [l.id, l])),
    [locations],
  );
  const memberMap = useMemo(
    () => new Map(members.map((m) => [m.id, m])),
    [members],
  );

  const tmdbDuplicates = useMemo(() => {
    if (!item || !formValue) return [];
    return [
      ...findDvdItemsByTmdbId(existingItems, formValue.tmdb_id, item.id),
    ].sort(
      (a, b) =>
        rankDvdQuality(b) - rankDvdQuality(a) ||
        a.title_fr.localeCompare(b.title_fr, 'fr'),
    );
  }, [item, formValue, existingItems]);

  const duplicateTitle = useMemo(() => {
    if (
      tmdbDuplicates.length > 0 ||
      !item ||
      !formValue ||
      !formValue.title_fr.trim()
    ) {
      return null;
    }
    const pool = existingItems.filter((it) => it.id !== item.id);
    const dup = findProbableDuplicate(
      {
        title_fr: formValue.title_fr,
        year: formValue.year,
        tmdb_id: formValue.tmdb_id,
      },
      pool,
    );
    return dup ? `${dup.title_fr}${dup.year ? ` (${dup.year})` : ''}` : null;
  }, [tmdbDuplicates.length, item, formValue, existingItems]);

  const isExistingBoxset = Boolean(item?.boxset_id && boxsetEnabled);

  const boxsetMovies = useMemo(() => {
    if (!item || !formValue) return [];
    const byId = new Map(existingItems.map((it) => [it.id, it]));
    const others: DvdItemWithDetails[] = [];
    for (const id of draftBoxsetMovieIds) {
      if (id === item.id) continue;
      const found = byId.get(id);
      if (found && found.media_type === 'movie') others.push(found);
    }
    return [item, ...others];
  }, [item, formValue, existingItems, draftBoxsetMovieIds]);

  const pendingAddedBoxsetMovieIds = useMemo(() => {
    const initialSet = new Set(initialBoxsetMovieIds);
    return new Set(draftBoxsetMovieIds.filter((id) => !initialSet.has(id)));
  }, [initialBoxsetMovieIds, draftBoxsetMovieIds]);

  const boxsetSearchCandidates = useMemo(() => {
    if (!item) return [];
    const excludedIds = new Set(boxsetMovies.map((m) => m.id));
    excludedIds.add(item.id);
    return existingItems
      .filter((it) => it.media_type === 'movie' && !excludedIds.has(it.id))
      .sort((a, b) => a.title_fr.localeCompare(b.title_fr, 'fr'));
  }, [item, existingItems, boxsetMovies]);

  if (!open || !item || !formValue) return null;

  const formatOwnersLabel = (ids: string[]) => {
    const names = ids
      .map((id) => memberMap.get(id)?.name)
      .filter((name): name is string => Boolean(name));
    return names.length > 0 ? names.join(', ') : 'Famille / Commun';
  };

  const describeDuplicates = (dups: DvdItemWithDetails[]): string =>
    dups
      .map((dup) => {
        const ownerLabel = formatOwnersLabel(dup.owner_member_ids);
        if (dup.ownership_type === 'streaming_only') {
          return `• Streaming${dup.source_note ? ` (${dup.source_note})` : ''} — ${ownerLabel}`;
        }
        const locLabel = formatLocationLabel(
          dup.location_id,
          dup.shelf_level,
          locationMap,
          roomMap,
        );
        return `• ${dup.format} — ${ownerLabel} — ${locLabel}`;
      })
      .join('\n');

  const handleToggleBoxsetEnabled = (next: boolean) => {
    setBoxsetEnabled(next);
    if (!next && !item.boxset_id) {
      setDraftBoxsetMovieIds([]);
      setBoxsetName('');
    }
  };

  const handleRemoveDraftMovie = (movie: DvdItemWithDetails) => {
    setDraftBoxsetMovieIds((prev) => prev.filter((id) => id !== movie.id));
  };

  const addDraftMovie = (movie: DvdItemWithDetails) => {
    setDraftBoxsetMovieIds((prev) =>
      prev.includes(movie.id) ? prev : [...prev, movie.id],
    );
  };

  const handleRequestAddExistingMovieToBoxset = (movie: DvdItemWithDetails) => {
    const targetOwners = item.boxset_id
      ? (currentBoxset?.owner_member_ids ?? item.owner_member_ids)
      : (formValue.owner_member_ids ?? []);
    const { inOtherBoxset, ownersDiffer } = evaluateBoxsetMovieLink(
      movie,
      item.boxset_id ?? null,
      targetOwners,
    );
    if (inOtherBoxset || ownersDiffer) {
      setPendingLinkMovie({ movie, inOtherBoxset, ownersDiffer });
      return;
    }
    addDraftMovie(movie);
  };

  const executeSave = async (
    payload: DvdItemInput,
    analysis: BoxsetDraftAnalysis,
    syncBoxset: boolean,
  ) => {
    setBusy(true);
    try {
      const boxsetActive =
        boxsetEnabled &&
        payload.media_type === 'movie' &&
        payload.ownership_type === 'physical';
      const isCreatingDraftBoxset = !item.boxset_id && boxsetActive;

      if (isCreatingDraftBoxset) {
        if (draftBoxsetMovieIds.length < 1) {
          onNotify(
            'Ajoute au moins un autre film pour créer un coffret.',
            'error',
          );
          return;
        }
        await onSave(item.id, { ...payload, boxset_id: null });
        if (onCreateBoxsetFromMovies) {
          await onCreateBoxsetFromMovies(
            {
              name: boxsetName.trim() || null,
              format: payload.format,
              barcode: payload.barcode ?? null,
              location_id: payload.location_id ?? null,
              shelf_level: payload.location_id
                ? (payload.shelf_level ?? null)
                : null,
              owner_member_ids: payload.owner_member_ids ?? [],
              note: null,
            },
            [item.id, ...draftBoxsetMovieIds],
          );
        }
        onClose();
        return;
      }

      const nameTrimmed = boxsetName.trim() || null;
      const boxsetNameChanged =
        Boolean(item.boxset_id) &&
        !analysis.currentBoxsetDissolved &&
        !analysis.detachCurrentItem &&
        boxsetName.trim() !== initialBoxsetName.trim();

      await onSave(
        item.id,
        analysis.detachCurrentItem ? { ...payload, boxset_id: null } : payload,
        {
          syncBoxset,
          boxsetName: boxsetNameChanged ? nameTrimmed : undefined,
          boxsetToAdd: analysis.toAdd,
          boxsetToRemove: analysis.toRemove,
          detachCurrentFromBoxset: analysis.detachCurrentItem,
        },
      );
      onClose();
    } finally {
      setBusy(false);
    }
  };

  const proceedToBoxsetSyncCheck = async (
    payload: DvdItemInput,
    analysis: BoxsetDraftAnalysis,
  ) => {
    const boxsetActive =
      boxsetEnabled &&
      payload.media_type === 'movie' &&
      payload.ownership_type === 'physical';

    if (
      item.boxset_id &&
      boxsetActive &&
      !analysis.currentBoxsetDissolved &&
      hasBoxsetCommonFieldsChanged(item, payload)
    ) {
      setPendingBoxsetSyncState({ payload, analysis });
      return;
    }

    await executeSave(payload, analysis, false);
  };

  const proceedAfterDuplicateCheck = async (payload: DvdItemInput) => {
    const boxsetActive =
      boxsetEnabled &&
      payload.media_type === 'movie' &&
      payload.ownership_type === 'physical';

    const analysis = analyzeBoxsetDraftChanges({
      currentItemId: item.id,
      currentBoxsetId: item.boxset_id,
      boxsetActive,
      initialOtherMovieIds: initialBoxsetMovieIds,
      draftOtherMovieIds: draftBoxsetMovieIds,
      allItems: existingItems,
    });

    const dissolvedLabels: string[] = [];
    if (analysis.currentBoxsetDissolved) {
      const currentName = currentBoxset?.name?.trim();
      dissolvedLabels.push(
        currentName
          ? `• « ${currentName} » (coffret actuel)`
          : '• Le coffret actuel',
      );
    }
    for (const originId of analysis.dissolvedOriginBoxsetIds) {
      const originName = boxsetMap.get(originId)?.name?.trim();
      dissolvedLabels.push(
        originName
          ? `• « ${originName} » (coffret d'origine)`
          : "• Un coffret d'origine",
      );
    }

    if (dissolvedLabels.length > 0) {
      setPendingDissolutionState({ payload, analysis, dissolvedLabels });
      return;
    }

    await proceedToBoxsetSyncCheck(payload, analysis);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formValue.title_fr.trim()) {
      onNotify('Le titre français est obligatoire.', 'error');
      return;
    }

    const isCreatingDraftBoxset =
      !item.boxset_id &&
      boxsetEnabled &&
      formValue.media_type === 'movie' &&
      formValue.ownership_type === 'physical';
    if (isCreatingDraftBoxset && draftBoxsetMovieIds.length < 1) {
      onNotify(
        'Ajoute au moins un autre film pour créer un coffret.',
        'error',
      );
      return;
    }

    const payload: DvdItemInput = {
      ...formValue,
      title_fr: formValue.title_fr.trim(),
      is_exact: true,
      seasons: formValue.media_type === 'series' ? formValue.seasons : [],
    };

    if (tmdbDuplicates.length > 0) {
      setPendingDuplicatePayload(payload);
      return;
    }

    await proceedAfterDuplicateCheck(payload);
  };

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex items-stretch justify-center bg-black/75 backdrop-blur-sm sm:items-center sm:p-4"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) guard.requestClose();
        }}
      >
        <div className="flex h-[100dvh] w-full flex-col overflow-hidden rounded-none border-0 bg-[var(--bg-card)] shadow-2xl sm:h-auto sm:max-h-[90vh] sm:max-w-lg sm:rounded-3xl sm:border sm:border-[var(--border-subtle)] md:max-w-3xl">
          {/* Header sticky */}
          <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-card)] px-4 py-3 safe-pt sm:pt-3 md:px-6">
            <h2 className="text-base font-bold text-[var(--text-primary)]">Modifier la fiche</h2>
            <button
              type="button"
              onClick={guard.requestClose}
              aria-label="Fermer"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Body scrollable */}
          <div className="flex-1 overflow-y-auto px-4 py-4 md:px-6">
            <form
              id="dvd-edit-form"
              onSubmit={(e) => void handleSubmit(e)}
              className="space-y-4"
            >
              <DvdItemFormFields
                value={formValue}
                onChange={setFormValue}
                rooms={rooms}
                locations={locations}
                members={members}
                suggestions={suggestions}
                duplicateTitle={duplicateTitle}
                tmdbDuplicates={tmdbDuplicates}
                mode="edit"
                defaultDetailsCollapsed={true}
                datalistId="dvd-directors-edit"
                boxsetEnabled={boxsetEnabled}
                onToggleBoxsetEnabled={handleToggleBoxsetEnabled}
                boxsetName={boxsetName}
                onChangeBoxsetName={setBoxsetName}
                boxsetMovies={boxsetMovies}
                pendingAddedBoxsetMovieIds={pendingAddedBoxsetMovieIds}
                currentItemId={item.id}
                onRequestDetachBoxsetMovie={handleRemoveDraftMovie}
                boxsetSearchCandidates={boxsetSearchCandidates}
                boxsetMap={boxsetMap}
                onRequestAddExistingMovieToBoxset={
                  handleRequestAddExistingMovieToBoxset
                }
                isNewBoxsetDraft={!isExistingBoxset && boxsetEnabled}
              />
            </form>
          </div>

          {/* Footer sticky */}
          <div className="sticky bottom-0 z-10 border-t border-[var(--border-subtle)] bg-[var(--bg-card)] px-4 pt-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] sm:pb-3 md:px-6">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={guard.requestClose}
                className="flex-1 rounded-2xl border border-[var(--border-subtle)] bg-zinc-100 dark:bg-zinc-900 py-3 text-xs font-semibold text-zinc-800 dark:text-zinc-200 hover:border-[var(--border-strong)]"
              >
                Annuler
              </button>
              <button
                type="submit"
                form="dvd-edit-form"
                disabled={busy || !guard.isDirty}
                className={`flex flex-[2] items-center justify-center gap-2 rounded-2xl py-3 text-sm font-bold transition disabled:cursor-not-allowed disabled:opacity-40 ${
                  tmdbDuplicates.length > 0
                    ? 'border border-red-300 bg-red-100 text-red-900 hover:bg-red-200 dark:border-red-500/45 dark:bg-red-500/20 dark:text-red-100 dark:hover:bg-red-500/30'
                    : 'bg-[#f59e0b] text-black'
                }`}
              >
                {tmdbDuplicates.length > 0 ? (
                  <>
                    <AlertTriangle className="h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                    Enregistrer en doublon
                  </>
                ) : (
                  <>
                    <Check className="h-4 w-4" />
                    Enregistrer
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(pendingDuplicatePayload)}
        tone="amber"
        title="Doublon détecté — Enregistrer quand même ?"
        description={`Autre(s) exemplaire(s) déjà présent(s) dans la collection :\n${describeDuplicates(tmdbDuplicates)}`}
        confirmLabel="Enregistrer en doublon"
        cancelLabel="Annuler"
        onCancel={() => setPendingDuplicatePayload(null)}
        onConfirm={() => {
          if (!pendingDuplicatePayload) return;
          const payload = pendingDuplicatePayload;
          setPendingDuplicatePayload(null);
          void proceedAfterDuplicateCheck(payload);
        }}
      />

      <ConfirmDialog
        open={Boolean(pendingDissolutionState)}
        tone="amber"
        title={
          (pendingDissolutionState?.dissolvedLabels.length ?? 0) > 1
            ? 'Dissoudre les coffrets ?'
            : 'Dissoudre le coffret ?'
        }
        description={
          pendingDissolutionState
            ? `Cette sauvegarde entraînera la dissolution automatique (1 seul film restant ou moins) :\n${pendingDissolutionState.dissolvedLabels.join('\n')}\n\nAucun film ne sera supprimé de la collection.`
            : ''
        }
        confirmLabel="Confirmer"
        cancelLabel="Annuler"
        onCancel={() => setPendingDissolutionState(null)}
        onConfirm={() => {
          if (!pendingDissolutionState) return;
          const { payload, analysis } = pendingDissolutionState;
          setPendingDissolutionState(null);
          void proceedToBoxsetSyncCheck(payload, analysis);
        }}
      />

      <ConfirmDialog
        open={Boolean(pendingBoxsetSyncState)}
        tone="amber"
        title="Appliquer à tout le coffret ?"
        description={
          pendingBoxsetSyncState
            ? `Ce film fait partie d'un coffret de ${pendingBoxsetSyncState.analysis.finalMovieCount} film${pendingBoxsetSyncState.analysis.finalMovieCount > 1 ? 's' : ''}. Appliquer cette modification (format, code-barres, emplacement, propriétaire(s)) à tout le coffret ?`
            : ''
        }
        confirmLabel="Appliquer au coffret"
        cancelLabel="Annuler"
        onCancel={() => setPendingBoxsetSyncState(null)}
        onConfirm={() => {
          if (!pendingBoxsetSyncState) return;
          const { payload, analysis } = pendingBoxsetSyncState;
          setPendingBoxsetSyncState(null);
          void executeSave(payload, analysis, true);
        }}
      />

      <ConfirmDialog
        open={Boolean(pendingLinkMovie)}
        tone="amber"
        title={
          pendingLinkMovie?.inOtherBoxset
            ? 'Déplacer vers ce coffret ?'
            : 'Propriétaire(s) différent(s) — Ajouter quand même ?'
        }
        description={
          pendingLinkMovie
            ? [
                pendingLinkMovie.inOtherBoxset
                  ? `« ${pendingLinkMovie.movie.title_fr} » appartient déjà à un autre coffret. Il sera ajouté au brouillon et déplacé lors de l'enregistrement (l'ancien coffret sera dissous s'il ne lui reste qu'1 film).`
                  : null,
                pendingLinkMovie.ownersDiffer
                  ? `Les propriétaires de « ${pendingLinkMovie.movie.title_fr} » (${formatOwnersLabel(pendingLinkMovie.movie.owner_member_ids)}) diffèrent de ceux de ce coffret (${formatOwnersLabel(item.boxset_id ? (currentBoxset?.owner_member_ids ?? item.owner_member_ids) : (formValue.owner_member_ids ?? []))}). En l'enregistrant, il adoptera les réglages du coffret.`
                  : null,
              ]
                .filter(Boolean)
                .join('\n\n')
            : ''
        }
        confirmLabel={
          pendingLinkMovie?.inOtherBoxset
            ? 'Ajouter au brouillon'
            : 'Ajouter au brouillon'
        }
        cancelLabel="Annuler"
        onCancel={() => setPendingLinkMovie(null)}
        onConfirm={() => {
          if (!pendingLinkMovie) return;
          const { movie } = pendingLinkMovie;
          setPendingLinkMovie(null);
          addDraftMovie(movie);
        }}
      />

      <ConfirmDialog
        open={guard.confirmOpen}
        title="Abandonner les modifications ?"
        description="Les changements non enregistrés seront perdus."
        cancelLabel="Continuer l'édition"
        confirmLabel="Abandonner"
        onCancel={guard.cancelDiscard}
        onConfirm={guard.confirmDiscard}
      />
    </>
  );
}
