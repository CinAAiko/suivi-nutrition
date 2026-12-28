'use client';

import {
  Check,
  Database,
  Flame,
  HardDrive,
  TrendingUp,
  User,
  Utensils,
  X,
} from 'lucide-react';
import type { ActiveModule, Profile } from '@/types';
import { ThemeToggle } from '@/components/ThemeToggle';
import { storageMode } from '@/lib/dataStore';

interface NavigationDrawerProps {
  open: boolean;
  onClose: () => void;
  profiles: Profile[];
  activeProfileId: string;
  onSelectProfile: (id: string) => void;
  activeModule: ActiveModule;
  onSelectModule: (mod: ActiveModule) => void;
}

export function NavigationDrawer({
  open,
  onClose,
  profiles,
  activeProfileId,
  onSelectProfile,
  activeModule,
  onSelectModule,
}: NavigationDrawerProps) {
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
            <h2 className="text-base font-bold text-[var(--text-primary)]">Menu</h2>
            <p className="text-[11px] text-[var(--text-secondary)]">Suivi Famille · 2 profils</p>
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

        {/* Sélecteur rapide de profil */}
        <div className="mb-6">
          <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Profil actif
          </p>
          <div className="space-y-2">
            {profiles.map((profile) => {
              const isActive = profile.id === activeProfileId;
              return (
                <button
                  key={profile.id}
                  type="button"
                  onClick={() => {
                    onSelectProfile(profile.id);
                    onClose();
                  }}
                  className={`flex w-full items-center justify-between rounded-2xl border px-3.5 py-2.5 text-left transition ${
                    isActive
                      ? 'border-[#10b981]/50 bg-[#10b981]/10 text-[var(--text-primary)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-card)] text-zinc-700 dark:text-zinc-300 hover:border-[var(--border-strong)]'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <span
                      className={`flex h-8 w-8 items-center justify-center rounded-xl ${
                        isActive
                          ? 'bg-[#10b981] text-black'
                          : 'bg-zinc-200 dark:bg-zinc-800 text-[var(--text-secondary)]'
                      }`}
                    >
                      <User className="h-4 w-4" />
                    </span>
                    <div>
                      <div className="text-sm font-semibold">{profile.name}</div>
                      <div className="text-[11px] text-[var(--text-secondary)]">
                        {profile.current_weight_kg
                          ? `${profile.current_weight_kg} kg`
                          : 'Poids non défini'}
                      </div>
                    </div>
                  </div>
                  {isActive && <Check className="h-4 w-4 text-emerald-700 dark:text-[#10b981]" />}
                </button>
              );
            })}
          </div>
          <p className="mt-2 text-[10px] leading-snug text-[var(--text-muted)]">
            Catalogue d&apos;aliments &amp; recettes partagés. Repas, pesées et
            Quête séparés par profil.
          </p>
        </div>

        {/* Sélecteur de module */}
        <div className="mb-6">
          <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Modules
          </p>
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => {
                onSelectModule('nutrition');
                onClose();
              }}
              className={`flex w-full items-center gap-3 rounded-2xl border px-3.5 py-3 text-left transition ${
                activeModule === 'nutrition'
                  ? 'border-[#10b981]/60 bg-[#10b981]/15 text-[var(--text-primary)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-card)] text-zinc-700 dark:text-zinc-300 hover:border-[var(--border-strong)]'
              }`}
            >
              <span
                className={`flex h-9 w-9 items-center justify-center rounded-xl ${
                  activeModule === 'nutrition'
                    ? 'bg-[#10b981] text-black'
                    : 'bg-zinc-200 dark:bg-zinc-800 text-emerald-700 dark:text-[#10b981]'
                }`}
              >
                <Utensils className="h-4 w-4" />
              </span>
              <div>
                <div className="text-sm font-semibold">Suivi Alimentaire</div>
                <div className="text-[11px] text-[var(--text-secondary)]">
                  Repas, recettes &amp; historique
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                onSelectModule('quest');
                onClose();
              }}
              className={`flex w-full items-center gap-3 rounded-2xl border px-3.5 py-3 text-left transition ${
                activeModule === 'quest'
                  ? 'border-[#f97316]/60 bg-[#f97316]/15 text-[var(--text-primary)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-card)] text-zinc-700 dark:text-zinc-300 hover:border-[var(--border-strong)]'
              }`}
            >
              <span
                className={`flex h-9 w-9 items-center justify-center rounded-xl ${
                  activeModule === 'quest'
                    ? 'bg-[#f97316] text-black'
                    : 'bg-zinc-200 dark:bg-zinc-800 text-orange-600 dark:text-[#f97316]'
                }`}
              >
                <Flame className="h-4 w-4" />
              </span>
              <div>
                <div className="text-sm font-semibold">Quête Déficit &amp; Poids</div>
                <div className="text-[11px] text-[var(--text-secondary)]">
                  Déficit cumulé &amp; paliers 1 kg
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                onSelectModule('trends');
                onClose();
              }}
              className={`flex w-full items-center gap-3 rounded-2xl border px-3.5 py-3 text-left transition ${
                activeModule === 'trends'
                  ? 'border-[#38bdf8]/60 bg-[#38bdf8]/15 text-[var(--text-primary)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-card)] text-zinc-700 dark:text-zinc-300 hover:border-[var(--border-strong)]'
              }`}
            >
              <span
                className={`flex h-9 w-9 items-center justify-center rounded-xl ${
                  activeModule === 'trends'
                    ? 'bg-[#38bdf8] text-black'
                    : 'bg-zinc-200 dark:bg-zinc-800 text-sky-700 dark:text-[#38bdf8]'
                }`}
              >
                <TrendingUp className="h-4 w-4" />
              </span>
              <div>
                <div className="text-sm font-semibold">Tendances</div>
                <div className="text-[11px] text-[var(--text-secondary)]">
                  Déficit, macros &amp; poids
                </div>
              </div>
            </button>
          </div>
        </div>

        {/* Apparence */}
        <div className="mt-auto mb-3 space-y-2">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Apparence
          </p>
          <ThemeToggle />
        </div>

        {/* Statut stockage */}
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3.5 py-3 shadow-sm dark:shadow-none">
          <div className="flex items-center gap-2 text-xs font-medium">
            {storageMode === 'supabase' ? (
              <>
                <Database className="h-4 w-4 text-emerald-700 dark:text-[#10b981]" />
                <span className="text-emerald-700 dark:text-[#10b981]">Supabase connecté</span>
              </>
            ) : (
              <>
                <HardDrive className="h-4 w-4 text-amber-700 dark:text-amber-400" />
                <span className="text-amber-700 dark:text-amber-400">Mode local (localStorage)</span>
              </>
            )}
          </div>
          {storageMode === 'local' && (
            <p className="mt-1 text-[10px] leading-snug text-[var(--text-muted)]">
              Renseignez <code className="text-zinc-700 dark:text-zinc-300">NEXT_PUBLIC_SUPABASE_URL</code>{' '}
              et <code className="text-zinc-700 dark:text-zinc-300">NEXT_PUBLIC_SUPABASE_ANON_KEY</code>{' '}
              pour activer la synchro cloud famille.
            </p>
          )}
        </div>
      </aside>
    </div>
  );
}
