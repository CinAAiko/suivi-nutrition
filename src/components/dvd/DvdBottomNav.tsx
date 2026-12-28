'use client';

import { Dices, Film, Layers, ListChecks, Settings } from 'lucide-react';
import type { DvdTab } from '@/lib/dvd/types';

interface DvdBottomNavProps {
  activeTab: DvdTab;
  onSelectTab: (tab: DvdTab) => void;
  outCount: number;
  poolItemCount: number;
}

const TABS: Array<{ id: DvdTab; label: string; icon: typeof Film }> = [
  { id: 'collection', label: 'Collection', icon: Film },
  { id: 'shelves', label: 'Étagères', icon: Layers },
  { id: 'random', label: 'Hasard', icon: Dices },
  { id: 'lists', label: 'Listes', icon: ListChecks },
  { id: 'settings', label: 'Réglages', icon: Settings },
];

export function DvdBottomNav({
  activeTab,
  onSelectTab,
  outCount,
  poolItemCount,
}: DvdBottomNavProps) {
  return (
    <nav className="pointer-events-none fixed inset-x-0 bottom-0 z-40 px-2 pb-[calc(env(safe-area-inset-bottom)+1rem)] md:hidden">
      <div className="pointer-events-auto mx-auto flex max-w-md items-center justify-between gap-0.5 rounded-3xl border border-[var(--border-subtle)] bg-white/85 p-1 shadow-lg shadow-black/10 backdrop-blur-md dark:bg-[#121216]/85 dark:shadow-2xl dark:shadow-black/60">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelectTab(tab.id)}
              className={`relative flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-2xl px-1 py-2 text-[10px] font-medium leading-tight transition ${
                isActive
                  ? 'bg-[#f59e0b]/15 text-[#f59e0b]'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="max-w-full truncate">{tab.label}</span>
              {tab.id === 'shelves' && outCount > 0 && (
                <span className="absolute right-1 top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-red-500 px-1 text-[9px] font-bold text-white">
                  {outCount}
                </span>
              )}
              {tab.id === 'random' && poolItemCount > 0 && (
                <span className="absolute right-1 top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#f59e0b] px-1 text-[9px] font-bold text-black">
                  {poolItemCount}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
