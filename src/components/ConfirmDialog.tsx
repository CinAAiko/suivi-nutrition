'use client';

import { AlertTriangle } from 'lucide-react';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  secondaryLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'accent' | 'amber';
  onConfirm: () => void;
  onSecondary?: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Supprimer',
  secondaryLabel,
  cancelLabel = 'Annuler',
  tone = 'danger',
  onConfirm,
  onSecondary,
  onCancel,
}: ConfirmDialogProps) {
  if (!open) return null;

  const isAccent = tone === 'accent';
  const isAmber = tone === 'amber';
  const hasSecondary = Boolean(secondaryLabel && onSecondary);

  const iconToneClass = isAmber
    ? 'bg-[#f59e0b]/15 text-amber-700 dark:text-[#f59e0b]'
    : isAccent
      ? 'bg-[#38bdf8]/15 text-sky-700 dark:text-[#38bdf8]'
      : 'bg-red-500/15 text-red-600 dark:text-red-400';

  const confirmToneClass = isAmber
    ? 'bg-[#f59e0b] text-black hover:bg-amber-400'
    : isAccent
      ? 'bg-[#38bdf8] text-black hover:bg-[#7dd3fc]'
      : 'bg-red-600 text-white hover:bg-red-500';

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-sm rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5 shadow-2xl">
        <div className="mb-3 flex items-center gap-3">
          <div
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl ${iconToneClass}`}
          >
            <AlertTriangle className="h-5 w-5" />
          </div>
          <h3 className="text-base font-semibold text-[var(--text-primary)]">{title}</h3>
        </div>
        <p className="mb-5 whitespace-pre-line text-xs leading-relaxed text-[var(--text-secondary)]">
          {description}
        </p>
        {hasSecondary ? (
          <div className="flex flex-col gap-2">
            <button
              type="button"
              onClick={onConfirm}
              className={`w-full rounded-2xl py-2.5 text-xs font-bold transition ${confirmToneClass}`}
            >
              {confirmLabel}
            </button>
            <button
              type="button"
              onClick={onSecondary}
              className="w-full rounded-2xl border border-[var(--border-strong)] bg-zinc-100 py-2.5 text-xs font-semibold text-zinc-900 transition hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700"
            >
              {secondaryLabel}
            </button>
            <button
              type="button"
              onClick={onCancel}
              className="w-full rounded-2xl border border-[var(--border-subtle)] bg-transparent py-2.5 text-xs font-semibold text-[var(--text-secondary)] transition hover:bg-zinc-100 hover:text-[var(--text-primary)] dark:hover:bg-zinc-900"
            >
              {cancelLabel}
            </button>
          </div>
        ) : (
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onCancel}
              className="flex-1 rounded-2xl border border-[var(--border-subtle)] bg-zinc-100 py-2.5 text-xs font-semibold text-zinc-800 transition hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
            >
              {cancelLabel}
            </button>
            <button
              type="button"
              onClick={onConfirm}
              className={`flex-1 rounded-2xl py-2.5 text-xs font-semibold transition ${confirmToneClass}`}
            >
              {confirmLabel}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
