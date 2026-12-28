'use client';

import { useEffect, useState } from 'react';
import { Calendar, Check, X } from 'lucide-react';
import { getTodayLocalDate } from '@/lib/dates';
import type { DvdLogWatchPayload, DvdMember } from '@/lib/dvd/types';
import { DvdStarRating } from './DvdStarRating';

export interface DvdLogWatchTarget {
  itemId: string;
  title: string;
  subtitle?: string;
  seasonId: string | null;
  episodeNumber: number | null;
  isRewatch?: boolean;
  isInRandomPool?: boolean;
}

interface DvdLogWatchModalProps {
  target: DvdLogWatchTarget | null;
  members: DvdMember[];
  activeMember: DvdMember | null;
  onClose: () => void;
  onSubmit: (payload: DvdLogWatchPayload) => Promise<void>;
}

export function DvdLogWatchModal({
  target,
  members,
  activeMember,
  onClose,
  onSubmit,
}: DvdLogWatchModalProps) {
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>([]);
  const [watchedDate, setWatchedDate] = useState('');
  const [unknownDate, setUnknownDate] = useState(false);
  const [rating, setRating] = useState<number | null>(null);
  const [comment, setComment] = useState('');
  const [removeFromPool, setRemoveFromPool] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!target) return;
    setSelectedMemberIds(
      activeMember ? [activeMember.id] : members[0] ? [members[0].id] : [],
    );
    setWatchedDate(getTodayLocalDate());
    setUnknownDate(false);
    setRating(null);
    setComment('');
    setRemoveFromPool(Boolean(target.isInRandomPool));
  }, [target, activeMember, members]);

  if (!target) return null;

  const toggleMember = (memberId: string) => {
    setSelectedMemberIds((prev) =>
      prev.includes(memberId)
        ? prev.length > 1
          ? prev.filter((id) => id !== memberId)
          : prev
        : [...prev, memberId],
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeMember || selectedMemberIds.length === 0) return;
    setBusy(true);
    try {
      await onSubmit({
        item_id: target.itemId,
        season_id: target.seasonId,
        episode_number: target.episodeNumber,
        member_ids: selectedMemberIds,
        active_member_id: activeMember.id,
        watched_date: unknownDate ? null : watchedDate || getTodayLocalDate(),
        rating,
        comment: comment.trim() || null,
        remove_from_pool: target.isInRandomPool ? removeFromPool : false,
      });
      onClose();
    } finally {
      setBusy(false);
    }
  };

  const otherMembersSelected = selectedMemberIds.some(
    (id) => activeMember && id !== activeMember.id,
  );

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/80 backdrop-blur-sm sm:items-center sm:p-4">
      <div className="flex max-h-[92dvh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-2xl sm:rounded-3xl">
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] px-4 py-3.5">
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-[var(--text-primary)]">
              {target.isRewatch
                ? 'Ajouter un re-visionnage'
                : 'Enregistrer un visionnage'}
            </h3>
            <p className="mt-0.5 truncate text-xs text-amber-700 dark:text-amber-300">
              {target.title}
              {target.subtitle ? ` · ${target.subtitle}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="flex-1 space-y-4 overflow-y-auto px-4 py-4 safe-pb"
        >
          {/* Membre(s) */}
          <div className="space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              Membre(s) présent(s)
            </p>
            <div className="flex flex-wrap gap-1.5">
              {members.map((m) => {
                const checked = selectedMemberIds.includes(m.id);
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => toggleMember(m.id)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                      checked
                        ? 'border-[#f59e0b]/70 bg-[#f59e0b]/20 text-[var(--text-primary)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                    }`}
                  >
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: m.color }}
                    />
                    {m.name}
                    {checked && <Check className="h-3 w-3 text-amber-700 dark:text-[#f59e0b]" />}
                  </button>
                );
              })}
            </div>
            {otherMembersSelected && activeMember && (
              <p className="text-[10px] leading-snug text-[var(--text-muted)]">
                Ta note et ton commentaire s&apos;appliquent uniquement à{' '}
                {activeMember.name}. Les autres membres cochés recevront un
                rappel discret pour noter à leur tour.
              </p>
            )}
          </div>

          {/* Date + Date inconnue */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                <Calendar className="h-3.5 w-3.5" />
                Date
              </label>
              <label className="flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-zinc-700 dark:text-zinc-300">
                <input
                  type="checkbox"
                  checked={unknownDate}
                  onChange={(e) => setUnknownDate(e.target.checked)}
                  className="h-4 w-4 accent-[#f59e0b]"
                />
                Date inconnue
              </label>
            </div>
            {!unknownDate && (
              <input
                type="date"
                value={watchedDate}
                onChange={(e) => setWatchedDate(e.target.value)}
                className="w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-[16px] text-[var(--text-primary)] focus:border-[#f59e0b] focus:outline-none"
              />
            )}
          </div>

          {/* Note */}
          <div className="space-y-1.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              Note {activeMember ? `(${activeMember.name})` : ''}
            </p>
            <DvdStarRating value={rating} onChange={setRating} size="lg" />
          </div>

          {/* Commentaire */}
          <div className="space-y-1.5">
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              Commentaire (optionnel)
            </label>
            <textarea
              rows={2}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Un mot sur ce visionnage…"
              className="w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-[16px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[#f59e0b] focus:outline-none"
            />
          </div>

          {/* Retrait du pool de tirage */}
          {target.isInRandomPool && (
            <label className="flex cursor-pointer items-center justify-between gap-2 rounded-2xl border border-[#f59e0b]/35 bg-[#f59e0b]/10 px-3.5 py-2.5">
              <span className="text-xs font-medium text-amber-800 dark:text-amber-200">
                Retirer de la sélection famille (tirage au sort)
              </span>
              <input
                type="checkbox"
                checked={removeFromPool}
                onChange={(e) => setRemoveFromPool(e.target.checked)}
                className="h-4 w-4 shrink-0 accent-[#f59e0b]"
              />
            </label>
          )}

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-2xl border border-[var(--border-subtle)] bg-zinc-100 dark:bg-zinc-900 py-2.5 text-xs font-semibold text-zinc-700 dark:text-zinc-300"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={busy || selectedMemberIds.length === 0}
              className="flex-1 rounded-2xl bg-[#f59e0b] py-2.5 text-xs font-bold text-black disabled:opacity-40"
            >
              Enregistrer
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
