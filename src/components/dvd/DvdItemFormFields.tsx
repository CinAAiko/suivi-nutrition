'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ChevronDown,
  Film,
  Plus,
  Search,
  Trash2,
  Tv,
  X,
  ZoomIn,
} from 'lucide-react';
import { mergeTmdbIntoItemInput } from '@/lib/dvd/batchImport';
import {
  areOwnerListsEqual,
  buildSeriesMergeSeasonRows,
  formatLocationLabel,
  normalizeSearchText,
  rankDvdQuality,
  toggleOwnerMemberId,
  type CatalogSuggestions,
} from '@/lib/dvd/domain';
import {
  DVD_FORMATS,
  DVD_SUGGESTED_LANGUAGES,
  type DvdBoxset,
  type DvdFormat,
  type DvdItem,
  type DvdItemInput,
  type DvdItemWithDetails,
  type DvdLocation,
  type DvdMember,
  type DvdRoom,
  type DvdSeasonInput,
} from '@/lib/dvd/types';
import { DvdPoster } from './DvdPoster';
import { DvdPosterPickerModal } from './DvdPosterPickerModal';
import { DvdTagInput } from './DvdTagInput';
import { DvdTmdbSearchBar } from './DvdTmdbSearchBar';
import { DvdVisualLocationPicker } from './DvdVisualLocationPicker';

const STREAMING_QUICK_SOURCES = [
  'Netflix',
  'Disney+',
  'Prime Video',
  'Apple TV+',
  'Canal+',
  'Arte',
] as const;

interface DvdItemFormFieldsProps {
  value: DvdItemInput;
  onChange: (next: DvdItemInput) => void;
  rooms: DvdRoom[];
  locations: DvdLocation[];
  members?: DvdMember[];
  suggestions: CatalogSuggestions;
  duplicateTitle?: string | null;
  tmdbDuplicates?: DvdItem[];
  existingSeriesTarget?: DvdItemWithDetails | null;
  selectedMergeSeasonNumbers?: number[];
  onToggleMergeSeason?: (seasonNumber: number) => void;
  mode?: 'create' | 'edit';
  defaultDetailsCollapsed?: boolean;
  datalistId?: string;
  // Coffret (films uniquement, mode édition)
  boxsetEnabled?: boolean;
  onToggleBoxsetEnabled?: (next: boolean) => void;
  boxsetName?: string;
  onChangeBoxsetName?: (next: string) => void;
  boxsetMovies?: DvdItemWithDetails[];
  pendingAddedBoxsetMovieIds?: ReadonlySet<string>;
  currentItemId?: string | null;
  onRequestDetachBoxsetMovie?: (movie: DvdItemWithDetails) => void;
  boxsetSearchCandidates?: DvdItemWithDetails[];
  boxsetMap?: Map<string, DvdBoxset>;
  onRequestAddExistingMovieToBoxset?: (movie: DvdItemWithDetails) => void;
  isNewBoxsetDraft?: boolean;
}

function emptySeason(nextNumber: number): DvdSeasonInput {
  return {
    season_number: nextNumber,
    episode_count: 10,
    year: null,
    owner_member_ids: [],
  };
}

export function DvdItemFormFields({
  value,
  onChange,
  rooms,
  locations,
  members = [],
  suggestions,
  duplicateTitle = null,
  tmdbDuplicates = [],
  existingSeriesTarget = null,
  selectedMergeSeasonNumbers = [],
  onToggleMergeSeason,
  mode = 'create',
  defaultDetailsCollapsed = false,
  datalistId = 'dvd-directors-list',
  boxsetEnabled = false,
  onToggleBoxsetEnabled,
  boxsetName = '',
  onChangeBoxsetName,
  boxsetMovies = [],
  pendingAddedBoxsetMovieIds,
  currentItemId = null,
  onRequestDetachBoxsetMovie,
  boxsetSearchCandidates = [],
  boxsetMap,
  onRequestAddExistingMovieToBoxset,
  isNewBoxsetDraft = false,
}: DvdItemFormFieldsProps) {
  const isSeries = value.media_type === 'series';
  const [boxsetSearchQuery, setBoxsetSearchQuery] = useState('');
  const [posterPickerOpen, setPosterPickerOpen] = useState(false);
  const canOpenPosterPicker = Boolean(
    (value.poster_url ?? '').trim() || value.tmdb_id,
  );
  const showBoxsetControls =
    mode === 'edit' &&
    !isSeries &&
    value.ownership_type === 'physical' &&
    Boolean(onToggleBoxsetEnabled);
  const boxsetSearchResults = useMemo(() => {
    if (!showBoxsetControls || !boxsetEnabled) return [];
    const q = normalizeSearchText(boxsetSearchQuery);
    const filtered = boxsetSearchCandidates.filter((cand) => {
      if (!q) return true;
      const haystack = normalizeSearchText(
        [
          cand.title_fr,
          cand.title_original ?? '',
          cand.year ? String(cand.year) : '',
          cand.director ?? '',
          cand.format,
        ].join(' '),
      );
      return haystack.includes(q);
    });
    return filtered.slice(0, q ? 12 : 6);
  }, [
    showBoxsetControls,
    boxsetEnabled,
    boxsetSearchCandidates,
    boxsetSearchQuery,
  ]);
  const memberMap = useMemo(
    () => new Map(members.map((m) => [m.id, m])),
    [members],
  );
  const roomMap = useMemo(
    () => new Map(rooms.map((r) => [r.id, r])),
    [rooms],
  );
  const locationMap = useMemo(
    () => new Map(locations.map((l) => [l.id, l])),
    [locations],
  );
  const sortedTmdbDuplicates = useMemo(
    () =>
      [...tmdbDuplicates].sort(
        (a, b) =>
          rankDvdQuality(b) - rankDvdQuality(a) ||
          a.title_fr.localeCompare(b.title_fr, 'fr'),
      ),
    [tmdbDuplicates],
  );
  const streamingDuplicates = useMemo(
    () =>
      sortedTmdbDuplicates.filter(
        (d) => d.ownership_type === 'streaming_only',
      ),
    [sortedTmdbDuplicates],
  );
  const physicalDuplicates = useMemo(
    () => sortedTmdbDuplicates.filter((d) => d.ownership_type === 'physical'),
    [sortedTmdbDuplicates],
  );
  const showStreamingConvertBanner =
    mode === 'create' &&
    value.ownership_type === 'physical' &&
    streamingDuplicates.length > 0 &&
    physicalDuplicates.length === 0;
  const isSeriesMergeMode =
    mode === 'create' && isSeries && Boolean(existingSeriesTarget);
  const mergeSeasonRows = useMemo(() => {
    if (!isSeriesMergeMode || !existingSeriesTarget) return [];
    return buildSeriesMergeSeasonRows(
      existingSeriesTarget,
      value.seasons,
      value.ownership_type,
    );
  }, [isSeriesMergeMode, existingSeriesTarget, value.seasons, value.ownership_type]);
  const selectedMergeSet = useMemo(
    () => new Set(selectedMergeSeasonNumbers),
    [selectedMergeSeasonNumbers],
  );
  const mainOwnerIds = value.owner_member_ids ?? [];
  const mainOwners = mainOwnerIds
    .map((id) => memberMap.get(id))
    .filter((m): m is DvdMember => Boolean(m));
  const mainOwnerLabel =
    mainOwners.length > 0
      ? mainOwners.map((m) => m.name).join(', ')
      : 'Famille / Commun';

  const mergedLanguages = useMemo(() => {
    const set = new Set([...suggestions.languages, ...DVD_SUGGESTED_LANGUAGES]);
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'fr'));
  }, [suggestions.languages]);

  const patch = (partial: Partial<DvdItemInput>) =>
    onChange({ ...value, ...partial });

  // Collapsible Carte 3 (Détails & Casting)
  const [detailsOpen, setDetailsOpen] = useState(!defaultDetailsCollapsed);
  useEffect(() => {
    setDetailsOpen(!defaultDetailsCollapsed);
  }, [defaultDetailsCollapsed]);

  const latestValueRef = useRef(value);
  latestValueRef.current = value;

  const handleSelectMediaType = (nextType: 'movie' | 'series') => {
    if (nextType === 'series') {
      patch({
        media_type: 'series',
        seasons: value.seasons.length > 0 ? value.seasons : [emptySeason(1)],
      });
    } else {
      patch({ media_type: 'movie' });
    }
  };

  const seasons = value.seasons.length > 0 ? value.seasons : [emptySeason(1)];

  const detailsSummary = useMemo(() => {
    const parts: string[] = [];
    if (value.genres.length > 0) {
      parts.push(
        value.genres.length <= 2
          ? value.genres.join(', ')
          : `${value.genres.length} genres`,
      );
    }
    if (value.cast_members.length > 0) {
      parts.push(
        `${value.cast_members.length} acteur${
          value.cast_members.length > 1 ? 's' : ''
        }`,
      );
    }
    if (value.synopsis && value.synopsis.trim().length > 0) {
      parts.push('Synopsis ✓');
    }
    return parts.length > 0 ? parts.join(' · ') : 'Aucun détail renseigné';
  }, [value.genres, value.cast_members, value.synopsis]);

  return (
    <div className="space-y-4">
      {/* 0. En-tête : séparation claire Film / Série */}
      {mode === 'create' ? (
        <div
          role="group"
          aria-label="Type d'œuvre"
          className="grid grid-cols-2 gap-1.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1"
        >
          <button
            type="button"
            aria-pressed={!isSeries}
            onClick={() => handleSelectMediaType('movie')}
            className={`inline-flex items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-bold transition ${
              !isSeries
                ? 'bg-[#f59e0b] text-black shadow-sm'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Film className="h-4 w-4" />
            Film
          </button>
          <button
            type="button"
            aria-pressed={isSeries}
            onClick={() => handleSelectMediaType('series')}
            className={`inline-flex items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-bold transition ${
              isSeries
                ? 'bg-[#f59e0b] text-black shadow-sm'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Tv className="h-4 w-4" />
            Série
          </button>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            Type d&apos;œuvre
          </span>
          <div
            role="group"
            aria-label="Type d'œuvre"
            className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-0.5"
          >
            <button
              type="button"
              aria-pressed={!isSeries}
              onClick={() => handleSelectMediaType('movie')}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                !isSeries
                  ? 'bg-[#f59e0b]/20 text-amber-800 dark:text-amber-200'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Film className="h-3.5 w-3.5" />
              Film
            </button>
            <button
              type="button"
              aria-pressed={isSeries}
              onClick={() => handleSelectMediaType('series')}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                isSeries
                  ? 'bg-[#f59e0b]/20 text-amber-800 dark:text-amber-200'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Tv className="h-3.5 w-3.5" />
              Série
            </button>
          </div>
        </div>
      )}

      {/* 1. Barre de recherche rapide TMDB (compacte, pleine largeur) */}
      <DvdTmdbSearchBar
        mediaType={value.media_type}
        tmdbId={value.tmdb_id}
        onSelectMapped={(mapped) => {
          onChange(mergeTmdbIntoItemInput(latestValueRef.current, mapped));
          setDetailsOpen(false);
        }}
      />

      {/* Bandeaux doublons TMDB (ou fallback titre + année) */}
      {isSeriesMergeMode && existingSeriesTarget ? (
        <div className="space-y-1.5 rounded-2xl border border-red-300 bg-red-50 p-3.5 text-xs text-red-900 dark:border-red-500/40 dark:bg-red-500/15 dark:text-red-100">
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
            <div className="min-w-0 flex-1 space-y-1">
              <p className="font-bold">
                Cette série existe déjà — fusionner / ajouter des saisons
              </p>
              <p className="text-[11px] leading-relaxed text-red-800 dark:text-red-200/90">
                Aucun doublon ne sera créé. Coche ci-dessous les saisons
                manquantes à ajouter à{' '}
                <strong>« {existingSeriesTarget.title_fr} »</strong>
                {value.ownership_type === 'physical'
                  ? ' (ou une saison streaming existante à basculer en physique).'
                  : '.'}{' '}
                Les saisons cochées recevront les réglages de possession,
                emplacement et propriétaire(s) choisis ci-dessous.
              </p>
            </div>
          </div>
        </div>
      ) : showStreamingConvertBanner ? (
        <div className="space-y-2 rounded-2xl border border-red-300 bg-red-50 p-3.5 text-xs text-red-900 dark:border-red-500/40 dark:bg-red-500/15 dark:text-red-100">
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
            <div className="min-w-0 flex-1 space-y-1">
              <p className="font-bold">Ce titre existe déjà en streaming</p>
              <p className="text-[11px] leading-relaxed text-red-800 dark:text-red-200/90">
                À l&apos;enregistrement, tu pourras convertir la fiche streaming
                existante en physique (en conservant son historique de
                visionnage) ou ajouter cet exemplaire en doublon.
              </p>
            </div>
          </div>
          <div className="space-y-1.5 pl-6">
            {streamingDuplicates.map((dup) => {
              const dupOwners = dup.owner_member_ids
                .map((id) => memberMap.get(id))
                .filter((m): m is DvdMember => Boolean(m));
              return (
                <div
                  key={dup.id}
                  className="flex flex-wrap items-center gap-1.5 rounded-xl border border-red-200 bg-white/80 px-2.5 py-1.5 text-[11px] dark:border-red-500/30 dark:bg-black/30"
                >
                  <span className="inline-flex items-center gap-1 rounded-md border border-cyan-500/40 bg-cyan-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-cyan-800 dark:text-cyan-300">
                    <Tv className="h-2.5 w-2.5 shrink-0" />
                    Streaming{dup.source_note ? ` · ${dup.source_note}` : ''}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[var(--text-secondary)]">
                    {dupOwners.length > 0 ? (
                      <>
                        {dupOwners.map((o) => (
                          <span
                            key={o.id}
                            className="h-2 w-2 shrink-0 rounded-full"
                            style={{ backgroundColor: o.color }}
                          />
                        ))}
                        <span>{dupOwners.map((o) => o.name).join(', ')}</span>
                      </>
                    ) : (
                      <>
                        <span className="h-2 w-2 shrink-0 rounded-full bg-zinc-400 dark:bg-zinc-500" />
                        <span>Famille / Commun</span>
                      </>
                    )}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      ) : sortedTmdbDuplicates.length > 0 ? (
        <div className="space-y-2 rounded-2xl border border-red-300 bg-red-50 p-3.5 text-xs text-red-900 dark:border-red-500/40 dark:bg-red-500/15 dark:text-red-100">
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
            <p className="font-semibold">
              {sortedTmdbDuplicates.length > 1
                ? `${sortedTmdbDuplicates.length} exemplaires déjà présents dans la collection :`
                : 'Un exemplaire est déjà présent dans la collection :'}
            </p>
          </div>
          <div className="space-y-1.5 pl-6">
            {sortedTmdbDuplicates.map((dup) => {
              const dupOwners = dup.owner_member_ids
                .map((id) => memberMap.get(id))
                .filter((m): m is DvdMember => Boolean(m));
              const isStreamingDup = dup.ownership_type === 'streaming_only';
              return (
                <div
                  key={dup.id}
                  className="flex flex-wrap items-center gap-1.5 rounded-xl border border-red-200 bg-white/80 px-2.5 py-1.5 text-[11px] dark:border-red-500/30 dark:bg-black/30"
                >
                  {isStreamingDup ? (
                    <span className="inline-flex items-center gap-1 rounded-md border border-cyan-500/40 bg-cyan-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-cyan-800 dark:text-cyan-300">
                      <Tv className="h-2.5 w-2.5 shrink-0" />
                      Streaming{dup.source_note ? ` · ${dup.source_note}` : ''}
                    </span>
                  ) : (
                    <span className="rounded-md border border-[var(--border-subtle)] bg-zinc-100 px-1.5 py-0.5 text-[10px] font-semibold text-zinc-800 dark:bg-zinc-900 dark:text-zinc-200">
                      {dup.format}
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1 text-[var(--text-secondary)]">
                    {dupOwners.length > 0 ? (
                      <>
                        {dupOwners.map((o) => (
                          <span
                            key={o.id}
                            className="h-2 w-2 shrink-0 rounded-full"
                            style={{ backgroundColor: o.color }}
                          />
                        ))}
                        <span>{dupOwners.map((o) => o.name).join(', ')}</span>
                      </>
                    ) : (
                      <>
                        <span className="h-2 w-2 shrink-0 rounded-full bg-zinc-400 dark:bg-zinc-500" />
                        <span>Famille / Commun</span>
                      </>
                    )}
                  </span>
                  {!isStreamingDup && (
                    <span className="text-[var(--text-muted)]">
                      ·{' '}
                      {formatLocationLabel(
                        dup.location_id,
                        dup.shelf_level,
                        locationMap,
                        roomMap,
                      )}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ) : duplicateTitle ? (
        <div className="flex items-start gap-2 rounded-2xl border border-[#f59e0b]/45 bg-[#f59e0b]/12 px-3 py-2.5 text-xs text-amber-800 dark:text-amber-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-[#f59e0b]" />
          <span>
            <strong>Déjà dans la collection</strong> : {duplicateTitle}. Tu peux
            quand même enregistrer si c&apos;est une autre édition.
          </span>
        </div>
      ) : null}

      {/* Carte 1 — Identité */}
      <section className="space-y-3.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4">
        <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
          Identité
        </h3>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-[164px_1fr] md:items-start">
          {/* Colonne gauche : aperçu affiche 2:3 + URL compacte */}
          <div className="space-y-2">
            {canOpenPosterPicker ? (
              <button
                type="button"
                onClick={() => setPosterPickerOpen(true)}
                aria-label={`Agrandir ou changer l'affiche de ${value.title_fr || 'ce titre'}`}
                title="Agrandir / changer l'affiche"
                className={`group relative mx-auto block w-36 cursor-zoom-in overflow-hidden rounded-xl border text-left transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#f59e0b] md:w-full ${
                  sortedTmdbDuplicates.length > 0
                    ? 'border-red-400/70 hover:border-red-500 dark:border-red-500/50'
                    : 'border-[var(--border-subtle)] hover:border-[#f59e0b]/70'
                }`}
              >
                <DvdPoster
                  posterUrl={value.poster_url}
                  title={value.title_fr || 'Aperçu'}
                  mediaType={value.media_type}
                  year={value.year}
                />
                {sortedTmdbDuplicates.length > 0 && (
                  <span className="pointer-events-none absolute right-1.5 top-1.5 inline-flex items-center gap-1 rounded-lg border border-red-400/70 bg-red-600/95 px-1.5 py-0.5 text-[10px] font-bold text-white shadow-sm backdrop-blur-sm">
                    <AlertTriangle className="h-2.5 w-2.5 shrink-0" />
                    Doublon
                  </span>
                )}
                <span className="pointer-events-none absolute bottom-1.5 right-1.5 flex h-7 w-7 items-center justify-center rounded-lg border border-white/20 bg-black/70 text-white shadow-sm backdrop-blur-sm transition group-hover:bg-[#f59e0b] group-hover:text-black">
                  <ZoomIn className="h-3.5 w-3.5" />
                </span>
              </button>
            ) : (
              <div
                className={`relative mx-auto w-36 overflow-hidden rounded-xl border md:w-full ${
                  sortedTmdbDuplicates.length > 0
                    ? 'border-red-400/70 dark:border-red-500/50'
                    : 'border-[var(--border-subtle)]'
                }`}
              >
                <DvdPoster
                  posterUrl={value.poster_url}
                  title={value.title_fr || 'Aperçu'}
                  mediaType={value.media_type}
                  year={value.year}
                />
                {sortedTmdbDuplicates.length > 0 && (
                  <span className="pointer-events-none absolute right-1.5 top-1.5 inline-flex items-center gap-1 rounded-lg border border-red-400/70 bg-red-600/95 px-1.5 py-0.5 text-[10px] font-bold text-white shadow-sm backdrop-blur-sm">
                    <AlertTriangle className="h-2.5 w-2.5 shrink-0" />
                    Doublon
                  </span>
                )}
              </div>
            )}
            <div>
              <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                URL de l&apos;affiche
              </label>
              <input
                type="text"
                inputMode="url"
                value={value.poster_url ?? ''}
                onChange={(e) => patch({ poster_url: e.target.value || null })}
                placeholder="https://…/affiche.jpg"
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2 text-[16px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[#f59e0b] focus:outline-none"
              />
            </div>
          </div>

          {/* Colonne droite : champs principaux */}
          <div className="min-w-0 space-y-3">
            <div>
              <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                Titre français *
              </label>
              <input
                type="text"
                required
                value={value.title_fr}
                onChange={(e) => patch({ title_fr: e.target.value })}
                placeholder={isSeries ? 'Ex. Breaking Bad' : 'Ex. Inception'}
                className="w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-[16px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[#f59e0b] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                Titre original
              </label>
              <input
                type="text"
                value={value.title_original ?? ''}
                onChange={(e) =>
                  patch({ title_original: e.target.value || null })
                }
                placeholder="Optionnel"
                className="w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-[16px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[#f59e0b] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                  Année
                </label>
                <input
                  type="number"
                  inputMode="numeric"
                  value={value.year ?? ''}
                  onChange={(e) => {
                    const raw = e.target.value;
                    const parsed = raw ? Number.parseInt(raw, 10) : null;
                    patch({
                      year:
                        parsed !== null && Number.isFinite(parsed)
                          ? parsed
                          : null,
                    });
                  }}
                  placeholder={isSeries ? '2008' : '2010'}
                  className="w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-[16px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[#f59e0b] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                  {isSeries ? 'Durée / ép. (min)' : 'Durée (min)'}
                </label>
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  value={value.duration_min ?? ''}
                  onChange={(e) => {
                    const raw = e.target.value;
                    const parsed = raw ? Number.parseInt(raw, 10) : null;
                    patch({
                      duration_min:
                        parsed !== null && Number.isFinite(parsed) && parsed > 0
                          ? parsed
                          : null,
                    });
                  }}
                  placeholder={isSeries ? '50' : '120'}
                  className="w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-[16px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[#f59e0b] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                {isSeries ? 'Créateur' : 'Réalisateur'}
              </label>
              <input
                type="text"
                list={datalistId}
                value={value.director ?? ''}
                onChange={(e) => patch({ director: e.target.value || null })}
                placeholder="Nom…"
                className="w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-[16px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[#f59e0b] focus:outline-none"
              />
              <datalist id={datalistId}>
                {suggestions.directors.map((d) => (
                  <option key={d} value={d} />
                ))}
              </datalist>
            </div>

            <DvdTagInput
              label="Langues"
              values={value.languages}
              onChange={(next) => patch({ languages: next })}
              suggestions={mergedLanguages}
              placeholder="Ex. Français, Anglais…"
            />
          </div>
        </div>
      </section>

      {/* Carte 2 — Possession & Emplacement (bloc unifié) */}
      <section className="space-y-3.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
            Possession &amp; Emplacement
          </h3>
        </div>

        <div
          role="group"
          aria-label="Mode de possession"
          className="grid grid-cols-2 gap-1.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1"
        >
          <button
            type="button"
            aria-pressed={value.ownership_type === 'physical'}
            onClick={() =>
              patch({ ownership_type: 'physical', source_note: null })
            }
            className={`rounded-xl py-2 text-xs font-bold transition ${
              value.ownership_type === 'physical'
                ? 'bg-[#f59e0b]/25 text-amber-800 dark:text-amber-200'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            Physique
          </button>
          <button
            type="button"
            aria-pressed={value.ownership_type === 'streaming_only'}
            onClick={() =>
              patch({
                ownership_type: 'streaming_only',
                location_id: null,
                shelf_level: null,
                presence_status: 'on_shelf',
                loaned_to: null,
                loaned_at: null,
              })
            }
            className={`rounded-xl py-2 text-xs font-bold transition ${
              value.ownership_type === 'streaming_only'
                ? 'bg-cyan-500/20 text-cyan-800 dark:text-cyan-200'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            Streaming
          </button>
        </div>

        {value.ownership_type === 'physical' ? (
          <div className="space-y-3.5">
            <div
              className={
                showBoxsetControls
                  ? 'grid grid-cols-1 gap-2.5 sm:grid-cols-[150px_1fr_auto] sm:items-end'
                  : 'grid grid-cols-2 gap-2.5'
              }
            >
              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                  Format
                </label>
                <select
                  value={value.format}
                  onChange={(e) =>
                    patch({ format: e.target.value as DvdFormat })
                  }
                  className="w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-[16px] text-[var(--text-primary)] focus:border-[#f59e0b] focus:outline-none"
                >
                  {DVD_FORMATS.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                  Code-barres (EAN)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={value.barcode ?? ''}
                  onChange={(e) => patch({ barcode: e.target.value || null })}
                  placeholder="EAN (opt.)"
                  className="w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-[16px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[#f59e0b] focus:outline-none"
                />
              </div>
              {showBoxsetControls && (
                <label
                  className={`inline-flex h-[42px] cursor-pointer items-center justify-center gap-2 rounded-2xl border px-3 text-xs font-semibold transition ${
                    boxsetEnabled
                      ? 'border-[#f59e0b]/60 bg-[#f59e0b]/15 text-amber-900 dark:text-amber-200'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-zinc-700 hover:border-[var(--border-strong)] dark:text-zinc-300'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={boxsetEnabled}
                    onChange={(e) => onToggleBoxsetEnabled?.(e.target.checked)}
                    className="h-4 w-4 accent-[#f59e0b]"
                  />
                  <span>Coffret</span>
                </label>
              )}
            </div>

            <DvdVisualLocationPicker
              rooms={rooms}
              locations={locations}
              locationId={value.location_id}
              shelfLevel={value.shelf_level}
              onChange={(next) => patch(next)}
            />
          </div>
        ) : (
          <div className="space-y-2.5">
            <div>
              <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                Plateforme / Source
              </label>
              <input
                type="text"
                value={value.source_note ?? ''}
                onChange={(e) => patch({ source_note: e.target.value || null })}
                placeholder="Ex. Netflix, Disney+, Prime Video…"
                className="w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-[16px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-cyan-500 focus:outline-none"
              />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {STREAMING_QUICK_SOURCES.map((src) => {
                const active =
                  (value.source_note ?? '').trim().toLowerCase() ===
                  src.toLowerCase();
                return (
                  <button
                    key={src}
                    type="button"
                    aria-pressed={active}
                    onClick={() => patch({ source_note: src })}
                    className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                      active
                        ? 'border-cyan-500/60 bg-cyan-500/20 text-cyan-800 dark:text-cyan-200'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-zinc-700 dark:text-zinc-300 hover:border-cyan-400/50'
                    }`}
                  >
                    {src}
                  </button>
                );
              })}
            </div>
          </div>
        )}
        {/* Propriétaire(s) principal(aux) — multi-choix (Physique & Streaming) */}
        {members.length > 0 && (
          <div className="space-y-1.5 border-t border-[var(--border-subtle)] pt-3">
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              Propriétaire{mainOwnerIds.length > 1 ? 's' : ''}
            </label>
            <div
              role="group"
              aria-label="Propriétaire"
              className="flex flex-wrap gap-1.5"
            >
              {members.map((member) => {
                const active = mainOwnerIds.includes(member.id);
                return (
                  <button
                    key={member.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() =>
                      patch({
                        owner_member_ids: toggleOwnerMemberId(
                          mainOwnerIds,
                          member.id,
                        ),
                      })
                    }
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                      active
                        ? 'border-[#f59e0b] bg-[#f59e0b]/20 text-amber-800 dark:text-amber-200'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-zinc-700 hover:border-[var(--border-strong)] dark:text-zinc-300'
                    }`}
                  >
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: member.color }}
                    />
                    {member.name}
                  </button>
                );
              })}
              <button
                type="button"
                aria-pressed={mainOwnerIds.length === 0}
                onClick={() => patch({ owner_member_ids: [] })}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                  mainOwnerIds.length === 0
                    ? 'border-[#f59e0b] bg-[#f59e0b]/20 text-amber-800 dark:text-amber-200'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-zinc-700 hover:border-[var(--border-strong)] dark:text-zinc-300'
                }`}
              >
                <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-zinc-400 dark:bg-zinc-500" />
                Famille / Commun
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Carte Coffret (films uniquement, en édition quand la case est cochée) */}
      {showBoxsetControls && boxsetEnabled && (
        <section className="space-y-3.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
              Coffret
            </h3>
            <span className="rounded-full border border-[#f59e0b]/40 bg-[#f59e0b]/15 px-2.5 py-0.5 text-[10px] font-bold text-amber-800 dark:text-amber-200">
              {isNewBoxsetDraft
                ? `Nouveau · ${boxsetMovies.length} film${boxsetMovies.length > 1 ? 's' : ''}`
                : `${boxsetMovies.length} film${boxsetMovies.length > 1 ? 's' : ''}`}
            </span>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              Nom du coffret (optionnel)
            </label>
            <input
              type="text"
              value={boxsetName}
              onChange={(e) => onChangeBoxsetName?.(e.target.value)}
              placeholder="Ex. Trilogie Le Seigneur des Anneaux"
              className="w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-[16px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[#f59e0b] focus:outline-none"
            />
          </div>

          {/* Films déjà dans le coffret */}
          <div className="space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              Films dans le coffret ({boxsetMovies.length})
            </p>
            {boxsetMovies.length <= 1 ? (
              <p className="rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2.5 text-xs text-[var(--text-muted)]">
                Ajoute au moins un autre film ci-dessous pour former un coffret.
              </p>
            ) : null}
            <div className="space-y-1.5">
              {boxsetMovies.map((movie) => {
                const isSelf = movie.id === currentItemId;
                const isPendingAdd = Boolean(
                  pendingAddedBoxsetMovieIds?.has(movie.id),
                );
                return (
                  <div
                    key={movie.id}
                    className={`flex items-center gap-2.5 rounded-xl border px-2.5 py-2 ${
                      isPendingAdd
                        ? 'border-emerald-300 bg-emerald-50 dark:border-emerald-500/40 dark:bg-emerald-500/15'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]'
                    }`}
                  >
                    <div className="h-12 w-8 shrink-0 overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-zinc-100 dark:bg-zinc-900">
                      <DvdPoster
                        posterUrl={movie.poster_url}
                        title={movie.title_fr}
                        mediaType="movie"
                        year={movie.year}
                        compact
                        className="h-full w-full"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-bold text-[var(--text-primary)]">
                        {movie.title_fr}
                      </p>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] text-[var(--text-secondary)]">
                        <span>{movie.year ?? '—'}</span>
                        {isSelf && (
                          <span className="rounded-md bg-[#f59e0b]/20 px-1.5 py-0.5 font-semibold text-amber-800 dark:text-amber-200">
                            Cette fiche
                          </span>
                        )}
                      </div>
                    </div>
                    {!isSelf && onRequestDetachBoxsetMovie && (
                      <button
                        type="button"
                        onClick={() => onRequestDetachBoxsetMovie(movie)}
                        aria-label={`Détacher ${movie.title_fr} du coffret`}
                        title="Détacher du coffret"
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-secondary)] transition hover:border-red-500/40 hover:bg-red-500/10 hover:text-red-600 dark:hover:text-red-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Ajouter un film déjà dans la collection */}
          {onRequestAddExistingMovieToBoxset && (
            <div className="space-y-2 border-t border-[var(--border-subtle)] pt-3">
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                Ajouter un film déjà dans la collection
              </label>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
                <input
                  type="search"
                  value={boxsetSearchQuery}
                  onChange={(e) => setBoxsetSearchQuery(e.target.value)}
                  placeholder="Rechercher un film existant…"
                  className="w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-2 pl-9 pr-9 text-[16px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[#f59e0b] focus:outline-none"
                />
                {boxsetSearchQuery && (
                  <button
                    type="button"
                    aria-label="Effacer la recherche"
                    onClick={() => setBoxsetSearchQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>

              {boxsetSearchResults.length === 0 ? (
                <p className="text-xs italic text-[var(--text-muted)]">
                  Aucun autre film trouvé.
                </p>
              ) : (
                <div className="max-h-60 space-y-1.5 overflow-y-auto pr-0.5">
                  {boxsetSearchResults.map((cand) => {
                    const candOwners = cand.owner_member_ids
                      .map((id) => memberMap.get(id))
                      .filter((m): m is DvdMember => Boolean(m));
                    const isStreamingCand =
                      cand.ownership_type === 'streaming_only';
                    const otherBoxset = cand.boxset_id
                      ? (boxsetMap?.get(cand.boxset_id) ?? null)
                      : null;

                    return (
                      <button
                        key={cand.id}
                        type="button"
                        onClick={() => {
                          onRequestAddExistingMovieToBoxset(cand);
                          setBoxsetSearchQuery('');
                        }}
                        className="flex w-full items-center gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2 text-left transition hover:border-[#f59e0b]/60 hover:bg-[#f59e0b]/5"
                      >
                        <div className="h-12 w-8 shrink-0 overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-zinc-100 dark:bg-zinc-900">
                          <DvdPoster
                            posterUrl={cand.poster_url}
                            title={cand.title_fr}
                            mediaType="movie"
                            year={cand.year}
                            compact
                            className="h-full w-full"
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="truncate text-xs font-bold text-[var(--text-primary)]">
                              {cand.title_fr}
                            </span>
                            {cand.year && (
                              <span className="text-[10px] text-[var(--text-secondary)]">
                                ({cand.year})
                              </span>
                            )}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px]">
                            {isStreamingCand ? (
                              <span className="inline-flex items-center gap-1 rounded-md border border-cyan-500/40 bg-cyan-500/15 px-1.5 py-0.5 font-semibold text-cyan-800 dark:text-cyan-300">
                                <Tv className="h-2.5 w-2.5 shrink-0" />
                                Streaming
                              </span>
                            ) : (
                              <span className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-card)] px-1.5 py-0.5 font-semibold text-zinc-700 dark:text-zinc-300">
                                {cand.format}
                              </span>
                            )}

                            <span className="inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2 py-0.5 font-medium text-zinc-800 dark:text-zinc-200">
                              {candOwners.length > 0 ? (
                                <>
                                  {candOwners.map((owner) => (
                                    <span
                                      key={owner.id}
                                      className="h-2 w-2 shrink-0 rounded-full"
                                      style={{ backgroundColor: owner.color }}
                                    />
                                  ))}
                                  <span>
                                    {candOwners.map((o) => o.name).join(', ')}
                                  </span>
                                </>
                              ) : (
                                <>
                                  <span className="h-2 w-2 shrink-0 rounded-full bg-zinc-400 dark:bg-zinc-500" />
                                  <span>Famille / Commun</span>
                                </>
                              )}
                            </span>

                            {cand.boxset_id && (
                              <span
                                title={otherBoxset?.name ?? 'Autre coffret'}
                                className="rounded-md border border-amber-400/50 bg-amber-500/15 px-1.5 py-0.5 font-semibold text-amber-800 dark:text-amber-300"
                              >
                                Dans un autre coffret
                              </span>
                            )}
                          </div>
                        </div>
                        <Plus className="h-4 w-4 shrink-0 text-amber-700 dark:text-[#f59e0b]" />
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* Carte Saisons (uniquement si Série) */}
      {isSeries && isSeriesMergeMode && existingSeriesTarget ? (
        <section className="space-y-3 overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                Saisons ({mergeSeasonRows.length})
              </h3>
              <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                Les saisons manquantes sont décochées par défaut.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                const nextNum =
                  mergeSeasonRows.reduce(
                    (acc, r) => Math.max(acc, r.season_number),
                    0,
                  ) + 1;
                patch({
                  seasons: [...value.seasons, emptySeason(nextNum)],
                });
              }}
              className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-[#f59e0b]/40 bg-[#f59e0b]/15 px-2.5 py-1 text-[11px] font-semibold text-amber-800 dark:text-amber-200"
            >
              <Plus className="h-3 w-3" />
              Ajouter
            </button>
          </div>

          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-[11px] text-[var(--text-secondary)]">
            Appliqué aux saisons cochées :{' '}
            <strong className="text-[var(--text-primary)]">
              {value.ownership_type === 'physical' ? 'Physique' : 'Streaming'}
            </strong>
            {value.ownership_type === 'physical' && (
              <>
                {' · '}
                <strong className="text-[var(--text-primary)]">
                  {formatLocationLabel(
                    value.location_id,
                    value.shelf_level,
                    locationMap,
                    roomMap,
                  )}
                </strong>
              </>
            )}
            {' · '}
            <strong className="text-[var(--text-primary)]">
              {mainOwnerLabel}
            </strong>
          </div>

          <div className="space-y-2">
            {mergeSeasonRows.map((row) => {
              const checked =
                row.canSelect && selectedMergeSet.has(row.season_number);
              const isLocked = !row.canSelect;
              const isUpgradeable = row.status === 'existing_upgradeable';
              const isMissing = row.status === 'missing';
              const existingOwners = row.existingSeason
                ? (row.existingSeason.owner_member_ids.length > 0
                    ? row.existingSeason.owner_member_ids
                    : existingSeriesTarget.owner_member_ids
                  )
                    .map((id) => memberMap.get(id))
                    .filter((m): m is DvdMember => Boolean(m))
                : [];

              return (
                <label
                  key={row.season_number}
                  className={`flex items-start gap-2.5 rounded-xl border p-2.5 transition ${
                    isLocked
                      ? 'cursor-not-allowed border-[var(--border-subtle)] bg-[var(--bg-surface)]/50 opacity-60'
                      : checked
                        ? isUpgradeable
                          ? 'cursor-pointer border-cyan-500/60 bg-cyan-500/10'
                          : 'cursor-pointer border-[#f59e0b]/60 bg-[#f59e0b]/12'
                        : 'cursor-pointer border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[#f59e0b]/45'
                  }`}
                >
                  <input
                    type="checkbox"
                    disabled={isLocked}
                    checked={checked}
                    aria-label={`Sélectionner la saison ${row.season_number}`}
                    onChange={() => onToggleMergeSeason?.(row.season_number)}
                    className="mt-0.5 h-4 w-4 shrink-0 accent-[#f59e0b] disabled:cursor-not-allowed"
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-bold text-[var(--text-primary)]">
                        Saison {row.season_number}
                      </span>
                      {row.year && (
                        <span className="text-[11px] text-[var(--text-muted)]">
                          ({row.year})
                        </span>
                      )}
                      <span className="text-[10px] text-[var(--text-secondary)]">
                        {row.episode_count} ép.
                      </span>

                      {row.existingSeason &&
                        (row.effectiveExistingOwnership === 'streaming_only' ? (
                          <span className="inline-flex items-center gap-1 rounded-md border border-cyan-500/40 bg-cyan-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-cyan-800 dark:text-cyan-300">
                            <Tv className="h-2.5 w-2.5 shrink-0" />
                            Déjà présente · Streaming
                          </span>
                        ) : (
                          <span className="rounded-md border border-[var(--border-subtle)] bg-zinc-200 px-1.5 py-0.5 text-[10px] font-semibold text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                            Déjà présente · Physique
                          </span>
                        ))}

                      {isMissing && (
                        <span
                          className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                            checked
                              ? 'bg-[#f59e0b]/25 text-amber-800 dark:text-amber-200'
                              : 'border border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-secondary)]'
                          }`}
                        >
                          {checked ? 'Sera ajoutée' : 'Manquante'}
                        </span>
                      )}

                      {isUpgradeable && (
                        <span
                          className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                            checked
                              ? 'bg-emerald-500/20 text-emerald-800 dark:text-emerald-200'
                              : 'border border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-200'
                          }`}
                        >
                          {checked
                            ? 'Basculera en physique'
                            : 'Basculer en physique ?'}
                        </span>
                      )}
                    </div>

                    {row.existingSeason && (
                      <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-[var(--text-muted)]">
                        {existingOwners.length > 0 ? (
                          <span className="inline-flex items-center gap-1">
                            {existingOwners.map((o) => (
                              <span
                                key={o.id}
                                className="h-1.5 w-1.5 rounded-full"
                                style={{ backgroundColor: o.color }}
                              />
                            ))}
                            <span>
                              Actuel :{' '}
                              {existingOwners.map((o) => o.name).join(', ')}
                            </span>
                          </span>
                        ) : (
                          <span>Actuel : Famille / Commun</span>
                        )}
                      </div>
                    )}
                  </div>
                </label>
              );
            })}
          </div>
        </section>
      ) : isSeries && (
        <section className="space-y-3 overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
              Saisons ({seasons.length})
            </h3>
            <button
              type="button"
              onClick={() =>
                patch({
                  seasons: [
                    ...seasons,
                    emptySeason(
                      seasons.reduce(
                        (acc, s) => Math.max(acc, s.season_number),
                        0,
                      ) + 1,
                    ),
                  ],
                })
              }
              className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-[#f59e0b]/40 bg-[#f59e0b]/15 px-2.5 py-1 text-[11px] font-semibold text-amber-800 dark:text-amber-200"
            >
              <Plus className="h-3 w-3" />
              Ajouter
            </button>
          </div>

          <div className="space-y-2.5">
            {seasons.map((s, idx) => {
              const seasonOwnerIds = s.owner_member_ids ?? [];
              const explicitOwners = seasonOwnerIds
                .map((id) => memberMap.get(id))
                .filter((m): m is DvdMember => Boolean(m));
              const isDifferentOwner =
                seasonOwnerIds.length > 0 &&
                !areOwnerListsEqual(seasonOwnerIds, mainOwnerIds);
              return (
                <div
                  key={s.id ?? `new-${idx}`}
                  className="min-w-0 space-y-2.5 overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/50 p-2.5"
                >
                  <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.2fr)_36px] items-end gap-2">
                    <div className="min-w-0">
                      <label className="mb-1 block truncate text-center text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                        Saison
                      </label>
                      <input
                        type="number"
                        inputMode="numeric"
                        min={1}
                        aria-label="Numéro saison"
                        value={s.season_number}
                        onChange={(e) =>
                          patch({
                            seasons: seasons.map((row, i) =>
                              i === idx
                                ? {
                                    ...row,
                                    season_number: Math.max(
                                      1,
                                      Number.parseInt(e.target.value, 10) || 1,
                                    ),
                                  }
                                : row,
                            ),
                          })
                        }
                        placeholder="S#"
                        className="w-full min-w-0 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1.5 text-center text-[16px] text-[var(--text-primary)] focus:border-[#f59e0b] focus:outline-none"
                      />
                    </div>
                    <div className="min-w-0">
                      <label className="mb-1 block truncate text-center text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                        Épisodes
                      </label>
                      <input
                        type="number"
                        inputMode="numeric"
                        min={1}
                        aria-label="Nombre d'épisodes"
                        value={s.episode_count}
                        onChange={(e) =>
                          patch({
                            seasons: seasons.map((row, i) =>
                              i === idx
                                ? {
                                    ...row,
                                    episode_count: Math.max(
                                      1,
                                      Number.parseInt(e.target.value, 10) || 1,
                                    ),
                                  }
                                : row,
                            ),
                          })
                        }
                        placeholder="Ép."
                        className="w-full min-w-0 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1.5 text-center text-[16px] text-[var(--text-primary)] focus:border-[#f59e0b] focus:outline-none"
                      />
                    </div>
                    <div className="min-w-0">
                      <label className="mb-1 block truncate text-center text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                        Année
                      </label>
                      <input
                        type="number"
                        inputMode="numeric"
                        aria-label="Année saison"
                        value={s.year ?? ''}
                        onChange={(e) =>
                          patch({
                            seasons: seasons.map((row, i) =>
                              i === idx
                                ? {
                                    ...row,
                                    year: e.target.value
                                      ? Number.parseInt(e.target.value, 10) ||
                                        null
                                      : null,
                                  }
                                : row,
                            ),
                          })
                        }
                        placeholder="Année"
                        className="w-full min-w-0 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1.5 text-center text-[16px] text-[var(--text-primary)] focus:border-[#f59e0b] focus:outline-none"
                      />
                    </div>
                    <button
                      type="button"
                      aria-label="Retirer cette saison"
                      onClick={() =>
                        patch({
                          seasons: seasons.filter((_, i) => i !== idx),
                        })
                      }
                      className="flex h-[38px] w-9 shrink-0 items-center justify-center rounded-xl border border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  {members.length > 0 && (
                    <div className="w-full min-w-0 space-y-1.5 border-t border-[var(--border-subtle)]/70 pt-2">
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                          Propriétaire S{s.season_number}
                        </span>
                        {isDifferentOwner && explicitOwners.length > 0 && (
                          <span className="inline-flex max-w-full items-center gap-1 rounded-full border border-[#f59e0b]/40 bg-[#f59e0b]/12 px-2 py-0.5 text-[10px] font-semibold text-amber-800 dark:text-amber-200">
                            <span className="inline-flex shrink-0 items-center gap-0.5">
                              {explicitOwners.map((o) => (
                                <span
                                  key={o.id}
                                  className="h-2 w-2 rounded-full"
                                  style={{ backgroundColor: o.color }}
                                />
                              ))}
                            </span>
                            <span className="truncate">
                              {explicitOwners.map((o) => o.name).join(', ')}
                            </span>
                          </span>
                        )}
                      </div>
                      <div
                        role="group"
                        aria-label={`Propriétaires de la saison ${s.season_number}`}
                        className="flex w-full min-w-0 flex-wrap items-center gap-1.5"
                      >
                        <button
                          type="button"
                          aria-pressed={seasonOwnerIds.length === 0}
                          onClick={() =>
                            patch({
                              seasons: seasons.map((row, i) =>
                                i === idx
                                  ? { ...row, owner_member_ids: [] }
                                  : row,
                              ),
                            })
                          }
                          className={`max-w-full truncate rounded-full border px-2 py-1 text-[10px] font-semibold transition ${
                            seasonOwnerIds.length === 0
                              ? 'border-[#f59e0b] bg-[#f59e0b]/20 text-amber-800 dark:text-amber-200'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                          }`}
                        >
                          Par défaut ({mainOwnerLabel})
                        </button>
                        {members.map((m) => {
                          const active = seasonOwnerIds.includes(m.id);
                          return (
                            <button
                              key={m.id}
                              type="button"
                              aria-pressed={active}
                              onClick={() => {
                                const toggled = toggleOwnerMemberId(
                                  seasonOwnerIds,
                                  m.id,
                                );
                                const nextOwners =
                                  toggled.length === 0 ||
                                  areOwnerListsEqual(toggled, mainOwnerIds)
                                    ? []
                                    : toggled;
                                patch({
                                  seasons: seasons.map((row, i) =>
                                    i === idx
                                      ? { ...row, owner_member_ids: nextOwners }
                                      : row,
                                  ),
                                });
                              }}
                              className={`inline-flex max-w-full items-center gap-1 rounded-full border px-2 py-1 text-[10px] font-semibold transition ${
                                active
                                  ? 'border-[#f59e0b] bg-[#f59e0b]/20 text-amber-800 dark:text-amber-200'
                                  : 'border-[var(--border-subtle)] bg-[var(--bg-card)] text-zinc-700 hover:border-[var(--border-strong)] dark:text-zinc-300'
                              }`}
                            >
                              <span
                                className="h-2 w-2 shrink-0 rounded-full"
                                style={{ backgroundColor: m.color }}
                              />
                              <span className="truncate">{m.name}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Carte 3 — Détails & Casting (accordéon repliable) */}
      <section className="overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)]">
        <button
          type="button"
          aria-expanded={detailsOpen}
          onClick={() => setDetailsOpen((prev) => !prev)}
          className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition hover:bg-[var(--bg-surface)]/50"
        >
          <div className="min-w-0">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
              Détails &amp; Casting
            </h3>
            {!detailsOpen && (
              <p className="mt-0.5 truncate text-xs text-[var(--text-muted)]">
                {detailsSummary}
              </p>
            )}
          </div>
          <ChevronDown
            className={`h-4 w-4 shrink-0 text-[var(--text-secondary)] transition-transform ${
              detailsOpen ? 'rotate-180' : ''
            }`}
          />
        </button>

        {detailsOpen && (
          <div className="space-y-4 border-t border-[var(--border-subtle)] p-4">
            <div>
              <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                Synopsis
              </label>
              <textarea
                rows={4}
                value={value.synopsis ?? ''}
                onChange={(e) => patch({ synopsis: e.target.value || null })}
                placeholder="Résumé court…"
                className="w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-[16px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[#f59e0b] focus:outline-none"
              />
            </div>

            <DvdTagInput
              label="Genres"
              values={value.genres}
              onChange={(next) => patch({ genres: next })}
              suggestions={suggestions.genres}
              placeholder="Ex. Drame, Thriller…"
            />

            <DvdTagInput
              label="Acteurs"
              values={value.cast_members}
              onChange={(next) => patch({ cast_members: next })}
              suggestions={suggestions.actors}
              placeholder="Ex. Tom Hanks…"
              reorderable
              helperText="Ordre d'affiche (← →)"
            />
          </div>
        )}
      </section>

      {/* Carte 4 — Note personnelle */}
      <section className="space-y-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4">
        <label className="block text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
          Note personnelle
        </label>
        <input
          type="text"
          value={value.note ?? ''}
          onChange={(e) => patch({ note: e.target.value || null })}
          placeholder="Édition spéciale, coffret abîmé, recommandé par…"
          className="w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-[16px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[#f59e0b] focus:outline-none"
        />
      </section>

      <DvdPosterPickerModal
        isOpen={posterPickerOpen}
        title={value.title_fr || 'Affiche'}
        currentPosterUrl={value.poster_url}
        tmdbId={value.tmdb_id}
        mediaType={value.media_type === 'series' ? 'tv' : 'movie'}
        onConfirm={(newPosterUrl) => patch({ poster_url: newPosterUrl })}
        onClose={() => setPosterPickerOpen(false)}
      />
    </div>
  );
}
