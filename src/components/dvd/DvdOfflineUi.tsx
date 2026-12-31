'use client';

import { useState } from 'react';
import { ArrowLeft, RefreshCw, WifiOff, X } from 'lucide-react';

export const DVD_OFFLINE_WRITE_MESSAGE =
  'Vous ne pouvez pas modifier en mode hors ligne.';
export const DVD_OFFLINE_BADGE_MESSAGE =
  'Vous êtes hors ligne — consultation seule depuis le cache local.';
export const DVD_OFFLINE_DISABLED_CLASS =
  'disabled:opacity-50 disabled:cursor-not-allowed';

export function formatLastSyncDateTime(iso: string | null): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  try {
    return new Intl.DateTimeFormat('fr-FR', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  } catch {
    return date.toLocaleString('fr-FR');
  }
}

export function DvdOfflineNoticeBanner({
  className = '',
}: {
  className?: string;
}) {
  return (
    <div
      role="status"
      className={`flex items-center gap-2 rounded-2xl border border-amber-200 bg-amber-50/80 px-3.5 py-2 text-xs font-medium text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200 ${className}`}
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0 text-amber-700 dark:text-amber-400" />
      <span>{DVD_OFFLINE_WRITE_MESSAGE}</span>
    </div>
  );
}

interface DvdOfflineBadgeProps {
  lastSyncedAt?: string | null;
  isSyncing?: boolean;
  onRetrySync?: () => void | Promise<unknown>;
  compact?: boolean;
}

export function DvdOfflineBadge({
  lastSyncedAt = null,
  isSyncing = false,
  onRetrySync,
  compact = false,
}: DvdOfflineBadgeProps) {
  const [infoOpen, setInfoOpen] = useState(false);
  const formattedSync = formatLastSyncDateTime(lastSyncedAt);

  return (
    <>
      <button
        type="button"
        onClick={() => setInfoOpen(true)}
        aria-label="Hors ligne — afficher les détails"
        title={DVD_OFFLINE_BADGE_MESSAGE}
        className={`inline-flex shrink-0 items-center gap-1 rounded-full border border-amber-300/80 bg-amber-50 font-semibold text-amber-800 transition hover:bg-amber-100 active:scale-95 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-300 dark:hover:bg-amber-500/25 ${
          compact ? 'px-2 py-1 text-[10px]' : 'px-2.5 py-1 text-[11px]'
        }`}
      >
        <WifiOff className="h-3 w-3 shrink-0" />
        <span>Hors ligne</span>
      </button>

      {infoOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setInfoOpen(false);
          }}
        >
          <div className="w-full max-w-sm space-y-4 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl border border-amber-300/60 bg-amber-50 text-amber-700 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-300">
                  <WifiOff className="h-4 w-4" />
                </span>
                <h2 className="text-sm font-bold text-[var(--text-primary)]">
                  Mode hors ligne
                </h2>
              </div>
              <button
                type="button"
                aria-label="Fermer"
                onClick={() => setInfoOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="text-xs leading-relaxed text-zinc-700 dark:text-zinc-300">
              {DVD_OFFLINE_BADGE_MESSAGE}
            </p>

            {formattedSync && (
              <p className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-[11px] text-[var(--text-secondary)]">
                Dernière synchro en cache :{' '}
                <strong className="text-[var(--text-primary)]">
                  {formattedSync}
                </strong>
              </p>
            )}

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setInfoOpen(false)}
                className="flex-1 rounded-2xl border border-[var(--border-subtle)] bg-zinc-100 py-2.5 text-xs font-semibold text-zinc-800 dark:bg-zinc-900 dark:text-zinc-200"
              >
                Fermer
              </button>
              {onRetrySync && (
                <button
                  type="button"
                  disabled={isSyncing}
                  onClick={() => {
                    void Promise.resolve(onRetrySync()).finally(() => {
                      setInfoOpen(false);
                    });
                  }}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-2xl bg-[#f59e0b] py-2.5 text-xs font-bold text-black transition disabled:opacity-50"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`}
                  />
                  Réessayer la connexion
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export function DvdWishlistOfflineScreen({
  onBackToLibrary,
}: {
  onBackToLibrary: () => void;
}) {
  return (
    <div className="mx-auto flex min-h-[60vh] max-w-sm items-center justify-center py-6">
      <div className="w-full space-y-5 rounded-3xl border border-amber-200 bg-[var(--bg-card)] p-6 text-center shadow-2xl dark:border-amber-500/30">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-amber-300/70 bg-amber-50 text-amber-700 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-300">
          <WifiOff className="h-6 w-6" />
        </div>

        <div className="space-y-1.5">
          <h2 className="text-base font-bold text-[var(--text-primary)]">
            Wishlist indisponible hors ligne
          </h2>
          <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
            La Wishlist n&apos;est pas disponible en mode hors ligne.
          </p>
        </div>

        <button
          type="button"
          onClick={onBackToLibrary}
          className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-[#f59e0b] py-3 text-xs font-bold text-black transition hover:bg-amber-400 active:scale-[0.98]"
        >
          <ArrowLeft className="h-4 w-4" />
          Retour à la DVDthèque
        </button>
      </div>
    </div>
  );
}

export function DvdOfflineNoCacheScreen({
  isSyncing = false,
  onRetry,
  onBack,
  backLabel = 'Retour à la collection',
}: {
  isSyncing?: boolean;
  onRetry: () => void;
  onBack?: () => void;
  backLabel?: string;
}) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--bg-app)] px-4 py-10 text-[var(--text-primary)]">
      <div className="w-full max-w-md space-y-4 rounded-3xl border border-amber-200 bg-[var(--bg-card)] p-6 text-center shadow-2xl dark:border-amber-500/30">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-amber-300/70 bg-amber-50 text-amber-700 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-300">
          <WifiOff className="h-6 w-6" />
        </div>

        <div className="space-y-1.5">
          <h1 className="text-base font-bold text-[var(--text-primary)]">
            Vous êtes hors ligne
          </h1>
          <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
            Aucune donnée locale n&apos;est encore enregistrée en cache pour
            consulter la DVDthèque sans connexion.
          </p>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-2xl border border-[var(--border-subtle)] bg-zinc-100 py-2.5 text-xs font-semibold text-zinc-800 dark:bg-zinc-900 dark:text-zinc-200"
            >
              <ArrowLeft className="h-4 w-4" />
              {backLabel}
            </button>
          )}
          <button
            type="button"
            disabled={isSyncing}
            onClick={onRetry}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-2xl bg-[#f59e0b] py-2.5 text-xs font-bold text-black transition disabled:opacity-50"
          >
            <RefreshCw
              className={`h-4 w-4 ${isSyncing ? 'animate-spin' : ''}`}
            />
            Réessayer
          </button>
        </div>
      </div>
    </div>
  );
}
