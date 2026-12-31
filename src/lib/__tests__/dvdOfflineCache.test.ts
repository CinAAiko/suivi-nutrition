import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { describe, it } from 'node:test';
import { buildDvdBackupPayloadFromSnapshot } from '../dvd/dataStore';
import {
  clearDvdOfflineCache,
  DVD_OFFLINE_CACHE_DB_NAME,
  DVD_OFFLINE_CACHE_DB_VERSION,
  DVD_OFFLINE_CACHE_KEY,
  DVD_OFFLINE_CACHE_STORE_NAME,
  hydrateCachedSnapshot,
  isNetworkOrOfflineError,
  readDvdOfflineCache,
  shouldFetchDvdSnapshot,
  stripWishlistFromSnapshot,
  writeDvdOfflineCache,
} from '../dvd/offlineCache';
import type { DvdSnapshot, DvdWishlistItem } from '../dvd/types';
import {
  getDvdMemoryCache,
  resetDvdMemoryCache,
  setDvdMemoryCache,
} from '../dvd/useDvdSync';

function createSampleSnapshot(): DvdSnapshot {
  const secretWish: DvdWishlistItem = {
    id: 'wish-secret-1',
    title_fr: 'Cadeau Secret',
    title_original: 'Secret Gift',
    media_type: 'movie',
    year: 2025,
    director: 'Real',
    cast_members: ['Acteur A'],
    genres: ['Drame'],
    duration_min: 110,
    languages: ['Français'],
    poster_url: null,
    synopsis: 'Ne jamais mettre en cache',
    format_wanted: 'Blu-ray',
    priority: 'high',
    added_by_member_id: 'mem-1',
    is_purchased: true,
    purchased_by_member_id: 'mem-2',
    purchased_at: '2026-12-20T10:00:00.000Z',
    note: 'Chut !',
    created_at: '2026-12-18T10:00:00.000Z',
  };

  return {
    members: [
      {
        id: 'mem-1',
        name: 'Alice',
        color: '#f59e0b',
        wishlist_pin: '1234',
        created_at: '2026-01-01T00:00:00.000Z',
      },
    ],
    rooms: [
      {
        id: 'room-1',
        name: 'Salon',
        sort_order: 0,
        created_at: '2026-01-01T00:00:00.000Z',
      },
    ],
    locations: [
      {
        id: 'loc-1',
        room_id: 'room-1',
        name: 'Étagère TV',
        shelf_count: 3,
        sort_order: 0,
        created_at: '2026-01-01T00:00:00.000Z',
      },
    ],
    boxsets: [],
    items: [
      {
        id: 'item-1',
        media_type: 'movie',
        ownership_type: 'physical',
        source_note: null,
        title_fr: 'Inception',
        title_original: 'Inception',
        year: 2010,
        director: 'Christopher Nolan',
        cast_members: ['Leonardo DiCaprio'],
        genres: ['Science-Fiction'],
        duration_min: 148,
        format: 'Blu-ray',
        languages: ['Français', 'Anglais'],
        synopsis: 'Un voleur...',
        poster_url: null,
        tmdb_id: 27205,
        barcode: null,
        boxset_id: null,
        location_id: 'loc-1',
        shelf_level: 1,
        shelf_order: 0,
        presence_status: 'on_shelf',
        loaned_to: null,
        loaned_at: null,
        owner_member_ids: ['mem-1'],
        is_exact: true,
        note: null,
        created_at: '2026-01-01T00:00:00.000Z',
        updated_at: '2026-01-01T00:00:00.000Z',
        seasons: [],
        watches: [],
      },
    ],
    randomPool: [],
    tempLists: [],
    permLists: [],
    wishlist: [secretWish],
  };
}

function createFakeIndexedDb() {
  const databases = new Map<string, Map<string, Map<string, unknown>>>();
  let lastOpenedName: string | null = null;
  let lastOpenedVersion: number | null = null;
  const createdStores: string[] = [];

  const api = {
    open(name: string, version?: number) {
      lastOpenedName = name;
      lastOpenedVersion = version ?? null;
      const req: Record<string, unknown> = {
        result: null,
        error: null,
        onupgradeneeded: null,
        onsuccess: null,
        onerror: null,
        onblocked: null,
      };

      queueMicrotask(() => {
        const existed = databases.has(name);
        if (!databases.has(name)) {
          databases.set(name, new Map());
        }
        const storesMap = databases.get(name)!;

        const fakeDb = {
          objectStoreNames: {
            contains(storeName: string) {
              return storesMap.has(storeName);
            },
          },
          createObjectStore(storeName: string) {
            createdStores.push(storeName);
            if (!storesMap.has(storeName)) {
              storesMap.set(storeName, new Map());
            }
            return {};
          },
          transaction(storeName: string) {
            const storeData = storesMap.get(storeName) ?? new Map();
            const tx: Record<string, unknown> = {
              oncomplete: null,
              onabort: null,
              onerror: null,
              objectStore() {
                return {
                  get(key: string) {
                    const getReq: Record<string, unknown> = {
                      result: undefined,
                      onsuccess: null,
                      onerror: null,
                    };
                    queueMicrotask(() => {
                      getReq.result = storeData.has(key)
                        ? structuredClone(storeData.get(key))
                        : undefined;
                      if (typeof getReq.onsuccess === 'function') {
                        getReq.onsuccess();
                      }
                      if (typeof tx.oncomplete === 'function') {
                        tx.oncomplete();
                      }
                    });
                    return getReq;
                  },
                  put(value: unknown, key: string) {
                    const putReq: Record<string, unknown> = {
                      onsuccess: null,
                      onerror: null,
                    };
                    queueMicrotask(() => {
                      storeData.set(key, structuredClone(value));
                      if (typeof putReq.onsuccess === 'function') {
                        putReq.onsuccess();
                      }
                      if (typeof tx.oncomplete === 'function') {
                        tx.oncomplete();
                      }
                    });
                    return putReq;
                  },
                  delete(key: string) {
                    const delReq: Record<string, unknown> = {
                      onsuccess: null,
                      onerror: null,
                    };
                    queueMicrotask(() => {
                      storeData.delete(key);
                      if (typeof delReq.onsuccess === 'function') {
                        delReq.onsuccess();
                      }
                      if (typeof tx.oncomplete === 'function') {
                        tx.oncomplete();
                      }
                    });
                    return delReq;
                  },
                };
              },
            };
            return tx;
          },
          close() {
            // no-op
          },
        };

        req.result = fakeDb;
        if (!existed && typeof req.onupgradeneeded === 'function') {
          req.onupgradeneeded();
        }
        if (typeof req.onsuccess === 'function') {
          req.onsuccess();
        }
      });

      return req;
    },
  };

  return {
    api,
    databases,
    getMeta: () => ({ lastOpenedName, lastOpenedVersion, createdStores }),
  };
}

describe('dvd/offlineCache', () => {
  it('shouldFetchDvdSnapshot handles missing cache, nulls, equal and different timestamps', () => {
    assert.equal(shouldFetchDvdSnapshot(null, '2026-12-31T10:00:00.123456+00:00'), 'needs_fetch');
    assert.equal(shouldFetchDvdSnapshot({ updatedAt: null }, '2026-12-31T10:00:00.123456+00:00'), 'needs_fetch');
    assert.equal(shouldFetchDvdSnapshot({ updatedAt: '2026-12-31T10:00:00.123456+00:00' }, null), 'needs_fetch');
    assert.equal(
      shouldFetchDvdSnapshot(
        { updatedAt: '2026-12-31T10:00:00.123456+00:00' },
        '2026-12-31T10:00:00.123456+00:00',
      ),
      'up_to_date',
    );
    assert.equal(
      shouldFetchDvdSnapshot(
        { updatedAt: '2026-12-31T10:00:00.123456+00:00' },
        '2026-12-31T10:00:00.123457+00:00',
      ),
      'needs_fetch',
    );
  });

  it('stripWishlistFromSnapshot removes wishlist strictly without mutating input', () => {
    const original = createSampleSnapshot();
    const stripped = stripWishlistFromSnapshot(original);

    assert.equal('wishlist' in stripped, false);
    assert.equal(original.wishlist.length, 1);
    assert.equal(original.wishlist[0]?.id, 'wish-secret-1');
    assert.equal(stripped.items.length, 1);
    assert.equal(stripped.members.length, 1);
  });

  it('hydrateCachedSnapshot always returns an empty wishlist even if raw cache was corrupted', () => {
    const original = createSampleSnapshot();
    const hydrated = hydrateCachedSnapshot({
      updatedAt: '2026-12-31T10:00:00Z',
      savedAt: '2026-12-31T10:01:00Z',
      snapshot: original as unknown as ReturnType<typeof stripWishlistFromSnapshot>,
    });

    assert.deepEqual(hydrated.wishlist, []);
    assert.equal(hydrated.items.length, 1);
    assert.equal(hydrated.items[0]?.title_fr, 'Inception');
  });

  it('isNetworkOrOfflineError distinguishes network errors from PostgREST/SQL errors', () => {
    assert.equal(isNetworkOrOfflineError(new TypeError('Failed to fetch')), true);
    assert.equal(isNetworkOrOfflineError(new Error('Load failed')), true);
    assert.equal(isNetworkOrOfflineError(new Error('NetworkError when attempting to fetch resource.')), true);
    assert.equal(
      isNetworkOrOfflineError({ code: 'PGRST205', message: 'Could not find the table public.dvd_sync_meta' }),
      false,
    );
    assert.equal(
      isNetworkOrOfflineError({ code: '42P01', message: 'relation "dvd_sync_meta" does not exist' }),
      false,
    );
    assert.equal(
      isNetworkOrOfflineError(new Error('dvd_items : [42703] column does not exist')),
      false,
    );
  });

  it('is SSR-safe when window/indexedDB are undefined', async () => {
    const originalWindow = (globalThis as { window?: unknown }).window;
    delete (globalThis as { window?: unknown }).window;
    try {
      const read = await readDvdOfflineCache();
      assert.equal(read, null);
      await writeDvdOfflineCache(createSampleSnapshot(), '2026-12-31T12:00:00Z');
      await clearDvdOfflineCache();
    } finally {
      if (originalWindow !== undefined) {
        (globalThis as { window?: unknown }).window = originalWindow;
      }
    }
  });

  it('round-trips via IndexedDB, strips wishlist strictly, and never touches dvd_local_db_v1', async () => {
    const fake = createFakeIndexedDb();
    let localStorageTouched = false;
    const originalWindow = (globalThis as { window?: unknown }).window;

    (globalThis as { window?: unknown }).window = {
      indexedDB: fake.api,
      localStorage: {
        getItem() {
          localStorageTouched = true;
          return null;
        },
        setItem() {
          localStorageTouched = true;
        },
        removeItem() {
          localStorageTouched = true;
        },
      },
    };

    try {
      const sample = createSampleSnapshot();
      const ts = '2026-12-31T12:34:56.789012+00:00';
      await writeDvdOfflineCache(sample, ts);

      const meta = fake.getMeta();
      assert.equal(meta.lastOpenedName, DVD_OFFLINE_CACHE_DB_NAME);
      assert.equal(meta.lastOpenedVersion, DVD_OFFLINE_CACHE_DB_VERSION);
      assert.ok(meta.createdStores.includes(DVD_OFFLINE_CACHE_STORE_NAME));

      const rawStored = fake.databases
        .get(DVD_OFFLINE_CACHE_DB_NAME)
        ?.get(DVD_OFFLINE_CACHE_STORE_NAME)
        ?.get(DVD_OFFLINE_CACHE_KEY) as Record<string, unknown> | undefined;
      assert.ok(rawStored);
      assert.equal(rawStored.updatedAt, ts);
      assert.equal('wishlist' in (rawStored.snapshot as Record<string, unknown>), false);
      assert.equal(JSON.stringify(rawStored).includes('Cadeau Secret'), false);
      assert.equal(JSON.stringify(rawStored).includes('wish-secret-1'), false);

      const entry = await readDvdOfflineCache();
      assert.ok(entry);
      assert.equal(entry.updatedAt, ts);
      assert.equal('wishlist' in (entry.snapshot as Record<string, unknown>), false);
      assert.equal(entry.snapshot.items[0]?.title_fr, 'Inception');

      await clearDvdOfflineCache();
      const afterClear = await readDvdOfflineCache();
      assert.equal(afterClear, null);
      assert.equal(localStorageTouched, false);
    } finally {
      if (originalWindow === undefined) {
        delete (globalThis as { window?: unknown }).window;
      } else {
        (globalThis as { window?: unknown }).window = originalWindow;
      }
    }
  });

  it('buildDvdBackupPayloadFromSnapshot exports cached data with empty wishlist', () => {
    const sample = createSampleSnapshot();
    const payload = buildDvdBackupPayloadFromSnapshot(sample);

    assert.equal(payload.version, 1);
    assert.equal(payload.dvd_members.length, 1);
    assert.equal(payload.dvd_items.length, 1);
    assert.equal(payload.dvd_items[0]?.title_fr, 'Inception');
    assert.equal('seasons' in payload.dvd_items[0]!, false);
    assert.equal('watches' in payload.dvd_items[0]!, false);
    assert.deepEqual(payload.dvd_wishlist, []);
  });

  it('SQL migration defines triggers on all 13 dvd_* tables and excludes dvd_wishlist and dvd_sync_meta', () => {
    const sqlPath = path.resolve(
      process.cwd(),
      'supabase/migrations/20261231_add_dvd_sync_meta.sql',
    );
    const sql = fs.readFileSync(sqlPath, 'utf8');

    const expectedTables = [
      'dvd_members',
      'dvd_rooms',
      'dvd_locations',
      'dvd_boxsets',
      'dvd_items',
      'dvd_seasons',
      'dvd_watches',
      'dvd_random_pool',
      'dvd_temp_lists',
      'dvd_temp_list_members',
      'dvd_temp_list_items',
      'dvd_perm_lists',
      'dvd_perm_list_items',
    ];

    for (const table of expectedTables) {
      assert.ok(
        sql.includes(`ON public.${table}`),
        `Trigger manquant sur public.${table}`,
      );
      assert.ok(
        sql.includes(`DROP TRIGGER IF EXISTS trg_bump_dvd_sync_meta_${table}`),
        `DROP TRIGGER idempotent manquant sur ${table}`,
      );
    }

    assert.equal(sql.includes('CREATE TRIGGER trg_bump_dvd_sync_meta_dvd_wishlist'), false);
    assert.equal(sql.includes('AFTER INSERT OR UPDATE OR DELETE ON public.dvd_wishlist'), false);
    assert.equal(sql.includes('CREATE TRIGGER trg_bump_dvd_sync_meta_dvd_sync_meta'), false);
    assert.equal(sql.includes('AFTER INSERT OR UPDATE OR DELETE ON public.dvd_sync_meta'), false);
    assert.ok(sql.includes('FOR EACH STATEMENT'));
  });

  it('memoryCache stores snapshot in RAM, strips wishlist in supabase mode, and preserves it in local mode', () => {
    resetDvdMemoryCache();
    assert.equal(getDvdMemoryCache(), null);

    const sample = createSampleSnapshot();
    const ts = '2026-12-31T13:00:00.000000+00:00';
    const savedAt = '2026-12-31T13:00:01.000Z';

    setDvdMemoryCache(sample, ts, savedAt, 'supabase');
    const cachedSupabase = getDvdMemoryCache();
    assert.ok(cachedSupabase);
    assert.equal(cachedSupabase.updatedAt, ts);
    assert.equal(cachedSupabase.savedAt, savedAt);
    assert.equal(cachedSupabase.snapshot.items[0]?.title_fr, 'Inception');
    assert.deepEqual(cachedSupabase.snapshot.wishlist, []);
    // Source non mutée
    assert.equal(sample.wishlist.length, 1);

    setDvdMemoryCache(sample, null, null, 'local');
    const cachedLocal = getDvdMemoryCache();
    assert.ok(cachedLocal);
    assert.equal(cachedLocal.snapshot.wishlist.length, 1);

    resetDvdMemoryCache();
    assert.equal(getDvdMemoryCache(), null);
  });

  it('replaces blocking text loaders with skeletons in /dvd page, DvdShell and DvdDetailPageClient', () => {
    const pageSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/app/dvd/page.tsx'),
      'utf8',
    );
    const shellSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/dvd/DvdShell.tsx'),
      'utf8',
    );
    const detailSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/dvd/DvdDetailPageClient.tsx'),
      'utf8',
    );

    assert.equal(pageSrc.includes('Initialisation de la DVDthèque'), false);
    assert.ok(pageSrc.includes('DvdCollectionPageSkeleton'));
    assert.equal(shellSrc.includes('Initialisation de la DVDthèque'), false);
    assert.ok(shellSrc.includes('DvdCollectionPageSkeleton'));
    assert.equal(detailSrc.includes('Chargement de la fiche…'), false);
    assert.ok(detailSrc.includes('DvdDetailPageSkeleton'));
  });
});

function loadDvdServiceWorkerHarness(options?: {
  initialCaches?: Record<string, Record<string, Response>>;
  fetchImpl?: (input: string | Request, init?: RequestInit) => Promise<Response>;
}) {
  const swPath = path.resolve(process.cwd(), 'public/dvd-sw.js');
  const code = fs.readFileSync(swPath, 'utf8');

  const cacheStores = new Map<string, Map<string, Response>>();
  for (const [name, entries] of Object.entries(options?.initialCaches ?? {})) {
    const store = new Map<string, Response>();
    for (const [key, res] of Object.entries(entries)) {
      store.set(key, res);
    }
    cacheStores.set(name, store);
  }

  const normalizeCacheKey = (key: string | Request) =>
    typeof key === 'string' ? key : key.url;

  const cachesApi = {
    async open(name: string) {
      let store = cacheStores.get(name);
      if (!store) {
        store = new Map();
        cacheStores.set(name, store);
      }
      return {
        async put(key: string | Request, response: Response) {
          const k = normalizeCacheKey(key);
          store!.set(k, response);
          if (k.startsWith('https://famille.local/')) {
            store!.set(k.replace('https://famille.local', ''), response);
          } else if (k.startsWith('/')) {
            store!.set(`https://famille.local${k}`, response);
          }
        },
        async match(key: string | Request) {
          const k = normalizeCacheKey(key);
          const found = store!.get(k);
          return found ? found.clone() : undefined;
        },
      };
    },
    async keys() {
      return Array.from(cacheStores.keys());
    },
    async delete(name: string) {
      return cacheStores.delete(name);
    },
  };

  const listeners = new Map<string, (event: unknown) => void>();
  let skipWaitingCalled = false;
  let clientsClaimCalled = false;
  const fetchCalls: string[] = [];

  const mockSelf = {
    location: new URL('https://famille.local/dvd-sw.js'),
    addEventListener(type: string, fn: (event: unknown) => void) {
      listeners.set(type, fn);
    },
    async skipWaiting() {
      skipWaitingCalled = true;
    },
    clients: {
      async claim() {
        clientsClaimCalled = true;
      },
    },
  };

  const mockFetch = async (input: string | Request, init?: RequestInit) => {
    const urlStr = typeof input === 'string' ? input : input.url;
    fetchCalls.push(urlStr);
    if (options?.fetchImpl) {
      return options.fetchImpl(input, init);
    }
    return new Response(`body:${urlStr}`, {
      status: 200,
      headers: { 'content-type': 'text/html' },
    });
  };

  vm.runInNewContext(code, {
    self: mockSelf,
    caches: cachesApi,
    fetch: mockFetch,
    URL,
    Promise,
    console,
  });

  const makeMockResponse = (
    body: string,
    headers: Record<string, string> = { 'content-type': 'text/html' },
  ) => {
    const res = new Response(body, { status: 200, headers });
    Object.defineProperty(res, 'type', { value: 'basic' });
    return res;
  };

  return {
    cacheStores,
    fetchCalls,
    makeMockResponse,
    getFlags: () => ({ skipWaitingCalled, clientsClaimCalled }),
    async dispatchInstall() {
      const waitPromises: Promise<unknown>[] = [];
      listeners.get('install')?.({
        waitUntil(p: Promise<unknown>) {
          waitPromises.push(p);
        },
      });
      await Promise.all(waitPromises);
    },
    async dispatchActivate() {
      const waitPromises: Promise<unknown>[] = [];
      listeners.get('activate')?.({
        waitUntil(p: Promise<unknown>) {
          waitPromises.push(p);
        },
      });
      await Promise.all(waitPromises);
    },
    async dispatchFetch(request: {
      url: string;
      method?: string;
      mode?: string;
      headers?: Record<string, string>;
    }) {
      let respondedWith: Promise<Response> | null = null;
      const waitPromises: Promise<unknown>[] = [];
      const headersObj = new Headers(request.headers ?? {});
      const mockReq = {
        url: request.url,
        method: request.method ?? 'GET',
        mode: request.mode ?? 'cors',
        headers: headersObj,
      };
      listeners.get('fetch')?.({
        request: mockReq,
        respondWith(p: Promise<Response>) {
          respondedWith = p;
        },
        waitUntil(p: Promise<unknown>) {
          waitPromises.push(p);
        },
      });
      if (!respondedWith) {
        return { intercepted: false as const, response: null };
      }
      const response = await (respondedWith as Promise<Response>);
      await Promise.allSettled(waitPromises);
      return { intercepted: true as const, response };
    },
  };
}

describe('dvd service worker (public/dvd-sw.js)', () => {
  it('install precaches shell assets resiliently and calls skipWaiting', async () => {
    const harness = loadDvdServiceWorkerHarness({
      fetchImpl: async (input) => {
        const url = typeof input === 'string' ? input : input.url;
        if (url === '/dvd-icon-maskable.svg') {
          throw new Error('temporary network error');
        }
        return new Response(`ok:${url}`, { status: 200 });
      },
    });

    await harness.dispatchInstall();

    assert.equal(harness.getFlags().skipWaitingCalled, true);
    const store = harness.cacheStores.get('dvd-shell-v1');
    assert.ok(store);
    assert.ok(store.has('/dvd'));
    assert.ok(store.has('/dvd-icon.svg'));
    assert.equal(store.has('/dvd-icon-maskable.svg'), false);
  });

  it('activate deletes old dvd-shell-* caches only and calls clients.claim', async () => {
    const harness = loadDvdServiceWorkerHarness({
      initialCaches: {
        'dvd-shell-v0': {},
        'dvd-shell-v1': {},
        'other-app-v1': {},
      },
    });

    await harness.dispatchActivate();

    assert.equal(harness.getFlags().clientsClaimCalled, true);
    assert.equal(harness.cacheStores.has('dvd-shell-v0'), false);
    assert.equal(harness.cacheStores.has('dvd-shell-v1'), true);
    assert.equal(harness.cacheStores.has('other-app-v1'), true);
  });

  it('never intercepts TMDB images, Supabase, /api/*, /dvd/wishlist*, _rsc, or non-GET requests', async () => {
    const harness = loadDvdServiceWorkerHarness();
    const bypassed = [
      { url: 'https://image.tmdb.org/t/p/w500/poster.jpg', method: 'GET' },
      { url: 'https://abc123.supabase.co/rest/v1/dvd_items', method: 'GET' },
      { url: 'https://famille.local/api/tmdb/search?q=dune', method: 'GET' },
      { url: 'https://famille.local/dvd/wishlist', mode: 'navigate' },
      { url: 'https://famille.local/dvd/wishlist/item-1', mode: 'navigate' },
      { url: 'https://famille.local/dvd/item-1?_rsc=1234', mode: 'cors' },
      { url: 'https://famille.local/dvd/item-1?rsc=abc', mode: 'cors' },
      {
        url: 'https://famille.local/dvd',
        mode: 'cors',
        headers: { RSC: '1' },
      },
      { url: 'https://famille.local/dvd', method: 'POST', mode: 'navigate' },
    ];

    for (const req of bypassed) {
      const result = await harness.dispatchFetch(req);
      assert.equal(
        result.intercepted,
        false,
        `Should not intercept ${req.method ?? 'GET'} ${req.url}`,
      );
    }
  });

  it('serves /_next/static/* Cache-First, HTML navigations Network-First with fallback, and manifest/icons SWR', async () => {
    const networkOnline = { value: true };
    let staticFetchCount = 0;

    const harness = loadDvdServiceWorkerHarness({
      fetchImpl: async (input) => {
        const url = typeof input === 'string' ? input : input.url;
        if (!networkOnline.value) {
          throw new Error('offline');
        }
        if (url.includes('/_next/static/')) {
          staticFetchCount += 1;
          const res = new Response(`js-v${staticFetchCount}`, {
            status: 200,
            headers: { 'content-type': 'application/javascript' },
          });
          Object.defineProperty(res, 'type', { value: 'basic' });
          return res;
        }
        if (url.endsWith('/dvd-icon.svg')) {
          const res = new Response('svg-fresh', {
            status: 200,
            headers: { 'content-type': 'image/svg+xml' },
          });
          Object.defineProperty(res, 'type', { value: 'basic' });
          return res;
        }
        const res = new Response(`html:${url}`, {
          status: 200,
          headers: { 'content-type': 'text/html' },
        });
        Object.defineProperty(res, 'type', { value: 'basic' });
        return res;
      },
    });

    // Seed shell & icon
    const store = await harness.cacheStores;
    store.set('dvd-shell-v1', new Map());
    store.get('dvd-shell-v1')!.set(
      '/dvd',
      harness.makeMockResponse('html:shell-fallback'),
    );
    store.get('dvd-shell-v1')!.set(
      'https://famille.local/dvd-icon.svg',
      harness.makeMockResponse('svg-stale', { 'content-type': 'image/svg+xml' }),
    );

    // 1. /_next/static/* Cache-First
    const staticUrl = 'https://famille.local/_next/static/chunks/app.js';
    const firstStatic = await harness.dispatchFetch({ url: staticUrl });
    assert.equal(firstStatic.intercepted, true);
    assert.equal(await firstStatic.response!.text(), 'js-v1');
    const secondStatic = await harness.dispatchFetch({ url: staticUrl });
    assert.equal(await secondStatic.response!.text(), 'js-v1');
    assert.equal(staticFetchCount, 1);

    // 2. Navigation HTML Network-First + cache fallback
    const detailUrl = 'https://famille.local/dvd/movie-42';
    const onlineDetail = await harness.dispatchFetch({
      url: detailUrl,
      mode: 'navigate',
    });
    assert.equal(onlineDetail.intercepted, true);
    assert.equal(await onlineDetail.response!.text(), `html:${detailUrl}`);

    networkOnline.value = false;
    const offlineDetail = await harness.dispatchFetch({
      url: detailUrl,
      mode: 'navigate',
    });
    assert.equal(await offlineDetail.response!.text(), `html:${detailUrl}`);

    const offlineUncachedDetail = await harness.dispatchFetch({
      url: 'https://famille.local/dvd/unknown-99',
      mode: 'navigate',
    });
    assert.equal(
      await offlineUncachedDetail.response!.text(),
      'html:shell-fallback',
    );

    // 3. Icon Stale-While-Revalidate returns stale immediately and refreshes cache
    networkOnline.value = true;
    const iconRes = await harness.dispatchFetch({
      url: 'https://famille.local/dvd-icon.svg',
    });
    assert.equal(iconRes.intercepted, true);
    assert.equal(await iconRes.response!.text(), 'svg-stale');
    const refreshedIcon = await store
      .get('dvd-shell-v1')!
      .get('https://famille.local/dvd-icon.svg')!
      .clone()
      .text();
    assert.equal(refreshedIcon, 'svg-fresh');
  });

  it('registers /dvd-sw.js scoped to /dvd in production only from dvd/layout.tsx', () => {
    const registerSrc = fs.readFileSync(
      path.resolve(
        process.cwd(),
        'src/components/dvd/DvdServiceWorkerRegister.tsx',
      ),
      'utf8',
    );
    const layoutSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/app/dvd/layout.tsx'),
      'utf8',
    );

    assert.ok(registerSrc.includes("process.env.NODE_ENV !== 'production'"));
    assert.ok(registerSrc.includes("'serviceWorker' in navigator"));
    assert.ok(
      registerSrc.includes("register('/dvd-sw.js', { scope: '/dvd' })"),
    );
    assert.ok(layoutSrc.includes('DvdServiceWorkerRegister'));
  });
});
