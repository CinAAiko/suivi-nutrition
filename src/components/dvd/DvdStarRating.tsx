'use client';

import { Star } from 'lucide-react';

interface DvdStarRatingProps {
  value: number | null;
  onChange?: (next: number | null) => void;
  size?: 'sm' | 'md' | 'lg';
  readOnly?: boolean;
}

export function DvdStarRating({
  value,
  onChange,
  size = 'md',
  readOnly = false,
}: DvdStarRatingProps) {
  const iconClass =
    size === 'sm' ? 'h-3.5 w-3.5' : size === 'lg' ? 'h-7 w-7' : 'h-5 w-5';

  if (readOnly) {
    if (!value) return null;
    return (
      <span
        className="inline-flex items-center gap-0.5"
        aria-label={`${value} sur 5`}
      >
        {[1, 2, 3, 4, 5].map((star) => (
          <Star
            key={star}
            className={`${iconClass} ${
              star <= value
                ? 'fill-[#f59e0b] text-amber-700 dark:text-[#f59e0b]'
                : 'text-zinc-700'
            }`}
          />
        ))}
      </span>
    );
  }

  return (
    <div className="flex items-center gap-1" role="group" aria-label="Note sur 5">
      {[1, 2, 3, 4, 5].map((star) => {
        const active = value !== null && star <= value;
        return (
          <button
            key={star}
            type="button"
            aria-label={`${star} étoile${star > 1 ? 's' : ''}`}
            aria-pressed={value === star}
            onClick={() => onChange?.(value === star ? null : star)}
            className="rounded-xl p-1 transition active:scale-90 hover:bg-zinc-200 dark:hover:bg-zinc-100 dark:bg-zinc-900"
          >
            <Star
              className={`${iconClass} transition ${
                active
                  ? 'fill-[#f59e0b] text-amber-700 dark:text-[#f59e0b]'
                  : 'text-zinc-400 dark:text-zinc-600 hover:text-amber-700 dark:text-amber-300/70'
              }`}
            />
          </button>
        );
      })}
      {value !== null && (
        <span className="ml-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300">
          {value}/5
        </span>
      )}
    </div>
  );
}
