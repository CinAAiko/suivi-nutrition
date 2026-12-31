'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  Check,
  Clock,
  Dices,
  EyeOff,
  LayoutGrid,
  List,
  Pencil,
  Plus,
  Search,
  Settings,
  Trash2,
  Tv,
  X,
} from 'lucide-react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import {
  buildPermListItems,
  formatDuration,
  groupTempListItems,
  normalizeSearchText,
} from '@/lib/dvd/domain';
import {
  DVD_STORAGE_KEYS,
  type DvdItemWithDetails,
  type DvdListViewMode,
  type DvdMember,
  type DvdPermListWithDetails,
  type DvdTempListWithDetails,
} from '@/lib/dvd/types';
import { DvdPoster } from './DvdPoster';
import {
  DVD_OFFLINE_DISABLED_CLASS,
  DVD_OFFLINE_WRITE_MESSAGE,
  DvdOfflineNoticeBanner,
} from './DvdOfflineUi';

interface DvdListsTabProps {
  items: DvdItemWithDetails[];
  members: DvdMember[];
  activeMember: DvdMember | null;
  tempLists: DvdTempListWithDetails[];
  permLists: DvdPermListWithDetails[];
  activeMemberPoolItemIds: Set<string>;
  poolCountByItemId: Map<string, number>;
  isOffline?: boolean;
  onToggleRandomPool: (itemId: string) => void;
  // Temporary lists handlers
  onCreateTempList: (input: {
    name: string;
    member_ids: string[];
    hide_authors: boolean;
  }) => Promise<void>;
  onUpdateTempListSettings: (
    listId: string,
    patch: { name?: string; hide_authors?: boolean; member_ids?: string[] },
  ) => Promise<void>;
  onDeleteTempList: (listId: string) => Promise<void>;
  onAddItemToTempList: (listId: string, itemId: string) => Promise<void>;
  onRemoveItemFromTempList: (listId: string, itemId: string) => Promise<void>;
  // Permanent lists handlers
  onCreatePermList: (input: { name: string }) => Promise<void>;
  onUpdatePermList: (listId: string, patch: { name: string }) => Promise<void>;
  onDeletePermList: (listId: string) => Promise<void>;
  onAddItemToPermList: (listId: string, itemId: string) => Promise<void>;
  onRemoveItemFromPermList: (listId: string, itemId: string) => Promise<void>;
}

export function DvdListsTab({
  items,
  members,
  activeMember,
  tempLists,
  permLists,
  activeMemberPoolItemIds,
  poolCountByItemId,
  isOffline = false,
  onToggleRandomPool,
  onCreateTempList,
  onUpdateTempListSettings,
  onDeleteTempList,
  onAddItemToTempList,
  onRemoveItemFromTempList,
  onCreatePermList,
  onUpdatePermList,
  onDeletePermList,
  onAddItemToPermList,
  onRemoveItemFromPermList,
}: DvdListsTabProps) {
  const [section, setSection] = useState<'temp' | 'perm'>('temp');

  // Distinct view modes stored under separate localStorage keys
  const [tempViewMode, setTempViewMode] = useState<DvdListViewMode>('simple');
  const [permViewMode, setPermViewMode] = useState<DvdListViewMode>('simple');

  useEffect(() => {
    if (
      typeof window === 'undefined' ||
      typeof window.localStorage?.getItem !== 'function'
    ) {
      return;
    }
    const savedTemp = window.localStorage.getItem(
      DVD_STORAGE_KEYS.tempListsViewMode,
    );
    if (savedTemp === 'simple' || savedTemp === 'detailed') {
      setTempViewMode(savedTemp);
    }
    const savedPerm = window.localStorage.getItem(
      DVD_STORAGE_KEYS.permListsViewMode,
    );
    if (savedPerm === 'simple' || savedPerm === 'detailed') {
      setPermViewMode(savedPerm);
    }
  }, []);

  const handleChangeTempViewMode = (next: DvdListViewMode) => {
    setTempViewMode(next);
    if (
      typeof window !== 'undefined' &&
      typeof window.localStorage?.setItem === 'function'
    ) {
      window.localStorage.setItem(DVD_STORAGE_KEYS.tempListsViewMode, next);
    }
  };

  const handleChangePermViewMode = (next: DvdListViewMode) => {
    setPermViewMode(next);
    if (
      typeof window !== 'undefined' &&
      typeof window.localStorage?.setItem === 'function'
    ) {
      window.localStorage.setItem(DVD_STORAGE_KEYS.permListsViewMode, next);
    }
  };

  const itemMap = useMemo(
    () => new Map(items.map((it) => [it.id, it])),
    [items],
  );
  const memberMap = useMemo(
    () => new Map(members.map((m) => [m.id, m])),
    [members],
  );

  // ---------------------------------------------------------------------------
  // Temporary list UI state
  // ---------------------------------------------------------------------------
  const [creatingTemp, setCreatingTemp] = useState(false);
  const [newTempName, setNewTempName] = useState('');
  const [newTempMemberIds, setNewTempMemberIds] = useState<string[]>([]);
  const [newTempHideAuthors, setNewTempHideAuthors] = useState(false);

  const [settingsTempId, setSettingsTempId] = useState<string | null>(null);
  const [editTempName, setEditTempName] = useState('');
  const [editTempMemberIds, setEditTempMemberIds] = useState<string[]>([]);
  const [editTempHideAuthors, setEditTempHideAuthors] = useState(false);

  const [tempSearchByList, setTempSearchByList] = useState<
    Record<string, string>
  >({});
  const [pendingDeleteTemp, setPendingDeleteTemp] =
    useState<DvdTempListWithDetails | null>(null);

  // ---------------------------------------------------------------------------
  // Permanent list UI state
  // ---------------------------------------------------------------------------
  const [creatingPerm, setCreatingPerm] = useState(false);
  const [newPermName, setNewPermName] = useState('');

  const [editingPermId, setEditingPermId] = useState<string | null>(null);
  const [editPermName, setEditPermName] = useState('');

  const [permSearchByList, setPermSearchByList] = useState<
    Record<string, string>
  >({});
  const [pendingDeletePerm, setPendingDeletePerm] =
    useState<DvdPermListWithDetails | null>(null);

  const [busy, setBusy] = useState(false);

  const openCreateTemp = () => {
    setNewTempName('');
    setNewTempMemberIds(members.map((m) => m.id));
    setNewTempHideAuthors(false);
    setCreatingTemp(true);
  };

  const openSettingsTemp = (list: DvdTempListWithDetails) => {
    if (settingsTempId === list.id) {
      setSettingsTempId(null);
      return;
    }
    setSettingsTempId(list.id);
    setEditTempName(list.name);
    setEditTempMemberIds([...list.member_ids]);
    setEditTempHideAuthors(list.hide_authors);
  };

  const toggleId = (list: string[], id: string): string[] =>
    list.includes(id) ? list.filter((x) => x !== id) : [...list, id];

  const handleSubmitCreateTemp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTempName.trim()) return;
    setBusy(true);
    try {
      await onCreateTempList({
        name: newTempName.trim(),
        member_ids: newTempMemberIds,
        hide_authors: newTempHideAuthors,
      });
      setCreatingTemp(false);
      setNewTempName('');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveTempSettings = async (listId: string) => {
    if (!editTempName.trim()) return;
    setBusy(true);
    try {
      await onUpdateTempListSettings(listId, {
        name: editTempName.trim(),
        hide_authors: editTempHideAuthors,
        member_ids: editTempMemberIds,
      });
      setSettingsTempId(null);
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitCreatePerm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPermName.trim()) return;
    setBusy(true);
    try {
      await onCreatePermList({ name: newPermName.trim() });
      setCreatingPerm(false);
      setNewPermName('');
    } finally {
      setBusy(false);
    }
  };

  const handleSavePermRename = async (listId: string) => {
    if (!editPermName.trim()) return;
    setBusy(true);
    try {
      await onUpdatePermList(listId, { name: editPermName.trim() });
      setEditingPermId(null);
    } finally {
      setBusy(false);
    }
  };

  const searchCatalog = (rawQuery: string, excludeIds?: Set<string>) => {
    const q = normalizeSearchText(rawQuery);
    if (!q) return [];
    return items
      .filter((it) => !excludeIds || !excludeIds.has(it.id))
      .filter((it) =>
        normalizeSearchText(
          `${it.title_fr} ${it.title_original ?? ''} ${it.director ?? ''}`,
        ).includes(q),
      )
      .slice(0, 6);
  };

  const renderListCardSimple = (params: {
    item: DvdItemWithDetails;
    subtitle?: string | null;
    onRemove: () => void;
    removeLabel: string;
  }) => {
    const { item, subtitle, onRemove, removeLabel } = params;
    const isStreaming = item.ownership_type === 'streaming_only';
    const inActivePool = activeMemberPoolItemIds.has(item.id);
    const totalPoolVotes = poolCountByItemId.get(item.id) ?? 0;

    return (
      <div
        key={item.id}
        className={`group flex flex-col overflow-hidden rounded-2xl border bg-[var(--bg-surface)] transition ${
          isStreaming
            ? 'border-cyan-500/60 hover:border-cyan-400/80'
            : 'border-[var(--border-subtle)] hover:border-[#f59e0b]/50'
        }`}
      >
        <div className="relative">
          <Link href={`/dvd/${encodeURIComponent(item.id)}`} className="block">
            <DvdPoster
              posterUrl={item.poster_url}
              title={item.title_fr}
              mediaType={item.media_type}
              year={item.year}
              compact
            />
          </Link>

          {isStreaming && (
            <span className="absolute left-1.5 top-1.5 inline-flex max-w-[calc(100%-2.75rem)] items-center gap-0.5 truncate rounded-lg border border-cyan-500/50 bg-cyan-950/90 px-1.5 py-0.5 text-[9px] font-bold text-cyan-300 backdrop-blur-sm">
              <Tv className="h-2.5 w-2.5 shrink-0" />
              <span className="truncate">
                Streaming{item.source_note ? ` · ${item.source_note}` : ''}
              </span>
            </span>
          )}

          <button
            type="button"
            disabled={isOffline}
            onClick={(e) => {
              e.stopPropagation();
              if (isOffline) return;
              onRemove();
            }}
            aria-label={removeLabel}
            title={isOffline ? DVD_OFFLINE_WRITE_MESSAGE : 'Retirer de la liste'}
            className={`absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full border border-white/15 bg-black/75 text-zinc-300 backdrop-blur-sm transition hover:border-red-500/60 hover:text-red-300 ${DVD_OFFLINE_DISABLED_CLASS}`}
          >
            <X className="h-3.5 w-3.5" />
          </button>

          {activeMember && (
            <button
              type="button"
              disabled={isOffline}
              title={isOffline ? DVD_OFFLINE_WRITE_MESSAGE : undefined}
              onClick={(e) => {
                e.stopPropagation();
                if (isOffline) return;
                onToggleRandomPool(item.id);
              }}
              aria-label={
                inActivePool
                  ? `Retirer ${item.title_fr} du tirage`
                  : `Ajouter ${item.title_fr} au tirage`
              }
              className={`absolute bottom-1.5 left-1.5 inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[9px] font-bold shadow backdrop-blur-sm transition active:scale-95 ${DVD_OFFLINE_DISABLED_CLASS} ${
                inActivePool
                  ? 'border-[#f59e0b] bg-[#f59e0b] text-black'
                  : 'border-white/20 bg-black/75 text-zinc-200 hover:border-[#f59e0b]/70 hover:text-amber-200'
              }`}
            >
              <Dices className="h-2.5 w-2.5" />
              {totalPoolVotes > 0 && <span>{totalPoolVotes}</span>}
            </button>
          )}
        </div>

        <Link
          href={`/dvd/${encodeURIComponent(item.id)}`}
          className="flex flex-1 flex-col justify-between p-2"
        >
          <h4 className="line-clamp-2 text-xs font-semibold leading-snug text-[var(--text-primary)] group-hover:text-amber-800 dark:text-amber-200">
            {item.title_fr}
          </h4>
          {subtitle ? (
            <p className="mt-1 truncate text-[10px] text-[var(--text-secondary)]">
              {subtitle}
            </p>
          ) : (
            <p className="mt-1 text-[10px] text-[var(--text-muted)]">
              {item.year ?? '—'}
            </p>
          )}
        </Link>
      </div>
    );
  };

  const renderListCardDetailed = (params: {
    item: DvdItemWithDetails;
    subtitle?: string | null;
    onRemove: () => void;
    removeLabel: string;
  }) => {
    const { item, subtitle, onRemove, removeLabel } = params;
    const isStreaming = item.ownership_type === 'streaming_only';
    const inActivePool = activeMemberPoolItemIds.has(item.id);
    const totalPoolVotes = poolCountByItemId.get(item.id) ?? 0;

    return (
      <div
        key={item.id}
        className={`flex gap-3 rounded-2xl border bg-[var(--bg-surface)] p-2.5 transition ${
          isStreaming
            ? 'border-cyan-500/60 hover:border-cyan-400/80'
            : 'border-[var(--border-subtle)] hover:border-[#f59e0b]/50'
        }`}
      >
        <Link
          href={`/dvd/${encodeURIComponent(item.id)}`}
          className="aspect-[2/3] w-16 shrink-0 self-start overflow-hidden rounded-xl border border-[var(--border-subtle)] sm:w-20"
        >
          <DvdPoster
            posterUrl={item.poster_url}
            title={item.title_fr}
            mediaType={item.media_type}
            year={item.year}
            compact
            className="h-full w-full"
          />
        </Link>

        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex items-start justify-between gap-2">
            <Link
              href={`/dvd/${encodeURIComponent(item.id)}`}
              className="min-w-0 flex-1"
            >
              <div className="flex flex-wrap items-center gap-1.5">
                <h4 className="truncate text-sm font-bold text-[var(--text-primary)] hover:text-amber-800 dark:text-amber-200">
                  {item.title_fr}
                </h4>
                {item.year && (
                  <span className="text-xs text-[var(--text-secondary)]">{item.year}</span>
                )}
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] text-[var(--text-secondary)]">
                {item.media_type === 'series' && (
                  <span className="inline-flex items-center gap-0.5 rounded bg-zinc-100 dark:bg-zinc-900 px-1.5 py-0.5 font-bold text-amber-700 dark:text-amber-300">
                    <Tv className="h-2.5 w-2.5" />
                    Série
                  </span>
                )}
                <span className="rounded border border-[var(--border-subtle)] bg-zinc-100 dark:bg-zinc-900 px-1.5 py-0.5 font-semibold text-zinc-700 dark:text-zinc-300">
                  {item.format}
                </span>
                {isStreaming && (
                  <span className="inline-flex max-w-[200px] items-center gap-1 truncate rounded-md border border-cyan-500/40 bg-cyan-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-cyan-700 dark:text-cyan-300">
                    <Tv className="h-2.5 w-2.5 shrink-0" />
                    <span className="truncate">
                      Streaming{item.source_note ? ` · ${item.source_note}` : ''}
                    </span>
                  </span>
                )}
                {formatDuration(item.duration_min) && (
                  <span>{formatDuration(item.duration_min)}</span>
                )}
              </div>
            </Link>

            <div className="flex shrink-0 items-center gap-1">
              {activeMember && (
                <button
                  type="button"
                  disabled={isOffline}
                  title={isOffline ? DVD_OFFLINE_WRITE_MESSAGE : undefined}
                  onClick={() => {
                    if (isOffline) return;
                    onToggleRandomPool(item.id);
                  }}
                  aria-label={
                    inActivePool
                      ? `Retirer ${item.title_fr} du tirage`
                      : `Ajouter ${item.title_fr} au tirage`
                  }
                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-1 text-[10px] font-bold transition active:scale-95 ${DVD_OFFLINE_DISABLED_CLASS} ${
                    inActivePool
                      ? 'border-[#f59e0b] bg-[#f59e0b] text-black'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-card)] text-zinc-700 dark:text-zinc-300 hover:border-[#f59e0b]/70 hover:text-amber-800 dark:text-amber-200'
                  }`}
                >
                  <Dices className="h-3 w-3" />
                  {totalPoolVotes > 0 && <span>{totalPoolVotes}</span>}
                </button>
              )}
              <button
                type="button"
                disabled={isOffline}
                onClick={onRemove}
                aria-label={removeLabel}
                title={isOffline ? DVD_OFFLINE_WRITE_MESSAGE : 'Retirer de la liste'}
                className={`flex h-7 w-7 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:border-red-500/50 hover:text-red-700 dark:text-red-300 ${DVD_OFFLINE_DISABLED_CLASS}`}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {item.synopsis && (
            <p className="line-clamp-2 text-[11px] leading-relaxed text-[var(--text-secondary)]">
              {item.synopsis}
            </p>
          )}

          {subtitle && (
            <p className="text-[10px] font-medium text-amber-800 dark:text-amber-200/80">
              {subtitle}
            </p>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      {isOffline && <DvdOfflineNoticeBanner />}

      {/* Sélecteur segmenté obligatoire : Temporaires vs Permanentes */}
      <div className="grid grid-cols-2 gap-1.5 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-sm dark:shadow-none p-1.5">
        <button
          type="button"
          onClick={() => setSection('temp')}
          aria-pressed={section === 'temp'}
          className={`inline-flex items-center justify-center gap-1.5 rounded-2xl py-2.5 text-xs font-semibold transition ${
            section === 'temp'
              ? 'bg-[#f59e0b] text-black'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          <Clock className="h-3.5 w-3.5" />
          <span>Temporaires ({tempLists.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setSection('perm')}
          aria-pressed={section === 'perm'}
          className={`inline-flex items-center justify-center gap-1.5 rounded-2xl py-2.5 text-xs font-semibold transition ${
            section === 'perm'
              ? 'bg-zinc-100 text-black'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          <Bookmark className="h-3.5 w-3.5" />
          <span>Permanentes ({permLists.length})</span>
        </button>
      </div>

      {/* ================================================================= */}
      {/* SECTION 1 : LISTES TEMPORAIRES (dvd_temp_lists*)                  */}
      {/* ================================================================= */}
      {section === 'temp' && (
        <div className="space-y-4">
          {/* Barre d'action + toggle vue Simple/Détaillé */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              disabled={isOffline}
              title={isOffline ? DVD_OFFLINE_WRITE_MESSAGE : undefined}
              onClick={() =>
                creatingTemp ? setCreatingTemp(false) : openCreateTemp()
              }
              className={`inline-flex items-center gap-1.5 rounded-2xl bg-[#f59e0b] px-4 py-2 text-xs font-bold text-black transition hover:bg-amber-400 ${DVD_OFFLINE_DISABLED_CLASS}`}
            >
              <Plus className="h-4 w-4" />
              Nouvelle liste temporaire
            </button>

            <div
              role="group"
              aria-label="Mode d'affichage des listes temporaires"
              className="inline-flex items-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-0.5"
            >
              <button
                type="button"
                aria-label="Vue Simple"
                aria-pressed={tempViewMode === 'simple'}
                onClick={() => handleChangeTempViewMode('simple')}
                className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold transition ${
                  tempViewMode === 'simple'
                    ? 'bg-[#f59e0b] text-black'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                Simple
              </button>
              <button
                type="button"
                aria-label="Vue Détaillée"
                aria-pressed={tempViewMode === 'detailed'}
                onClick={() => handleChangeTempViewMode('detailed')}
                className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold transition ${
                  tempViewMode === 'detailed'
                    ? 'bg-[#f59e0b] text-black'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <List className="h-3.5 w-3.5" />
                Détaillé
              </button>
            </div>
          </div>

          {/* Formulaire création liste temporaire */}
          {creatingTemp && (
            <form
              onSubmit={(e) => void handleSubmitCreateTemp(e)}
              className="space-y-3 rounded-3xl border border-[#f59e0b]/45 bg-[var(--bg-card)] p-4"
            >
              <h3 className="text-sm font-bold text-[var(--text-primary)]">
                Créer une liste temporaire
              </h3>
              <input
                type="text"
                required
                value={newTempName}
                onChange={(e) => setNewTempName(e.target.value)}
                placeholder="Ex. Soirée vendredi, Films vacances…"
                className="w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2.5 text-[16px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[#f59e0b] focus:outline-none"
              />

              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                  Membres participants
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {members.map((m) => {
                    const checked = newTempMemberIds.includes(m.id);
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() =>
                          setNewTempMemberIds((prev) => toggleId(prev, m.id))
                        }
                        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                          checked
                            ? 'border-[#f59e0b]/70 bg-[#f59e0b]/20 text-[var(--text-primary)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                        }`}
                      >
                        <span
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: m.color }}
                        />
                        {m.name}
                        {checked && <Check className="h-3 w-3 text-amber-700 dark:text-[#f59e0b]" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              <label className="flex cursor-pointer items-center justify-between gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5">
                <span className="inline-flex items-center gap-2 text-xs text-zinc-800 dark:text-zinc-200">
                  <EyeOff className="h-4 w-4 text-[var(--text-secondary)]" />
                  Masquer qui a ajouté les films
                </span>
                <input
                  type="checkbox"
                  checked={newTempHideAuthors}
                  onChange={(e) => setNewTempHideAuthors(e.target.checked)}
                  className="h-4 w-4 accent-[#f59e0b]"
                />
              </label>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setCreatingTemp(false)}
                  className="flex-1 rounded-2xl border border-[var(--border-subtle)] bg-zinc-100 dark:bg-zinc-900 py-2.5 text-xs font-semibold text-zinc-800 dark:text-zinc-200"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={busy || !newTempName.trim()}
                  className="flex flex-[2] items-center justify-center gap-1.5 rounded-2xl bg-[#f59e0b] py-2.5 text-xs font-bold text-black disabled:opacity-40"
                >
                  <Check className="h-4 w-4" />
                  Créer
                </button>
              </div>
            </form>
          )}

          {/* Listes temporaires */}
          {tempLists.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-card)] px-5 py-10 text-center">
              <Clock className="mx-auto mb-2 h-8 w-8 text-zinc-400 dark:text-zinc-600" />
              <p className="text-sm font-semibold text-zinc-800 dark:text-zinc-200">
                Aucune liste temporaire
              </p>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Créez une short-list éphémère (ex. soirée cinéma, week-end) pour
                proposer des titres entre membres.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {tempLists.map((list) => {
                const isOwner = Boolean(
                  activeMember && list.owner_member_id === activeMember.id,
                );
                const owner = list.owner_member_id
                  ? memberMap.get(list.owner_member_id)
                  : null;
                const grouped = groupTempListItems(list.items, itemMap);
                const rawQuery = tempSearchByList[list.id] ?? '';
                const results = searchCatalog(rawQuery);
                const settingsOpen = settingsTempId === list.id;

                return (
                  <section
                    key={list.id}
                    className="space-y-3 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-sm dark:shadow-none p-4"
                  >
                    {/* Header liste temporaire */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-base font-bold text-[var(--text-primary)]">
                            {list.name}
                          </h3>
                          <span className="rounded-full bg-zinc-100 dark:bg-zinc-900 px-2 py-0.5 text-[10px] font-semibold text-[var(--text-secondary)]">
                            {grouped.length} titre
                            {grouped.length > 1 ? 's' : ''}
                          </span>
                          {list.hide_authors && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 text-[10px] font-medium text-[var(--text-secondary)]">
                              <EyeOff className="h-3 w-3" />
                              Auteurs masqués
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                          Créée par {owner?.name ?? 'un membre'}
                          {list.member_ids.length > 0
                            ? ` · ${list.member_ids
                                .map((id) => memberMap.get(id)?.name)
                                .filter(Boolean)
                                .join(', ')}`
                            : ''}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        {isOwner && (
                          <button
                            type="button"
                            disabled={isOffline}
                            onClick={() => openSettingsTemp(list)}
                            aria-label={`Paramètres de ${list.name}`}
                            title={
                              isOffline
                                ? DVD_OFFLINE_WRITE_MESSAGE
                                : 'Paramètres de la liste'
                            }
                            className={`flex h-9 w-9 items-center justify-center rounded-xl border transition ${DVD_OFFLINE_DISABLED_CLASS} ${
                              settingsOpen
                                ? 'border-[#f59e0b]/60 bg-[#f59e0b]/15 text-amber-700 dark:text-[#f59e0b]'
                                : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                            }`}
                          >
                            <Settings className="h-4 w-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={isOffline}
                          onClick={() => setPendingDeleteTemp(list)}
                          aria-label={`Supprimer ${list.name}`}
                          title={
                            isOffline
                              ? DVD_OFFLINE_WRITE_MESSAGE
                              : 'Supprimer la liste temporaire'
                          }
                          className={`flex h-9 w-9 items-center justify-center rounded-xl border border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-400 hover:bg-red-500/20 ${DVD_OFFLINE_DISABLED_CLASS}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    {/* Panneau paramètres (créateur uniquement) */}
                    {isOwner && settingsOpen && (
                      <div className="space-y-3 rounded-2xl border border-[#f59e0b]/35 bg-[var(--bg-surface)] p-3">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                          Paramètres (créateur)
                        </p>
                        <input
                          type="text"
                          value={editTempName}
                          onChange={(e) => setEditTempName(e.target.value)}
                          placeholder="Nom de la liste"
                          className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-2 text-[16px] text-[var(--text-primary)]"
                        />
                        <div className="flex flex-wrap gap-1.5">
                          {members.map((m) => {
                            const checked = editTempMemberIds.includes(m.id);
                            return (
                              <button
                                key={m.id}
                                type="button"
                                onClick={() =>
                                  setEditTempMemberIds((prev) =>
                                    toggleId(prev, m.id),
                                  )
                                }
                                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${
                                  checked
                                    ? 'border-[#f59e0b]/70 bg-[#f59e0b]/20 text-[var(--text-primary)]'
                                    : 'border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-secondary)]'
                                }`}
                              >
                                <span
                                  className="h-2 w-2 rounded-full"
                                  style={{ backgroundColor: m.color }}
                                />
                                {m.name}
                              </button>
                            );
                          })}
                        </div>
                        <label className="flex cursor-pointer items-center justify-between gap-2 text-xs text-zinc-700 dark:text-zinc-300">
                          <span>Masquer qui a ajouté les films</span>
                          <input
                            type="checkbox"
                            checked={editTempHideAuthors}
                            onChange={(e) =>
                              setEditTempHideAuthors(e.target.checked)
                            }
                            className="h-4 w-4 accent-[#f59e0b]"
                          />
                        </label>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => setSettingsTempId(null)}
                            className="flex-1 rounded-xl border border-[var(--border-subtle)] bg-zinc-100 dark:bg-zinc-900 py-2 text-xs font-semibold text-zinc-700 dark:text-zinc-300"
                          >
                            Annuler
                          </button>
                          <button
                            type="button"
                            disabled={busy || !editTempName.trim()}
                            onClick={() => void handleSaveTempSettings(list.id)}
                            className="flex-1 rounded-xl bg-[#f59e0b] py-2 text-xs font-bold text-black disabled:opacity-40"
                          >
                            Enregistrer
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Recherche rapide inline pour ajouter */}
                    <div className="space-y-2">
                      <div className="relative">
                        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
                        <input
                          type="search"
                          inputMode="search"
                          disabled={isOffline}
                          title={isOffline ? DVD_OFFLINE_WRITE_MESSAGE : undefined}
                          value={rawQuery}
                          onChange={(e) =>
                            setTempSearchByList((prev) => ({
                              ...prev,
                              [list.id]: e.target.value,
                            }))
                          }
                          placeholder="Ajouter un film ou une série…"
                          className={`w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-2 pl-9 pr-9 text-[16px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[#f59e0b] focus:outline-none ${DVD_OFFLINE_DISABLED_CLASS}`}
                        />
                        {rawQuery && (
                          <button
                            type="button"
                            aria-label="Effacer la recherche"
                            onClick={() =>
                              setTempSearchByList((prev) => ({
                                ...prev,
                                [list.id]: '',
                              }))
                            }
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        )}
                      </div>

                      {results.length > 0 && !isOffline && (
                        <div className="space-y-1.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2">
                          {results.map((it) => {
                            const alreadyByActive = Boolean(
                              activeMember &&
                                list.items.some(
                                  (li) =>
                                    li.item_id === it.id &&
                                    li.added_by_member_id === activeMember.id,
                                ),
                            );
                            return (
                              <button
                                key={it.id}
                                type="button"
                                disabled={busy || alreadyByActive}
                                onClick={async () => {
                                  setBusy(true);
                                  try {
                                    await onAddItemToTempList(list.id, it.id);
                                    setTempSearchByList((prev) => ({
                                      ...prev,
                                      [list.id]: '',
                                    }));
                                  } finally {
                                    setBusy(false);
                                  }
                                }}
                                className="flex w-full items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-2 text-left text-xs text-zinc-800 dark:text-zinc-200 hover:border-[#f59e0b]/50 disabled:opacity-50"
                              >
                                <span className="truncate font-medium">
                                  {it.title_fr}
                                  {it.year ? (
                                    <span className="ml-1.5 text-[var(--text-muted)]">
                                      ({it.year})
                                    </span>
                                  ) : null}
                                </span>
                                {alreadyByActive ? (
                                  <span className="shrink-0 text-[10px] text-emerald-700 dark:text-emerald-400">
                                    Déjà ajouté
                                  </span>
                                ) : (
                                  <Plus className="h-4 w-4 shrink-0 text-amber-700 dark:text-[#f59e0b]" />
                                )}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* Contenu de la liste temporaire */}
                    {grouped.length === 0 ? (
                      <p className="py-3 text-center text-xs italic text-[var(--text-muted)]">
                        Aucun titre dans cette liste temporaire.
                      </p>
                    ) : tempViewMode === 'simple' ? (
                      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                        {grouped.map((entry) => {
                          const authorNames = entry.addedByMemberIds
                            .map((id) => memberMap.get(id)?.name)
                            .filter(Boolean)
                            .join(', ');
                          const subtitle =
                            !list.hide_authors && authorNames
                              ? `Ajouté par ${authorNames}`
                              : null;
                          return renderListCardSimple({
                            item: entry.item,
                            subtitle,
                            removeLabel: `Retirer ${entry.item.title_fr} de ${list.name}`,
                            onRemove: () =>
                              void onRemoveItemFromTempList(
                                list.id,
                                entry.item.id,
                              ),
                          });
                        })}
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {grouped.map((entry) => {
                          const authorNames = entry.addedByMemberIds
                            .map((id) => memberMap.get(id)?.name)
                            .filter(Boolean)
                            .join(', ');
                          const subtitle =
                            !list.hide_authors && authorNames
                              ? `Ajouté par ${authorNames}`
                              : null;
                          return renderListCardDetailed({
                            item: entry.item,
                            subtitle,
                            removeLabel: `Retirer ${entry.item.title_fr} de ${list.name}`,
                            onRemove: () =>
                              void onRemoveItemFromTempList(
                                list.id,
                                entry.item.id,
                              ),
                          });
                        })}
                      </div>
                    )}
                  </section>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* SECTION 2 : LISTES PERMANENTES (dvd_perm_lists*)                  */}
      {/* ================================================================= */}
      {section === 'perm' && (
        <div className="space-y-4">
          {/* Barre d'action + toggle vue Simple/Détaillé (clé localStorage distincte) */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              disabled={isOffline}
              title={isOffline ? DVD_OFFLINE_WRITE_MESSAGE : undefined}
              onClick={() => {
                setNewPermName('');
                setCreatingPerm((v) => !v);
              }}
              className={`inline-flex items-center gap-1.5 rounded-2xl bg-zinc-100 px-4 py-2 text-xs font-bold text-black transition hover:bg-white ${DVD_OFFLINE_DISABLED_CLASS}`}
            >
              <Plus className="h-4 w-4" />
              Nouvelle liste permanente
            </button>

            <div
              role="group"
              aria-label="Mode d'affichage des listes permanentes"
              className="inline-flex items-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-0.5"
            >
              <button
                type="button"
                aria-label="Vue Simple"
                aria-pressed={permViewMode === 'simple'}
                onClick={() => handleChangePermViewMode('simple')}
                className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold transition ${
                  permViewMode === 'simple'
                    ? 'bg-zinc-100 text-black'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                Simple
              </button>
              <button
                type="button"
                aria-label="Vue Détaillée"
                aria-pressed={permViewMode === 'detailed'}
                onClick={() => handleChangePermViewMode('detailed')}
                className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold transition ${
                  permViewMode === 'detailed'
                    ? 'bg-zinc-100 text-black'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <List className="h-3.5 w-3.5" />
                Détaillé
              </button>
            </div>
          </div>

          {/* Formulaire création liste permanente */}
          {creatingPerm && (
            <form
              onSubmit={(e) => void handleSubmitCreatePerm(e)}
              className="space-y-3 rounded-3xl border border-[var(--border-strong)] bg-[var(--bg-card)] p-4"
            >
              <h3 className="text-sm font-bold text-[var(--text-primary)]">
                Créer une liste permanente
              </h3>
              <input
                type="text"
                required
                value={newPermName}
                onChange={(e) => setNewPermName(e.target.value)}
                placeholder="Ex. À voir absolument, Sagas, Films de Noël…"
                className="w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2.5 text-[16px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-zinc-400 focus:outline-none"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setCreatingPerm(false)}
                  className="flex-1 rounded-2xl border border-[var(--border-subtle)] bg-zinc-100 dark:bg-zinc-900 py-2.5 text-xs font-semibold text-zinc-800 dark:text-zinc-200"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={busy || !newPermName.trim()}
                  className="flex flex-[2] items-center justify-center gap-1.5 rounded-2xl bg-zinc-100 py-2.5 text-xs font-bold text-black disabled:opacity-40"
                >
                  <Check className="h-4 w-4" />
                  Créer
                </button>
              </div>
            </form>
          )}

          {/* Listes permanentes */}
          {permLists.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-card)] px-5 py-10 text-center">
              <Bookmark className="mx-auto mb-2 h-8 w-8 text-zinc-400 dark:text-zinc-600" />
              <p className="text-sm font-semibold text-zinc-800 dark:text-zinc-200">
                Aucune liste permanente
              </p>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Créez des collections durables (sagas, favoris thématiques, « À
                voir absolument ») séparées des listes temporaires.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {permLists.map((list) => {
                const resolved = buildPermListItems(list.items, itemMap);
                const existingIds = new Set(resolved.map((r) => r.item.id));
                const rawQuery = permSearchByList[list.id] ?? '';
                const results = searchCatalog(rawQuery, existingIds);
                const isRenaming = editingPermId === list.id;

                return (
                  <section
                    key={list.id}
                    className="space-y-3 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-sm dark:shadow-none p-4"
                  >
                    <div className="flex items-start justify-between gap-2">
                      {isRenaming ? (
                        <div className="flex flex-1 flex-wrap items-center gap-2">
                          <input
                            type="text"
                            value={editPermName}
                            onChange={(e) => setEditPermName(e.target.value)}
                            className="min-w-[160px] flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-[16px] text-[var(--text-primary)]"
                          />
                          <button
                            type="button"
                            onClick={() => setEditingPermId(null)}
                            className="rounded-xl border border-[var(--border-subtle)] bg-zinc-100 dark:bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-zinc-700 dark:text-zinc-300"
                          >
                            Annuler
                          </button>
                          <button
                            type="button"
                            disabled={busy || !editPermName.trim()}
                            onClick={() => void handleSavePermRename(list.id)}
                            className="rounded-xl bg-zinc-100 px-3 py-1.5 text-xs font-bold text-black disabled:opacity-40"
                          >
                            OK
                          </button>
                        </div>
                      ) : (
                        <>
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-base font-bold text-[var(--text-primary)]">
                              {list.name}
                            </h3>
                            <span className="rounded-full bg-zinc-100 dark:bg-zinc-900 px-2 py-0.5 text-[10px] font-semibold text-[var(--text-secondary)]">
                              {resolved.length} titre
                              {resolved.length > 1 ? 's' : ''}
                            </span>
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              type="button"
                              disabled={isOffline}
                              onClick={() => {
                                setEditingPermId(list.id);
                                setEditPermName(list.name);
                              }}
                              aria-label={`Renommer ${list.name}`}
                              title={
                                isOffline
                                  ? DVD_OFFLINE_WRITE_MESSAGE
                                  : 'Renommer'
                              }
                              className={`flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] ${DVD_OFFLINE_DISABLED_CLASS}`}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={isOffline}
                              onClick={() => setPendingDeletePerm(list)}
                              aria-label={`Supprimer ${list.name}`}
                              title={
                                isOffline
                                  ? DVD_OFFLINE_WRITE_MESSAGE
                                  : 'Supprimer la liste permanente'
                              }
                              className={`flex h-9 w-9 items-center justify-center rounded-xl border border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-400 hover:bg-red-500/20 ${DVD_OFFLINE_DISABLED_CLASS}`}
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </>
                      )}
                    </div>

                    {/* Recherche rapide inline pour ajouter */}
                    <div className="space-y-2">
                      <div className="relative">
                        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
                        <input
                          type="search"
                          inputMode="search"
                          disabled={isOffline}
                          title={isOffline ? DVD_OFFLINE_WRITE_MESSAGE : undefined}
                          value={rawQuery}
                          onChange={(e) =>
                            setPermSearchByList((prev) => ({
                              ...prev,
                              [list.id]: e.target.value,
                            }))
                          }
                          placeholder="Ajouter un film ou une série…"
                          className={`w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-2 pl-9 pr-9 text-[16px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-zinc-400 focus:outline-none ${DVD_OFFLINE_DISABLED_CLASS}`}
                        />
                        {rawQuery && (
                          <button
                            type="button"
                            aria-label="Effacer la recherche"
                            onClick={() =>
                              setPermSearchByList((prev) => ({
                                ...prev,
                                [list.id]: '',
                              }))
                            }
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        )}
                      </div>

                      {results.length > 0 && !isOffline && (
                        <div className="space-y-1.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2">
                          {results.map((it) => (
                            <button
                              key={it.id}
                              type="button"
                              disabled={busy || isOffline}
                              onClick={async () => {
                                setBusy(true);
                                try {
                                  await onAddItemToPermList(list.id, it.id);
                                  setPermSearchByList((prev) => ({
                                    ...prev,
                                    [list.id]: '',
                                  }));
                                } finally {
                                  setBusy(false);
                                }
                              }}
                              className="flex w-full items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-2 text-left text-xs text-zinc-800 dark:text-zinc-200 hover:border-zinc-500"
                            >
                              <span className="truncate font-medium">
                                {it.title_fr}
                                {it.year ? (
                                  <span className="ml-1.5 text-[var(--text-muted)]">
                                    ({it.year})
                                  </span>
                                ) : null}
                              </span>
                              <Plus className="h-4 w-4 shrink-0 text-zinc-800 dark:text-zinc-200" />
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Contenu de la liste permanente */}
                    {resolved.length === 0 ? (
                      <p className="py-3 text-center text-xs italic text-[var(--text-muted)]">
                        Aucun titre dans cette liste permanente.
                      </p>
                    ) : permViewMode === 'simple' ? (
                      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                        {resolved.map((entry) =>
                          renderListCardSimple({
                            item: entry.item,
                            subtitle: null,
                            removeLabel: `Retirer ${entry.item.title_fr} de ${list.name}`,
                            onRemove: () =>
                              void onRemoveItemFromPermList(
                                list.id,
                                entry.item.id,
                              ),
                          }),
                        )}
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {resolved.map((entry) =>
                          renderListCardDetailed({
                            item: entry.item,
                            subtitle: null,
                            removeLabel: `Retirer ${entry.item.title_fr} de ${list.name}`,
                            onRemove: () =>
                              void onRemoveItemFromPermList(
                                list.id,
                                entry.item.id,
                              ),
                          }),
                        )}
                      </div>
                    )}
                  </section>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Confirmation suppression liste temporaire */}
      <ConfirmDialog
        open={Boolean(pendingDeleteTemp)}
        title="Supprimer cette liste temporaire ?"
        description={
          pendingDeleteTemp
            ? `Supprimer cette liste temporaire et retirer ses films associés ? Les œuvres restent intactes dans votre collection.`
            : ''
        }
        confirmLabel="Supprimer"
        onCancel={() => setPendingDeleteTemp(null)}
        onConfirm={() => {
          if (!pendingDeleteTemp) return;
          const id = pendingDeleteTemp.id;
          setPendingDeleteTemp(null);
          void onDeleteTempList(id);
        }}
      />

      {/* Confirmation suppression liste permanente */}
      <ConfirmDialog
        open={Boolean(pendingDeletePerm)}
        title="Supprimer cette liste permanente ?"
        description={
          pendingDeletePerm
            ? `La liste permanente « ${pendingDeletePerm.name} » sera supprimée. Les œuvres restent intactes dans votre collection.`
            : ''
        }
        confirmLabel="Supprimer"
        onCancel={() => setPendingDeletePerm(null)}
        onConfirm={() => {
          if (!pendingDeletePerm) return;
          const id = pendingDeletePerm.id;
          setPendingDeletePerm(null);
          void onDeletePermList(id);
        }}
      />
    </div>
  );
}
