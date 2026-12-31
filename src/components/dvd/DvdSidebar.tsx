'use client';

import {
  Database,
  Dices,
  Film,
  HardDrive,
  Layers,
  ListChecks,
  Loader2,
  Menu,
  Plus,
  Settings,
  User,
  WifiOff,
} from 'lucide-react';
import { dvdStorageMode } from '@/lib/dvd/dataStore';
import type { DvdMember, DvdTab } from '@/lib/dvd/types';
import {
  DVD_OFFLINE_DISABLED_CLASS,
  DVD_OFFLINE_WRITE_MESSAGE,
  DvdOfflineBadge,
} from './DvdOfflineUi';

interface DvdSidebarProps {
  activeTab: DvdTab;
  onSelectTab: (tab: DvdTab) => void;
  activeMember: DvdMember | null;
  itemCount: number;
  outCount: number;
  poolItemCount: number;
  isOffline?: boolean;
  isSyncing?: boolean;
  lastSyncedAt?: string | null;
  onRetrySync?: () => void | Promise<unknown>;
  onOpenAdd: () => void;
  onOpenMenu: () => void;
}

const TABS: Array<{ id: DvdTab; label: string; icon: typeof Film }> = [
  { id: 'collection', label: 'Collection', icon: Film },
  { id: 'shelves', label: 'Étagères', icon: Layers },
  { id: 'random', label: 'Au hasard', icon: Dices },
  { id: 'lists', label: 'Listes', icon: ListChecks },
  { id: 'settings', label: 'Réglages', icon: Settings },
];

export function DvdSidebar({
  activeTab,
  onSelectTab,
  activeMember,
  itemCount,
  outCount,
  poolItemCount,
  isOffline = false,
  isSyncing = false,
  lastSyncedAt = null,
  onRetrySync,
  onOpenAdd,
  onOpenMenu,
}: DvdSidebarProps) {
  return (
    <aside className="hidden md:sticky md:top-0 md:flex md:h-screen md:w-64 md:shrink-0 md:flex-col md:border-r md:border-[var(--border-subtle)] md:bg-[var(--bg-card)] md:p-4 lg:w-72">
      {/* Brand + Hamburger Menu */}
      <div className="mb-5 space-y-2.5 px-1">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenMenu}
            aria-label="Ouvrir le menu"
            title="Basculer entre DVDthèque et Wishlist"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] text-zinc-800 dark:text-zinc-200 transition hover:border-[#f59e0b]/60 hover:text-[var(--text-primary)]"
          >
            <Menu className="h-5 w-5" />
          </button>
          <div className="min-w-0">
            <h1 className="truncate text-sm font-bold text-[var(--text-primary)]">
              DVDthèque Famille
            </h1>
            <p className="text-[11px] text-[var(--text-secondary)]">
              {itemCount} œuvre{itemCount > 1 ? 's' : ''}
              {outCount > 0 ? ` · ${outCount} sortie${outCount > 1 ? 's' : ''}` : ''}
            </p>
          </div>
        </div>
        {isOffline && (
          <DvdOfflineBadge
            lastSyncedAt={lastSyncedAt}
            isSyncing={isSyncing}
            onRetrySync={onRetrySync}
          />
        )}
      </div>

      {/* Bouton + Ajouter */}
      <button
        type="button"
        disabled={isOffline}
        title={isOffline ? DVD_OFFLINE_WRITE_MESSAGE : undefined}
        onClick={onOpenAdd}
        className={`mb-5 flex w-full items-center justify-center gap-2 rounded-2xl bg-[#f59e0b] py-2.5 text-sm font-bold text-black shadow-lg shadow-amber-500/20 transition active:scale-[0.98] hover:bg-amber-400 ${DVD_OFFLINE_DISABLED_CLASS}`}
      >
        <Plus className="h-4 w-4" strokeWidth={2.5} />
        Ajouter
      </button>

      {/* Navigation 5 onglets */}
      <nav aria-label="Navigation principale" className="mb-6 space-y-1">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelectTab(tab.id)}
              className={`flex w-full items-center justify-between gap-2 rounded-2xl px-3 py-2.5 text-left text-xs font-semibold transition ${
                isActive
                  ? 'border border-[#f59e0b]/40 bg-[#f59e0b]/15 text-amber-700 dark:text-[#f59e0b]'
                  : 'border border-transparent text-zinc-700 dark:text-zinc-300 hover:bg-[var(--bg-card)] hover:text-[var(--text-primary)]'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Icon className="h-4 w-4 shrink-0" />
                <span>{tab.label}</span>
              </span>

              {tab.id === 'shelves' && outCount > 0 && (
                <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-red-500 px-1.5 text-[10px] font-bold text-white">
                  {outCount}
                </span>
              )}

              {tab.id === 'random' && poolItemCount > 0 && (
                <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[#f59e0b] px-1.5 text-[10px] font-bold text-black">
                  {poolItemCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Rappel discret cliquable du membre actif -> Réglages */}
      <div className="mb-4">
        <p className="mb-1.5 px-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
          Compte actif
        </p>
        <button
          type="button"
          onClick={() => onSelectTab('settings')}
          className="flex w-full items-center justify-between gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-2.5 text-left transition hover:border-[#f59e0b]/60"
        >
          <span className="flex min-w-0 items-center gap-2">
            <span
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl text-black"
              style={{ backgroundColor: activeMember?.color ?? '#f59e0b' }}
            >
              <User className="h-3.5 w-3.5" />
            </span>
            <span className="truncate text-xs font-semibold text-[var(--text-primary)]">
              {activeMember?.name ?? 'Membre'}
            </span>
          </span>
          <span className="shrink-0 text-[10px] font-semibold text-amber-700 dark:text-[#f59e0b]">
            Changer
          </span>
        </button>
      </div>

      {/* Statut de stockage */}
      <div className="mt-auto rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-2.5">
        <div className="flex items-center gap-2 text-[11px] font-medium">
          {dvdStorageMode === 'supabase' ? (
            isOffline ? (
              <>
                <WifiOff className="h-3.5 w-3.5 shrink-0 text-amber-700 dark:text-amber-400" />
                <span className="truncate text-amber-700 dark:text-amber-400">
                  Hors ligne (cache local)
                </span>
              </>
            ) : (
              <>
                <Database className="h-3.5 w-3.5 shrink-0 text-amber-700 dark:text-[#f59e0b]" />
                <span className="truncate text-amber-700 dark:text-[#f59e0b]">Supabase connecté</span>
                {isSyncing && (
                  <Loader2
                    aria-label="Synchronisation en cours"
                    className="ml-auto h-3 w-3 shrink-0 animate-spin text-[var(--text-muted)]"
                  />
                )}
              </>
            )
          ) : (
            <>
              <HardDrive className="h-3.5 w-3.5 shrink-0 text-amber-700 dark:text-amber-400" />
              <span className="truncate text-amber-700 dark:text-amber-400">Mode local</span>
            </>
          )}
        </div>
        {dvdStorageMode === 'local' && (
          <p className="mt-0.5 text-[10px] text-[var(--text-muted)]">
            <code className="text-zinc-700 dark:text-zinc-300">dvd_local_db_v1</code>
          </p>
        )}
      </div>
    </aside>
  );
}
