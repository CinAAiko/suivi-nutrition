'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { Bell, Check, X } from 'lucide-react';
import { formatFrenchDateShort, getPendingReviewPrompts } from '@/lib/dvd/domain';
import type { DvdItemWithDetails, DvdMember } from '@/lib/dvd/types';
import { DvdStarRating } from './DvdStarRating';
import {
  DVD_OFFLINE_DISABLED_CLASS,
  DVD_OFFLINE_WRITE_MESSAGE,
} from './DvdOfflineUi';

interface DvdReviewPromptBannerProps {
  items: DvdItemWithDetails[];
  members: DvdMember[];
  activeMember: DvdMember | null;
  isOffline?: boolean;
  onSaveReview: (
    watchId: string,
    patch: { rating: number | null; comment: string | null },
  ) => Promise<void>;
  onDismiss: (watchId: string) => Promise<void>;
}

export function DvdReviewPromptBanner({
  items,
  members,
  activeMember,
  isOffline = false,
  onSaveReview,
  onDismiss,
}: DvdReviewPromptBannerProps) {
  const [openWatchId, setOpenWatchId] = useState<string | null>(null);
  const [rating, setRating] = useState<number | null>(null);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);

  const memberMap = useMemo(
    () => new Map(members.map((m) => [m.id, m])),
    [members],
  );

  const prompts = useMemo(
    () =>
      activeMember ? getPendingReviewPrompts(items, activeMember.id) : [],
    [items, activeMember],
  );

  if (prompts.length === 0) return null;

  return (
    <section className="mb-4 space-y-2 rounded-3xl border border-[#f59e0b]/40 bg-[#f59e0b]/10 p-3.5">
      <div className="flex items-center gap-2 text-xs font-bold text-amber-800 dark:text-amber-200">
        <Bell className="h-4 w-4 shrink-0 text-amber-700 dark:text-[#f59e0b]" />
        <span>
          {prompts.length} visionnage{prompts.length > 1 ? 's' : ''} à noter
          pour {activeMember?.name}
        </span>
      </div>

      <div className="space-y-2">
        {prompts.map(({ watch, item, label }) => {
          const logger = watch.logged_by_member_id
            ? memberMap.get(watch.logged_by_member_id)
            : null;
          const isOpen = openWatchId === watch.id;

          return (
            <div
              key={watch.id}
              className="rounded-2xl border border-[var(--border-subtle)] bg-white/95 dark:bg-[#0e0e12]/90 p-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <Link
                    href={`/dvd/${encodeURIComponent(item.id)}`}
                    className="block truncate text-xs font-bold text-[var(--text-primary)] hover:text-amber-800 dark:text-amber-200 hover:underline"
                  >
                    {label}
                  </Link>
                  <p className="text-[10px] text-[var(--text-secondary)]">
                    Marqué vu par{' '}
                    <strong className="text-zinc-800 dark:text-zinc-200">
                      {logger?.name ?? 'un membre'}
                    </strong>{' '}
                    · {formatFrenchDateShort(watch.watched_date)}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    disabled={isOffline}
                    title={isOffline ? DVD_OFFLINE_WRITE_MESSAGE : undefined}
                    onClick={() => {
                      if (isOpen) {
                        setOpenWatchId(null);
                      } else {
                        setOpenWatchId(watch.id);
                        setRating(watch.rating);
                        setComment(watch.comment ?? '');
                      }
                    }}
                    className={`rounded-xl bg-[#f59e0b] px-2.5 py-1.5 text-[11px] font-bold text-black ${DVD_OFFLINE_DISABLED_CLASS}`}
                  >
                    Noter / Commenter
                  </button>
                  <button
                    type="button"
                    disabled={busy || isOffline}
                    title={isOffline ? DVD_OFFLINE_WRITE_MESSAGE : undefined}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        await onDismiss(watch.id);
                        if (openWatchId === watch.id) setOpenWatchId(null);
                      } finally {
                        setBusy(false);
                      }
                    }}
                    aria-label="Ignorer ce rappel"
                    className={`inline-flex items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-zinc-100 dark:bg-zinc-900 px-2.5 py-1.5 text-[11px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] ${DVD_OFFLINE_DISABLED_CLASS}`}
                  >
                    <X className="h-3 w-3" />
                    Ignorer
                  </button>
                </div>
              </div>

              {isOpen && (
                <div className="mt-3 space-y-2.5 border-t border-[var(--border-subtle)] pt-2.5">
                  <DvdStarRating value={rating} onChange={setRating} size="md" />
                  <input
                    type="text"
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    placeholder="Commentaire optionnel…"
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-[16px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[#f59e0b] focus:outline-none"
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setOpenWatchId(null)}
                      className="flex-1 rounded-xl border border-[var(--border-subtle)] bg-zinc-100 dark:bg-zinc-900 py-2 text-xs font-semibold text-zinc-700 dark:text-zinc-300"
                    >
                      Annuler
                    </button>
                    <button
                      type="button"
                      disabled={busy || isOffline}
                      title={isOffline ? DVD_OFFLINE_WRITE_MESSAGE : undefined}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          await onSaveReview(watch.id, {
                            rating,
                            comment: comment.trim() || null,
                          });
                          setOpenWatchId(null);
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className={`inline-flex flex-1 items-center justify-center gap-1 rounded-xl bg-[#f59e0b] py-2 text-xs font-bold text-black ${DVD_OFFLINE_DISABLED_CLASS}`}
                    >
                      <Check className="h-3.5 w-3.5" />
                      Enregistrer
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
