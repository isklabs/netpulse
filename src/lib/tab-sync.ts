export const TAB_SYNC_CHANNEL_NAME = 'netpulse-diagnostics-sync';
export const TAB_SYNC_STORAGE_KEY = 'netpulse.tab-sync.v1';

export type TabSyncEventType =
  | 'diagnostics-history-cleared'
  | 'diagnostics-recorded'
  | 'diagnostics-history-imported';

const TAB_SYNC_EVENT_TYPES = new Set<TabSyncEventType>([
  'diagnostics-history-cleared',
  'diagnostics-recorded',
  'diagnostics-history-imported',
]);

export interface TabSyncEvent {
  type: TabSyncEventType;
  source: string;
  at: number;
}

function isTabSyncEvent(value: unknown): value is TabSyncEvent {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as { type?: unknown; source?: unknown; at?: unknown };
  return (
    TAB_SYNC_EVENT_TYPES.has(record.type as TabSyncEventType) &&
    typeof record.source === 'string' &&
    typeof record.at === 'number' &&
    Number.isFinite(record.at)
  );
}

let cachedTabId: string | null = null;

export function getTabId(): string {
  if (cachedTabId) return cachedTabId;
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    cachedTabId = crypto.randomUUID();
  } else {
    cachedTabId = `tab-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  }
  return cachedTabId;
}

/** Notify other browser tabs; BroadcastChannel first, localStorage event fallback. */
export function broadcastTabSync(input: { type: TabSyncEventType; source?: string }): void {
  if (typeof window === 'undefined') return;
  const event: TabSyncEvent = {
    type: input.type,
    source: input.source ?? getTabId(),
    at: Date.now(),
  };
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      const channel = new BroadcastChannel(TAB_SYNC_CHANNEL_NAME);
      channel.postMessage(event);
      channel.close();
      return;
    } catch {
      // Fall through to localStorage.
    }
  }
  try {
    window.localStorage.setItem(TAB_SYNC_STORAGE_KEY, JSON.stringify(event));
  } catch {
    // Cross-tab sync is best-effort when storage is blocked.
  }
}

export function subscribeTabSync(handler: (event: TabSyncEvent) => void): () => void {
  if (typeof window === 'undefined') return () => undefined;
  const seen = new Map<string, number>();
  const deliver = (event: TabSyncEvent): void => {
    const key = `${event.source}:${event.at}:${event.type}`;
    const now = Date.now();
    const previous = seen.get(key);
    if (previous !== undefined && now - previous < 1_000) return;
    seen.set(key, now);
    if (seen.size > 50) {
      for (const [entryKey, timestamp] of seen) {
        if (now - timestamp > 5_000) seen.delete(entryKey);
      }
    }
    handler(event);
  };

  let channel: BroadcastChannel | null = null;
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      channel = new BroadcastChannel(TAB_SYNC_CHANNEL_NAME);
      channel.onmessage = (message: MessageEvent<unknown>) => {
        if (isTabSyncEvent(message.data)) deliver(message.data);
      };
    } catch {
      channel = null;
    }
  }
  const onStorage = (event: StorageEvent): void => {
    if (event.key !== TAB_SYNC_STORAGE_KEY || !event.newValue) return;
    try {
      const parsed: unknown = JSON.parse(event.newValue);
      if (isTabSyncEvent(parsed)) deliver(parsed);
    } catch {
      // Ignore malformed cross-tab payloads.
    }
  };
  window.addEventListener('storage', onStorage);
  return () => {
    if (channel) {
      try {
        channel.close();
      } catch {
        // Ignore channel close errors during teardown.
      }
    }
    // If BroadcastChannel was unavailable, clear the fallback localStorage key on unmount
    // only when this was the sender? Leave key intact; storage events fire on change.
    window.removeEventListener('storage', onStorage);
  };
}
