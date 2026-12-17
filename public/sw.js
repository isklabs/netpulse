/* NetPulse Telemetry lightweight offline-first service worker. */
// Bump VERSION on each release that changes the app shell/assets so outdated
// cache buckets are deleted during activate and fresh UI assets are served.
const VERSION = 'v3';
const CACHE_PREFIX = 'netpulse-';
const SHELL_CACHE = `netpulse-shell-${VERSION}`;
const STATIC_CACHE = `netpulse-static-${VERSION}`;
const API_CACHE = `netpulse-api-${VERSION}`;
const SHELL_URLS = ['/app', '/demo', '/manifest.webmanifest', '/icon.svg'];
/** Read-only endpoints safe to cache for offline history viewing/export. */
const API_CACHE_PATHS = [
  '/api/history',
  '/api/trend',
  '/api/diagnostics-history',
  '/api/collector',
  '/api/preflight',
  '/api/connection-context',
  '/api/report',
];

function isSameOrigin(url) {
  return url.origin === self.location.origin;
}

function isCacheableApi(url) {
  if (url.pathname === '/api/stream') return false;
  return API_CACHE_PATHS.some((path) => url.pathname === path || url.pathname.startsWith(`${path}/`));
}

function discoverShellAssets(html) {
  const assets = new Set();
  const pattern = /(?:src|href)="(\/_next\/[^"]+)"/g;
  let match;
  while ((match = pattern.exec(html)) !== null) {
    if (match[1]) assets.add(match[1]);
  }
  return [...assets];
}

async function cacheResponse(cacheName, request, response) {
  if (!response || !response.ok) return;
  const cache = await caches.open(cacheName);
  await cache.put(request, response.clone());
}

async function precacheShell() {
  const shellCache = await caches.open(SHELL_CACHE);
  await Promise.all(
    SHELL_URLS.map(async (url) => {
      try {
        const response = await fetch(url, { cache: 'no-store', credentials: 'same-origin' });
        if (!response.ok) return;
        await shellCache.put(url, response.clone());
        if (url === '/app') {
          const html = await response.text();
          const assets = discoverShellAssets(html);
          const staticCache = await caches.open(STATIC_CACHE);
          await Promise.all(
            assets.map(async (asset) => {
              try {
                const assetResponse = await fetch(asset, { cache: 'no-store' });
                if (assetResponse.ok) await staticCache.put(asset, assetResponse);
              } catch {
                // Missing optional asset should not fail install.
              }
            }),
          );
        }
      } catch {
        // Offline install/probe failure is non-fatal; runtime caching still works.
      }
    }),
  );
}

self.addEventListener('install', (event) => {
  event.waitUntil(precacheShell().then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keep = new Set([SHELL_CACHE, STATIC_CACHE, API_CACHE]);
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith(CACHE_PREFIX) && !keep.has(key))
          .map((key) => caches.delete(key)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('message', (event) => {
  const data = event.data || {};
  if (data.type !== 'CACHE_URLS' || !Array.isArray(data.urls)) return;
  event.waitUntil(
    (async () => {
      const origin = self.location.origin;
      const urls = data.urls
        .map((raw) => {
          try {
            const url = new URL(raw, origin);
            if (!isSameOrigin(url)) return null;
            if (url.pathname.startsWith('/_next/') || url.pathname === '/icon.svg') {
              return { href: url.href, cacheName: STATIC_CACHE };
            }
            if (url.pathname.startsWith('/api/') && isCacheableApi(url)) {
              return { href: url.href, cacheName: API_CACHE };
            }
            return null;
          } catch {
            return null;
          }
        })
        .filter(Boolean);
      await Promise.all(
        urls.map(async ({ href, cacheName }) => {
          try {
            const cache = await caches.open(cacheName);
            if (await cache.match(href)) return;
            const response = await fetch(href, { credentials: 'same-origin' });
            if (response.ok) await cache.put(href, response);
          } catch {
            // Best-effort precache.
          }
        }),
      );
    })(),
  );
});

async function handleNavigation(request) {
  const shellCache = await caches.open(SHELL_CACHE);
  let pathname = '/app';
  try {
    const url = new URL(request.url);
    pathname = url.pathname === '/demo' ? '/demo' : '/app';
  } catch {
    // use default app shell
  }
  try {
    const response = await fetch(request);
    if (response && response.ok && pathname === new URL(request.url).pathname) {
      await shellCache.put(pathname, response.clone());
    }
    return response;
  } catch {
    const cached =
      (await shellCache.match(pathname)) || (await shellCache.match('/app')) || (await shellCache.match('/'));
    if (cached) return cached;
    return new Response(
      '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>NetPulse Offline</title></head><body><h1>NetPulse is offline</h1><p>Open NetPulse once while online to cache the app shell and history.</p></body></html>',
      { status: 503, headers: { 'content-type': 'text/html; charset=utf-8' } },
    );
  }
}

async function handleStatic(request) {
  const cache = await caches.open(STATIC_CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;
  try {
    const response = await fetch(request);
    if (response && response.ok) await cache.put(request, response.clone());
    return response;
  } catch {
    return cached || Response.error();
  }
}

async function handleApi(request) {
  const cache = await caches.open(API_CACHE);
  try {
    const response = await fetch(request);
    if (response && response.ok) await cache.put(request, response.clone());
    return response;
  } catch {
    const cached = await cache.match(request);
    if (cached) return cached;
    return new Response(JSON.stringify({ error: 'Offline', detail: 'This data has not been cached yet.' }), {
      status: 503,
      headers: { 'content-type': 'application/json' },
    });
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }
  if (!isSameOrigin(url)) return;

  if (request.mode === 'navigate') {
    event.respondWith(handleNavigation(request));
    return;
  }
  if (url.pathname.startsWith('/_next/static/') || url.pathname === '/icon.svg' || url.pathname === '/manifest.webmanifest') {
    event.respondWith(handleStatic(request));
    return;
  }
  if (url.pathname.startsWith('/api/') && isCacheableApi(url)) {
    event.respondWith(handleApi(request));
  }
});
