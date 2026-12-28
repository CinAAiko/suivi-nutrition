import { DVD_STORAGE_KEYS, type DvdLocation, type DvdRoom } from './types';

export interface DvdLastLocation {
  room_id: string | null;
  location_id: string | null;
  shelf_level: number | null;
}

export const LOCATION_PICKER_NONE = '__none__';
export const LOCATION_PICKER_UNASSIGNED = '__unassigned__';

function hasBrowserStorage(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.localStorage?.getItem === 'function' &&
    typeof window.localStorage?.setItem === 'function'
  );
}

export function readLastDvdLocation(): DvdLastLocation | null {
  if (!hasBrowserStorage()) return null;
  try {
    const raw = window.localStorage.getItem(DVD_STORAGE_KEYS.lastLocation);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return null;
    }
    const obj = parsed as Record<string, unknown>;
    const roomId =
      typeof obj.room_id === 'string' && obj.room_id.trim()
        ? obj.room_id.trim()
        : null;
    const locationId =
      typeof obj.location_id === 'string' && obj.location_id.trim()
        ? obj.location_id.trim()
        : null;
    const shelfLevel =
      typeof obj.shelf_level === 'number' &&
      Number.isFinite(obj.shelf_level) &&
      obj.shelf_level >= 1
        ? Math.round(obj.shelf_level)
        : null;
    if (!roomId && !locationId) return null;
    return {
      room_id: roomId,
      location_id: locationId,
      shelf_level: shelfLevel,
    };
  } catch {
    return null;
  }
}

export function saveLastDvdLocation(value: DvdLastLocation): void {
  if (!hasBrowserStorage()) return;
  if (!value.location_id) return;
  try {
    const payload: DvdLastLocation = {
      room_id: value.room_id ?? null,
      location_id: value.location_id,
      shelf_level:
        typeof value.shelf_level === 'number' &&
        Number.isFinite(value.shelf_level) &&
        value.shelf_level >= 1
          ? Math.round(value.shelf_level)
          : null,
    };
    window.localStorage.setItem(
      DVD_STORAGE_KEYS.lastLocation,
      JSON.stringify(payload),
    );
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

export function selectShelfForLocationPicker(location: DvdLocation): {
  location_id: string;
  shelf_level: number | null;
} {
  return {
    location_id: location.id,
    shelf_level: location.shelf_count === 1 ? 1 : null,
  };
}

export function selectRoomForLocationPicker(
  roomKey: string,
  locations: DvdLocation[],
): { location_id: string | null; shelf_level: number | null } {
  if (roomKey === LOCATION_PICKER_NONE) {
    return { location_id: null, shelf_level: null };
  }
  const roomLocs =
    roomKey === LOCATION_PICKER_UNASSIGNED
      ? locations.filter((l) => !l.room_id)
      : locations.filter((l) => l.room_id === roomKey);
  if (roomLocs.length === 1) {
    return selectShelfForLocationPicker(roomLocs[0]);
  }
  return { location_id: null, shelf_level: null };
}

export function resolveInitialPhysicalLocation(
  saved: DvdLastLocation | null,
  rooms: DvdRoom[],
  locations: DvdLocation[],
): { location_id: string | null; shelf_level: number | null } {
  if (locations.length === 0) {
    return { location_id: null, shelf_level: null };
  }

  if (saved) {
    const roomExists =
      saved.room_id === null || rooms.some((r) => r.id === saved.room_id);

    if (saved.location_id) {
      const loc = locations.find((l) => l.id === saved.location_id);
      if (
        loc &&
        roomExists &&
        (saved.room_id === null || loc.room_id === saved.room_id)
      ) {
        const validShelf =
          typeof saved.shelf_level === 'number' &&
          Number.isFinite(saved.shelf_level) &&
          saved.shelf_level >= 1 &&
          saved.shelf_level <= loc.shelf_count
            ? Math.round(saved.shelf_level)
            : loc.shelf_count === 1
              ? 1
              : null;
        return { location_id: loc.id, shelf_level: validShelf };
      }
    }

    if (saved.room_id !== null && roomExists) {
      const roomLocs = locations.filter((l) => l.room_id === saved.room_id);
      if (roomLocs.length === 1) {
        return selectShelfForLocationPicker(roomLocs[0]);
      }
    }
  }

  return selectShelfForLocationPicker(locations[0]);
}
