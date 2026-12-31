'use client';

import { useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BarChart3,
  Check,
  Download,
  Home,
  Layers,
  Lock,
  Plus,
  RefreshCw,
  Save,
  SunMoon,
  Trash2,
  Upload,
  User,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { ThemeToggle } from '@/components/ThemeToggle';
import {
  buildDvdBackupPayloadFromSnapshot,
  dvdStorageMode,
  exportDvdData,
  validateDvdBackupPayload,
} from '@/lib/dvd/dataStore';
import { computeMemberCollectionStats } from '@/lib/dvd/domain';
import {
  DVD_MEMBER_COLORS,
  type DvdBackupPayload,
  type DvdItemWithDetails,
  type DvdLocation,
  type DvdMember,
  type DvdRoom,
  type DvdSnapshot,
} from '@/lib/dvd/types';
import {
  DVD_OFFLINE_DISABLED_CLASS,
  DVD_OFFLINE_WRITE_MESSAGE,
  DvdOfflineNoticeBanner,
  formatLastSyncDateTime,
} from './DvdOfflineUi';

interface DvdSettingsTabProps {
  items?: DvdItemWithDetails[];
  members: DvdMember[];
  activeMemberId: string;
  onSelectActiveMember: (id: string) => void;
  rooms: DvdRoom[];
  locations: DvdLocation[];
  isOffline?: boolean;
  browserOnline?: boolean;
  isSyncing?: boolean;
  lastSyncedAt?: string | null;
  onForceSync?: () => Promise<{ ok: boolean; message: string }>;
  cachedSnapshot?: DvdSnapshot | null;
  onUpdateMember: (
    id: string,
    patch: { name: string; color: string },
  ) => Promise<void>;
  onUpdateMemberWishlistPin: (
    memberId: string,
    pin: string | null,
  ) => Promise<void>;
  onCreateRoom: (input: { name: string }) => Promise<void>;
  onUpdateRoom: (id: string, patch: { name?: string }) => Promise<void>;
  onReorderRooms: (orderedIds: string[]) => Promise<void>;
  onDeleteRoom: (id: string) => Promise<void>;
  onCreateLocation: (input: {
    name: string;
    shelf_count: number;
    room_id: string | null;
  }) => Promise<void>;
  onUpdateLocation: (
    id: string,
    patch: { name?: string; shelf_count?: number; room_id?: string | null },
  ) => Promise<void>;
  onReorderLocations: (orderedIds: string[]) => Promise<void>;
  onDeleteLocation: (id: string) => Promise<void>;
  onImportBackup: (payload: DvdBackupPayload) => Promise<void>;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

export function DvdSettingsTab({
  items = [],
  members,
  activeMemberId,
  onSelectActiveMember,
  rooms,
  locations,
  isOffline = false,
  browserOnline = true,
  isSyncing = false,
  lastSyncedAt = null,
  onForceSync,
  cachedSnapshot = null,
  onUpdateMember,
  onUpdateMemberWishlistPin,
  onCreateRoom,
  onUpdateRoom,
  onReorderRooms,
  onDeleteRoom,
  onCreateLocation,
  onUpdateLocation,
  onReorderLocations,
  onDeleteLocation,
  onImportBackup,
  onNotify,
}: DvdSettingsTabProps) {
  // Member draft names/colors
  const [memberDrafts, setMemberDrafts] = useState<
    Record<string, { name: string; color: string }>
  >({});
  // Member Wishlist PIN drafts (4 digits)
  const [pinDrafts, setPinDrafts] = useState<Record<string, string>>({});

  // Room form & drafts
  const [newRoomName, setNewRoomName] = useState('');
  const [roomDrafts, setRoomDrafts] = useState<Record<string, string>>({});
  const [roomToDelete, setRoomToDelete] = useState<DvdRoom | null>(null);

  // New location form
  const [newLocName, setNewLocName] = useState('');
  const [newLocShelves, setNewLocShelves] = useState('3');
  const [newLocRoomId, setNewLocRoomId] = useState('');

  // Location inline edit drafts
  const [locDrafts, setLocDrafts] = useState<
    Record<string, { name: string; shelf_count: string; room_id: string }>
  >({});

  // Delete confirmation
  const [locToDelete, setLocToDelete] = useState<DvdLocation | null>(null);

  const collectionStats = useMemo(
    () =>
      computeMemberCollectionStats(
        items,
        items.flatMap((it) => it.seasons),
        members,
      ),
    [items, members],
  );

  // Import JSON backup confirmation
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [pendingBackup, setPendingBackup] = useState<DvdBackupPayload | null>(
    null,
  );
  const [busy, setBusy] = useState(false);

  const groupedLocations = useMemo(() => {
    const groups: Array<{ room: DvdRoom | null; label: string; items: DvdLocation[] }> = [];
    const roomIds = new Set(rooms.map((r) => r.id));

    for (const room of rooms) {
      const roomLocs = locations.filter((l) => l.room_id === room.id);
      if (roomLocs.length > 0) {
        groups.push({ room, label: room.name, items: roomLocs });
      }
    }

    const noRoomLocs = locations.filter(
      (l) => !l.room_id || !roomIds.has(l.room_id),
    );
    if (noRoomLocs.length > 0) {
      groups.push({ room: null, label: 'Sans pièce', items: noRoomLocs });
    }
    return groups;
  }, [rooms, locations]);

  const getMemberDraft = (m: DvdMember) =>
    memberDrafts[m.id] ?? { name: m.name, color: m.color };

  const getLocDraft = (l: DvdLocation) =>
    locDrafts[l.id] ?? {
      name: l.name,
      shelf_count: String(l.shelf_count),
      room_id: l.room_id ?? '',
    };

  const handleSaveMember = async (m: DvdMember) => {
    const draft = getMemberDraft(m);
    if (!draft.name.trim()) {
      onNotify('Le nom du membre ne peut pas être vide.', 'error');
      return;
    }
    setBusy(true);
    try {
      await onUpdateMember(m.id, draft);
      setMemberDrafts((prev) => {
        const copy = { ...prev };
        delete copy[m.id];
        return copy;
      });
    } finally {
      setBusy(false);
    }
  };

  const handleAddRoom = async () => {
    const name = newRoomName.trim();
    if (!name) {
      onNotify('Indiquez le nom de la pièce.', 'error');
      return;
    }
    setBusy(true);
    try {
      await onCreateRoom({ name });
      setNewRoomName('');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveRoom = async (room: DvdRoom) => {
    const name = (roomDrafts[room.id] ?? room.name).trim();
    if (!name) {
      onNotify('Le nom de la pièce ne peut pas être vide.', 'error');
      return;
    }
    setBusy(true);
    try {
      await onUpdateRoom(room.id, { name });
      setRoomDrafts((prev) => {
        const copy = { ...prev };
        delete copy[room.id];
        return copy;
      });
    } finally {
      setBusy(false);
    }
  };

  const handleMoveRoom = async (index: number, delta: -1 | 1) => {
    const nextIndex = index + delta;
    if (nextIndex < 0 || nextIndex >= rooms.length) return;
    const ids = rooms.map((r) => r.id);
    const [moved] = ids.splice(index, 1);
    ids.splice(nextIndex, 0, moved);
    setBusy(true);
    try {
      await onReorderRooms(ids);
    } finally {
      setBusy(false);
    }
  };

  const handleAddLocation = async () => {
    const name = newLocName.trim();
    const count = Math.max(1, Number.parseInt(newLocShelves, 10) || 1);
    if (!name) {
      onNotify('Indiquez le nom de l’étagère.', 'error');
      return;
    }
    setBusy(true);
    try {
      await onCreateLocation({
        name,
        shelf_count: count,
        room_id: newLocRoomId || null,
      });
      setNewLocName('');
      setNewLocShelves('3');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveLocation = async (loc: DvdLocation) => {
    const draft = getLocDraft(loc);
    const name = draft.name.trim();
    const shelfCount = Math.max(1, Number.parseInt(draft.shelf_count, 10) || 1);
    if (!name) {
      onNotify('Le nom de l’étagère ne peut pas être vide.', 'error');
      return;
    }
    setBusy(true);
    try {
      await onUpdateLocation(loc.id, {
        name,
        shelf_count: shelfCount,
        room_id: draft.room_id || null,
      });
      setLocDrafts((prev) => {
        const copy = { ...prev };
        delete copy[loc.id];
        return copy;
      });
    } finally {
      setBusy(false);
    }
  };

  const handleMoveLocation = async (locId: string, delta: -1 | 1) => {
    const index = locations.findIndex((l) => l.id === locId);
    if (index === -1) return;
    const nextIndex = index + delta;
    if (nextIndex < 0 || nextIndex >= locations.length) return;
    const ids = locations.map((l) => l.id);
    const [moved] = ids.splice(index, 1);
    ids.splice(nextIndex, 0, moved);
    setBusy(true);
    try {
      await onReorderLocations(ids);
    } finally {
      setBusy(false);
    }
  };

  const handleExportJson = async () => {
    setBusy(true);
    try {
      const payload =
        isOffline && cachedSnapshot
          ? buildDvdBackupPayloadFromSnapshot(cachedSnapshot)
          : await exportDvdData();
      const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const stamp = new Date().toISOString().slice(0, 10);
      a.href = url;
      a.download = `dvdtheque-backup-${stamp}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      onNotify(
        isOffline
          ? 'Sauvegarde JSON exportée depuis le cache local (sans wishlist).'
          : 'Sauvegarde JSON exportée.',
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Erreur lors de l’export.',
        'error',
      );
    } finally {
      setBusy(false);
    }
  };

  const handlePickImportFile = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const validated = validateDvdBackupPayload(parsed);
      setPendingBackup(validated);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Fichier JSON invalide.',
        'error',
      );
    }
  };

  const formattedLastSync = formatLastSyncDateTime(lastSyncedAt);

  return (
    <div className="space-y-4">
      {isOffline && <DvdOfflineNoticeBanner />}

      {/* Connexion & synchronisation (mode Supabase uniquement) */}
      {dvdStorageMode === 'supabase' && (
        <section className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 shadow-sm dark:shadow-none">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                  isOffline
                    ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                    : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                }`}
              >
                {isOffline ? (
                  <WifiOff className="h-4 w-4" />
                ) : (
                  <Wifi className="h-4 w-4" />
                )}
              </span>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-bold text-[var(--text-primary)]">
                    Connexion &amp; synchro
                  </h2>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                      isOffline
                        ? 'border-amber-300/80 bg-amber-50 text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-300'
                        : 'border-emerald-300/80 bg-emerald-50 text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-300'
                    }`}
                  >
                    {isOffline ? 'Hors ligne' : 'En ligne'}
                  </span>
                </div>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  {formattedLastSync
                    ? `Dernière synchro en cache : ${formattedLastSync}`
                    : 'Aucune synchro en cache enregistrée'}
                </p>
              </div>
            </div>

            {onForceSync && (
              <button
                type="button"
                disabled={isSyncing || !browserOnline}
                title={
                  !browserOnline
                    ? 'Impossible de synchroniser hors ligne'
                    : undefined
                }
                onClick={async () => {
                  const res = await onForceSync();
                  onNotify(res.message, res.ok ? 'success' : 'error');
                }}
                className={`inline-flex items-center gap-1.5 rounded-2xl border border-[#f59e0b]/45 bg-[#f59e0b]/15 px-3.5 py-2 text-xs font-semibold text-amber-800 transition hover:bg-[#f59e0b]/25 dark:text-amber-200 ${DVD_OFFLINE_DISABLED_CLASS}`}
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`}
                />
                {isSyncing ? 'Synchro…' : 'Forcer la synchro'}
              </button>
            )}
          </div>
        </section>
      )}

      {/* Compte actif (changement rapide -> redirection vers Collection) */}
      <section className="rounded-3xl border border-[#f59e0b]/40 bg-[var(--bg-card)] p-4">
        <div className="mb-3 flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#f59e0b]/15 text-amber-700 dark:text-[#f59e0b]">
            <User className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-sm font-bold text-[var(--text-primary)]">Compte actif</h2>
            <p className="text-[11px] text-[var(--text-secondary)]">
              Choisissez votre profil — retour automatique vers Collection
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {members.map((member) => {
            const isActive = member.id === activeMemberId;
            return (
              <button
                key={member.id}
                type="button"
                onClick={() => onSelectActiveMember(member.id)}
                className={`flex items-center justify-between gap-2.5 rounded-2xl border px-3.5 py-2.5 text-left transition active:scale-[0.98] ${
                  isActive
                    ? 'border-[#f59e0b]/70 bg-[#f59e0b]/15 text-[var(--text-primary)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-zinc-700 dark:text-zinc-300 hover:border-[var(--border-strong)]'
                }`}
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  <span
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl text-black"
                    style={{ backgroundColor: member.color }}
                  >
                    <User className="h-3.5 w-3.5" />
                  </span>
                  <span className="truncate text-sm font-semibold">
                    {member.name}
                  </span>
                </span>
                {isActive && (
                  <Check className="h-4 w-4 shrink-0 text-amber-700 dark:text-[#f59e0b]" />
                )}
              </button>
            );
          })}
        </div>
      </section>

      {/* Membres famille */}
      <section className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-sm dark:shadow-none p-4">
        <div className="mb-3 flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#f59e0b]/15 text-amber-700 dark:text-[#f59e0b]">
            <Users className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-sm font-bold text-[var(--text-primary)]">
              Membres de la famille ({members.length})
            </h2>
            <p className="text-[11px] text-[var(--text-secondary)]">
              Personnalisez les noms et couleurs des profils
            </p>
          </div>
        </div>

        <div className="space-y-3">
          {members.map((member) => {
            const draft = getMemberDraft(member);
            const dirty =
              draft.name !== member.name || draft.color !== member.color;
            return (
              <div
                key={member.id}
                className="space-y-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3"
              >
                <div className="flex items-center gap-2">
                  <span
                    className="h-4 w-4 shrink-0 rounded-full"
                    style={{ backgroundColor: draft.color }}
                  />
                  <input
                    type="text"
                    disabled={isOffline}
                    title={isOffline ? DVD_OFFLINE_WRITE_MESSAGE : undefined}
                    value={draft.name}
                    onChange={(e) =>
                      setMemberDrafts((prev) => ({
                        ...prev,
                        [member.id]: { ...draft, name: e.target.value },
                      }))
                    }
                    className={`min-w-0 flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1.5 text-[16px] text-[var(--text-primary)] focus:border-[#f59e0b] focus:outline-none ${DVD_OFFLINE_DISABLED_CLASS}`}
                  />
                  <button
                    type="button"
                    disabled={!dirty || busy || isOffline}
                    title={isOffline ? DVD_OFFLINE_WRITE_MESSAGE : undefined}
                    onClick={() => void handleSaveMember(member)}
                    className={`inline-flex h-[38px] items-center gap-1 rounded-xl bg-[#f59e0b] px-3 text-xs font-bold text-black ${DVD_OFFLINE_DISABLED_CLASS}`}
                  >
                    <Save className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="flex flex-wrap gap-1.5 pl-6">
                  {DVD_MEMBER_COLORS.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      disabled={isOffline}
                      title={isOffline ? DVD_OFFLINE_WRITE_MESSAGE : undefined}
                      aria-label={`Couleur ${hex}`}
                      onClick={() =>
                        setMemberDrafts((prev) => ({
                          ...prev,
                          [member.id]: { ...draft, color: hex },
                        }))
                      }
                      className={`h-6 w-6 rounded-full border-2 transition ${DVD_OFFLINE_DISABLED_CLASS} ${
                        draft.color === hex
                          ? 'scale-110 border-white'
                          : 'border-transparent opacity-70 hover:opacity-100'
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>

                {/* PIN Wishlist (4 chiffres, optionnel, uniquement pour la Wishlist) */}
                <div className="space-y-1.5 border-t border-[var(--border-subtle)] pt-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--text-secondary)]">
                      <Lock className="h-3 w-3" />
                      PIN Wishlist (4 chiffres)
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        member.wishlist_pin
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : 'bg-zinc-100 dark:bg-zinc-900 text-[var(--text-muted)]'
                      }`}
                    >
                      {member.wishlist_pin ? 'PIN actif' : 'Aucun PIN'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={4}
                      disabled={isOffline}
                      title={isOffline ? DVD_OFFLINE_WRITE_MESSAGE : undefined}
                      value={pinDrafts[member.id] ?? ''}
                      onChange={(e) => {
                        const digits = e.target.value
                          .replace(/[^0-9]/g, '')
                          .slice(0, 4);
                        setPinDrafts((prev) => ({
                          ...prev,
                          [member.id]: digits,
                        }));
                      }}
                      placeholder={member.wishlist_pin ? 'Nouveau PIN' : '••••'}
                      aria-label={`PIN Wishlist pour ${member.name}`}
                      className={`min-w-0 flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1.5 text-center font-mono text-[16px] tracking-[0.35em] text-[var(--text-primary)] placeholder:tracking-normal placeholder:text-[var(--text-muted)] focus:border-[#f59e0b] focus:outline-none ${DVD_OFFLINE_DISABLED_CLASS}`}
                    />
                    <button
                      type="button"
                      disabled={
                        busy ||
                        isOffline ||
                        (pinDrafts[member.id] ?? '').length !== 4
                      }
                      title={isOffline ? DVD_OFFLINE_WRITE_MESSAGE : undefined}
                      onClick={async () => {
                        const value = pinDrafts[member.id] ?? '';
                        if (value.length !== 4) return;
                        setBusy(true);
                        try {
                          await onUpdateMemberWishlistPin(member.id, value);
                          setPinDrafts((prev) => {
                            const copy = { ...prev };
                            delete copy[member.id];
                            return copy;
                          });
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className={`inline-flex h-[38px] shrink-0 items-center rounded-xl bg-[#f59e0b] px-3 text-xs font-bold text-black ${DVD_OFFLINE_DISABLED_CLASS}`}
                    >
                      Enregistrer
                    </button>
                    {member.wishlist_pin && (
                      <button
                        type="button"
                        disabled={busy || isOffline}
                        title={isOffline ? DVD_OFFLINE_WRITE_MESSAGE : undefined}
                        onClick={async () => {
                          setBusy(true);
                          try {
                            await onUpdateMemberWishlistPin(member.id, null);
                            setPinDrafts((prev) => {
                              const copy = { ...prev };
                              delete copy[member.id];
                              return copy;
                            });
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className={`inline-flex h-[38px] shrink-0 items-center rounded-xl border border-red-500/30 bg-red-500/10 px-2.5 text-xs font-semibold text-red-700 dark:text-red-300 hover:bg-red-500/20 ${DVD_OFFLINE_DISABLED_CLASS}`}
                      >
                        Retirer
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Statistiques de la collection (Physique uniquement, 1 saison = 1 série) */}
      <section className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 shadow-sm dark:shadow-none">
        <div className="mb-3 flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#f59e0b]/15 text-amber-700 dark:text-[#f59e0b]">
            <BarChart3 className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-sm font-bold text-[var(--text-primary)]">
              Statistiques de la collection (Physique)
            </h2>
            <p className="text-[11px] text-[var(--text-secondary)]">
              Supports physiques uniquement · 1 saison = 1 série
            </p>
          </div>
        </div>

        <div className="overflow-hidden rounded-2xl border border-[var(--border-subtle)]">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                <th className="px-3 py-2">Profil</th>
                <th className="px-2 py-2 text-right">Films</th>
                <th className="px-2 py-2 text-right">Séries (saisons)</th>
                <th className="px-3 py-2 text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {[...collectionStats.members, collectionStats.family].map(
                (row) => (
                  <tr
                    key={row.memberId ?? '__family__'}
                    className="bg-[var(--bg-card)]"
                  >
                    <td className="px-3 py-2 font-medium text-[var(--text-primary)]">
                      <span className="inline-flex items-center gap-2">
                        <span
                          className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                            row.color ? '' : 'bg-zinc-400 dark:bg-zinc-500'
                          }`}
                          style={
                            row.color
                              ? { backgroundColor: row.color }
                              : undefined
                          }
                        />
                        <span className="truncate">{row.name}</span>
                      </span>
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums text-[var(--text-secondary)]">
                      {row.movies}
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums text-[var(--text-secondary)]">
                      {row.series}
                    </td>
                    <td className="px-3 py-2 text-right font-bold tabular-nums text-[var(--text-primary)]">
                      {row.total}
                    </td>
                  </tr>
                ),
              )}
            </tbody>
            <tfoot>
              <tr className="border-t border-[var(--border-strong)] bg-[#f59e0b]/10 font-bold text-[var(--text-primary)]">
                <td className="px-3 py-2">Total général</td>
                <td className="px-2 py-2 text-right tabular-nums">
                  {collectionStats.total.movies}
                </td>
                <td className="px-2 py-2 text-right tabular-nums">
                  {collectionStats.total.series}
                </td>
                <td className="px-3 py-2 text-right tabular-nums text-amber-800 dark:text-[#f59e0b]">
                  {collectionStats.total.total}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
        {collectionStats.hasSharedOwnership && (
          <p className="mt-2 text-[11px] text-[var(--text-muted)]">
            Certains titres ou saisons sont en co-propriété : ils comptent pour
            chaque propriétaire, mais une seule fois dans le total général.
          </p>
        )}
      </section>

      {/* Pièces (dvd_rooms) */}
      <section className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-sm dark:shadow-none p-4">
        <div className="mb-3 flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#f59e0b]/15 text-amber-700 dark:text-[#f59e0b]">
            <Home className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-sm font-bold text-[var(--text-primary)]">Pièces</h2>
            <p className="text-[11px] text-[var(--text-secondary)]">
              Niveau supérieur aux étagères (Salon, Bureau, Chambre…)
            </p>
          </div>
        </div>

        <div className="mb-3 flex gap-2">
          <input
            type="text"
            disabled={isOffline}
            title={isOffline ? DVD_OFFLINE_WRITE_MESSAGE : undefined}
            value={newRoomName}
            onChange={(e) => setNewRoomName(e.target.value)}
            placeholder="Ex. Salon, Bureau…"
            className={`min-w-0 flex-1 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-[16px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[#f59e0b] focus:outline-none ${DVD_OFFLINE_DISABLED_CLASS}`}
          />
          <button
            type="button"
            disabled={busy || isOffline}
            title={isOffline ? DVD_OFFLINE_WRITE_MESSAGE : undefined}
            onClick={() => void handleAddRoom()}
            aria-label="Ajouter la pièce"
            className={`flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-2xl bg-[#f59e0b] text-black ${DVD_OFFLINE_DISABLED_CLASS}`}
          >
            <Plus className="h-5 w-5" />
          </button>
        </div>

        {rooms.length === 0 ? (
          <p className="py-2 text-center text-xs italic text-[var(--text-muted)]">
            Aucune pièce définie (optionnel).
          </p>
        ) : (
          <div className="space-y-2">
            {rooms.map((room, idx) => {
              const draftName = roomDrafts[room.id] ?? room.name;
              const dirty = draftName !== room.name;
              const shelfCountInRoom = locations.filter(
                (l) => l.room_id === room.id,
              ).length;
              return (
                <div
                  key={room.id}
                  className="flex flex-wrap items-center gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5"
                >
                  <input
                    type="text"
                    disabled={isOffline}
                    title={isOffline ? DVD_OFFLINE_WRITE_MESSAGE : undefined}
                    value={draftName}
                    onChange={(e) =>
                      setRoomDrafts((prev) => ({
                        ...prev,
                        [room.id]: e.target.value,
                      }))
                    }
                    className={`min-w-0 flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1.5 text-[16px] text-[var(--text-primary)] focus:border-[#f59e0b] focus:outline-none ${DVD_OFFLINE_DISABLED_CLASS}`}
                  />
                  <span className="shrink-0 text-[10px] text-[var(--text-muted)]">
                    {shelfCountInRoom} étag.
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={idx === 0 || busy || isOffline}
                      title={isOffline ? DVD_OFFLINE_WRITE_MESSAGE : undefined}
                      aria-label="Monter la pièce"
                      onClick={() => void handleMoveRoom(idx, -1)}
                      className={`flex h-8 w-8 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] text-zinc-700 dark:text-zinc-300 ${DVD_OFFLINE_DISABLED_CLASS}`}
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === rooms.length - 1 || busy || isOffline}
                      title={isOffline ? DVD_OFFLINE_WRITE_MESSAGE : undefined}
                      aria-label="Descendre la pièce"
                      onClick={() => void handleMoveRoom(idx, 1)}
                      className={`flex h-8 w-8 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] text-zinc-700 dark:text-zinc-300 ${DVD_OFFLINE_DISABLED_CLASS}`}
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    {dirty && (
                      <button
                        type="button"
                        disabled={busy || isOffline}
                        title={isOffline ? DVD_OFFLINE_WRITE_MESSAGE : undefined}
                        onClick={() => void handleSaveRoom(room)}
                        className={`inline-flex h-8 items-center gap-1 rounded-xl bg-[#f59e0b] px-2.5 text-[11px] font-bold text-black ${DVD_OFFLINE_DISABLED_CLASS}`}
                      >
                        <Save className="h-3 w-3" />
                        OK
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busy || isOffline}
                      title={isOffline ? DVD_OFFLINE_WRITE_MESSAGE : undefined}
                      aria-label={`Supprimer ${room.name}`}
                      onClick={() => setRoomToDelete(room)}
                      className={`flex h-8 w-8 items-center justify-center rounded-xl border border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-400 ${DVD_OFFLINE_DISABLED_CLASS}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Étagères (dvd_locations) regroupées par pièce */}
      <section className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-sm dark:shadow-none p-4">
        <div className="mb-3 flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#f59e0b]/15 text-amber-700 dark:text-[#f59e0b]">
            <Layers className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-sm font-bold text-[var(--text-primary)]">Étagères</h2>
            <p className="text-[11px] text-[var(--text-secondary)]">
              Associez chaque étagère à une pièce et définissez son nombre
              d&apos;étages
            </p>
          </div>
        </div>

        {/* Formulaire d'ajout */}
        <div className="mb-3 space-y-2">
          {rooms.length > 0 && (
            <select
              aria-label="Pièce de la nouvelle étagère"
              disabled={isOffline}
              title={isOffline ? DVD_OFFLINE_WRITE_MESSAGE : undefined}
              value={newLocRoomId}
              onChange={(e) => setNewLocRoomId(e.target.value)}
              className={`w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-[16px] text-[var(--text-primary)] focus:border-[#f59e0b] focus:outline-none ${DVD_OFFLINE_DISABLED_CLASS}`}
            >
              <option value="">Aucune pièce</option>
              {rooms.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          )}
          <div className="grid grid-cols-[1fr_76px_auto] gap-2">
            <input
              type="text"
              disabled={isOffline}
              title={isOffline ? DVD_OFFLINE_WRITE_MESSAGE : undefined}
              value={newLocName}
              onChange={(e) => setNewLocName(e.target.value)}
              placeholder="Ex. Bibliothèque TV"
              className={`min-w-0 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-[16px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[#f59e0b] focus:outline-none ${DVD_OFFLINE_DISABLED_CLASS}`}
            />
            <input
              type="number"
              inputMode="numeric"
              min={1}
              disabled={isOffline}
              title={isOffline ? DVD_OFFLINE_WRITE_MESSAGE : undefined}
              value={newLocShelves}
              onChange={(e) => setNewLocShelves(e.target.value)}
              aria-label="Nombre d'étages"
              placeholder="Ét."
              className={`rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2 text-center text-[16px] text-[var(--text-primary)] focus:border-[#f59e0b] focus:outline-none ${DVD_OFFLINE_DISABLED_CLASS}`}
            />
            <button
              type="button"
              disabled={busy || isOffline}
              title={isOffline ? DVD_OFFLINE_WRITE_MESSAGE : undefined}
              onClick={() => void handleAddLocation()}
              aria-label="Ajouter l'étagère"
              className={`flex h-[42px] w-[42px] items-center justify-center rounded-2xl bg-[#f59e0b] text-black ${DVD_OFFLINE_DISABLED_CLASS}`}
            >
              <Plus className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Liste des étagères regroupées par pièce */}
        {locations.length === 0 ? (
          <p className="py-2 text-center text-xs italic text-[var(--text-muted)]">
            Aucune étagère enregistrée.
          </p>
        ) : (
          <div className="space-y-3">
            {groupedLocations.map((group) => (
              <div key={group.room?.id ?? '__none__'} className="space-y-2">
                {rooms.length > 0 && (
                  <p className="px-1 text-[10px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                    {group.label}
                  </p>
                )}

                {group.items.map((loc) => {
                  const globalIdx = locations.findIndex((l) => l.id === loc.id);
                  const draft = getLocDraft(loc);
                  const dirty =
                    draft.name !== loc.name ||
                    (Number.parseInt(draft.shelf_count, 10) || 1) !==
                      loc.shelf_count ||
                    (draft.room_id || null) !== loc.room_id;

                  return (
                    <div
                      key={loc.id}
                      className="space-y-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5"
                    >
                      <div className="grid grid-cols-[1fr_70px] gap-2">
                        <input
                          type="text"
                          disabled={isOffline}
                          title={isOffline ? DVD_OFFLINE_WRITE_MESSAGE : undefined}
                          value={draft.name}
                          onChange={(e) =>
                            setLocDrafts((prev) => ({
                              ...prev,
                              [loc.id]: { ...draft, name: e.target.value },
                            }))
                          }
                          className={`min-w-0 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1.5 text-[16px] text-[var(--text-primary)] focus:border-[#f59e0b] focus:outline-none ${DVD_OFFLINE_DISABLED_CLASS}`}
                        />
                        <input
                          type="number"
                          inputMode="numeric"
                          min={1}
                          disabled={isOffline}
                          title={isOffline ? DVD_OFFLINE_WRITE_MESSAGE : undefined}
                          aria-label="Étages"
                          value={draft.shelf_count}
                          onChange={(e) =>
                            setLocDrafts((prev) => ({
                              ...prev,
                              [loc.id]: {
                                ...draft,
                                shelf_count: e.target.value,
                              },
                            }))
                          }
                          className={`w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2 py-1.5 text-center text-[16px] text-[var(--text-primary)] focus:border-[#f59e0b] focus:outline-none ${DVD_OFFLINE_DISABLED_CLASS}`}
                        />
                      </div>

                      {rooms.length > 0 && (
                        <select
                          aria-label={`Pièce de ${loc.name}`}
                          disabled={isOffline}
                          title={isOffline ? DVD_OFFLINE_WRITE_MESSAGE : undefined}
                          value={draft.room_id}
                          onChange={(e) =>
                            setLocDrafts((prev) => ({
                              ...prev,
                              [loc.id]: { ...draft, room_id: e.target.value },
                            }))
                          }
                          className={`w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1.5 text-[16px] text-zinc-800 dark:text-zinc-200 focus:border-[#f59e0b] focus:outline-none ${DVD_OFFLINE_DISABLED_CLASS}`}
                        >
                          <option value="">Aucune pièce</option>
                          {rooms.map((r) => (
                            <option key={r.id} value={r.id}>
                              {r.name}
                            </option>
                          ))}
                        </select>
                      )}

                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] text-[var(--text-muted)]">
                          {loc.shelf_count} étage
                          {loc.shelf_count > 1 ? 's' : ''}
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={globalIdx <= 0 || busy || isOffline}
                            title={isOffline ? DVD_OFFLINE_WRITE_MESSAGE : undefined}
                            aria-label="Monter"
                            onClick={() => void handleMoveLocation(loc.id, -1)}
                            className={`flex h-8 w-8 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] text-zinc-700 dark:text-zinc-300 ${DVD_OFFLINE_DISABLED_CLASS}`}
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={
                              globalIdx === locations.length - 1 ||
                              busy ||
                              isOffline
                            }
                            title={isOffline ? DVD_OFFLINE_WRITE_MESSAGE : undefined}
                            aria-label="Descendre"
                            onClick={() => void handleMoveLocation(loc.id, 1)}
                            className={`flex h-8 w-8 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] text-zinc-700 dark:text-zinc-300 ${DVD_OFFLINE_DISABLED_CLASS}`}
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                          {dirty && (
                            <button
                              type="button"
                              disabled={busy || isOffline}
                              title={isOffline ? DVD_OFFLINE_WRITE_MESSAGE : undefined}
                              onClick={() => void handleSaveLocation(loc)}
                              className={`inline-flex h-8 items-center gap-1 rounded-xl bg-[#f59e0b] px-2.5 text-[11px] font-bold text-black ${DVD_OFFLINE_DISABLED_CLASS}`}
                            >
                              <Save className="h-3 w-3" />
                              OK
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={busy || isOffline}
                            title={isOffline ? DVD_OFFLINE_WRITE_MESSAGE : undefined}
                            aria-label={`Supprimer ${loc.name}`}
                            onClick={() => setLocToDelete(loc)}
                            className={`flex h-8 w-8 items-center justify-center rounded-xl border border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-400 ${DVD_OFFLINE_DISABLED_CLASS}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Apparence (Clair / Sombre / Auto) */}
      <section className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 shadow-sm dark:shadow-none">
        <div className="mb-3 flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#f59e0b]/15 text-amber-700 dark:text-[#f59e0b]">
            <SunMoon className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-sm font-bold text-[var(--text-primary)]">
              Apparence
            </h2>
            <p className="text-[11px] text-[var(--text-secondary)]">
              Thème clair, sombre ou automatique selon votre appareil
            </p>
          </div>
        </div>
        <ThemeToggle />
      </section>

      {/* Export / Import JSON */}
      <section className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-sm dark:shadow-none p-4">
        <h2 className="text-sm font-bold text-[var(--text-primary)]">
          Sauvegarde &amp; Restauration (JSON)
        </h2>
        <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
          Exporte ou restaure l&apos;intégralité des 14 tables{' '}
          <code className="text-zinc-700 dark:text-zinc-300">dvd_*</code> (incluant{' '}
          <code className="text-zinc-700 dark:text-zinc-300">dvd_rooms</code> et{' '}
          <code className="text-zinc-700 dark:text-zinc-300">dvd_boxsets</code>, compatible Supabase
          et <code className="text-zinc-700 dark:text-zinc-300">localStorage</code>).
        </p>

        <div className="mt-3 grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleExportJson()}
            className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-[#f59e0b]/40 bg-[#f59e0b]/15 py-2.5 text-xs font-semibold text-amber-800 dark:text-amber-200"
          >
            <Download className="h-3.5 w-3.5" />
            Exporter JSON
          </button>

          <button
            type="button"
            disabled={busy || isOffline}
            title={isOffline ? DVD_OFFLINE_WRITE_MESSAGE : undefined}
            onClick={() => fileInputRef.current?.click()}
            className={`inline-flex items-center justify-center gap-1.5 rounded-2xl border border-[var(--border-subtle)] bg-zinc-100 dark:bg-zinc-900 py-2.5 text-xs font-semibold text-zinc-800 dark:text-zinc-200 ${DVD_OFFLINE_DISABLED_CLASS}`}
          >
            <Upload className="h-3.5 w-3.5" />
            Importer JSON
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={(e) => void handlePickImportFile(e)}
            className="hidden"
          />
        </div>
      </section>

      <ConfirmDialog
        open={Boolean(roomToDelete)}
        title="Supprimer cette pièce ?"
        description={`Les étagères de « ${roomToDelete?.name ?? ''} » seront conservées et passeront dans « Sans pièce ».`}
        confirmLabel="Supprimer"
        onCancel={() => setRoomToDelete(null)}
        onConfirm={() => {
          const target = roomToDelete;
          setRoomToDelete(null);
          if (target) void onDeleteRoom(target.id);
        }}
      />

      <ConfirmDialog
        open={Boolean(locToDelete)}
        title="Supprimer cette étagère ?"
        description={`Les œuvres rangées sur « ${locToDelete?.name ?? ''} » seront conservées mais n'auront plus d'emplacement attribué.`}
        confirmLabel="Supprimer"
        onCancel={() => setLocToDelete(null)}
        onConfirm={() => {
          const target = locToDelete;
          setLocToDelete(null);
          if (target) void onDeleteLocation(target.id);
        }}
      />

      <ConfirmDialog
        open={Boolean(pendingBackup)}
        title="Restaurer la sauvegarde JSON ?"
        description={
          pendingBackup
            ? `Cette action remplace toutes vos données DVDthèque actuelles par ${pendingBackup.dvd_items.length} œuvre(s), ${pendingBackup.dvd_boxsets.length} coffret(s), ${pendingBackup.dvd_rooms.length} pièce(s), ${pendingBackup.dvd_locations.length} étagère(s), ${pendingBackup.dvd_members.length} membre(s), ${pendingBackup.dvd_watches.length} visionnage(s) et ${pendingBackup.dvd_random_pool.length} entrée(s) du tirage famille.`
            : ''
        }
        confirmLabel="Écraser & restaurer"
        onCancel={() => setPendingBackup(null)}
        onConfirm={() => {
          const payload = pendingBackup;
          setPendingBackup(null);
          if (payload) void onImportBackup(payload);
        }}
      />
    </div>
  );
}
