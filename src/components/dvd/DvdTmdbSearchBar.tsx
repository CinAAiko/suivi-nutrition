'use client';

import { useEffect, useState } from 'react';
import { Loader2, Search, X } from 'lucide-react';
import { fetchTmdbDetailsApi, searchTmdbApi } from '@/lib/dvd/batchImport';
import type { DvdMediaType } from '@/lib/dvd/types';
import type {
  TmdbMappedItem,
  TmdbMediaType,
  TmdbSearchCandidate,
} from '@/lib/tmdb/mapper';
import { DvdPoster } from './DvdPoster';

interface DvdTmdbSearchBarProps {
  mediaType: DvdMediaType;
  tmdbId?: number | null;
  actionLabel?: string;
  onSelectMapped: (mapped: TmdbMappedItem) => void;
}

export function DvdTmdbSearchBar({
  mediaType,
  tmdbId = null,
  actionLabel = 'Appliquer',
  onSelectMapped,
}: DvdTmdbSearchBarProps) {
  const isSeries = mediaType === 'series';
  const tmdbMediaType: TmdbMediaType = isSeries ? 'tv' : 'movie';

  const [tmdbQuery, setTmdbQuery] = useState('');
  const [tmdbResults, setTmdbResults] = useState<TmdbSearchCandidate[]>([]);
  const [tmdbOpen, setTmdbOpen] = useState(false);
  const [tmdbLoading, setTmdbLoading] = useState(false);
  const [tmdbApplyingId, setTmdbApplyingId] = useState<number | null>(null);
  const [tmdbError, setTmdbError] = useState<string | null>(null);

  useEffect(() => {
    const trimmed = tmdbQuery.trim();
    if (trimmed.length < 2) {
      setTmdbResults([]);
      setTmdbLoading(false);
      setTmdbError(null);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setTmdbLoading(true);
      setTmdbError(null);
      try {
        const candidates = await searchTmdbApi(
          trimmed,
          tmdbMediaType,
          null,
          controller.signal,
        );
        if (!controller.signal.aborted) {
          setTmdbResults(candidates);
          setTmdbOpen(true);
        }
      } catch (err) {
        if (controller.signal.aborted) return;
        setTmdbResults([]);
        setTmdbError(
          err instanceof Error
            ? err.message
            : 'Recherche TMDB indisponible pour le moment.',
        );
      } finally {
        if (!controller.signal.aborted) {
          setTmdbLoading(false);
        }
      }
    }, 300);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [tmdbQuery, tmdbMediaType]);

  const handleSelectCandidate = async (candidate: TmdbSearchCandidate) => {
    setTmdbApplyingId(candidate.tmdb_id);
    setTmdbError(null);
    try {
      const mapped = await fetchTmdbDetailsApi(
        candidate.tmdb_id,
        candidate.media_type,
      );
      onSelectMapped(mapped);
      setTmdbQuery('');
      setTmdbResults([]);
      setTmdbOpen(false);
    } catch (err) {
      setTmdbError(
        err instanceof Error
          ? err.message
          : 'Impossible de charger les détails TMDB.',
      );
    } finally {
      setTmdbApplyingId(null);
    }
  };

  return (
    <div className="relative rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-2.5">
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <label className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
          Rechercher sur TMDB ({isSeries ? 'Série' : 'Film'})
        </label>
        {tmdbId && (
          <span className="rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
            TMDB #{tmdbId}
          </span>
        )}
      </div>

      <div className="relative flex items-center">
        <Search className="pointer-events-none absolute left-3 h-4 w-4 text-[var(--text-muted)]" />
        <input
          type="text"
          value={tmdbQuery}
          onFocus={() => {
            if (tmdbResults.length > 0) setTmdbOpen(true);
          }}
          onChange={(e) => {
            setTmdbQuery(e.target.value);
            setTmdbOpen(true);
          }}
          placeholder={
            isSeries
              ? 'Rechercher une série sur TMDB…'
              : 'Rechercher un film sur TMDB…'
          }
          className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-2 pr-9 pl-9 text-[16px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[#f59e0b]/60 focus:outline-none"
        />
        {tmdbLoading ? (
          <Loader2 className="absolute right-3 h-4 w-4 animate-spin text-amber-700 dark:text-[#f59e0b]" />
        ) : tmdbQuery ? (
          <button
            type="button"
            aria-label="Effacer la recherche TMDB"
            onClick={() => {
              setTmdbQuery('');
              setTmdbResults([]);
              setTmdbError(null);
              setTmdbOpen(false);
            }}
            className="absolute right-2.5 flex h-6 w-6 items-center justify-center rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        ) : null}
      </div>

      {tmdbError && (
        <p className="mt-1.5 text-[11px] text-amber-700 dark:text-amber-300/90">
          {tmdbError}
        </p>
      )}

      {tmdbOpen && tmdbQuery.trim().length >= 2 && !tmdbError && (
        <div className="mt-2 max-h-60 overflow-y-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
          {tmdbLoading && tmdbResults.length === 0 ? (
            <p className="px-3 py-3 text-center text-xs text-[var(--text-secondary)]">
              Recherche TMDB en cours…
            </p>
          ) : tmdbResults.length === 0 ? (
            <p className="px-3 py-3 text-center text-xs text-[var(--text-muted)]">
              Aucun résultat trouvé sur TMDB.
            </p>
          ) : (
            <ul className="divide-y divide-[var(--border-subtle)]">
              {tmdbResults.map((cand) => {
                const isApplying = tmdbApplyingId === cand.tmdb_id;
                return (
                  <li key={`${cand.media_type}-${cand.tmdb_id}`}>
                    <button
                      type="button"
                      disabled={tmdbApplyingId !== null}
                      onClick={() => void handleSelectCandidate(cand)}
                      className="flex w-full items-center gap-2.5 px-2.5 py-2 text-left transition hover:bg-[var(--bg-card)] disabled:opacity-60"
                    >
                      <div className="h-12 w-8 shrink-0 overflow-hidden rounded-md border border-[var(--border-subtle)] bg-zinc-100 dark:bg-zinc-900">
                        <DvdPoster
                          posterUrl={cand.poster_url}
                          title={cand.title_fr}
                          mediaType={
                            cand.media_type === 'tv' ? 'series' : 'movie'
                          }
                          className="h-full w-full"
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-semibold text-[var(--text-primary)]">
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
                      {isApplying ? (
                        <Loader2 className="h-4 w-4 shrink-0 animate-spin text-amber-700 dark:text-[#f59e0b]" />
                      ) : (
                        <span className="shrink-0 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2 py-1 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                          {actionLabel}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
