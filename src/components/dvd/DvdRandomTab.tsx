'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import {
  Check,
  Dices,
  ExternalLink,
  Eye,
  ListChecks,
  MapPin,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import {
  buildFamilyPoolSummary,
  filterRandomCandidates,
  formatDuration,
  formatLocationLabel,
  normalizeSearchText,
  pickFromFamilyPool,
  pickRandomItem,
  type CatalogSuggestions,
} from '@/lib/dvd/domain';
import {
  DVD_FORMATS,
  type DvdFormat,
  type DvdItemWithDetails,
  type DvdLocation,
  type DvdMember,
  type DvdPoolDrawMode,
  type DvdRandomCriteria,
  type DvdRandomPoolEntry,
  type DvdRoom,
} from '@/lib/dvd/types';
import { DvdPoster } from './DvdPoster';

interface DvdRandomTabProps {
  items: DvdItemWithDetails[];
  rooms: DvdRoom[];
  locations: DvdLocation[];
  members: DvdMember[];
  activeMember: DvdMember | null;
  randomPool: DvdRandomPoolEntry[];
  suggestions: CatalogSuggestions;
  onAddToPool: (itemId: string) => Promise<void>;
  onRemoveFromPool: (itemId: string) => Promise<void>;
  onClearMemberPool: () => Promise<void>;
  onClearAllPool: () => Promise<void>;
  onQuickLogWatch: (itemId: string) => Promise<void>;
  onOpenLogWatchModal: (item: DvdItemWithDetails) => void;
}

export function DvdRandomTab({
  items,
  rooms,
  locations,
  members,
  activeMember,
  randomPool,
  suggestions,
  onAddToPool,
  onRemoveFromPool,
  onClearMemberPool,
  onClearAllPool,
  onQuickLogWatch,
  onOpenLogWatchModal,
}: DvdRandomTabProps) {
  const [mode, setMode] = useState<'criteria' | 'family'>('family');
  const [drawMode, setDrawMode] = useState<DvdPoolDrawMode>('fair');
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  // Criteria state
  const [criteria, setCriteria] = useState<DvdRandomCriteria>({
    mediaType: 'any',
    genres: [],
    languages: [],
    format: '',
    maxDurationMin: null,
    includeStreaming: true,
    unwatchedByMemberIds: activeMember ? [activeMember.id] : [],
  });
  const [maxDurationInput, setMaxDurationInput] = useState('');

  // Family pool search
  const [poolQuery, setPoolQuery] = useState('');
  const [busy, setBusy] = useState(false);

  // Result state
  const [pickedItemId, setPickedItemId] = useState<string | null>(null);

  const roomMap = useMemo(() => new Map(rooms.map((r) => [r.id, r])), [rooms]);
  const locationMap = useMemo(
    () => new Map(locations.map((l) => [l.id, l])),
    [locations],
  );
  const memberMap = useMemo(
    () => new Map(members.map((m) => [m.id, m])),
    [members],
  );

  const eligibleByCriteria = useMemo(
    () => filterRandomCandidates(items, criteria),
    [items, criteria],
  );

  const poolSummary = useMemo(
    () => buildFamilyPoolSummary(randomPool, items, members),
    [randomPool, items, members],
  );

  const activeMemberPoolItemIds = useMemo(() => {
    const set = new Set<string>();
    if (!activeMember) return set;
    for (const p of randomPool) {
      if (p.member_id === activeMember.id) set.add(p.item_id);
    }
    return set;
  }, [randomPool, activeMember]);

  const poolSearchResults = useMemo(() => {
    const q = normalizeSearchText(poolQuery);
    if (!q) return [];
    return items
      .filter((it) => !activeMemberPoolItemIds.has(it.id))
      .filter((it) =>
        normalizeSearchText(
          `${it.title_fr} ${it.title_original ?? ''} ${it.director ?? ''}`,
        ).includes(q),
      )
      .slice(0, 6);
  }, [items, poolQuery, activeMemberPoolItemIds]);

  const pickedItem = useMemo(
    () => items.find((it) => it.id === pickedItemId) ?? null,
    [items, pickedItemId],
  );

  const pickedPoolMembers = useMemo(() => {
    if (!pickedItem) return [];
    const entry = poolSummary.entries.find((e) => e.item.id === pickedItem.id);
    if (!entry) return [];
    return entry.memberIds
      .map((id) => memberMap.get(id))
      .filter((m): m is DvdMember => Boolean(m));
  }, [pickedItem, poolSummary.entries, memberMap]);

  const toggleInArray = (arr: string[], value: string): string[] =>
    arr.includes(value) ? arr.filter((v) => v !== value) : [...arr, value];

  const handleDrawCriteria = () => {
    const picked = pickRandomItem(eligibleByCriteria, pickedItemId);
    setPickedItemId(picked?.id ?? null);
  };

  const handleDrawFamilyPool = () => {
    const picked = pickFromFamilyPool(
      poolSummary.entries,
      drawMode,
      pickedItemId,
    );
    setPickedItemId(picked?.id ?? null);
  };

  const handleReroll = () => {
    if (mode === 'criteria') handleDrawCriteria();
    else handleDrawFamilyPool();
  };

  const activeMemberCount = activeMember
    ? (poolSummary.memberCounts.find((mc) => mc.member.id === activeMember.id)
        ?.count ?? 0)
    : 0;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      {/* Sélecteur de mode */}
      <div className="grid grid-cols-2 gap-1.5 rounded-3xl border border-[#27272a] bg-[#121216] p-1.5">
        <button
          type="button"
          onClick={() => {
            setMode('family');
            setPickedItemId(null);
          }}
          className={`inline-flex items-center justify-center gap-1.5 rounded-2xl py-2.5 text-xs font-semibold transition ${
            mode === 'family'
              ? 'bg-[#f59e0b] text-black'
              : 'text-zinc-400 hover:text-white'
          }`}
        >
          <ListChecks className="h-3.5 w-3.5" />
          Sélection famille ({poolSummary.entries.length})
        </button>
        <button
          type="button"
          onClick={() => {
            setMode('criteria');
            setPickedItemId(null);
          }}
          className={`inline-flex items-center justify-center gap-1.5 rounded-2xl py-2.5 text-xs font-semibold transition ${
            mode === 'criteria'
              ? 'bg-[#f59e0b] text-black'
              : 'text-zinc-400 hover:text-white'
          }`}
        >
          <Sparkles className="h-3.5 w-3.5" />
          Par critères
        </button>
      </div>

      {mode === 'criteria' ? (
        <section className="space-y-4 rounded-3xl border border-[#27272a] bg-[#121216] p-4">
          {/* Type */}
          <div>
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              Type d&apos;œuvre
            </p>
            <div className="grid grid-cols-3 gap-1.5">
              {[
                { id: 'any' as const, label: 'Peu importe' },
                { id: 'movie' as const, label: 'Film' },
                { id: 'series' as const, label: 'Série' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() =>
                    setCriteria({ ...criteria, mediaType: opt.id })
                  }
                  className={`rounded-2xl border py-2 text-xs font-semibold transition ${
                    criteria.mediaType === opt.id
                      ? 'border-[#f59e0b]/60 bg-[#f59e0b]/20 text-amber-200'
                      : 'border-[#27272a] bg-zinc-950 text-zinc-400'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Genres */}
          {suggestions.genres.length > 0 && (
            <div>
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Genre(s)
              </p>
              <div className="flex flex-wrap gap-1.5">
                {suggestions.genres.map((g) => {
                  const active = criteria.genres.includes(g);
                  return (
                    <button
                      key={g}
                      type="button"
                      onClick={() =>
                        setCriteria({
                          ...criteria,
                          genres: toggleInArray(criteria.genres, g),
                        })
                      }
                      className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                        active
                          ? 'border-[#f59e0b]/60 bg-[#f59e0b] text-black'
                          : 'border-[#27272a] bg-zinc-950 text-zinc-300'
                      }`}
                    >
                      {g}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Langues */}
          {suggestions.languages.length > 0 && (
            <div>
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Langue(s)
              </p>
              <div className="flex flex-wrap gap-1.5">
                {suggestions.languages.map((lang) => {
                  const active = criteria.languages.includes(lang);
                  return (
                    <button
                      key={lang}
                      type="button"
                      onClick={() =>
                        setCriteria({
                          ...criteria,
                          languages: toggleInArray(criteria.languages, lang),
                        })
                      }
                      className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                        active
                          ? 'border-[#f59e0b]/60 bg-[#f59e0b] text-black'
                          : 'border-[#27272a] bg-zinc-950 text-zinc-300'
                      }`}
                    >
                      {lang}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Format & Durée max */}
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Format
              </label>
              <select
                value={criteria.format}
                onChange={(e) =>
                  setCriteria({
                    ...criteria,
                    format: e.target.value as '' | DvdFormat,
                  })
                }
                className="w-full rounded-2xl border border-[#27272a] bg-zinc-950 px-3 py-2 text-[16px] text-white focus:border-[#f59e0b] focus:outline-none"
              >
                <option value="">Tous</option>
                {DVD_FORMATS.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Durée max (min)
              </label>
              <input
                type="number"
                inputMode="numeric"
                min={1}
                value={maxDurationInput}
                onChange={(e) => {
                  const val = e.target.value;
                  setMaxDurationInput(val);
                  const n = Number.parseInt(val, 10);
                  setCriteria({
                    ...criteria,
                    maxDurationMin: Number.isFinite(n) && n > 0 ? n : null,
                  });
                }}
                placeholder="ex. 120"
                className="w-full rounded-2xl border border-[#27272a] bg-zinc-950 px-3 py-2 text-[16px] text-white placeholder:text-zinc-500 focus:border-[#f59e0b] focus:outline-none"
              />
            </div>
          </div>

          {/* Inclure Streaming */}
          <label className="flex cursor-pointer items-center justify-between rounded-2xl border border-[#27272a] bg-zinc-950 px-3.5 py-2.5">
            <span className="text-xs font-medium text-zinc-200">
              Inclure les œuvres en Streaming uniquement
            </span>
            <input
              type="checkbox"
              checked={criteria.includeStreaming}
              onChange={(e) =>
                setCriteria({ ...criteria, includeStreaming: e.target.checked })
              }
              className="h-4 w-4 accent-[#f59e0b]"
            />
          </label>

          {/* Non vu par (multi-sélection) */}
          <div>
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              Non vu par
            </p>
            <div className="flex flex-wrap gap-1.5">
              {members.map((member) => {
                const active = criteria.unwatchedByMemberIds.includes(member.id);
                return (
                  <button
                    key={member.id}
                    type="button"
                    onClick={() =>
                      setCriteria({
                        ...criteria,
                        unwatchedByMemberIds: toggleInArray(
                          criteria.unwatchedByMemberIds,
                          member.id,
                        ),
                      })
                    }
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                      active
                        ? 'border-[#f59e0b]/60 bg-[#f59e0b]/20 text-white'
                        : 'border-[#27272a] bg-zinc-950 text-zinc-400'
                    }`}
                  >
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: member.color }}
                    />
                    {member.name}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Compteur & bouton Tirer au sort */}
          <div className="space-y-2 pt-1">
            <p className="text-center text-xs text-zinc-400">
              <strong className="text-[#f59e0b]">
                {eligibleByCriteria.length}
              </strong>{' '}
              œuvre{eligibleByCriteria.length > 1 ? 's' : ''} éligible
              {eligibleByCriteria.length > 1 ? 's' : ''}
            </p>
            <button
              type="button"
              disabled={eligibleByCriteria.length === 0}
              onClick={handleDrawCriteria}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#f59e0b] py-3 text-sm font-bold text-black transition active:scale-[0.98] disabled:opacity-40"
            >
              <Dices className="h-4 w-4" />
              Tirer au sort
            </button>
          </div>
        </section>
      ) : (
        /* Mode Sélection famille collaboratif */
        <section className="space-y-4 rounded-3xl border border-[#27272a] bg-[#121216] p-4">
          {/* Compteurs par membre */}
          <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-[#27272a] bg-zinc-950/70 px-3 py-2.5">
            {poolSummary.memberCounts.map(({ member, count }) => (
              <span
                key={member.id}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#27272a] bg-[#121216] px-2.5 py-1 text-[11px] font-medium text-zinc-200"
              >
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: member.color }}
                />
                <span>{member.name}</span>
                <strong className="text-[#f59e0b]">{count}</strong>
              </span>
            ))}
          </div>

          {/* Recherche rapide pour ajouter au pool du membre actif */}
          {activeMember && (
            <div className="space-y-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                <input
                  type="search"
                  inputMode="search"
                  value={poolQuery}
                  onChange={(e) => setPoolQuery(e.target.value)}
                  placeholder={`Ajouter un titre pour ${activeMember.name}…`}
                  className="w-full rounded-2xl border border-[#27272a] bg-zinc-950 py-2.5 pl-9 pr-9 text-[16px] text-white placeholder:text-zinc-500 focus:border-[#f59e0b] focus:outline-none"
                />
                {poolQuery && (
                  <button
                    type="button"
                    aria-label="Effacer la recherche"
                    onClick={() => setPoolQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-zinc-400 hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>

              {poolSearchResults.length > 0 && (
                <div className="space-y-1.5 rounded-2xl border border-[#27272a] bg-zinc-950/60 p-2">
                  {poolSearchResults.map((it) => (
                    <button
                      key={it.id}
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          await onAddToPool(it.id);
                          setPoolQuery('');
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="flex w-full items-center justify-between gap-2 rounded-xl border border-[#27272a] bg-[#121216] px-3 py-2 text-left text-xs text-zinc-200 hover:border-[#f59e0b]/50"
                    >
                      <span className="truncate font-medium">
                        {it.title_fr}
                        {it.year ? (
                          <span className="ml-1.5 text-zinc-500">
                            ({it.year})
                          </span>
                        ) : null}
                      </span>
                      <Plus className="h-4 w-4 shrink-0 text-[#f59e0b]" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Option Tirage équitable vs Bonus doublon */}
          <div className="space-y-1.5">
            <div className="grid grid-cols-2 gap-1.5 rounded-2xl border border-[#27272a] bg-zinc-950 p-1">
              <button
                type="button"
                onClick={() => setDrawMode('fair')}
                className={`rounded-xl py-2 text-xs font-semibold transition ${
                  drawMode === 'fair'
                    ? 'bg-[#f59e0b]/25 text-amber-200'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Tirage équitable
              </button>
              <button
                type="button"
                onClick={() => setDrawMode('weighted')}
                className={`rounded-xl py-2 text-xs font-semibold transition ${
                  drawMode === 'weighted'
                    ? 'bg-[#f59e0b]/25 text-amber-200'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Bonus doublon
              </button>
            </div>
            <p className="px-1 text-[10px] text-zinc-500">
              {drawMode === 'fair'
                ? 'Chaque œuvre unique a exactement la même probabilité.'
                : 'Une œuvre ajoutée par plusieurs membres obtient un poids proportionnel.'}
            </p>
          </div>

          {/* Liste partagée du pool */}
          {poolSummary.entries.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#27272a] bg-zinc-950/50 px-4 py-8 text-center">
              <p className="text-xs font-semibold text-zinc-300">
                La sélection famille est vide
              </p>
              <p className="mt-1 text-[11px] text-zinc-500">
                Ajoutez des films ou séries depuis la barre de recherche
                ci-dessus, une carte dans Collection ou une fiche détail.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {poolSummary.entries.map(({ item, memberIds, weight }) => {
                const isMine = Boolean(
                  activeMember && memberIds.includes(activeMember.id),
                );
                return (
                  <div
                    key={item.id}
                    className="flex items-center gap-3 rounded-2xl border border-[#27272a] bg-zinc-950/70 p-2.5"
                  >
                    <Link
                      href={`/dvd/${encodeURIComponent(item.id)}`}
                      className="w-11 shrink-0 overflow-hidden rounded-xl border border-[#27272a]"
                    >
                      <DvdPoster
                        posterUrl={item.poster_url}
                        title={item.title_fr}
                        mediaType={item.media_type}
                        year={item.year}
                        compact
                      />
                    </Link>

                    <div className="min-w-0 flex-1">
                      <Link
                        href={`/dvd/${encodeURIComponent(item.id)}`}
                        className="flex max-w-full items-center gap-1.5 text-left"
                      >
                        <span className="truncate text-xs font-bold text-white hover:text-amber-200">
                          {item.title_fr}
                        </span>
                        {drawMode === 'weighted' && weight > 1 && (
                          <span className="shrink-0 rounded-full bg-[#f59e0b]/20 px-1.5 py-0.5 text-[10px] font-bold text-[#f59e0b]">
                            ×{weight}
                          </span>
                        )}
                      </Link>
                      <p className="text-[10px] text-zinc-500">
                        {[
                          item.media_type === 'series' ? 'Série' : 'Film',
                          item.year,
                          formatDuration(item.duration_min),
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {memberIds.map((mId) => {
                          const m = memberMap.get(mId);
                          if (!m) return null;
                          return (
                            <span
                              key={mId}
                              className="inline-flex items-center gap-1 rounded-full border border-[#27272a] bg-[#121216] px-2 py-0.5 text-[10px] font-medium text-zinc-200"
                            >
                              <span
                                className="h-2 w-2 rounded-full"
                                style={{ backgroundColor: m.color }}
                              />
                              {m.name}
                            </span>
                          );
                        })}
                      </div>
                    </div>

                    {activeMember && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          setBusy(true);
                          try {
                            if (isMine) await onRemoveFromPool(item.id);
                            else await onAddToPool(item.id);
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className={`shrink-0 rounded-xl border px-2.5 py-1.5 text-[10px] font-bold transition ${
                          isMine
                            ? 'border-red-500/35 bg-red-500/10 text-red-300 hover:bg-red-500/20'
                            : 'border-[#f59e0b]/45 bg-[#f59e0b]/15 text-amber-200 hover:bg-[#f59e0b]/25'
                        }`}
                      >
                        {isMine ? 'Retirer' : '+ Moi'}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Boutons d'action */}
          <div className="space-y-2 pt-1">
            <button
              type="button"
              disabled={poolSummary.entries.length === 0}
              onClick={handleDrawFamilyPool}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#f59e0b] py-3 text-sm font-bold text-black transition active:scale-[0.98] disabled:opacity-40"
            >
              <Dices className="h-4 w-4" />
              Tirer au sort parmi la sélection
            </button>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={!activeMember || activeMemberCount === 0 || busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await onClearMemberPool();
                    setPickedItemId(null);
                  } finally {
                    setBusy(false);
                  }
                }}
                className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-[#27272a] bg-zinc-900 py-2 text-xs font-semibold text-zinc-300 disabled:opacity-40"
              >
                <X className="h-3.5 w-3.5" />
                Vider ma sélection
              </button>
              <button
                type="button"
                disabled={poolSummary.entries.length === 0 || busy}
                onClick={() => setConfirmClearAll(true)}
                className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-red-500/35 bg-red-500/10 py-2 text-xs font-semibold text-red-300 disabled:opacity-40"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Tout vider
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Résultat du tirage */}
      {pickedItem && (
        <section className="rounded-3xl border border-[#f59e0b]/60 bg-gradient-to-br from-[#1b1710] to-[#121216] p-4 shadow-xl shadow-black/40">
          <div className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#f59e0b]">
            <Sparkles className="h-4 w-4" />
            Ce soir, on regarde…
          </div>

          <div className="flex gap-3.5">
            <div className="w-24 shrink-0 overflow-hidden rounded-2xl border border-[#27272a]">
              <DvdPoster
                posterUrl={pickedItem.poster_url}
                title={pickedItem.title_fr}
                mediaType={pickedItem.media_type}
                year={pickedItem.year}
                compact
              />
            </div>

            <div className="flex min-w-0 flex-1 flex-col justify-between">
              <div>
                <h3 className="text-base font-bold leading-tight text-white">
                  {pickedItem.title_fr}
                </h3>
                <p className="mt-1 text-xs text-zinc-400">
                  {[
                    pickedItem.media_type === 'series' ? 'Série' : 'Film',
                    pickedItem.year,
                    formatDuration(pickedItem.duration_min),
                    pickedItem.format,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
                {pickedItem.genres.length > 0 && (
                  <p className="mt-1 text-[11px] text-zinc-400">
                    {pickedItem.genres.slice(0, 3).join(', ')}
                  </p>
                )}
                {mode === 'family' && pickedPoolMembers.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {pickedPoolMembers.map((m) => (
                      <span
                        key={m.id}
                        className="inline-flex items-center gap-1 rounded-full border border-[#f59e0b]/35 bg-black/40 px-2 py-0.5 text-[10px] font-medium text-amber-200"
                      >
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: m.color }}
                        />
                        {m.name}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="mt-2.5 flex items-start gap-1.5 rounded-xl border border-[#27272a] bg-black/35 px-2.5 py-2 text-[11px]">
                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#f59e0b]" />
                {pickedItem.ownership_type === 'streaming_only' ? (
                  <span className="text-sky-300">
                    Streaming
                    {pickedItem.source_note ? ` · ${pickedItem.source_note}` : ''}
                  </span>
                ) : pickedItem.presence_status === 'loaned' ? (
                  <span className="text-amber-300">
                    Prêté à {pickedItem.loaned_to || 'non précisé'}
                  </span>
                ) : pickedItem.presence_status === 'missing' ? (
                  <span className="text-red-300">Introuvable</span>
                ) : (
                  <span className="text-zinc-200">
                    {formatLocationLabel(
                      pickedItem.location_id,
                      pickedItem.shelf_level,
                      locationMap,
                      roomMap,
                    )}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="mt-3.5 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleReroll}
              className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-[#27272a] bg-zinc-900 py-2.5 text-xs font-semibold text-zinc-200 hover:border-zinc-600"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Relancer
            </button>
            <Link
              href={`/dvd/${encodeURIComponent(pickedItem.id)}`}
              className="inline-flex items-center justify-center gap-1.5 rounded-2xl bg-[#f59e0b] py-2.5 text-xs font-bold text-black"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Ouvrir la fiche
            </Link>
          </div>

          {activeMember && (
            <div className="mt-2 grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await onQuickLogWatch(pickedItem.id);
                  } finally {
                    setBusy(false);
                  }
                }}
                className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-[#10b981]/45 bg-[#10b981]/15 py-2 text-xs font-semibold text-[#6ee7b7] disabled:opacity-40"
              >
                <Check className="h-3.5 w-3.5" />
                Vu ({activeMember.name})
              </button>
              <button
                type="button"
                onClick={() => onOpenLogWatchModal(pickedItem)}
                className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-[#f59e0b]/45 bg-[#f59e0b]/15 py-2 text-xs font-semibold text-amber-200"
              >
                <Eye className="h-3.5 w-3.5" />
                Noter / séance
              </button>
            </div>
          )}
        </section>
      )}

      <ConfirmDialog
        open={confirmClearAll}
        title="Vider tout le tirage famille ?"
        description="Toutes les propositions de tous les membres seront retirées de la sélection commune (pratique après la soirée cinéma)."
        confirmLabel="Tout vider"
        onCancel={() => setConfirmClearAll(false)}
        onConfirm={async () => {
          setConfirmClearAll(false);
          setBusy(true);
          try {
            await onClearAllPool();
            setPickedItemId(null);
          } finally {
            setBusy(false);
          }
        }}
      />
    </div>
  );
}
