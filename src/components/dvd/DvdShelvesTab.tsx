'use client';

import Link from 'next/link';
import { useMemo } from 'react';
import { AlertTriangle, Home, Layers, MapPin, Tv } from 'lucide-react';
import {
  buildRoomShelvesView,
  formatFrenchDateShort,
  formatLocationLabel,
  getOutEntries,
} from '@/lib/dvd/domain';
import type { DvdItemWithDetails, DvdLocation, DvdRoom } from '@/lib/dvd/types';

interface DvdShelvesTabProps {
  items: DvdItemWithDetails[];
  rooms: DvdRoom[];
  locations: DvdLocation[];
  onOpenSettings: () => void;
}

export function DvdShelvesTab({
  items,
  rooms,
  locations,
  onOpenSettings,
}: DvdShelvesTabProps) {
  const roomMap = useMemo(() => new Map(rooms.map((r) => [r.id, r])), [rooms]);
  const locationMap = useMemo(
    () => new Map(locations.map((l) => [l.id, l])),
    [locations],
  );

  const outEntries = useMemo(() => getOutEntries(items), [items]);
  const shelvesView = useMemo(
    () => buildRoomShelvesView(rooms, locations, items),
    [rooms, locations, items],
  );

  return (
    <div className="space-y-4">
      {/* Section prioritaire : Sortis / Prêtés / Manquants */}
      <section className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-sm dark:shadow-none p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span
              className={`flex h-8 w-8 items-center justify-center rounded-xl ${
                outEntries.length > 0
                  ? 'bg-red-500/15 text-red-600 dark:text-red-400'
                  : 'bg-[#10b981]/15 text-emerald-700 dark:text-[#10b981]'
              }`}
            >
              <AlertTriangle className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-[var(--text-primary)]">
                Sortis / Prêtés / Manquants
              </h2>
              <p className="text-[11px] text-[var(--text-secondary)]">
                {outEntries.length === 0
                  ? 'Tous vos disques physiques sont sur leurs étagères.'
                  : `${outEntries.length} élément${outEntries.length > 1 ? 's' : ''} hors étagère`}
              </p>
            </div>
          </div>
        </div>

        {outEntries.length > 0 && (
          <div className="space-y-2">
            {outEntries.map((entry) => (
              <Link
                key={entry.key}
                href={`/dvd/${encodeURIComponent(entry.item.id)}`}
                className="flex w-full items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2.5 text-left transition hover:border-[#f59e0b]/50"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-xs font-semibold text-[var(--text-primary)]">
                      {entry.item.title_fr}
                    </span>
                    {entry.season && (
                      <span className="shrink-0 rounded-md bg-zinc-200 dark:bg-zinc-800 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                        S{entry.season.season_number}
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                    {entry.status === 'loaned' ? (
                      <>
                        Prêté à{' '}
                        <strong className="text-zinc-800 dark:text-zinc-200">
                          {entry.loaned_to || 'non précisé'}
                        </strong>
                        {entry.loaned_at
                          ? ` · depuis ${formatFrenchDateShort(entry.loaned_at)}`
                          : ''}
                      </>
                    ) : (
                      'Introuvable'
                    )}
                  </div>
                  <div className="mt-0.5 text-[10px] text-[var(--text-muted)]">
                    Rangé :{' '}
                    {formatLocationLabel(
                      entry.location_id,
                      entry.shelf_level,
                      locationMap,
                      roomMap,
                    )}
                  </div>
                </div>

                <span
                  className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-bold ${
                    entry.status === 'missing'
                      ? 'bg-red-500/20 text-red-700 dark:text-red-300'
                      : 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                  }`}
                >
                  {entry.status === 'missing' ? 'Manquant' : 'Prêté'}
                </span>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* Pièces -> Étagères -> Étages */}
      {shelvesView.roomGroups.length === 0 ? (
        <section className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-sm dark:shadow-none p-6 text-center">
          <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-[#f59e0b]/15 text-amber-700 dark:text-[#f59e0b]">
            <Layers className="h-5 w-5" />
          </div>
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            Aucune étagère configurée
          </h3>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Créez vos pièces (Salon, Bureau…) et vos étagères avec leur nombre
            d&apos;étages dans Réglages.
          </p>
          <button
            type="button"
            onClick={onOpenSettings}
            className="mt-4 rounded-2xl bg-[#f59e0b] px-4 py-2 text-xs font-bold text-black"
          >
            Configurer mes pièces &amp; étagères
          </button>
        </section>
      ) : (
        <div className="space-y-5">
          {shelvesView.roomGroups.map((group) => (
            <section
              key={group.room?.id ?? '__no_room__'}
              className="space-y-3"
            >
              {/* En-tête Pièce (affiché dès qu'au moins une pièce existe) */}
              {rooms.length > 0 && (
                <div className="flex items-center justify-between px-1">
                  <div className="flex items-center gap-2">
                    <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-[#f59e0b]/15 text-amber-700 dark:text-[#f59e0b]">
                      <Home className="h-3.5 w-3.5" />
                    </span>
                    <h2 className="text-sm font-bold text-[var(--text-primary)]">
                      {group.label}
                    </h2>
                  </div>
                  <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-0.5 text-[10px] font-semibold text-[var(--text-secondary)]">
                    {group.locationViews.length} étagère
                    {group.locationViews.length > 1 ? 's' : ''} ·{' '}
                    {group.totalCount} titre{group.totalCount > 1 ? 's' : ''}
                  </span>
                </div>
              )}

              {group.locationViews.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-[var(--border-subtle)] bg-white/80 dark:bg-[#121216]/60 px-4 py-4 text-center text-xs italic text-[var(--text-muted)]">
                  Aucune étagère associée à cette pièce.
                </div>
              ) : (
                <div className="space-y-4">
                  {group.locationViews.map(({ location, totalCount, levels }) => (
                    <div
                      key={location.id}
                      className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-sm dark:shadow-none p-4"
                    >
                      <div className="mb-3 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#f59e0b]/15 text-amber-700 dark:text-[#f59e0b]">
                            <MapPin className="h-4 w-4" />
                          </span>
                          <div>
                            <h3 className="text-sm font-bold text-[var(--text-primary)]">
                              {location.name}
                            </h3>
                            <p className="text-[11px] text-[var(--text-secondary)]">
                              {location.shelf_count} étage
                              {location.shelf_count > 1 ? 's' : ''} ·{' '}
                              {totalCount} titre{totalCount > 1 ? 's' : ''}
                            </p>
                          </div>
                        </div>
                      </div>

                      <div className="space-y-2.5">
                        {levels.map((lvl) => (
                          <div
                            key={lvl.label}
                            className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5"
                          >
                            <div className="mb-2 flex items-center justify-between px-1">
                              <span className="text-[11px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                                {lvl.label}
                              </span>
                              <span className="rounded-full bg-zinc-100 dark:bg-zinc-900 px-2 py-0.5 text-[10px] font-semibold text-[var(--text-secondary)]">
                                {lvl.placements.length}
                              </span>
                            </div>

                            {lvl.placements.length === 0 ? (
                              <p className="px-1 py-1 text-[11px] italic text-zinc-400 dark:text-zinc-600">
                                Étage vide
                              </p>
                            ) : (
                              <div className="flex flex-wrap gap-1.5">
                                {lvl.placements.map((pl) => (
                                  <Link
                                    key={pl.key}
                                    href={`/dvd/${encodeURIComponent(pl.item.id)}`}
                                    className={`inline-flex max-w-full items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-left text-xs font-medium transition active:scale-[0.98] ${
                                      pl.status === 'missing'
                                        ? 'border-red-500/50 bg-red-500/10 text-red-800 dark:text-red-200'
                                        : pl.status === 'loaned'
                                          ? 'border-amber-500/50 bg-amber-500/10 text-amber-800 dark:text-amber-200'
                                          : 'border-[var(--border-subtle)] bg-[var(--bg-card)] text-zinc-800 dark:text-zinc-200 hover:border-[#f59e0b]/40'
                                    }`}
                                  >
                                    {pl.item.media_type === 'series' && (
                                      <Tv className="h-3 w-3 shrink-0 text-amber-700 dark:text-[#f59e0b]" />
                                    )}
                                    <span className="truncate">
                                      {pl.item.title_fr}
                                    </span>
                                    {pl.season && (
                                      <span className="shrink-0 text-[10px] text-amber-700 dark:text-amber-300">
                                        S{pl.season.season_number}
                                      </span>
                                    )}
                                    {pl.status !== 'on_shelf' && (
                                      <span className="shrink-0 text-[9px] font-bold uppercase opacity-80">
                                        (
                                        {pl.status === 'missing'
                                          ? 'manq.'
                                          : 'prêté'}
                                        )
                                      </span>
                                    )}
                                  </Link>
                                ))}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          ))}
        </div>
      )}

      {/* Physiques non rangés */}
      {shelvesView.unassignedPhysicalItems.length > 0 && (
        <section className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-sm dark:shadow-none p-4">
          <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
            Physiques sans étagère ({shelvesView.unassignedPhysicalItems.length}
            )
          </h3>
          <div className="flex flex-wrap gap-1.5">
            {shelvesView.unassignedPhysicalItems.map((pl) => (
              <Link
                key={pl.key}
                href={`/dvd/${encodeURIComponent(pl.item.id)}`}
                className="inline-flex max-w-full items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs text-zinc-700 dark:text-zinc-300 hover:border-[#f59e0b]/40"
              >
                <span className="truncate">{pl.item.title_fr}</span>
                {pl.season && (
                  <span className="shrink-0 text-[10px] text-amber-700 dark:text-amber-300">
                    S{pl.season.season_number}
                  </span>
                )}
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
