'use client';

import { useEffect, useState } from 'react';
import { Calendar, Check, X } from 'lucide-react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { getTodayLocalDate } from '@/lib/dates';
import type { DvdMember, DvdWatch } from '@/lib/dvd/types';
import {
  isDvdWatchFormDirty,
  type DvdWatchEditValue,
} from '@/lib/dvd/unsavedChanges';
import { useUnsavedChanges } from '@/lib/dvd/useUnsavedChanges';
import { DvdStarRating } from './DvdStarRating';

interface DvdEditWatchModalProps {
  watch: DvdWatch | null;
  member: DvdMember | null;
  title: string;
  subtitle?: string;
  onClose: () => void;
  onSave: (
    watchId: string,
    patch: {
      watched_date: string | null;
      rating: number | null;
      comment: string | null;
    },
  ) => Promise<void>;
}

function watchToEditValue(watch: DvdWatch): DvdWatchEditValue {
  return {
    watched_date: watch.watched_date ?? getTodayLocalDate(),
    unknown_date: watch.watched_date === null,
    rating: watch.rating,
    comment: watch.comment ?? '',
  };
}

export function DvdEditWatchModal({
  watch,
  member,
  title,
  subtitle,
  onClose,
  onSave,
}: DvdEditWatchModalProps) {
  const [busy, setBusy] = useState(false);
  const [initialValue, setInitialValue] = useState<DvdWatchEditValue | null>(
    null,
  );
  const [formValue, setFormValue] = useState<DvdWatchEditValue | null>(null);

  useEffect(() => {
    if (!watch) {
      setInitialValue(null);
      setFormValue(null);
      return;
    }
    setInitialValue(watchToEditValue(watch));
    setFormValue(watchToEditValue(watch));
  }, [watch]);

  const guard = useUnsavedChanges<DvdWatchEditValue>({
    open: Boolean(watch),
    initialValue,
    currentValue: formValue,
    isDirtyCheck: isDvdWatchFormDirty,
    escapeEnabled: true,
    onClose,
  });

  if (!watch || !formValue) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await onSave(watch.id, {
        watched_date: formValue.unknown_date
          ? null
          : formValue.watched_date || getTodayLocalDate(),
        rating: formValue.rating,
        comment: formValue.comment.trim() || null,
      });
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex items-stretch justify-center bg-black/75 backdrop-blur-sm sm:items-center sm:p-4"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) guard.requestClose();
        }}
      >
        <div className="flex h-[100dvh] w-full flex-col overflow-hidden rounded-none border-0 bg-[var(--bg-card)] shadow-2xl sm:h-auto sm:max-h-[90vh] sm:max-w-md sm:rounded-3xl sm:border sm:border-[var(--border-subtle)]">
          {/* Header sticky */}
          <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-card)] px-4 py-3.5 safe-pt sm:pt-3.5">
            <div className="min-w-0">
              <h2 className="text-base font-bold text-[var(--text-primary)]">
                Modifier le visionnage
              </h2>
              <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-[var(--text-secondary)]">
                <span
                  className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: member?.color ?? '#f59e0b' }}
                />
                <strong className="text-zinc-800 dark:text-zinc-200">
                  {member?.name ?? 'Membre'}
                </strong>
                <span>·</span>
                <span className="truncate text-amber-700 dark:text-amber-300">
                  {title}
                  {subtitle ? ` (${subtitle})` : ''}
                </span>
              </p>
            </div>
            <button
              type="button"
              onClick={guard.requestClose}
              aria-label="Fermer"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Body scrollable */}
          <form
            id="dvd-edit-watch-form"
            onSubmit={(e) => void handleSubmit(e)}
            className="flex-1 space-y-5 overflow-y-auto px-4 py-5"
          >
            {/* Date */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                  <Calendar className="h-3.5 w-3.5" />
                  Date
                </label>
                <label className="flex cursor-pointer items-center gap-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  <input
                    type="checkbox"
                    checked={formValue.unknown_date}
                    onChange={(e) =>
                      setFormValue({
                        ...formValue,
                        unknown_date: e.target.checked,
                      })
                    }
                    className="h-4 w-4 accent-[#f59e0b]"
                  />
                  Date inconnue
                </label>
              </div>
              {!formValue.unknown_date && (
                <input
                  type="date"
                  value={formValue.watched_date ?? ''}
                  onChange={(e) =>
                    setFormValue({
                      ...formValue,
                      watched_date: e.target.value || null,
                    })
                  }
                  className="w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2.5 text-[16px] text-[var(--text-primary)] focus:border-[#f59e0b] focus:outline-none"
                />
              )}
            </div>

            {/* Note */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                  Note (1 à 5 ★)
                </p>
                {formValue.rating !== null && (
                  <button
                    type="button"
                    onClick={() => setFormValue({ ...formValue, rating: null })}
                    className="text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  >
                    Effacer
                  </button>
                )}
              </div>
              <DvdStarRating
                value={formValue.rating}
                onChange={(next) => setFormValue({ ...formValue, rating: next })}
                size="lg"
              />
            </div>

            {/* Commentaire */}
            <div className="space-y-2">
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                Commentaire
              </label>
              <textarea
                rows={3}
                value={formValue.comment}
                onChange={(e) =>
                  setFormValue({ ...formValue, comment: e.target.value })
                }
                placeholder="Un mot sur ce visionnage…"
                className="w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2.5 text-[16px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[#f59e0b] focus:outline-none"
              />
            </div>
          </form>

          {/* Footer sticky */}
          <div className="sticky bottom-0 z-10 border-t border-[var(--border-subtle)] bg-[var(--bg-card)] px-4 pt-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] sm:pb-3">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={guard.requestClose}
                className="flex-1 rounded-2xl border border-[var(--border-subtle)] bg-zinc-100 dark:bg-zinc-900 py-3 text-xs font-semibold text-zinc-800 dark:text-zinc-200 hover:border-[var(--border-strong)]"
              >
                Annuler
              </button>
              <button
                type="submit"
                form="dvd-edit-watch-form"
                disabled={busy || !guard.isDirty}
                className="flex flex-[2] items-center justify-center gap-2 rounded-2xl bg-[#f59e0b] py-3 text-sm font-bold text-black transition disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Check className="h-4 w-4" />
                Enregistrer
              </button>
            </div>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={guard.confirmOpen}
        title="Abandonner les modifications ?"
        description="Les changements non enregistrés seront perdus."
        cancelLabel="Continuer l'édition"
        confirmLabel="Abandonner"
        onCancel={guard.cancelDiscard}
        onConfirm={guard.confirmDiscard}
      />
    </>
  );
}
