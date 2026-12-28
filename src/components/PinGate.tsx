'use client';

import { useEffect, useState } from 'react';
import { Delete, Lock } from 'lucide-react';
import { STORAGE_KEYS } from '@/lib/constants';

const CONFIGURED_PIN = (process.env.NEXT_PUBLIC_FAMILY_PIN ?? '').trim();

interface PinGateProps {
  children: React.ReactNode;
}

export function PinGate({ children }: PinGateProps) {
  const [ready, setReady] = useState(false);
  const [unlocked, setUnlocked] = useState(false);
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!CONFIGURED_PIN || !/^\d{4}$/.test(CONFIGURED_PIN)) {
      setUnlocked(true);
      setReady(true);
      return;
    }
    if (typeof window !== 'undefined' && typeof window.localStorage?.getItem === 'function') {
      const stored = window.localStorage.getItem(STORAGE_KEYS.pinUnlocked);
      if (stored === CONFIGURED_PIN) {
        setUnlocked(true);
      }
    }
    setReady(true);
  }, []);

  const handleDigit = (digit: string) => {
    if (pin.length >= 4) return;
    const next = pin + digit;
    setPin(next);
    setError('');
    if (next.length === 4) {
      if (next === CONFIGURED_PIN) {
        if (typeof window !== 'undefined' && typeof window.localStorage?.setItem === 'function') {
          window.localStorage.setItem(STORAGE_KEYS.pinUnlocked, next);
        }
        setUnlocked(true);
      } else {
        setError('Code PIN incorrect.');
        setTimeout(() => setPin(''), 280);
      }
    }
  };

  const handleBackspace = () => {
    setPin((prev) => prev.slice(0, -1));
    setError('');
  };

  if (!ready) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg-app)] text-[var(--text-muted)]">
        Chargement...
      </div>
    );
  }

  if (unlocked) {
    return <>{children}</>;
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[var(--bg-app)] px-6 text-[var(--text-primary)]">
      <div className="w-full max-w-xs rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-6 text-center shadow-2xl">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#10b981]/15 text-emerald-700 dark:text-[#10b981]">
          <Lock className="h-6 w-6" />
        </div>
        <h1 className="text-lg font-semibold">Accès Famille</h1>
        <p className="mt-1 text-xs text-[var(--text-secondary)]">
          Saisissez le code PIN à 4 chiffres (mémorisé sur cet appareil).
        </p>

        <div className="my-6 flex items-center justify-center gap-4">
          {[0, 1, 2, 3].map((idx) => (
            <span
              key={idx}
              className={`h-3.5 w-3.5 rounded-full border transition-all ${
                idx < pin.length
                  ? 'border-[#10b981] bg-[#10b981] scale-110'
                  : 'border-[var(--border-strong)] bg-zinc-100 dark:bg-zinc-900'
              }`}
            />
          ))}
        </div>

        {error && <p className="mb-3 text-xs font-medium text-red-600 dark:text-red-400">{error}</p>}

        <div className="grid grid-cols-3 gap-3">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => handleDigit(d)}
              className="flex h-14 items-center justify-center rounded-2xl border border-[var(--border-subtle)] bg-zinc-100 dark:bg-zinc-900/80 text-xl font-semibold transition active:scale-95 active:bg-zinc-200 dark:active:bg-zinc-200 dark:bg-zinc-800"
            >
              {d}
            </button>
          ))}
          <div />
          <button
            type="button"
            onClick={() => handleDigit('0')}
            className="flex h-14 items-center justify-center rounded-2xl border border-[var(--border-subtle)] bg-zinc-100 dark:bg-zinc-900/80 text-xl font-semibold transition active:scale-95 active:bg-zinc-200 dark:active:bg-zinc-200 dark:bg-zinc-800"
          >
            0
          </button>
          <button
            type="button"
            onClick={handleBackspace}
            aria-label="Effacer"
            className="flex h-14 items-center justify-center rounded-2xl border border-[var(--border-subtle)] bg-zinc-100 dark:bg-zinc-900/50 text-[var(--text-secondary)] transition active:scale-95 active:bg-zinc-200 dark:active:bg-zinc-200 dark:bg-zinc-800"
          >
            <Delete className="h-5 w-5" />
          </button>
        </div>
      </div>
    </div>
  );
}
