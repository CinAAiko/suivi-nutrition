'use client';

import { useEffect, useState } from 'react';
import { Film, Tv } from 'lucide-react';
import type { DvdMediaType } from '@/lib/dvd/types';

export interface DvdBatchPosterThumbnailProps {
  posterUrl: string | null | undefined;
  title: string;
  mediaType: DvdMediaType;
  loading?: boolean;
  allowEmptyClick?: boolean;
  onPosterClick?: (posterUrl: string) => void;
}

export function DvdBatchPosterThumbnail({
  posterUrl,
  title,
  mediaType,
  loading = false,
  allowEmptyClick = false,
  onPosterClick,
}: DvdBatchPosterThumbnailProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [posterUrl]);

  if (loading) {
    return (
      <div
        aria-hidden="true"
        className="aspect-[2/3] w-10 sm:w-12 shrink-0 animate-pulse rounded-lg border border-[var(--border-subtle)] bg-zinc-200/80 dark:bg-zinc-800/80"
      />
    );
  }

  const trimmed = (posterUrl ?? '').trim();
  const showImage = trimmed.length > 0 && !failed;

  if (showImage) {
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onPosterClick?.(trimmed);
        }}
        aria-label={`Agrandir ou changer l'affiche de ${title}`}
        title="Agrandir / changer l'affiche"
        className="group relative aspect-[2/3] w-10 sm:w-12 shrink-0 cursor-zoom-in overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] transition hover:border-[#f59e0b]/70 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#f59e0b]"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={trimmed}
          alt={title}
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
        />
      </button>
    );
  }

  if (allowEmptyClick && onPosterClick) {
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onPosterClick('');
        }}
        aria-label={`Choisir une affiche TMDB pour ${title}`}
        title="Choisir une affiche TMDB"
        className="flex aspect-[2/3] w-10 sm:w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)] transition hover:border-[#f59e0b]/70 hover:text-[#f59e0b] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#f59e0b]"
      >
        {mediaType === 'series' ? (
          <Tv className="h-4 w-4 sm:h-5 sm:w-5 opacity-70" />
        ) : (
          <Film className="h-4 w-4 sm:h-5 sm:w-5 opacity-70" />
        )}
      </button>
    );
  }

  return (
    <div
      aria-hidden="true"
      className="flex aspect-[2/3] w-10 sm:w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)]"
    >
      {mediaType === 'series' ? (
        <Tv className="h-4 w-4 sm:h-5 sm:w-5 opacity-70" />
      ) : (
        <Film className="h-4 w-4 sm:h-5 sm:w-5 opacity-70" />
      )}
    </div>
  );
}
