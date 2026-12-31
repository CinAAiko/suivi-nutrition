'use client';

import { useMemo, useState } from 'react';
import { AlertCircle, ChevronDown, Film, Star, Tv, ZoomIn } from 'lucide-react';
import {
  mapGeminiFormatToWishlistFormat,
  mergeTmdbIntoWishlistDraft,
  type WishlistDraftData,
} from '@/lib/dvd/batchImport';
import type { CatalogSuggestions } from '@/lib/dvd/domain';
import {
  DVD_WISHLIST_FORMATS,
  type DvdMediaType,
  type DvdMember,
  type DvdWishlistFormat,
  type DvdWishlistItem,
  type DvdWishlistPriority,
} from '@/lib/dvd/types';
import type { TmdbMappedItem } from '@/lib/tmdb/mapper';
import { DvdPoster } from './DvdPoster';
import { DvdPosterPickerModal } from './DvdPosterPickerModal';
import { DvdTagInput } from './DvdTagInput';
import { DvdTmdbSearchBar } from './DvdTmdbSearchBar';

export const PASTEL_AMBER_CLASS =
  'border border-amber-200/80 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300 dark:hover:bg-amber-500/25';

export interface WishlistFormState {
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
  tmdb_id: number | null;
  format_wanted: DvdWishlistFormat;
  priority: DvdWishlistPriority;
  added_by_member_id: string | null;
  synopsis: string;
  note: string;
}

export function emptyWishlistForm(
  defaultMemberId: string | null = null,
): WishlistFormState {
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
    tmdb_id: null,
    format_wanted: 'Peu importe',
    priority: 'normal',
    added_by_member_id: defaultMemberId,
    synopsis: '',
    note: '',
  };
}

export function itemToWishlistForm(item: DvdWishlistItem): WishlistFormState {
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
    tmdb_id: null,
    format_wanted: item.format_wanted ?? 'Peu importe',
    priority: item.priority,
    added_by_member_id: item.added_by_member_id,
    synopsis: item.synopsis ?? '',
    note: item.note ?? '',
  };
}

export function wishlistFormToDraftData(
  form: WishlistFormState,
): WishlistDraftData {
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

  return {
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
    synopsis: form.synopsis.trim() || null,
    tmdb_id: form.tmdb_id,
    format_wanted: form.format_wanted,
    priority: form.priority,
    note: form.note.trim() || null,
  };
}

export function wishlistDraftDataToForm(
  data: WishlistDraftData,
  addedByMemberId: string | null = null,
): WishlistFormState {
  return {
    title_fr: data.title_fr,
    title_original: data.title_original ?? '',
    media_type: data.media_type,
    year: data.year ? String(data.year) : '',
    director: data.director ?? '',
    cast_members: [...data.cast_members],
    genres: [...data.genres],
    duration_min: data.duration_min ? String(data.duration_min) : '',
    languages: [...data.languages],
    poster_url: data.poster_url ?? '',
    tmdb_id: data.tmdb_id,
    format_wanted: mapGeminiFormatToWishlistFormat(data.format_wanted),
    priority: data.priority,
    added_by_member_id: addedByMemberId,
    synopsis: data.synopsis ?? '',
    note: data.note ?? '',
  };
}

export function applyTmdbMappedToForm(
  prev: WishlistFormState,
  mapped: TmdbMappedItem,
): WishlistFormState {
  const merged = mergeTmdbIntoWishlistDraft(
    wishlistFormToDraftData(prev),
    mapped,
  );
  return wishlistDraftDataToForm(merged, prev.added_by_member_id);
}

export function hasWishlistMetadataChanged(
  before: WishlistFormState | null,
  after: WishlistFormState,
): boolean {
  if (!before) return true;
  const norm = (s: string) => s.trim();
  const normArr = (arr: string[]) =>
    JSON.stringify(arr.map((v) => v.trim().toLowerCase()));
  return (
    norm(before.title_fr) !== norm(after.title_fr) ||
    norm(before.title_original) !== norm(after.title_original) ||
    before.media_type !== after.media_type ||
    norm(before.year) !== norm(after.year) ||
    norm(before.director) !== norm(after.director) ||
    normArr(before.cast_members) !== normArr(after.cast_members) ||
    normArr(before.genres) !== normArr(after.genres) ||
    norm(before.duration_min) !== norm(after.duration_min) ||
    normArr(before.languages) !== normArr(after.languages) ||
    norm(before.synopsis) !== norm(after.synopsis) ||
    norm(before.poster_url) !== norm(after.poster_url) ||
    before.tmdb_id !== after.tmdb_id
  );
}

interface WishlistFormFieldsProps {
  form: WishlistFormState;
  onChange: (next: WishlistFormState) => void;
  members?: DvdMember[];
  showRequesterField?: boolean;
  suggestions: CatalogSuggestions;
  mergedLanguages: string[];
  isEdit: boolean;
  detailsOpen: boolean;
  onToggleDetails: () => void;
  onTmdbApplied: (mapped: TmdbMappedItem) => void;
  duplicateLabel: string | null;
}

export function WishlistFormFields({
  form,
  onChange,
  members = [],
  showRequesterField = true,
  suggestions,
  mergedLanguages,
  isEdit,
  detailsOpen,
  onToggleDetails,
  onTmdbApplied,
  duplicateLabel,
}: WishlistFormFieldsProps) {
  const isSeries = form.media_type === 'series';
  const [posterPickerOpen, setPosterPickerOpen] = useState(false);
  const canOpenPosterPicker = Boolean(form.poster_url.trim() || form.tmdb_id);

  const detailsSummary = useMemo(() => {
    const parts: string[] = [];
    if (form.genres.length > 0) {
      parts.push(
        form.genres.length <= 2
          ? form.genres.join(', ')
          : `${form.genres.length} genres`,
      );
    }
    if (form.cast_members.length > 0) {
      parts.push(
        `${form.cast_members.length} acteur${
          form.cast_members.length > 1 ? 's' : ''
        }`,
      );
    }
    if (form.synopsis.trim().length > 0) {
      parts.push('Synopsis ✓');
    }
    return parts.length > 0 ? parts.join(' · ') : 'Aucun détail renseigné';
  }, [form.genres, form.cast_members, form.synopsis]);

  return (
    <div className="space-y-4">
      {duplicateLabel && (
        <div className="flex items-start gap-2 rounded-2xl border border-[#f59e0b]/45 bg-[#f59e0b]/12 px-3 py-2.5 text-xs text-amber-800 dark:text-amber-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-[#f59e0b]" />
          <span>
            <strong>Déjà dans la collection</strong> : {duplicateLabel}.
          </span>
        </div>
      )}

      {/* En-tête : sélecteur principal Film | Série */}
      {!isEdit ? (
        <div
          role="group"
          aria-label="Type d'œuvre"
          className="grid grid-cols-2 gap-1.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1"
        >
          <button
            type="button"
            aria-pressed={!isSeries}
            onClick={() => onChange({ ...form, media_type: 'movie' })}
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
            onClick={() => onChange({ ...form, media_type: 'series' })}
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
              onClick={() => onChange({ ...form, media_type: 'movie' })}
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
              onClick={() => onChange({ ...form, media_type: 'series' })}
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

      {/* Barre de recherche rapide TMDB (partagée avec la DVDthèque) */}
      <DvdTmdbSearchBar
        mediaType={form.media_type}
        tmdbId={form.tmdb_id}
        onSelectMapped={onTmdbApplied}
      />

      {/* Carte 1 — Identité */}
      <section className="space-y-3.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4">
        <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
          Identité
        </h3>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-[164px_1fr] md:items-start">
          <div className="space-y-2">
            {canOpenPosterPicker ? (
              <button
                type="button"
                onClick={() => setPosterPickerOpen(true)}
                aria-label={`Agrandir ou changer l'affiche de ${form.title_fr || 'ce titre'}`}
                title="Agrandir / changer l'affiche"
                className="group relative mx-auto block w-36 cursor-zoom-in overflow-hidden rounded-xl border border-[var(--border-subtle)] text-left transition hover:border-[#f59e0b]/70 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#f59e0b] md:w-full"
              >
                <DvdPoster
                  posterUrl={form.poster_url || null}
                  title={form.title_fr || 'Aperçu'}
                  mediaType={form.media_type}
                />
                <span className="pointer-events-none absolute bottom-1.5 right-1.5 flex h-7 w-7 items-center justify-center rounded-lg border border-white/20 bg-black/70 text-white shadow-sm backdrop-blur-sm transition group-hover:bg-[#f59e0b] group-hover:text-black">
                  <ZoomIn className="h-3.5 w-3.5" />
                </span>
              </button>
            ) : (
              <div className="mx-auto w-36 overflow-hidden rounded-xl border border-[var(--border-subtle)] md:w-full">
                <DvdPoster
                  posterUrl={form.poster_url || null}
                  title={form.title_fr || 'Aperçu'}
                  mediaType={form.media_type}
                />
              </div>
            )}
            <div>
              <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                URL de l&apos;affiche
              </label>
              <input
                type="url"
                inputMode="url"
                value={form.poster_url}
                onChange={(e) =>
                  onChange({ ...form, poster_url: e.target.value })
                }
                placeholder="https://…/affiche.jpg"
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2 text-[16px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[#f59e0b] focus:outline-none"
              />
            </div>
          </div>

          <div className="min-w-0 space-y-3">
            <div>
              <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                Titre français *
              </label>
              <input
                type="text"
                required
                value={form.title_fr}
                onChange={(e) =>
                  onChange({ ...form, title_fr: e.target.value })
                }
                placeholder={
                  isSeries ? 'Ex. Andor' : 'Ex. Dune : Deuxième Partie'
                }
                className="w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-[16px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[#f59e0b] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                Titre original
              </label>
              <input
                type="text"
                value={form.title_original}
                onChange={(e) =>
                  onChange({ ...form, title_original: e.target.value })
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
                  value={form.year}
                  onChange={(e) => onChange({ ...form, year: e.target.value })}
                  placeholder="2024"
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
                  value={form.duration_min}
                  onChange={(e) =>
                    onChange({ ...form, duration_min: e.target.value })
                  }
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
                value={form.director}
                onChange={(e) =>
                  onChange({ ...form, director: e.target.value })
                }
                placeholder="Nom…"
                className="w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-[16px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[#f59e0b] focus:outline-none"
              />
            </div>

            <DvdTagInput
              label="Langues"
              values={form.languages}
              onChange={(next) => onChange({ ...form, languages: next })}
              suggestions={mergedLanguages}
              placeholder="Ex. Français, Anglais…"
            />
          </div>
        </div>
      </section>

      {/* Carte 2 — Souhait */}
      <section className="space-y-3.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4">
        <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
          Souhait
        </h3>

        <div className="space-y-1.5">
          <label className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            Priorité
          </label>
          <div className="grid grid-cols-2 gap-1.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1">
            <button
              type="button"
              aria-pressed={form.priority === 'normal'}
              onClick={() => onChange({ ...form, priority: 'normal' })}
              className={`rounded-xl py-2 text-xs font-semibold transition ${
                form.priority === 'normal'
                  ? 'bg-zinc-200 dark:bg-zinc-800 text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              Normale
            </button>
            <button
              type="button"
              aria-pressed={form.priority === 'high'}
              onClick={() => onChange({ ...form, priority: 'high' })}
              className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-bold transition ${
                form.priority === 'high'
                  ? 'bg-[#f59e0b] text-black'
                  : 'text-[var(--text-secondary)] hover:text-amber-700 dark:hover:text-amber-300'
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

        <div className="space-y-1.5">
          <label className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            Format souhaité
          </label>
          <div className="flex flex-wrap gap-1.5">
            {DVD_WISHLIST_FORMATS.map((fmt) => {
              const active = form.format_wanted === fmt;
              return (
                <button
                  key={fmt}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onChange({ ...form, format_wanted: fmt })}
                  className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
                    active
                      ? 'border-[#f59e0b] bg-[#f59e0b]/20 text-amber-800 dark:text-amber-200'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-zinc-700 dark:text-zinc-300 hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {fmt}
                </button>
              );
            })}
          </div>
        </div>

        {showRequesterField && members.length > 0 && (
          <div className="space-y-1.5 border-t border-[var(--border-subtle)] pt-3">
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              Demandé par
            </label>
            <div
              role="group"
              aria-label="Demandé par"
              className="flex flex-wrap gap-1.5"
            >
              {members.map((member) => {
                const active = form.added_by_member_id === member.id;
                return (
                  <button
                    key={member.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() =>
                      onChange({ ...form, added_by_member_id: member.id })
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
            </div>
          </div>
        )}
      </section>

      {/* Carte 3 — Détails & Casting (accordéon repliable) */}
      <section className="overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)]">
        <button
          type="button"
          aria-expanded={detailsOpen}
          onClick={onToggleDetails}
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
                rows={3}
                value={form.synopsis}
                onChange={(e) =>
                  onChange({ ...form, synopsis: e.target.value })
                }
                placeholder="Résumé court (optionnel)…"
                className="w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-[16px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[#f59e0b] focus:outline-none"
              />
            </div>

            <DvdTagInput
              label="Genres"
              values={form.genres}
              onChange={(next) => onChange({ ...form, genres: next })}
              suggestions={suggestions.genres}
              placeholder="Ex. Science-fiction, Drame…"
            />

            <DvdTagInput
              label="Acteurs"
              values={form.cast_members}
              onChange={(next) => onChange({ ...form, cast_members: next })}
              suggestions={suggestions.actors}
              placeholder="Ex. Timothée Chalamet…"
              reorderable
              helperText="Ordre d'affiche (← →)"
            />
          </div>
        )}
      </section>

      {/* Carte 4 — Note courte */}
      <section className="space-y-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4">
        <label className="block text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
          Note courte
        </label>
        <input
          type="text"
          value={form.note}
          onChange={(e) => onChange({ ...form, note: e.target.value })}
          placeholder="Édition collector, vu en occase…"
          className="w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-[16px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[#f59e0b] focus:outline-none"
        />
      </section>

      <DvdPosterPickerModal
        isOpen={posterPickerOpen}
        title={form.title_fr || 'Affiche'}
        currentPosterUrl={form.poster_url || null}
        tmdbId={form.tmdb_id}
        mediaType={form.media_type === 'series' ? 'tv' : 'movie'}
        onConfirm={(newPosterUrl) =>
          onChange({ ...form, poster_url: newPosterUrl })
        }
        onClose={() => setPosterPickerOpen(false)}
      />
    </div>
  );
}
