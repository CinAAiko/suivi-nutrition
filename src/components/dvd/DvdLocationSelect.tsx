'use client';

import { useEffect, useMemo, useState } from 'react';
import type { DvdLocation, DvdRoom } from '@/lib/dvd/types';

interface DvdLocationSelectProps {
  rooms: DvdRoom[];
  locations: DvdLocation[];
  locationId: string | null;
  shelfLevel: number | null;
  onChange: (next: { location_id: string | null; shelf_level: number | null }) => void;
  allowInheritLabel?: string;
}

const NO_ROOM_SENTINEL = '__none__';

export function DvdLocationSelect({
  rooms,
  locations,
  locationId,
  shelfLevel,
  onChange,
  allowInheritLabel,
}: DvdLocationSelectProps) {
  const [selectedRoomFilter, setSelectedRoomFilter] = useState<string>('');

  const selectedLocation = useMemo(
    () => locations.find((l) => l.id === (locationId ?? '')) ?? null,
    [locations, locationId],
  );

  useEffect(() => {
    if (selectedLocation) {
      setSelectedRoomFilter(selectedLocation.room_id ?? NO_ROOM_SENTINEL);
    }
  }, [selectedLocation]);

  const sortedRooms = useMemo(
    () =>
      [...rooms].sort((a, b) =>
        a.sort_order !== b.sort_order
          ? a.sort_order - b.sort_order
          : a.name.localeCompare(b.name, 'fr'),
      ),
    [rooms],
  );

  const hasRooms = sortedRooms.length > 0;
  const hasUnassignedLocations = useMemo(
    () => locations.some((l) => !l.room_id),
    [locations],
  );

  const filteredLocations = useMemo(() => {
    if (!hasRooms || !selectedRoomFilter) return locations;
    if (selectedRoomFilter === NO_ROOM_SENTINEL) {
      return locations.filter((l) => !l.room_id);
    }
    return locations.filter((l) => l.room_id === selectedRoomFilter);
  }, [hasRooms, selectedRoomFilter, locations]);

  const groupedLocations = useMemo(() => {
    const groups: Array<{ label: string; items: DvdLocation[] }> = [];
    for (const room of sortedRooms) {
      const roomLocs = locations.filter((l) => l.room_id === room.id);
      if (roomLocs.length > 0) {
        groups.push({ label: room.name, items: roomLocs });
      }
    }
    const noRoomLocs = locations.filter((l) => !l.room_id);
    if (noRoomLocs.length > 0) {
      groups.push({ label: 'Sans pièce', items: noRoomLocs });
    }
    return groups;
  }, [sortedRooms, locations]);

  return (
    <div className="space-y-2">
      {hasRooms && (
        <select
          aria-label="Filtrer par pièce"
          value={selectedRoomFilter}
          onChange={(e) => {
            const nextRoom = e.target.value;
            setSelectedRoomFilter(nextRoom);
            if (selectedLocation) {
              const locRoom = selectedLocation.room_id ?? NO_ROOM_SENTINEL;
              if (nextRoom && locRoom !== nextRoom) {
                onChange({ location_id: null, shelf_level: null });
              }
            }
          }}
          className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2 text-[16px] text-[var(--text-primary)] focus:border-[#f59e0b] focus:outline-none"
        >
          <option value="">Toutes les pièces</option>
          {sortedRooms.map((room) => (
            <option key={room.id} value={room.id}>
              {room.name}
            </option>
          ))}
          {hasUnassignedLocations && (
            <option value={NO_ROOM_SENTINEL}>Sans pièce</option>
          )}
        </select>
      )}

      <div className="grid grid-cols-2 gap-2">
        <select
          aria-label="Étagère"
          value={locationId ?? ''}
          onChange={(e) => {
            const nextLocId = e.target.value || null;
            onChange({ location_id: nextLocId, shelf_level: null });
          }}
          className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2 text-[16px] text-[var(--text-primary)] focus:border-[#f59e0b] focus:outline-none"
        >
          <option value="">{allowInheritLabel ?? 'Étagère…'}</option>
          {hasRooms && !selectedRoomFilter
            ? groupedLocations.map((group) => (
                <optgroup key={group.label} label={group.label}>
                  {group.items.map((loc) => (
                    <option key={loc.id} value={loc.id}>
                      {loc.name}
                    </option>
                  ))}
                </optgroup>
              ))
            : filteredLocations.map((loc) => (
                <option key={loc.id} value={loc.id}>
                  {loc.name}
                </option>
              ))}
        </select>

        <select
          aria-label="Étage"
          value={shelfLevel ?? ''}
          disabled={!selectedLocation}
          onChange={(e) =>
            onChange({
              location_id: locationId,
              shelf_level: e.target.value
                ? Number.parseInt(e.target.value, 10) || null
                : null,
            })
          }
          className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2 text-[16px] text-[var(--text-primary)] focus:border-[#f59e0b] focus:outline-none disabled:opacity-40"
        >
          <option value="">Étage…</option>
          {selectedLocation &&
            Array.from(
              { length: selectedLocation.shelf_count },
              (_, i) => i + 1,
            ).map((lvl) => (
              <option key={lvl} value={lvl}>
                Étage {lvl}
                {lvl === 1 ? ' (bas)' : ''}
              </option>
            ))}
        </select>
      </div>
    </div>
  );
}
