'use client';

import { useEffect, useState } from 'react';
import { Calendar, Check } from 'lucide-react';
import { getTodayLocalDate } from '@/lib/dates';
import type { DvdLogWatchPayload, DvdMember } from '@/lib/dvd/types';
import { DvdStarRating } from './DvdStarRating';

interface DvdInlineWatchLoggerProps {
  mode: 'today' | 'past';
  itemId: string;
  seasonId?: string | null;
  episodeNumber?: number | null;
  subtitle?: string;
  members: DvdMember[];
  activeMember: DvdMember | null;
  isInRandomPool: boolean;
  onCancel: () => void;
  onSubmit: (payload: DvdLogWatchPayload) => Promise<void>;
}

export function DvdInlineWatchLogger({
  mode,
  itemId,
  seasonId = null,
  episodeNumber = null,
  subtitle,
  members,
  activeMember,
  isInRandomPool,
  onCancel,
  onSubmit,
}: DvdInlineWatchLoggerProps) {
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>(() =>
    activeMember ? [activeMember.id] : members[0] ? [members[0].id] : [],
  );
  const [watchedDate, setWatchedDate] = useState<string>(() =>
    getTodayLocalDate(),
  );
  const [unknownDate, setUnknownDate] = useState(false);
  const [rating, setRating] = useState<number | null>(null);
  const [comment, setComment] = useState('');
  const [removeFromPool, setRemoveFromPool] = useState(isInRandomPool);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setSelectedMemberIds(
      activeMember ? [activeMember.id] : members[0] ? [members[0].id] : [],
    );
    setWatchedDate(getTodayLocalDate());
    setUnknownDate(false);
    setRating(null);
    setComment('');
    setRemoveFromPool(isInRandomPool);
  }, [mode, itemId, seasonId, episodeNumber, activeMember?.id, isInRandomPool, members]);

  const toggleMember = (memberId: string) => {
    setSelectedMemberIds((prev) =>
      prev.includes(memberId)
        ? prev.length > 1
          ? prev.filter((id) => id !== memberId)
          : prev
        : [...prev, memberId],
    );
  };

  const activeMemberSelected = Boolean(
    activeMember && selectedMemberIds.includes(activeMember.id),
  );
  const otherMembersSelected = selectedMemberIds.some(
    (id) => activeMember && id !== activeMember.id,
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeMember || selectedMemberIds.length === 0) return;

    const finalDate =
      mode === 'today'
        ? getTodayLocalDate()
        : unknownDate
          ? null
          : watchedDate || getTodayLocalDate();

    setBusy(true);
    try {
      await onSubmit({
        item_id: itemId,
        season_id: seasonId,
        episode_number: episodeNumber,
        member_ids: selectedMemberIds,
        active_member_id: activeMember.id,
        watched_date: finalDate,
        rating: activeMemberSelected ? rating : null,
        comment: activeMemberSelected ? comment.trim() || null : null,
        remove_from_pool: isInRandomPool ? removeFromPool : false,
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      className="w-full min-w-0 space-y-3.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3.5 sm:p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-2.5">
        <p className="text-xs font-bold text-[var(--text-primary)]">
          {mode === 'today'
            ? "Enregistrer le visionnage d'aujourd'hui"
            : 'Ajouter un ancien visionnage'}
          {subtitle ? (
            <span className="ml-1.5 font-medium text-amber-700 dark:text-amber-300">
              · {subtitle}
            </span>
          ) : null}
        </p>
      </div>

      {/* Sélection des membres (Vu avec) */}
      <div className="space-y-2">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
          Vu avec
        </p>
        <div className="flex flex-wrap gap-1.5">
          {members.map((m) => {
            const checked = selectedMemberIds.includes(m.id);
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => toggleMember(m.id)}
                aria-pressed={checked}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                  checked
                    ? 'border-[#f59e0b]/70 bg-[#f59e0b]/20 text-[var(--text-primary)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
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
            {activeMemberSelected
              ? `Ta note et ton commentaire s'appliquent uniquement à ${activeMember.name}. `
              : ''}
            Les autres membres cochés recevront un rappel discret dans le
            bandeau pour noter à leur tour.
          </p>
        )}
      </div>

      {/* Date (visible uniquement en mode 'past') */}
      {mode === 'past' && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              <Calendar className="h-3.5 w-3.5" />
              Date du visionnage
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
      )}

      {/* Note & commentaire (membre actif uniquement) */}
      {activeMemberSelected ? (
        <>
          <div className="space-y-1.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              Note {activeMember ? `(${activeMember.name})` : ''}
            </p>
            <DvdStarRating value={rating} onChange={setRating} size="md" />
          </div>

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
        </>
      ) : (
        <p className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-[11px] text-[var(--text-secondary)]">
          {activeMember?.name} n&apos;est pas sélectionné(e) : les membres cochés
          seront enregistrés sans note ni commentaire et pourront noter plus
          tard.
        </p>
      )}

      {/* Retrait du pool de tirage */}
      {isInRandomPool && (
        <label className="flex cursor-pointer items-center justify-between gap-2 rounded-2xl border border-[#f59e0b]/35 bg-[#f59e0b]/10 px-3 py-2.5">
          <span className="text-xs font-medium text-amber-800 dark:text-amber-200">
            Retirer du tirage au sort
          </span>
          <input
            type="checkbox"
            checked={removeFromPool}
            onChange={(e) => setRemoveFromPool(e.target.checked)}
            className="h-4 w-4 shrink-0 accent-[#f59e0b]"
          />
        </label>
      )}

      {/* Actions */}
      <div className="flex gap-2 pt-0.5">
        <button
          type="button"
          onClick={onCancel}
          className="flex-1 rounded-2xl border border-[var(--border-subtle)] bg-zinc-100 dark:bg-zinc-900 py-2.5 text-xs font-semibold text-zinc-800 dark:text-zinc-200 hover:border-[var(--border-strong)]"
        >
          Annuler
        </button>
        <button
          type="submit"
          disabled={busy || selectedMemberIds.length === 0}
          className="flex flex-[2] items-center justify-center gap-1.5 rounded-2xl bg-[#f59e0b] py-2.5 text-xs font-bold text-black transition hover:bg-amber-400 disabled:opacity-40"
        >
          <Check className="h-4 w-4" />
          Enregistrer
        </button>
      </div>
    </form>
  );
}
