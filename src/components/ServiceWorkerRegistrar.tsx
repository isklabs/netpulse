'use client';

import { useEffect } from 'react';

const OFFLINE_API_WARM_URLS = [
  '/api/history',
  '/api/trend?mode=live',
  '/api/diagnostics-history?mode=live',
  '/api/collector?mode=live',
  '/api/preflight?mode=live',
  '/api/connection-context?mode=live',
];

/**
 * Register the production service worker and ask it to cache the currently
 * loaded app-shell chunks plus read-only history/trend endpoints so the
 * dashboard, saved history, and CSV/JSON exports remain available offline.
 * Skipped in development to avoid stale HMR chunk caching during editing.
 */
export function ServiceWorkerRegistrar(): null {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') return;
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
    if (!window.location.pathname.startsWith('/app') && !window.location.pathname.startsWith('/demo')) return;
    let cancelled = false;

    const register = async (): Promise<void> => {
      try {
        const registration = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
        await navigator.serviceWorker.ready;
        if (cancelled) return;
        const worker = registration.active ?? navigator.serviceWorker.controller;
        if (!worker) return;
        const loadedAssets = performance
          .getEntriesByType('resource')
          .map((entry) => entry.name)
          .filter((url) => url.includes('/_next/'));
        // The service worker owns all cache buckets/versioning; it caches shell
        // assets and read-only API responses into the current versioned caches.
        const urls = [...new Set([...OFFLINE_API_WARM_URLS, ...loadedAssets])];
        worker.postMessage({ type: 'CACHE_URLS', urls });
      } catch {
        // Service worker support is an enhancement; ignore registration failures.
      }
    };

    void register();
    return () => {
      cancelled = true;
    };
  }, []);

  return null;
}
