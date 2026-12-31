import type { DvdSnapshot } from './types';

export const DVD_OFFLINE_CACHE_DB_NAME = 'dvd_offline_cache_db';
export const DVD_OFFLINE_CACHE_DB_VERSION = 1;
export const DVD_OFFLINE_CACHE_STORE_NAME = 'snapshots';
export const DVD_OFFLINE_CACHE_KEY = 'dvd_cache_v1';

export type DvdCacheableSnapshot = Omit<DvdSnapshot, 'wishlist'> & {
  wishlist?: never;
};

export interface DvdOfflineCacheEntry {
  updatedAt: string | null; // ISO timestamp brut lu depuis dvd_sync_meta
  savedAt: string; // Date locale ISO de la dernière sauvegarde cache
  snapshot: DvdCacheableSnapshot; // JAMAIS de dvd_wishlist !
}

// =============================================================================
// Pure helpers (SSR-safe & unit-testable without a browser)
// =============================================================================

export function stripWishlistFromSnapshot(
  snapshot: DvdSnapshot,
): DvdCacheableSnapshot {
  const sanitized = { ...snapshot } as Record<string, unknown>;
  delete sanitized.wishlist;
  return sanitized as DvdCacheableSnapshot;
}

export function hydrateCachedSnapshot(entry: DvdOfflineCacheEntry): DvdSnapshot {
  const sanitized = {
    ...(entry.snapshot as unknown as Record<string, unknown>),
  };
  delete sanitized.wishlist;
  return {
    ...(sanitized as unknown as Omit<DvdSnapshot, 'wishlist'>),
    wishlist: [],
  };
}

export function shouldFetchDvdSnapshot(
  cached: Pick<DvdOfflineCacheEntry, 'updatedAt'> | null,
  remoteUpdatedAt: string | null,
): 'up_to_date' | 'needs_fetch' {
  if (!cached || !cached.updatedAt || !remoteUpdatedAt) {
    return 'needs_fetch';
  }
  return cached.updatedAt === remoteUpdatedAt ? 'up_to_date' : 'needs_fetch';
}

const NETWORK_ERROR_PATTERNS = [
  'failed to fetch',
  'load failed',
  'networkerror',
  'network request failed',
  'fetch failed',
  'err_network',
  'err_internet_disconnected',
  'offline',
  'timeout',
  'econnrefused',
  'enotfound',
] as const;

export function isNetworkOrOfflineError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return true;
  }
  if (!err || typeof err !== 'object') {
    if (typeof err === 'string') {
      const lower = err.toLowerCase();
      return NETWORK_ERROR_PATTERNS.some((p) => lower.includes(p));
    }
    return false;
  }

  const e = err as Record<string, unknown>;
  const code = typeof e.code === 'string' ? e.code.trim() : '';
  // PostgREST / Postgres error codes mean the server responded while online.
  if (code && (/^PGRST/i.test(code) || /^[0-9A-Z]{5}$/.test(code))) {
    return false;
  }

  const parts: string[] = [];
  if (typeof e.message === 'string') parts.push(e.message);
  if (typeof e.details === 'string') parts.push(e.details);
  if (typeof e.name === 'string') parts.push(e.name);
  const haystack = parts.join(' ').toLowerCase();
  if (!haystack) return false;

  // Also exclude formatted Supabase errors containing [PGRST...] or [42P01] etc.
  if (/\[(?:pgrst\d+|[0-9a-z]{5})\]/i.test(haystack)) {
    return false;
  }

  return NETWORK_ERROR_PATTERNS.some((pattern) => haystack.includes(pattern));
}

// =============================================================================
// Native IndexedDB wrapper (strictly separate from localStorage dvd_local_db_v1)
// =============================================================================

function hasIndexedDb(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.indexedDB !== 'undefined' &&
    window.indexedDB !== null &&
    typeof window.indexedDB.open === 'function'
  );
}

function openCacheDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = window.indexedDB.open(
      DVD_OFFLINE_CACHE_DB_NAME,
      DVD_OFFLINE_CACHE_DB_VERSION,
    );

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(DVD_OFFLINE_CACHE_STORE_NAME)) {
        db.createObjectStore(DVD_OFFLINE_CACHE_STORE_NAME);
      }
    };

    request.onsuccess = () => {
      resolve(request.result);
    };

    request.onerror = () => {
      reject(request.error ?? new Error('IndexedDB open failed'));
    };

    request.onblocked = () => {
      reject(new Error('IndexedDB open blocked'));
    };
  });
}

function isValidCacheEntry(value: unknown): value is DvdOfflineCacheEntry {
  if (!value || typeof value !== 'object') return false;
  const obj = value as Record<string, unknown>;
  if (typeof obj.savedAt !== 'string') return false;
  if (obj.updatedAt !== null && typeof obj.updatedAt !== 'string') return false;
  if (!obj.snapshot || typeof obj.snapshot !== 'object') return false;
  const snap = obj.snapshot as Record<string, unknown>;
  return Array.isArray(snap.members) && Array.isArray(snap.items);
}

export async function readDvdOfflineCache(): Promise<DvdOfflineCacheEntry | null> {
  if (!hasIndexedDb()) return null;

  let db: IDBDatabase | null = null;
  try {
    db = await openCacheDatabase();
    return await new Promise<DvdOfflineCacheEntry | null>((resolve) => {
      const tx = db!.transaction(DVD_OFFLINE_CACHE_STORE_NAME, 'readonly');
      const store = tx.objectStore(DVD_OFFLINE_CACHE_STORE_NAME);
      const req = store.get(DVD_OFFLINE_CACHE_KEY);

      req.onsuccess = () => {
        const result = req.result;
        if (!isValidCacheEntry(result)) {
          resolve(null);
          return;
        }
        // Défense en profondeur : supprimer toute clé wishlist résiduelle
        const cleanSnapshot = {
          ...(result.snapshot as unknown as Record<string, unknown>),
        };
        delete cleanSnapshot.wishlist;
        resolve({
          updatedAt: result.updatedAt,
          savedAt: result.savedAt,
          snapshot: cleanSnapshot as DvdCacheableSnapshot,
        });
      };

      req.onerror = () => resolve(null);
      tx.onabort = () => resolve(null);
      tx.onerror = () => resolve(null);
    });
  } catch {
    return null;
  } finally {
    try {
      db?.close();
    } catch {
      // ignore close errors
    }
  }
}

export async function writeDvdOfflineCache(
  snapshot: DvdSnapshot,
  updatedAt: string | null,
): Promise<void> {
  if (!hasIndexedDb()) return;

  const entry: DvdOfflineCacheEntry = {
    updatedAt,
    savedAt: new Date().toISOString(),
    snapshot: stripWishlistFromSnapshot(snapshot),
  };

  let db: IDBDatabase | null = null;
  try {
    db = await openCacheDatabase();
    await new Promise<void>((resolve) => {
      const tx = db!.transaction(DVD_OFFLINE_CACHE_STORE_NAME, 'readwrite');
      const store = tx.objectStore(DVD_OFFLINE_CACHE_STORE_NAME);
      const req = store.put(entry, DVD_OFFLINE_CACHE_KEY);

      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
      tx.oncomplete = () => resolve();
      tx.onabort = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Gestion d'erreur silencieuse (navigation privée Safari, quota plein, etc.)
  } finally {
    try {
      db?.close();
    } catch {
      // ignore close errors
    }
  }
}

export async function clearDvdOfflineCache(): Promise<void> {
  if (!hasIndexedDb()) return;

  let db: IDBDatabase | null = null;
  try {
    db = await openCacheDatabase();
    await new Promise<void>((resolve) => {
      const tx = db!.transaction(DVD_OFFLINE_CACHE_STORE_NAME, 'readwrite');
      const store = tx.objectStore(DVD_OFFLINE_CACHE_STORE_NAME);
      const req = store.delete(DVD_OFFLINE_CACHE_KEY);

      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
      tx.oncomplete = () => resolve();
      tx.onabort = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore errors
  } finally {
    try {
      db?.close();
    } catch {
      // ignore close errors
    }
  }
}
