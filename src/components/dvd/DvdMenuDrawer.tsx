'use client';

import {
  Check,
  Database,
  Disc3,
  Gift,
  HardDrive,
  User,
  WifiOff,
  X,
} from 'lucide-react';
import { ThemeToggle } from '@/components/ThemeToggle';
import { dvdStorageMode } from '@/lib/dvd/dataStore';
import type { DvdMember, DvdSection } from '@/lib/dvd/types';

interface DvdMenuDrawerProps {
  open: boolean;
  onClose: () => void;
  activeSection: DvdSection;
  onSelectSection: (section: DvdSection) => void;
  activeMember: DvdMember | null;
  onOpenSettings: () => void;
  itemCount: number;
  wishlistCount: number;
  isOffline?: boolean;
  wishlistLoaded?: boolean;
}

export function DvdMenuDrawer({
  open,
  onClose,
  activeSection,
  onSelectSection,
  activeMember,
  onOpenSettings,
  itemCount,
  wishlistCount,
  isOffline = false,
  wishlistLoaded = true,
}: DvdMenuDrawerProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex">
      <button
        type="button"
        aria-label="Fermer le menu"
        onClick={onClose}
        className="fixed inset-0 bg-black/70 backdrop-blur-sm"
      />
      <aside className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-card)] p-5 shadow-2xl safe-pt safe-pb">
        <div className="mb-6 flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl border border-[#f59e0b]/40 bg-[#f59e0b]/15 text-amber-700 dark:text-[#f59e0b]">
              <Disc3 className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-sm font-bold text-[var(--text-primary)]">
                Menu
              </h2>
              <p className="text-[11px] text-[var(--text-secondary)]">Navigation famille</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Navigation sections */}
        <div className="mb-6 space-y-2">
          <p className="px-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Espaces
          </p>

          <button
            type="button"
            onClick={() => {
              onSelectSection('library');
              onClose();
            }}
            className={`flex w-full items-center justify-between gap-2 rounded-2xl border px-3.5 py-3 text-left transition ${
              activeSection === 'library'
                ? 'border-[#f59e0b]/60 bg-[#f59e0b]/15 text-[var(--text-primary)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-card)] text-zinc-700 dark:text-zinc-300 hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
            }`}
          >
            <span className="flex min-w-0 items-center gap-3">
              <span
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                  activeSection === 'library'
                    ? 'bg-[#f59e0b] text-black'
                    : 'bg-zinc-100 dark:bg-zinc-900 text-[var(--text-secondary)]'
                }`}
              >
                <Disc3 className="h-4 w-4" />
              </span>
              <span className="min-w-0">
                <span className="block truncate text-sm font-bold">
                  DVDthèque
                </span>
                <span className="block text-[11px] text-[var(--text-secondary)]">
                  {itemCount} œuvre{itemCount > 1 ? 's' : ''} · sans PIN
                </span>
              </span>
            </span>
            {activeSection === 'library' && (
              <Check className="h-4 w-4 shrink-0 text-amber-700 dark:text-[#f59e0b]" />
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              onSelectSection('wishlist');
              onClose();
            }}
            className={`flex w-full items-center justify-between gap-2 rounded-2xl border px-3.5 py-3 text-left transition ${
              activeSection === 'wishlist'
                ? 'border-[#f59e0b]/60 bg-[#f59e0b]/15 text-[var(--text-primary)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-card)] text-zinc-700 dark:text-zinc-300 hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
            }`}
          >
            <span className="flex min-w-0 items-center gap-3">
              <span
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                  activeSection === 'wishlist'
                    ? 'bg-[#f59e0b] text-black'
                    : 'bg-zinc-100 dark:bg-zinc-900 text-[var(--text-secondary)]'
                }`}
              >
                <Gift className="h-4 w-4" />
              </span>
              <span className="min-w-0">
                <span className="block truncate text-sm font-bold">
                  Wishlist
                </span>
                <span className="block text-[11px] text-[var(--text-secondary)]">
                  {isOffline
                    ? 'Indisponible hors ligne'
                    : wishlistLoaded
                      ? `${wishlistCount} envie${wishlistCount > 1 ? 's' : ''} · code PIN`
                      : 'Protégée · code PIN'}
                </span>
              </span>
            </span>
            {activeSection === 'wishlist' && (
              <Check className="h-4 w-4 shrink-0 text-amber-700 dark:text-[#f59e0b]" />
            )}
          </button>
        </div>

        {/* Membre actif (sans PIN pour accéder aux réglages) */}
        <div className="mb-6">
          <p className="mb-2 px-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Membre actif
          </p>
          <button
            type="button"
            onClick={() => {
              onOpenSettings();
              onClose();
            }}
            className="flex w-full items-center justify-between gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3.5 py-2.5 text-left transition hover:border-[#f59e0b]/60"
          >
            <span className="flex min-w-0 items-center gap-2.5">
              <span
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-black"
                style={{ backgroundColor: activeMember?.color ?? '#f59e0b' }}
              >
                <User className="h-4 w-4" />
              </span>
              <span className="min-w-0">
                <span className="block truncate text-xs font-bold text-[var(--text-primary)]">
                  {activeMember?.name ?? 'Membre'}
                </span>
                <span className="block text-[10px] text-[var(--text-secondary)]">
                  Changer dans Réglages
                </span>
              </span>
            </span>
            <span className="shrink-0 text-[10px] font-semibold text-amber-700 dark:text-[#f59e0b]">
              Ouvrir
            </span>
          </button>
        </div>

        {/* Apparence */}
        <div className="mt-auto mb-3 space-y-2">
          <p className="px-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Apparence
          </p>
          <ThemeToggle />
        </div>

        {/* Statut stockage */}
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3.5 py-3 shadow-sm dark:shadow-none">
          <div className="flex items-center gap-2 text-xs font-medium">
            {dvdStorageMode === 'supabase' ? (
              isOffline ? (
                <>
                  <WifiOff className="h-4 w-4 text-amber-700 dark:text-amber-400" />
                  <span className="text-amber-700 dark:text-amber-400">
                    Hors ligne (cache local)
                  </span>
                </>
              ) : (
                <>
                  <Database className="h-4 w-4 text-amber-700 dark:text-[#f59e0b]" />
                  <span className="text-amber-700 dark:text-[#f59e0b]">Supabase connecté</span>
                </>
              )
            ) : (
              <>
                <HardDrive className="h-4 w-4 text-amber-700 dark:text-amber-400" />
                <span className="text-amber-700 dark:text-amber-400">Mode local (localStorage)</span>
              </>
            )}
          </div>
          {dvdStorageMode === 'local' && (
            <p className="mt-1 text-[10px] leading-snug text-[var(--text-muted)]">
              Clé locale dédiée :{' '}
              <code className="text-zinc-700 dark:text-zinc-300">dvd_local_db_v1</code>.
            </p>
          )}
        </div>
      </aside>
    </div>
  );
}
