'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ChevronDown,
  Film,
  Plus,
  Trash2,
  Tv,
} from 'lucide-react';
import { mergeTmdbIntoItemInput } from '@/lib/dvd/batchImport';
import {
  areOwnerListsEqual,
  toggleOwnerMemberId,
  type CatalogSuggestions,
} from '@/lib/dvd/domain';
import {
  DVD_FORMATS,
  DVD_SUGGESTED_LANGUAGES,
  type DvdFormat,
  type DvdItemInput,
  type DvdLocation,
  type DvdMember,
  type DvdRoom,
  type DvdSeasonInput,
} from '@/lib/dvd/types';
import { DvdPoster } from './DvdPoster';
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
  mode?: 'create' | 'edit';
  defaultDetailsCollapsed?: boolean;
  datalistId?: string;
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
  mode = 'create',
  defaultDetailsCollapsed = false,
  datalistId = 'dvd-directors-list',
}: DvdItemFormFieldsProps) {
  const isSeries = value.media_type === 'series';
  const memberMap = useMemo(
    () => new Map(members.map((m) => [m.id, m])),
    [members],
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

      {/* Avertissement doublon non bloquant */}
      {duplicateTitle && (
        <div className="flex items-start gap-2 rounded-2xl border border-[#f59e0b]/45 bg-[#f59e0b]/12 px-3 py-2.5 text-xs text-amber-800 dark:text-amber-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-[#f59e0b]" />
          <span>
            <strong>Déjà dans la collection</strong> : {duplicateTitle}. Tu peux
            quand même enregistrer si c&apos;est une autre édition.
          </span>
        </div>
      )}

      {/* Carte 1 — Identité */}
      <section className="space-y-3.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4">
        <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
          Identité
        </h3>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-[164px_1fr] md:items-start">
          {/* Colonne gauche : aperçu affiche 2:3 + URL compacte */}
          <div className="space-y-2">
            <div className="mx-auto w-36 overflow-hidden rounded-xl border border-[var(--border-subtle)] md:w-full">
              <DvdPoster
                posterUrl={value.poster_url}
                title={value.title_fr || 'Aperçu'}
                mediaType={value.media_type}
                year={value.year}
              />
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                URL de l&apos;affiche
              </label>
              <input
                type="url"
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
            <div className="grid grid-cols-2 gap-2.5">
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

      {/* Carte Saisons (uniquement si Série) */}
      {isSeries && (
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
    </div>
  );
}
