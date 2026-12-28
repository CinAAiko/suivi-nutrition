'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  LOCATION_PICKER_NONE,
  LOCATION_PICKER_UNASSIGNED,
  selectRoomForLocationPicker,
  selectShelfForLocationPicker,
} from '@/lib/dvd/lastLocation';
import type { DvdLocation, DvdRoom } from '@/lib/dvd/types';

interface DvdVisualLocationPickerProps {
  rooms: DvdRoom[];
  locations: DvdLocation[];
  locationId: string | null;
  shelfLevel: number | null;
  onChange: (next: {
    location_id: string | null;
    shelf_level: number | null;
  }) => void;
}

export function DvdVisualLocationPicker({
  rooms,
  locations,
  locationId,
  shelfLevel,
  onChange,
}: DvdVisualLocationPickerProps) {
  const sortedRooms = useMemo(
    () =>
      [...rooms].sort((a, b) =>
        a.sort_order !== b.sort_order
          ? a.sort_order - b.sort_order
          : a.name.localeCompare(b.name, 'fr'),
      ),
    [rooms],
  );

  const selectedLocation = useMemo(
    () => locations.find((l) => l.id === (locationId ?? '')) ?? null,
    [locations, locationId],
  );

  const [selectedRoomKey, setSelectedRoomKey] = useState<string>(() => {
    if (selectedLocation) {
      return selectedLocation.room_id ?? LOCATION_PICKER_UNASSIGNED;
    }
    return LOCATION_PICKER_NONE;
  });

  // Sync selected room when locationId changes externally to a valid location
  useEffect(() => {
    if (selectedLocation) {
      setSelectedRoomKey(selectedLocation.room_id ?? LOCATION_PICKER_UNASSIGNED);
    }
  }, [selectedLocation]);

  const hasRooms = sortedRooms.length > 0;
  const hasUnassignedLocations = useMemo(
    () => locations.some((l) => !l.room_id),
    [locations],
  );

  const filteredLocations = useMemo(() => {
    if (!hasRooms) return locations;
    if (selectedRoomKey === LOCATION_PICKER_NONE) return [];
    if (selectedRoomKey === LOCATION_PICKER_UNASSIGNED) {
      return locations.filter((l) => !l.room_id);
    }
    return locations.filter((l) => l.room_id === selectedRoomKey);
  }, [hasRooms, selectedRoomKey, locations]);

  const shelfLevelsDesc = useMemo(() => {
    if (!selectedLocation) return [];
    const count = Math.max(1, Math.round(selectedLocation.shelf_count));
    return Array.from({ length: count }, (_, idx) => count - idx);
  }, [selectedLocation]);

  if (locations.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2.5 text-xs text-[var(--text-muted)]">
        Aucune étagère configurée (ajoute-en dans Réglages).
      </p>
    );
  }

  const pillClass = (active: boolean) =>
    `rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
      active
        ? 'border-[#f59e0b] bg-[#f59e0b]/20 text-amber-800 dark:text-amber-200'
        : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-zinc-700 dark:text-zinc-300 hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
    }`;

  return (
    <div className="space-y-3">
      {/* 1. Pills Pièce */}
      {hasRooms && (
        <div className="space-y-1.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            Pièce
          </p>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              aria-pressed={selectedRoomKey === LOCATION_PICKER_NONE}
              onClick={() => {
                setSelectedRoomKey(LOCATION_PICKER_NONE);
                onChange(selectRoomForLocationPicker(LOCATION_PICKER_NONE, locations));
              }}
              className={pillClass(selectedRoomKey === LOCATION_PICKER_NONE)}
            >
              Aucune
            </button>
            {sortedRooms.map((room) => (
              <button
                key={room.id}
                type="button"
                aria-pressed={selectedRoomKey === room.id}
                onClick={() => {
                  setSelectedRoomKey(room.id);
                  onChange(selectRoomForLocationPicker(room.id, locations));
                }}
                className={pillClass(selectedRoomKey === room.id)}
              >
                {room.name}
              </button>
            ))}
            {hasUnassignedLocations && (
              <button
                type="button"
                aria-pressed={selectedRoomKey === LOCATION_PICKER_UNASSIGNED}
                onClick={() => {
                  setSelectedRoomKey(LOCATION_PICKER_UNASSIGNED);
                  onChange(
                    selectRoomForLocationPicker(
                      LOCATION_PICKER_UNASSIGNED,
                      locations,
                    ),
                  );
                }}
                className={pillClass(
                  selectedRoomKey === LOCATION_PICKER_UNASSIGNED,
                )}
              >
                Sans pièce
              </button>
            )}
          </div>
        </div>
      )}

      {/* 2. Pills Étagère */}
      {(!hasRooms || selectedRoomKey !== LOCATION_PICKER_NONE) && (
        <div className="space-y-1.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            Étagère
          </p>
          {filteredLocations.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">
              Aucune étagère dans cette pièce.
            </p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {!hasRooms && (
                <button
                  type="button"
                  aria-pressed={!locationId}
                  onClick={() =>
                    onChange({ location_id: null, shelf_level: null })
                  }
                  className={pillClass(!locationId)}
                >
                  Aucune
                </button>
              )}
              {filteredLocations.map((loc) => (
                <button
                  key={loc.id}
                  type="button"
                  aria-pressed={locationId === loc.id}
                  onClick={() => onChange(selectShelfForLocationPicker(loc))}
                  className={pillClass(locationId === loc.id)}
                >
                  {loc.name}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 3. Mini-pile verticale Étage (haut -> bas) */}
      {selectedLocation && (
        <div className="space-y-1.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            Étage
          </p>
          <div
            role="group"
            aria-label={`Étages de ${selectedLocation.name}`}
            className="max-w-xs space-y-1.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2"
          >
            {shelfLevelsDesc.map((lvl) => {
              const total = shelfLevelsDesc.length;
              const isActive = shelfLevel === lvl;
              const label =
                total === 1
                  ? 'Étage 1'
                  : lvl === total
                    ? `Étage ${lvl} (haut)`
                    : lvl === 1
                      ? 'Étage 1 (bas)'
                      : `Étage ${lvl}`;
              return (
                <button
                  key={lvl}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => {
                    if (total === 1) {
                      onChange({
                        location_id: selectedLocation.id,
                        shelf_level: 1,
                      });
                      return;
                    }
                    onChange({
                      location_id: selectedLocation.id,
                      shelf_level: isActive ? null : lvl,
                    });
                  }}
                  className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-xs transition ${
                    isActive
                      ? 'border-[#f59e0b] bg-[#f59e0b]/20 font-bold text-amber-800 dark:text-amber-200'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-card)] font-medium text-zinc-700 dark:text-zinc-300 hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <span>{label}</span>
                  <span
                    className={`h-2 w-6 rounded-full ${
                      isActive
                        ? 'bg-[#f59e0b]'
                        : 'bg-zinc-200 dark:bg-zinc-700'
                    }`}
                  />
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
