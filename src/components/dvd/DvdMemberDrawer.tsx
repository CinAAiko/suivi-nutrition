'use client';

import { Check, Database, HardDrive, User, X } from 'lucide-react';
import { dvdStorageMode } from '@/lib/dvd/dataStore';
import type { DvdMember } from '@/lib/dvd/types';

interface DvdMemberDrawerProps {
  open: boolean;
  onClose: () => void;
  members: DvdMember[];
  activeMemberId: string;
  onSelectMember: (id: string) => void;
  itemCount: number;
  outCount: number;
}

export function DvdMemberDrawer({
  open,
  onClose,
  members,
  activeMemberId,
  onSelectMember,
  itemCount,
  outCount,
}: DvdMemberDrawerProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex">
      <button
        type="button"
        aria-label="Fermer le menu"
        onClick={onClose}
        className="fixed inset-0 bg-black/70 backdrop-blur-sm"
      />
      <aside className="relative z-10 flex h-full w-80 max-w-[85vw] flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-card)] p-5 shadow-2xl safe-pt safe-pb">
        <div className="mb-6 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-[var(--text-primary)]">DVDthèque</h2>
            <p className="text-[11px] text-[var(--text-secondary)]">
              {itemCount} œuvre{itemCount > 1 ? 's' : ''}
              {outCount > 0 ? ` · ${outCount} sortie${outCount > 1 ? 's' : ''}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mb-6">
          <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Membre actif ({members.length} profils)
          </p>
          <div className="space-y-2">
            {members.map((member) => {
              const isActive = member.id === activeMemberId;
              return (
                <button
                  key={member.id}
                  type="button"
                  onClick={() => {
                    onSelectMember(member.id);
                    onClose();
                  }}
                  className={`flex w-full items-center justify-between rounded-2xl border px-3.5 py-2.5 text-left transition ${
                    isActive
                      ? 'border-[#f59e0b]/60 bg-[#f59e0b]/12 text-[var(--text-primary)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-card)] text-zinc-700 dark:text-zinc-300 hover:border-[var(--border-strong)]'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <span
                      className="flex h-8 w-8 items-center justify-center rounded-xl text-black"
                      style={{ backgroundColor: member.color }}
                    >
                      <User className="h-4 w-4" />
                    </span>
                    <div>
                      <div className="text-sm font-semibold">{member.name}</div>
                      <div className="text-[11px] text-[var(--text-secondary)]">
                        {isActive ? 'Sélectionné' : 'Basculer vers ce profil'}
                      </div>
                    </div>
                  </div>
                  {isActive && <Check className="h-4 w-4 text-amber-700 dark:text-[#f59e0b]" />}
                </button>
              );
            })}
          </div>
          <p className="mt-2.5 text-[10px] leading-snug text-[var(--text-muted)]">
            La collection et les étagères sont partagées. Les visionnages et le
            filtre « Non vu par moi » suivent le membre actif (mémorisé sur cet
            appareil).
          </p>
        </div>

        <div className="mt-auto rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3.5 py-3">
          <div className="flex items-center gap-2 text-xs font-medium">
            {dvdStorageMode === 'supabase' ? (
              <>
                <Database className="h-4 w-4 text-amber-700 dark:text-[#f59e0b]" />
                <span className="text-amber-700 dark:text-[#f59e0b]">Supabase connecté</span>
              </>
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
