'use client';

import { useEffect, useState } from 'react';

/**
 * Track browser connectivity via navigator.onLine + online/offline events.
 * Starts optimistic (true) so SSR markup matches the first client render, then
 * syncs immediately on mount and on every connectivity change.
 */
export function useOnlineStatus(): boolean {
  const [online, setOnline] = useState(true);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof navigator === 'undefined') return;
    const sync = (): void => setOnline(navigator.onLine !== false);
    sync();
    window.addEventListener('online', sync);
    window.addEventListener('offline', sync);
    return () => {
      window.removeEventListener('online', sync);
      window.removeEventListener('offline', sync);
    };
  }, []);

  return online;
}
