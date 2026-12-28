'use client';

import { useEffect, useState } from 'react';
import { Film, Tv } from 'lucide-react';
import type { DvdMediaType } from '@/lib/dvd/types';

interface DvdPosterProps {
  posterUrl: string | null | undefined;
  title: string;
  mediaType: DvdMediaType;
  year?: number | null;
  className?: string;
  compact?: boolean;
}

export function DvdPoster({
  posterUrl,
  title,
  mediaType,
  year,
  className = '',
  compact = false,
}: DvdPosterProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [posterUrl]);

  const trimmed = (posterUrl ?? '').trim();
  const showImage = trimmed.length > 0 && !failed;

  return (
    <div
      className={`relative aspect-[2/3] w-full overflow-hidden bg-zinc-100 dark:bg-zinc-900 ${className}`}
    >
      {showImage ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={trimmed}
          alt={title}
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-zinc-900 via-[#15151a] to-[#1f1a10] p-2.5 text-center">
          <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-2xl border border-[#f59e0b]/25 bg-[#f59e0b]/10 text-amber-700 dark:text-[#f59e0b]">
            {mediaType === 'series' ? (
              <Tv className={compact ? 'h-4 w-4' : 'h-5 w-5'} />
            ) : (
              <Film className={compact ? 'h-4 w-4' : 'h-5 w-5'} />
            )}
          </div>
          <p
            className={`line-clamp-3 font-semibold leading-tight text-zinc-800 dark:text-zinc-200 ${
              compact ? 'text-[10px]' : 'text-xs'
            }`}
          >
            {title || 'Sans titre'}
          </p>
          {year ? (
            <span className="mt-1 text-[10px] font-medium text-[var(--text-muted)]">
              {year}
            </span>
          ) : null}
        </div>
      )}
    </div>
  );
}
