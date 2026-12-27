'use client';

import { useMemo } from 'react';
import { AlertCircle, Film, Plus, Trash2, Tv } from 'lucide-react';
import type { CatalogSuggestions } from '@/lib/dvd/domain';
import {
  DVD_FORMATS,
  DVD_SUGGESTED_LANGUAGES,
  DVD_SUGGESTED_SOURCES,
  type DvdFormat,
  type DvdItemInput,
  type DvdLocation,
  type DvdPresenceStatus,
  type DvdRoom,
  type DvdSeasonInput,
} from '@/lib/dvd/types';
import { DvdLocationSelect } from './DvdLocationSelect';
import { DvdPoster } from './DvdPoster';
import { DvdTagInput } from './DvdTagInput';

interface DvdItemFormFieldsProps {
  value: DvdItemInput;
  onChange: (next: DvdItemInput) => void;
  rooms: DvdRoom[];
  locations: DvdLocation[];
  suggestions: CatalogSuggestions;
  duplicateTitle?: string | null;
  showPresenceControls?: boolean;
  datalistId?: string;
}

function emptySeason(nextNumber: number): DvdSeasonInput {
  return {
    season_number: nextNumber,
    episode_count: 10,
    year: null,
  };
}

export function DvdItemFormFields({
  value,
  onChange,
  rooms,
  locations,
  suggestions,
  duplicateTitle = null,
  showPresenceControls = true,
  datalistId = 'dvd-directors-list',
}: DvdItemFormFieldsProps) {
  const mergedLanguages = useMemo(() => {
    const set = new Set([...suggestions.languages, ...DVD_SUGGESTED_LANGUAGES]);
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'fr'));
  }, [suggestions.languages]);

  const mergedSources = useMemo(() => {
    const set = new Set([...suggestions.sourceNotes, ...DVD_SUGGESTED_SOURCES]);
    return Array.from(set);
  }, [suggestions.sourceNotes]);

  const patch = (partial: Partial<DvdItemInput>) =>
    onChange({ ...value, ...partial });

  const seasons =
    value.seasons.length > 0 ? value.seasons : [emptySeason(1)];

  return (
    <div className="space-y-4 md:grid md:grid-cols-2 md:items-start md:gap-5 md:space-y-0">
      {/* Colonne gauche */}
      <div className="space-y-4">
        {/* Avertissement doublon non bloquant */}
        {duplicateTitle && (
          <div className="flex items-start gap-2 rounded-2xl border border-[#f59e0b]/45 bg-[#f59e0b]/12 px-3 py-2.5 text-xs text-amber-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#f59e0b]" />
            <span>
              <strong>Déjà dans la collection</strong> : {duplicateTitle}. Tu
              peux quand même enregistrer si c&apos;est une autre édition.
            </span>
          </div>
        )}

        {/* Type Film/Série + Physique/Streaming */}
        <div className="grid grid-cols-2 gap-2">
          <div className="grid grid-cols-2 gap-1 rounded-2xl border border-[#27272a] bg-zinc-950 p-1">
            <button
              type="button"
              onClick={() => patch({ media_type: 'movie' })}
              className={`inline-flex items-center justify-center gap-1 rounded-xl py-1.5 text-[11px] font-semibold ${
                value.media_type === 'movie'
                  ? 'bg-[#f59e0b] text-black'
                  : 'text-zinc-400'
              }`}
            >
              <Film className="h-3 w-3" />
              Film
            </button>
            <button
              type="button"
              onClick={() =>
                patch({
                  media_type: 'series',
                  seasons:
                    value.seasons.length > 0 ? value.seasons : [emptySeason(1)],
                })
              }
              className={`inline-flex items-center justify-center gap-1 rounded-xl py-1.5 text-[11px] font-semibold ${
                value.media_type === 'series'
                  ? 'bg-[#f59e0b] text-black'
                  : 'text-zinc-400'
              }`}
            >
              <Tv className="h-3 w-3" />
              Série
            </button>
          </div>

          <div className="grid grid-cols-2 gap-1 rounded-2xl border border-[#27272a] bg-zinc-950 p-1">
            <button
              type="button"
              onClick={() =>
                patch({ ownership_type: 'physical', source_note: null })
              }
              className={`rounded-xl py-1.5 text-[11px] font-semibold ${
                value.ownership_type === 'physical'
                  ? 'bg-[#f59e0b]/25 text-amber-200'
                  : 'text-zinc-400'
              }`}
            >
              Physique
            </button>
            <button
              type="button"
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
              className={`rounded-xl py-1.5 text-[11px] font-semibold ${
                value.ownership_type === 'streaming_only'
                  ? 'bg-sky-500/25 text-sky-200'
                  : 'text-zinc-400'
              }`}
            >
              Streaming
            </button>
          </div>
        </div>

        {value.ownership_type === 'streaming_only' && (
          <div className="space-y-1.5">
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              Plateforme / source (optionnel)
            </label>
            <input
              type="text"
              value={value.source_note ?? ''}
              onChange={(e) => patch({ source_note: e.target.value || null })}
              placeholder="Ex. Netflix, Disney+, Cinéma…"
              className="w-full rounded-2xl border border-[#27272a] bg-zinc-950 px-3 py-2 text-[16px] text-white placeholder:text-zinc-500 focus:border-[#f59e0b] focus:outline-none"
            />
            <div className="flex flex-wrap gap-1.5">
              {mergedSources.slice(0, 6).map((src) => (
                <button
                  key={src}
                  type="button"
                  onClick={() => patch({ source_note: src })}
                  className="rounded-full border border-[#27272a] bg-[#121216] px-2.5 py-0.5 text-[10px] text-zinc-300 hover:border-sky-400/50"
                >
                  {src}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Titres */}
        <div className="space-y-2.5">
          <div>
            <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              Titre français *
            </label>
            <input
              type="text"
              required
              value={value.title_fr}
              onChange={(e) => patch({ title_fr: e.target.value })}
              placeholder="Ex. Inception"
              className="w-full rounded-2xl border border-[#27272a] bg-zinc-950 px-3 py-2 text-[16px] text-white placeholder:text-zinc-500 focus:border-[#f59e0b] focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              Titre original
            </label>
            <input
              type="text"
              value={value.title_original ?? ''}
              onChange={(e) =>
                patch({ title_original: e.target.value || null })
              }
              placeholder="Optionnel"
              className="w-full rounded-2xl border border-[#27272a] bg-zinc-950 px-3 py-2 text-[16px] text-white placeholder:text-zinc-500 focus:border-[#f59e0b] focus:outline-none"
            />
          </div>
        </div>

        {/* Année, Durée, Format */}
        <div className="grid grid-cols-3 gap-2">
          <div>
            <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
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
                    parsed !== null && Number.isFinite(parsed) ? parsed : null,
                });
              }}
              placeholder="2010"
              className="w-full rounded-2xl border border-[#27272a] bg-zinc-950 px-2.5 py-2 text-[16px] text-white focus:border-[#f59e0b] focus:outline-none"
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
              placeholder={value.media_type === 'series' ? '50' : '120'}
              className="w-full rounded-2xl border border-[#27272a] bg-zinc-950 px-2.5 py-2 text-[16px] text-white focus:border-[#f59e0b] focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              Format
            </label>
            <select
              value={value.format}
              onChange={(e) => patch({ format: e.target.value as DvdFormat })}
              className="w-full rounded-2xl border border-[#27272a] bg-zinc-950 px-2 py-2 text-[16px] text-white focus:border-[#f59e0b] focus:outline-none"
            >
              {DVD_FORMATS.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Réalisateur */}
        <div>
          <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            {value.media_type === 'series'
              ? 'Créateur / Showrunner'
              : 'Réalisateur'}
          </label>
          <input
            type="text"
            list={datalistId}
            value={value.director ?? ''}
            onChange={(e) => patch({ director: e.target.value || null })}
            placeholder="Nom…"
            className="w-full rounded-2xl border border-[#27272a] bg-zinc-950 px-3 py-2 text-[16px] text-white placeholder:text-zinc-500 focus:border-[#f59e0b] focus:outline-none"
          />
          <datalist id={datalistId}>
            {suggestions.directors.map((d) => (
              <option key={d} value={d} />
            ))}
          </datalist>
        </div>

        {/* URL Affiche + aperçu direct */}
        <div className="space-y-2 rounded-2xl border border-[#27272a] bg-[#121216] p-3">
          <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            URL de l&apos;affiche (poster_url)
          </label>
          <div className="flex gap-3">
            <div className="w-16 shrink-0 overflow-hidden rounded-xl border border-[#27272a]">
              <DvdPoster
                posterUrl={value.poster_url}
                title={value.title_fr || 'Aperçu'}
                mediaType={value.media_type}
                year={value.year}
                compact
              />
            </div>
            <input
              type="url"
              inputMode="url"
              value={value.poster_url ?? ''}
              onChange={(e) => patch({ poster_url: e.target.value || null })}
              placeholder="https://…/affiche.jpg"
              className="h-[42px] min-w-0 flex-1 self-center rounded-2xl border border-[#27272a] bg-zinc-950 px-3 text-[16px] text-white placeholder:text-zinc-500 focus:border-[#f59e0b] focus:outline-none"
            />
          </div>
        </div>

        {/* Emplacement & Présence (si physique) */}
        {value.ownership_type === 'physical' && (
          <div className="space-y-2.5 rounded-2xl border border-[#27272a] bg-[#121216] p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              {showPresenceControls
                ? 'Rangement & Présence'
                : 'Emplacement & étage'}
            </p>
            <DvdLocationSelect
              rooms={rooms}
              locations={locations}
              locationId={value.location_id}
              shelfLevel={value.shelf_level}
              onChange={(next) => patch(next)}
              allowInheritLabel="Étagère non définie"
            />

            {showPresenceControls && (
              <>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['on_shelf', 'loaned', 'missing'] as const).map(
                    (st: DvdPresenceStatus) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() =>
                          patch({
                            presence_status: st,
                            loaned_to: st === 'loaned' ? value.loaned_to : null,
                            loaned_at: st === 'loaned' ? value.loaned_at : null,
                          })
                        }
                        className={`rounded-xl border py-2 text-[11px] font-semibold ${
                          value.presence_status === st
                            ? 'border-[#f59e0b]/60 bg-[#f59e0b]/20 text-amber-200'
                            : 'border-[#27272a] bg-zinc-950 text-zinc-400'
                        }`}
                      >
                        {st === 'on_shelf'
                          ? 'Étagère'
                          : st === 'loaned'
                            ? 'Prêté'
                            : 'Manquant'}
                      </button>
                    ),
                  )}
                </div>

                {value.presence_status === 'loaned' && (
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={value.loaned_to ?? ''}
                      onChange={(e) =>
                        patch({ loaned_to: e.target.value || null })
                      }
                      placeholder="Prêté à…"
                      className="rounded-xl border border-[#27272a] bg-zinc-950 px-2.5 py-2 text-[16px] text-white"
                    />
                    <input
                      type="date"
                      value={value.loaned_at ?? ''}
                      onChange={(e) =>
                        patch({ loaned_at: e.target.value || null })
                      }
                      className="rounded-xl border border-[#27272a] bg-zinc-950 px-2.5 py-2 text-[16px] text-white"
                    />
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {/* Colonne droite */}
      <div className="space-y-4">
        <DvdTagInput
          label="Acteurs"
          values={value.cast_members}
          onChange={(next) => patch({ cast_members: next })}
          suggestions={suggestions.actors}
          placeholder="Ex. Tom Hanks…"
          reorderable
          helperText="Ordre d'affiche (← →)"
        />

        <DvdTagInput
          label="Genres"
          values={value.genres}
          onChange={(next) => patch({ genres: next })}
          suggestions={suggestions.genres}
          placeholder="Ex. Drame, Thriller…"
        />

        <DvdTagInput
          label="Langues"
          values={value.languages}
          onChange={(next) => patch({ languages: next })}
          suggestions={mergedLanguages}
          placeholder="Ex. Français, Anglais…"
        />

        {/* Saisons (si Série) */}
        {value.media_type === 'series' && (
          <div className="space-y-2.5 rounded-2xl border border-[#27272a] bg-[#121216] p-3">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Saisons ({seasons.length})
              </p>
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
                className="inline-flex items-center gap-1 rounded-xl border border-[#f59e0b]/40 bg-[#f59e0b]/15 px-2.5 py-1 text-[11px] font-semibold text-amber-200"
              >
                <Plus className="h-3 w-3" />
                Ajouter
              </button>
            </div>

            <div className="space-y-2">
              {seasons.map((s, idx) => (
                <div
                  key={s.id ?? `new-${idx}`}
                  className="grid grid-cols-[1fr_1fr_1fr_auto] items-center gap-2"
                >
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
                    className="rounded-xl border border-[#27272a] bg-zinc-950 px-2 py-1.5 text-center text-[16px] text-white"
                  />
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
                    className="rounded-xl border border-[#27272a] bg-zinc-950 px-2 py-1.5 text-center text-[16px] text-white"
                  />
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
                                  ? Number.parseInt(e.target.value, 10) || null
                                  : null,
                              }
                            : row,
                        ),
                      })
                    }
                    placeholder="Année"
                    className="rounded-xl border border-[#27272a] bg-zinc-950 px-2 py-1.5 text-center text-[16px] text-white"
                  />
                  <button
                    type="button"
                    aria-label="Retirer cette saison"
                    onClick={() =>
                      patch({
                        seasons: seasons.filter((_, i) => i !== idx),
                      })
                    }
                    className="flex h-9 w-9 items-center justify-center rounded-xl border border-red-500/30 bg-red-500/10 text-red-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Synopsis */}
        <div>
          <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            Synopsis
          </label>
          <textarea
            rows={4}
            value={value.synopsis ?? ''}
            onChange={(e) => patch({ synopsis: e.target.value || null })}
            placeholder="Résumé court…"
            className="w-full rounded-2xl border border-[#27272a] bg-zinc-950 px-3 py-2 text-[16px] text-white placeholder:text-zinc-500 focus:border-[#f59e0b] focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              Code-barres
            </label>
            <input
              type="text"
              inputMode="numeric"
              value={value.barcode ?? ''}
              onChange={(e) => patch({ barcode: e.target.value || null })}
              placeholder="EAN (opt.)"
              className="w-full rounded-2xl border border-[#27272a] bg-zinc-950 px-3 py-2 text-[16px] text-white placeholder:text-zinc-500"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              Précision
            </label>
            <div className="grid grid-cols-2 gap-1 rounded-2xl border border-[#27272a] bg-zinc-950 p-1">
              <button
                type="button"
                onClick={() => patch({ is_exact: true })}
                className={`rounded-xl py-1.5 text-[11px] font-semibold ${
                  value.is_exact
                    ? 'bg-[#10b981]/20 text-[#6ee7b7]'
                    : 'text-zinc-400'
                }`}
              >
                ✓ Sûr
              </button>
              <button
                type="button"
                onClick={() => patch({ is_exact: false })}
                className={`rounded-xl py-1.5 text-[11px] font-semibold ${
                  !value.is_exact
                    ? 'bg-[#9333ea]/25 text-purple-300'
                    : 'text-zinc-400'
                }`}
              >
                Estim.
              </button>
            </div>
          </div>
        </div>

        <div>
          <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            Note personnelle
          </label>
          <input
            type="text"
            value={value.note ?? ''}
            onChange={(e) => patch({ note: e.target.value || null })}
            placeholder="Édition spéciale, coffret abîmé, recommandé par…"
            className="w-full rounded-2xl border border-[#27272a] bg-zinc-950 px-3 py-2 text-[16px] text-white placeholder:text-zinc-500"
          />
        </div>
      </div>
    </div>
  );
}
