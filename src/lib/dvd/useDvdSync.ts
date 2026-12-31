'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { supabaseConfigError } from '@/lib/supabase';
import {
  dvdStorageMode,
  getDvdSnapshot,
  getDvdSyncMetaUpdatedAt,
  getDvdWishlist,
} from './dataStore';
import { formatReadableDvdError } from './domain';
import {
  hydrateCachedSnapshot,
  isNetworkOrOfflineError,
  readDvdOfflineCache,
  shouldFetchDvdSnapshot,
  stripWishlistFromSnapshot,
  writeDvdOfflineCache,
} from './offlineCache';
import type { DvdSnapshot } from './types';

function readBrowserOnline(): boolean {
  if (typeof navigator === 'undefined') return true;
  return navigator.onLine !== false;
}

export interface DvdMemoryCacheEntry {
  snapshot: DvdSnapshot;
  updatedAt: string | null;
  savedAt: string | null;
}

// Cache mémoire (RAM) module-level pour rendu immédiat à 0 ms lors des
// allers-retours SPA /dvd <-> /dvd/[id].
let memoryCache: DvdMemoryCacheEntry | null = null;

export function sanitizeSnapshotForMemoryCache(
  snapshot: DvdSnapshot,
  mode: 'supabase' | 'local' = dvdStorageMode,
): DvdSnapshot {
  if (mode === 'local') {
    return snapshot;
  }
  // En mode Supabase, ne jamais stocker dvd_wishlist dans le cache mémoire partagé.
  return {
    ...(stripWishlistFromSnapshot(snapshot) as Omit<DvdSnapshot, 'wishlist'>),
    wishlist: [],
  };
}

export function getDvdMemoryCache(): DvdMemoryCacheEntry | null {
  return memoryCache;
}

export function setDvdMemoryCache(
  snapshot: DvdSnapshot,
  updatedAt: string | null,
  savedAt: string | null = null,
  mode: 'supabase' | 'local' = dvdStorageMode,
): DvdMemoryCacheEntry {
  const entry: DvdMemoryCacheEntry = {
    snapshot: sanitizeSnapshotForMemoryCache(snapshot, mode),
    updatedAt,
    savedAt,
  };
  memoryCache = entry;
  return entry;
}

export function resetDvdMemoryCache(): void {
  memoryCache = null;
}

export interface DvdSyncForceResult {
  ok: boolean;
  message: string;
}

export function useDvdSync() {
  const [snapshot, setSnapshot] = useState<DvdSnapshot | null>(
    () => memoryCache?.snapshot ?? null,
  );
  const [loading, setLoading] = useState<boolean>(() => !memoryCache);
  const [initError, setInitError] = useState<string | null>(null);
  const [isOffline, setIsOffline] = useState(false);
  const [browserOnline, setBrowserOnline] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(
    () => memoryCache?.savedAt ?? null,
  );
  const [wishlistLoaded, setWishlistLoaded] = useState(
    dvdStorageMode === 'local',
  );

  const snapshotRef = useRef<DvdSnapshot | null>(memoryCache?.snapshot ?? null);
  const cachedUpdatedAtRef = useRef<string | null>(
    memoryCache?.updatedAt ?? null,
  );
  const revalidateInFlightRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    snapshotRef.current = snapshot;
  }, [snapshot]);

  const applySnapshot = useCallback(
    (
      next: DvdSnapshot,
      options?: {
        updatedAt?: string | null;
        savedAt?: string | null;
        wishlistIncluded?: boolean;
        persistMemory?: boolean;
      },
    ) => {
      const resolvedUpdatedAt =
        options && 'updatedAt' in options
          ? (options.updatedAt ?? null)
          : cachedUpdatedAtRef.current;
      const resolvedSavedAt =
        options && 'savedAt' in options
          ? (options.savedAt ?? null)
          : (memoryCache?.savedAt ?? null);

      if (options?.persistMemory !== false) {
        setDvdMemoryCache(next, resolvedUpdatedAt, resolvedSavedAt);
      }

      if (!mountedRef.current) return;
      snapshotRef.current = next;
      cachedUpdatedAtRef.current = resolvedUpdatedAt;
      setSnapshot(next);
      if (options && 'savedAt' in options) {
        setLastSyncedAt(resolvedSavedAt);
      }
      if (options?.wishlistIncluded) {
        setWishlistLoaded(true);
      }
    },
    [],
  );

  const fetchAndPersistSnapshot = useCallback(
    async (knownUpdatedAt: string | null | undefined) => {
      const fresh = await getDvdSnapshot();
      let effectiveUpdatedAt = knownUpdatedAt ?? null;
      if (knownUpdatedAt === undefined) {
        try {
          const meta = await getDvdSyncMetaUpdatedAt();
          effectiveUpdatedAt = meta.tableMissing ? null : meta.updatedAt;
        } catch {
          effectiveUpdatedAt = null;
        }
      }
      const savedAt = new Date().toISOString();
      await writeDvdOfflineCache(fresh, effectiveUpdatedAt);
      applySnapshot(fresh, {
        updatedAt: effectiveUpdatedAt,
        savedAt,
        wishlistIncluded: true,
        persistMemory: true,
      });
      return fresh;
    },
    [applySnapshot],
  );

  const revalidate = useCallback(async () => {
    if (dvdStorageMode !== 'supabase') return;
    if (supabaseConfigError) return;
    if (revalidateInFlightRef.current) return;

    const onlineNow = readBrowserOnline();
    if (mountedRef.current) setBrowserOnline(onlineNow);
    if (!onlineNow) {
      if (mountedRef.current) setIsOffline(true);
      return;
    }

    revalidateInFlightRef.current = true;
    if (mountedRef.current) setIsSyncing(true);

    try {
      const meta = await getDvdSyncMetaUpdatedAt();
      if (meta.tableMissing) {
        await fetchAndPersistSnapshot(null);
        if (mountedRef.current) setIsOffline(false);
        return;
      }

      const cachedRef =
        snapshotRef.current && cachedUpdatedAtRef.current !== null
          ? { updatedAt: cachedUpdatedAtRef.current }
          : null;

      if (shouldFetchDvdSnapshot(cachedRef, meta.updatedAt) === 'up_to_date') {
        if (mountedRef.current) setIsOffline(false);
        return;
      }

      await fetchAndPersistSnapshot(meta.updatedAt);
      if (mountedRef.current) setIsOffline(false);
    } catch (err) {
      if (isNetworkOrOfflineError(err)) {
        if (mountedRef.current) setIsOffline(true);
      } else {
        console.warn(
          '[DVDthèque] Revalidate error:',
          formatReadableDvdError(err),
        );
      }
    } finally {
      revalidateInFlightRef.current = false;
      if (mountedRef.current) setIsSyncing(false);
    }
  }, [fetchAndPersistSnapshot]);

  const runInit = useCallback(async () => {
    const hasExistingData = Boolean(snapshotRef.current);

    if (mountedRef.current) {
      setInitError(null);
      if (!hasExistingData) {
        setLoading(true);
      }
    }

    if (supabaseConfigError) {
      if (mountedRef.current) {
        setInitError(supabaseConfigError);
        setLoading(false);
      }
      return;
    }

    if (dvdStorageMode === 'local') {
      if (hasExistingData && mountedRef.current) {
        setIsSyncing(true);
      }
      try {
        const fresh = await getDvdSnapshot();
        applySnapshot(fresh, {
          updatedAt: null,
          savedAt: null,
          wishlistIncluded: true,
          persistMemory: true,
        });
        if (mountedRef.current) {
          setIsOffline(false);
          setBrowserOnline(true);
        }
      } catch (err) {
        if (!hasExistingData) {
          const readable = formatReadableDvdError(err);
          console.warn('[DVDthèque] Local init error:', readable);
          if (mountedRef.current) setInitError(readable);
        }
      } finally {
        if (mountedRef.current) {
          setIsSyncing(false);
          setLoading(false);
        }
      }
      return;
    }

    const onlineNow = readBrowserOnline();
    if (mountedRef.current) setBrowserOnline(onlineNow);

    // Si memoryCache est déjà chargé (navigation /dvd <-> /dvd/[id]), on garde
    // l'UI affichée immédiatement et on lance juste la synchro silencieuse.
    if (hasExistingData) {
      if (!onlineNow) {
        if (mountedRef.current) {
          setIsOffline(true);
          setLoading(false);
        }
        return;
      }
      await revalidate();
      return;
    }

    // Sinon (1re visite / F5), lecture immédiate du cache IndexedDB (jamais de wishlist)
    const cached = await readDvdOfflineCache();
    if (cached) {
      const cachedSnapshot = hydrateCachedSnapshot(cached);
      applySnapshot(cachedSnapshot, {
        updatedAt: cached.updatedAt,
        savedAt: cached.savedAt,
        wishlistIncluded: false,
        persistMemory: true,
      });
      if (mountedRef.current) {
        setWishlistLoaded(false);
        setLoading(false);
      }
    }

    if (!onlineNow) {
      if (mountedRef.current) {
        setIsOffline(true);
        setLoading(false);
      }
      return;
    }

    // Synchro silencieuse en arrière-plan via la micro-requête dvd_sync_meta
    revalidateInFlightRef.current = true;
    if (mountedRef.current) setIsSyncing(true);

    try {
      const meta = await getDvdSyncMetaUpdatedAt();
      if (meta.tableMissing) {
        await fetchAndPersistSnapshot(null);
        if (mountedRef.current) setIsOffline(false);
        return;
      }

      if (shouldFetchDvdSnapshot(cached, meta.updatedAt) === 'up_to_date') {
        if (mountedRef.current) setIsOffline(false);
        return;
      }

      await fetchAndPersistSnapshot(meta.updatedAt);
      if (mountedRef.current) setIsOffline(false);
    } catch (err) {
      if (isNetworkOrOfflineError(err)) {
        if (mountedRef.current) setIsOffline(true);
      } else if (!cached) {
        const readable = formatReadableDvdError(err);
        console.warn('[DVDthèque] Init error:', readable);
        if (mountedRef.current) setInitError(readable);
      } else {
        console.warn(
          '[DVDthèque] Background sync error:',
          formatReadableDvdError(err),
        );
      }
    } finally {
      revalidateInFlightRef.current = false;
      if (mountedRef.current) {
        setIsSyncing(false);
        setLoading(false);
      }
    }
  }, [applySnapshot, fetchAndPersistSnapshot, revalidate]);

  useEffect(() => {
    void runInit();
  }, [runInit]);

  useEffect(() => {
    if (dvdStorageMode !== 'supabase') return;
    if (typeof window === 'undefined') return;

    const handleOffline = () => {
      setBrowserOnline(false);
      setIsOffline(true);
    };

    const handleOnline = () => {
      setBrowserOnline(true);
      void revalidate();
    };

    const handleVisibilityChange = () => {
      if (
        typeof document !== 'undefined' &&
        document.visibilityState === 'visible' &&
        readBrowserOnline()
      ) {
        setBrowserOnline(true);
        void revalidate();
      }
    };

    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }

    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
    };
  }, [revalidate]);

  const refreshAfterMutation = useCallback(async () => {
    if (dvdStorageMode === 'local') {
      const fresh = await getDvdSnapshot();
      applySnapshot(fresh, { wishlistIncluded: true, persistMemory: true });
      return fresh;
    }

    try {
      const fresh = await fetchAndPersistSnapshot(undefined);
      if (mountedRef.current) setIsOffline(false);
      return fresh;
    } catch (err) {
      if (isNetworkOrOfflineError(err) && mountedRef.current) {
        setIsOffline(true);
      }
      throw err;
    }
  }, [applySnapshot, fetchAndPersistSnapshot]);

  const refreshWishlist = useCallback(async () => {
    if (dvdStorageMode === 'local') {
      const { wishlist, wishlistTableMissing } = await getDvdWishlist();
      if (!mountedRef.current) return;
      setSnapshot((prev) =>
        prev ? { ...prev, wishlist, wishlistTableMissing } : prev,
      );
      setWishlistLoaded(true);
      return;
    }

    if (!readBrowserOnline()) {
      if (mountedRef.current) {
        setBrowserOnline(false);
        setIsOffline(true);
      }
      return;
    }

    try {
      const { wishlist, wishlistTableMissing } = await getDvdWishlist();
      if (!mountedRef.current) return;
      setIsOffline(false);
      setBrowserOnline(true);
      // Wishlist uniquement en state React local : JAMAIS écrite dans IndexedDB ni memoryCache
      setSnapshot((prev) =>
        prev ? { ...prev, wishlist, wishlistTableMissing } : prev,
      );
      setWishlistLoaded(true);
    } catch (err) {
      if (isNetworkOrOfflineError(err)) {
        if (mountedRef.current) setIsOffline(true);
      } else {
        console.warn(
          '[DVDthèque] Wishlist refresh error:',
          formatReadableDvdError(err),
        );
      }
    }
  }, []);

  const forceSync = useCallback(async (): Promise<DvdSyncForceResult> => {
    if (dvdStorageMode === 'local') {
      try {
        const fresh = await getDvdSnapshot();
        applySnapshot(fresh, { wishlistIncluded: true, persistMemory: true });
        return { ok: true, message: 'Données locales rechargées.' };
      } catch (err) {
        return { ok: false, message: formatReadableDvdError(err) };
      }
    }

    const onlineNow = readBrowserOnline();
    if (mountedRef.current) setBrowserOnline(onlineNow);
    if (!onlineNow) {
      if (mountedRef.current) setIsOffline(true);
      return {
        ok: false,
        message: 'Impossible de synchroniser : vous êtes hors ligne.',
      };
    }

    if (mountedRef.current) setIsSyncing(true);
    try {
      await fetchAndPersistSnapshot(undefined);
      if (mountedRef.current) {
        setIsOffline(false);
        setBrowserOnline(true);
      }
      return { ok: true, message: 'Synchronisation réussie.' };
    } catch (err) {
      if (isNetworkOrOfflineError(err)) {
        if (mountedRef.current) setIsOffline(true);
        return {
          ok: false,
          message: 'Erreur réseau : impossible de synchroniser.',
        };
      }
      return { ok: false, message: formatReadableDvdError(err) };
    } finally {
      if (mountedRef.current) setIsSyncing(false);
    }
  }, [applySnapshot, fetchAndPersistSnapshot]);

  return {
    snapshot,
    loading,
    initError,
    isOffline,
    browserOnline,
    isSyncing,
    lastSyncedAt,
    wishlistLoaded,
    runInit,
    revalidate,
    refreshAfterMutation,
    refreshWishlist,
    forceSync,
  };
}
