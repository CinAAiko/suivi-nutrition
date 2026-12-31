'use client';

import { useEffect, useState } from 'react';
import { ArrowLeft, Lock, ShieldAlert, Unlock } from 'lucide-react';
import { getWishlistSessionKey } from '@/lib/dvd/domain';
import type { DvdMember } from '@/lib/dvd/types';
import { DvdWishlistOfflineScreen } from './DvdOfflineUi';

interface DvdWishlistPinGateProps {
  activeMember: DvdMember | null;
  isOffline?: boolean;
  onBackToLibrary: () => void;
  onOpenSettings: () => void;
  children: React.ReactNode;
}

function readSessionUnlocked(memberId: string): boolean {
  if (
    typeof window === 'undefined' ||
    typeof window.sessionStorage?.getItem !== 'function'
  ) {
    return false;
  }
  return window.sessionStorage.getItem(getWishlistSessionKey(memberId)) === '1';
}

function writeSessionUnlocked(memberId: string): void {
  if (
    typeof window === 'undefined' ||
    typeof window.sessionStorage?.setItem !== 'function'
  ) {
    return;
  }
  window.sessionStorage.setItem(getWishlistSessionKey(memberId), '1');
}

export function DvdWishlistPinGate({
  activeMember,
  isOffline = false,
  onBackToLibrary,
  onOpenSettings,
  children,
}: DvdWishlistPinGateProps) {
  const [pinInput, setPinInput] = useState('');
  const [error, setError] = useState('');
  const [unlockedForMemberId, setUnlockedForMemberId] = useState<string | null>(
    null,
  );

  const memberId = activeMember?.id ?? '';
  const requiredPin = activeMember?.wishlist_pin ?? null;

  useEffect(() => {
    setPinInput('');
    setError('');
    if (!memberId || !requiredPin) {
      setUnlockedForMemberId(null);
      return;
    }
    if (readSessionUnlocked(memberId)) {
      setUnlockedForMemberId(memberId);
    } else {
      setUnlockedForMemberId(null);
    }
  }, [memberId, requiredPin]);

  if (isOffline) {
    return <DvdWishlistOfflineScreen onBackToLibrary={onBackToLibrary} />;
  }

  if (!activeMember) {
    return (
      <div className="mx-auto max-w-md rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-sm dark:shadow-none p-6 text-center">
        <p className="text-sm text-zinc-700 dark:text-zinc-300">Aucun membre actif sélectionné.</p>
        <button
          type="button"
          onClick={onBackToLibrary}
          className="mt-4 inline-flex items-center gap-1.5 rounded-2xl bg-[#f59e0b] px-4 py-2 text-xs font-bold text-black"
        >
          <ArrowLeft className="h-4 w-4" />
          Retour à la DVDthèque
        </button>
      </div>
    );
  }

  // No PIN configured for this member -> open directly with discrete reminder banner
  if (!requiredPin) {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#f59e0b]/35 bg-[#f59e0b]/10 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-200">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 shrink-0 text-amber-700 dark:text-[#f59e0b]" />
            <span>
              Définis un PIN à 4 chiffres dans Réglages pour protéger tes
              surprises.
            </span>
          </div>
          <button
            type="button"
            onClick={onOpenSettings}
            className="shrink-0 rounded-xl border border-[#f59e0b]/50 bg-white/80 px-2.5 py-1 text-[11px] font-semibold text-amber-800 hover:bg-white dark:bg-black/30 dark:text-amber-200 dark:hover:bg-black/50"
          >
            Ouvrir Réglages
          </button>
        </div>
        {children}
      </div>
    );
  }

  const isUnlocked =
    unlockedForMemberId === activeMember.id ||
    readSessionUnlocked(activeMember.id);

  if (isUnlocked) {
    return <>{children}</>;
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (pinInput === requiredPin) {
      writeSessionUnlocked(activeMember.id);
      setUnlockedForMemberId(activeMember.id);
      setError('');
      setPinInput('');
    } else {
      setError('Code PIN incorrect. Réessayez.');
      setPinInput('');
    }
  };

  return (
    <div className="mx-auto flex min-h-[60vh] max-w-sm items-center justify-center py-6">
      <form
        onSubmit={handleSubmit}
        className="w-full space-y-5 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-6 text-center shadow-2xl"
      >
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-[#f59e0b]/40 bg-[#f59e0b]/15 text-amber-700 dark:text-[#f59e0b]">
          <Lock className="h-6 w-6" />
        </div>

        <div className="space-y-1">
          <h2 className="text-base font-bold text-[var(--text-primary)]">
            Wishlist protégée
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Saisissez le code PIN à 4 chiffres de{' '}
            <span className="inline-flex items-center gap-1 font-semibold text-[var(--text-primary)]">
              <span
                className="inline-block h-2 w-2 rounded-full"
                style={{ backgroundColor: activeMember.color }}
              />
              {activeMember.name}
            </span>
            .
          </p>
        </div>

        <div className="space-y-2">
          <input
            type="password"
            inputMode="numeric"
            maxLength={4}
            autoFocus
            value={pinInput}
            onChange={(e) => {
              setError('');
              setPinInput(e.target.value.replace(/[^0-9]/g, '').slice(0, 4));
            }}
            placeholder="••••"
            aria-label="Code PIN Wishlist à 4 chiffres"
            className="w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 text-center font-mono text-[16px] tracking-[0.5em] text-[var(--text-primary)] placeholder:tracking-normal placeholder:text-zinc-400 dark:text-zinc-600 focus:border-[#f59e0b] focus:outline-none"
          />
          {error && (
            <p className="text-xs font-medium text-red-600 dark:text-red-400" role="alert">
              {error}
            </p>
          )}
        </div>

        <div className="space-y-2">
          <button
            type="submit"
            disabled={pinInput.length !== 4}
            className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-[#f59e0b] py-3 text-sm font-bold text-black transition hover:bg-amber-400 disabled:opacity-40"
          >
            <Unlock className="h-4 w-4" />
            Déverrouiller
          </button>

          <button
            type="button"
            onClick={onBackToLibrary}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-2xl border border-[var(--border-subtle)] bg-zinc-100 dark:bg-zinc-900 py-2.5 text-xs font-semibold text-zinc-700 dark:text-zinc-300 hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Retour à la DVDthèque
          </button>
        </div>
      </form>
    </div>
  );
}
