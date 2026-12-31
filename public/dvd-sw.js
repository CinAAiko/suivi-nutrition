/* eslint-disable no-restricted-globals */
// Service Worker léger dédié exclusivement à la sous-application /dvd.
// Permet l'ouverture hors ligne à froid (/dvd et /dvd/[id]) pour que React
// et le cache IndexedDB démarrent sans écran « Pas d'Internet ».

const CACHE_PREFIX = 'dvd-shell-';
const CACHE_NAME = 'dvd-shell-v1';
const PRECACHE_URLS = [
  '/dvd',
  '/dvd-icon.svg',
  '/dvd-icon-maskable.svg',
  '/dvd/manifest.webmanifest',
];

function isExcludedUrl(url, request) {
  if (url.origin !== self.location.origin) {
    return true;
  }
  if (
    url.hostname === 'image.tmdb.org' ||
    url.hostname.endsWith('.supabase.co')
  ) {
    return true;
  }
  if (url.pathname.startsWith('/api/')) {
    return true;
  }
  if (
    url.pathname === '/dvd/wishlist' ||
    url.pathname.startsWith('/dvd/wishlist/')
  ) {
    return true;
  }
  if (url.searchParams.has('_rsc') || url.searchParams.has('rsc')) {
    return true;
  }
  if (request.headers && request.headers.get('RSC') === '1') {
    return true;
  }
  return false;
}

function isNextStaticAsset(url) {
  return url.pathname.startsWith('/_next/static/');
}

function isDvdNavigation(request, url) {
  if (request.mode !== 'navigate') {
    return false;
  }
  return url.pathname === '/dvd' || url.pathname.startsWith('/dvd/');
}

function isDvdManifestOrIcon(url) {
  if (
    url.pathname === '/dvd/manifest.webmanifest' ||
    url.pathname === '/dvd-icon.svg' ||
    url.pathname === '/dvd-icon-maskable.svg'
  ) {
    return true;
  }
  if (!url.pathname.startsWith('/dvd')) {
    return false;
  }
  return /\.(svg|png|ico|webp|webmanifest)$/i.test(url.pathname);
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      try {
        const cache = await caches.open(CACHE_NAME);
        await Promise.allSettled(
          PRECACHE_URLS.map(async (url) => {
            const response = await fetch(url, { cache: 'reload' });
            if (response && response.ok) {
              await cache.put(url, response.clone());
            }
          }),
        );
      } catch {
        // Ne jamais bloquer l'installation du Service Worker
      }
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const cacheNames = await caches.keys();
      await Promise.all(
        cacheNames
          .filter((name) => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME)
          .map((name) => caches.delete(name)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (!request || request.method !== 'GET') {
    return;
  }

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  if (isExcludedUrl(url, request)) {
    return;
  }

  // 1. Assets Next.js statiques : Cache-First
  if (isNextStaticAsset(url)) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE_NAME);
        const cached = await cache.match(request);
        if (cached) {
          return cached;
        }
        const response = await fetch(request);
        if (response && response.ok && response.type === 'basic') {
          await cache.put(request, response.clone());
        }
        return response;
      })(),
    );
    return;
  }

  // 2. Vraies navigations HTML sur /dvd et /dvd/[id] : Network-First avec fallback cache
  if (isDvdNavigation(request, url)) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE_NAME);
        try {
          const response = await fetch(request);
          const contentType = response.headers
            ? response.headers.get('content-type') || ''
            : '';
          if (
            response &&
            response.ok &&
            response.type === 'basic' &&
            contentType.includes('text/html') &&
            url.searchParams.get('section') !== 'wishlist'
          ) {
            await cache.put(request, response.clone());
          }
          return response;
        } catch {
          const exactMatch = await cache.match(request);
          if (exactMatch) {
            return exactMatch;
          }
          if (url.search) {
            const pathMatch = await cache.match(url.pathname);
            if (pathMatch) {
              return pathMatch;
            }
          }
          const shellFallback = await cache.match('/dvd');
          if (shellFallback) {
            return shellFallback;
          }
          throw new Error('Offline and no cached shell available for /dvd');
        }
      })(),
    );
    return;
  }

  // 3. Manifest & icônes /dvd* : Stale-While-Revalidate
  if (isDvdManifestOrIcon(url)) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE_NAME);
        const cached = await cache.match(request);
        const networkPromise = fetch(request)
          .then(async (response) => {
            if (response && response.ok && response.type === 'basic') {
              await cache.put(request, response.clone());
            }
            return response;
          })
          .catch(() => null);

        if (cached) {
          event.waitUntil(networkPromise);
          return cached;
        }

        const networkResponse = await networkPromise;
        if (networkResponse) {
          return networkResponse;
        }
        throw new Error('Offline and asset not cached');
      })(),
    );
  }
});
