'use client';

import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, Check, Film, Loader2, Tv, X } from 'lucide-react';
import {
  isSamePosterUrl,
  selectInitialPosterLanguage,
  type TmdbImagesResponse,
  type TmdbMediaType,
  type TmdbNormalizedPoster,
  type TmdbPosterLanguageOption,
} from '@/lib/tmdb/mapper';

const PAGE_SIZE = 36;
const imagesMemoryCache = new Map<string, TmdbImagesResponse>();

export interface DvdPosterPickerModalProps {
  isOpen: boolean;
  title: string;
  currentPosterUrl: string | null | undefined;
  tmdbId: number | null | undefined;
  mediaType: TmdbMediaType;
  onConfirm: (newPosterUrl: string) => void;
  onClose: () => void;
}

export function DvdPosterPickerModal({
  isOpen,
  title,
  currentPosterUrl,
  tmdbId,
  mediaType,
  onConfirm,
  onClose,
}: DvdPosterPickerModalProps) {
  const normalizedCurrent = (currentPosterUrl ?? '').trim();
  const hasTmdbId =
    typeof tmdbId === 'number' && Number.isFinite(tmdbId) && tmdbId > 0;

  const [mounted, setMounted] = useState(false);
  const [draftPosterUrl, setDraftPosterUrl] = useState(normalizedCurrent);
  const [previewFailed, setPreviewFailed] = useState(false);

  const [posters, setPosters] = useState<TmdbNormalizedPoster[]>([]);
  const [languages, setLanguages] = useState<TmdbPosterLanguageOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [selectedLang, setSelectedLang] = useState<string>('fr');
  const [fallbackToEnglish, setFallbackToEnglish] = useState(false);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Reset draft preview whenever the modal opens or target poster changes on open
  useEffect(() => {
    if (!isOpen) return;
    setDraftPosterUrl((currentPosterUrl ?? '').trim());
    setPreviewFailed(false);
    setVisibleCount(PAGE_SIZE);
  }, [isOpen, currentPosterUrl, tmdbId, mediaType]);

  useEffect(() => {
    setPreviewFailed(false);
  }, [draftPosterUrl]);

  // Lazy fetch TMDB images only when opened with a valid tmdbId
  useEffect(() => {
    if (!isOpen) return;

    if (!hasTmdbId) {
      setPosters([]);
      setLanguages([]);
      setLoading(false);
      setErrorMessage(null);
      setSelectedLang('all');
      setFallbackToEnglish(false);
      return;
    }

    const cacheKey = `${mediaType}:${tmdbId}`;
    const cached = imagesMemoryCache.get(cacheKey);
    if (cached) {
      setPosters(cached.posters);
      setLanguages(cached.languages);
      const initial = selectInitialPosterLanguage(cached.languages);
      setSelectedLang(initial.code);
      setFallbackToEnglish(initial.fallbackToEnglish);
      setVisibleCount(PAGE_SIZE);
      setLoading(false);
      setErrorMessage(null);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    setErrorMessage(null);
    setPosters([]);
    setLanguages([]);
    setFallbackToEnglish(false);
    setVisibleCount(PAGE_SIZE);

    fetch(
      `/api/tmdb/images?id=${encodeURIComponent(String(tmdbId))}&type=${encodeURIComponent(mediaType)}`,
      { signal: controller.signal },
    )
      .then(async (res) => {
        const data = (await res.json().catch(() => null)) as
          | TmdbImagesResponse
          | null;
        if (controller.signal.aborted) return;

        if (!res.ok || !data) {
          setErrorMessage(
            data?.error ??
              'Impossible de charger les autres affiches TMDB pour le moment.',
          );
          setLoading(false);
          return;
        }

        const safePosters = Array.isArray(data.posters) ? data.posters : [];
        const safeLanguages = Array.isArray(data.languages)
          ? data.languages
          : [];

        if (!data.error) {
          imagesMemoryCache.set(cacheKey, {
            posters: safePosters,
            languages: safeLanguages,
          });
        }

        setPosters(safePosters);
        setLanguages(safeLanguages);
        const initial = selectInitialPosterLanguage(safeLanguages);
        setSelectedLang(initial.code);
        setFallbackToEnglish(initial.fallbackToEnglish);
        if (data.error) {
          setErrorMessage(data.error);
        }
        setLoading(false);
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setErrorMessage(
          'Impossible de charger les autres affiches TMDB pour le moment.',
        );
        setLoading(false);
      });

    return () => {
      controller.abort();
    };
  }, [isOpen, hasTmdbId, tmdbId, mediaType]);

  // Capture Escape key so parent modals (DvdAddModal, DvdEditModal, etc.) never close
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopImmediatePropagation();
      event.stopPropagation();
      onClose();
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [isOpen, onClose]);

  const filteredPosters = useMemo(() => {
    if (selectedLang === 'all') return posters;
    return posters.filter((p) => (p.iso_639_1 ?? 'null') === selectedLang);
  }, [posters, selectedLang]);

  const visiblePosters = useMemo(
    () => filteredPosters.slice(0, visibleCount),
    [filteredPosters, visibleCount],
  );

  const remainingCount = Math.max(0, filteredPosters.length - visibleCount);

  if (!isOpen || !mounted) return null;

  const handleConfirm = () => {
    const nextUrl = draftPosterUrl.trim();
    if (nextUrl && nextUrl !== normalizedCurrent) {
      onConfirm(nextUrl);
    }
    onClose();
  };

  const handleLanguageChange = (nextCode: string) => {
    setSelectedLang(nextCode);
    setVisibleCount(PAGE_SIZE);
  };

  const displayTitle = title.trim() || 'Affiche';
  const showFallbackPreview = !draftPosterUrl || previewFailed;

  const modalContent = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Choisir une affiche pour ${displayTitle}`}
      onMouseDown={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget) onClose();
      }}
      onClick={(e) => {
        e.stopPropagation();
      }}
      className="fixed inset-0 z-[95] flex items-end justify-center bg-black/80 backdrop-blur-sm sm:items-center sm:p-4"
    >
      <div className="flex max-h-[94dvh] w-full flex-col overflow-hidden rounded-t-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-2xl sm:max-h-[90vh] sm:max-w-3xl sm:rounded-3xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-4 py-3 sm:px-6">
          <div className="min-w-0">
            <h2 className="truncate text-sm font-bold text-[var(--text-primary)] sm:text-base">
              {displayTitle}
            </h2>
            <p className="text-[11px] text-[var(--text-secondary)]">
              {hasTmdbId
                ? 'Aperçu & choix de l’affiche TMDB'
                : 'Aperçu de l’affiche'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer le sélecteur d'affiche"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Contenu scrollable */}
        <div className="flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6">
          <div className="space-y-4">
            {/* Zone haut : grand zoom de l'affiche sélectionnée */}
            <div className="flex min-h-[180px] items-center justify-center rounded-2xl border border-[var(--border-subtle)] bg-zinc-950/90 p-3 sm:min-h-[240px]">
              {showFallbackPreview ? (
                <div className="flex aspect-[2/3] h-48 flex-col items-center justify-center gap-2 rounded-2xl border border-white/10 bg-zinc-900 text-zinc-400">
                  {mediaType === 'tv' ? (
                    <Tv className="h-10 w-10 opacity-70" />
                  ) : (
                    <Film className="h-10 w-10 opacity-70" />
                  )}
                  <span className="px-3 text-center text-xs">
                    Aucune affiche disponible
                  </span>
                </div>
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={draftPosterUrl}
                  alt={displayTitle}
                  onError={() => setPreviewFailed(true)}
                  className="max-h-[45vh] w-auto max-w-full rounded-2xl object-contain shadow-2xl sm:max-h-[50vh]"
                />
              )}
            </div>

            {/* Zone bas : galerie d'affiches TMDB */}
            {!hasTmdbId ? (
              <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 text-center text-xs text-[var(--text-secondary)]">
                Aucune autre affiche TMDB associée
              </div>
            ) : loading ? (
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-700 dark:text-[#f59e0b]" />
                  <span>Chargement des affiches TMDB…</span>
                </div>
                <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-5 md:grid-cols-6">
                  {Array.from({ length: 6 }).map((_, idx) => (
                    <div
                      key={idx}
                      aria-hidden="true"
                      className="aspect-[2/3] animate-pulse rounded-xl border border-[var(--border-subtle)] bg-zinc-200/80 dark:bg-zinc-800/80"
                    />
                  ))}
                </div>
              </div>
            ) : errorMessage ? (
              <div className="flex items-start gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-3 text-xs text-[var(--text-secondary)]">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <span>{errorMessage}</span>
              </div>
            ) : posters.length === 0 ? (
              <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 text-center text-xs text-[var(--text-secondary)]">
                Aucune autre affiche disponible sur TMDB pour ce titre.
              </div>
            ) : (
              <div className="space-y-3">
                {/* Barre de filtre langue */}
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <label
                    htmlFor="dvd-poster-lang-select"
                    className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]"
                  >
                    Langue des affiches
                  </label>
                  <select
                    id="dvd-poster-lang-select"
                    value={selectedLang}
                    onChange={(e) => handleLanguageChange(e.target.value)}
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-[16px] text-[var(--text-primary)] focus:border-[#f59e0b] focus:outline-none sm:w-auto sm:min-w-[220px]"
                  >
                    {languages.map((lang) => (
                      <option key={lang.code} value={lang.code}>
                        {lang.label}
                      </option>
                    ))}
                    <option value="all">
                      Toutes les langues ({posters.length})
                    </option>
                  </select>
                </div>

                {fallbackToEnglish && selectedLang === 'en' && (
                  <p className="rounded-xl border border-amber-300/60 bg-amber-50 px-3 py-2 text-[11px] font-medium text-amber-800 dark:border-amber-500/35 dark:bg-amber-500/12 dark:text-amber-200">
                    Aucune affiche en français — affichage en anglais
                  </p>
                )}

                {/* Grille de vignettes w185 */}
                <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-5 md:grid-cols-6">
                  {visiblePosters.map((poster) => {
                    const isSelected = isSamePosterUrl(
                      draftPosterUrl,
                      poster.preview_url,
                    );
                    const isCurrent = isSamePosterUrl(
                      normalizedCurrent,
                      poster.preview_url,
                    );
                    const langBadge =
                      selectedLang === 'all'
                        ? (poster.iso_639_1?.toUpperCase() ?? '—')
                        : null;

                    return (
                      <button
                        key={poster.file_path}
                        type="button"
                        onClick={() => setDraftPosterUrl(poster.preview_url)}
                        aria-pressed={isSelected}
                        aria-label={`Sélectionner l'affiche ${poster.iso_639_1 ? poster.iso_639_1.toUpperCase() : 'sans texte'}${isCurrent ? ' (actuelle)' : ''}`}
                        className={`group relative aspect-[2/3] overflow-hidden rounded-xl border bg-[var(--bg-surface)] transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#f59e0b] ${
                          isSelected
                            ? 'border-amber-500 ring-2 ring-amber-500'
                            : 'border-[var(--border-subtle)] hover:border-[#f59e0b]/60'
                        }`}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={poster.thumb_url}
                          alt={displayTitle}
                          loading="lazy"
                          decoding="async"
                          className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                        />

                        {isCurrent && (
                          <span className="absolute left-1 top-1 rounded-md bg-black/80 px-1.5 py-0.5 text-[9px] font-bold text-white shadow-sm backdrop-blur-sm">
                            Actuelle
                          </span>
                        )}

                        {langBadge && (
                          <span className="absolute bottom-1 right-1 rounded bg-black/75 px-1 py-0.5 text-[9px] font-semibold text-zinc-100 backdrop-blur-sm">
                            {langBadge}
                          </span>
                        )}

                        {isSelected && (
                          <span className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-[#f59e0b] text-black shadow">
                            <Check className="h-3 w-3 stroke-[3]" />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                {remainingCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-2.5 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[#f59e0b]/60"
                  >
                    Afficher plus ({remainingCount} restante
                    {remainingCount > 1 ? 's' : ''})
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Footer sticky avec safe-area iOS */}
        <div className="border-t border-[var(--border-subtle)] bg-[var(--bg-card)] px-4 pt-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] sm:px-6 sm:pb-3">
          {hasTmdbId ? (
            <div className="flex gap-2">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 rounded-2xl border border-[var(--border-subtle)] bg-zinc-100 py-3 text-xs font-semibold text-zinc-800 transition hover:border-[var(--border-strong)] dark:bg-zinc-900 dark:text-zinc-200"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={handleConfirm}
                className="flex flex-[2] items-center justify-center gap-2 rounded-2xl bg-[#f59e0b] py-3 text-sm font-bold text-black transition hover:bg-amber-400"
              >
                <Check className="h-4 w-4" />
                OK
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="w-full rounded-2xl border border-[var(--border-subtle)] bg-zinc-100 py-3 text-xs font-semibold text-zinc-800 transition hover:border-[var(--border-strong)] dark:bg-zinc-900 dark:text-zinc-200"
            >
              Fermer
            </button>
          )}
        </div>
      </div>
    </div>
  );

  return createPortal(modalContent, document.body);
}
