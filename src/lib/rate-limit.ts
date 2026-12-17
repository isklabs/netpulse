export const DEFAULT_DIAGNOSTICS_MAX_PER_MINUTE = 12;
export const RATE_LIMIT_WINDOW_MS = 60_000;
export const DEFAULT_SWEEP_INTERVAL_MS = 30_000;
export const MAX_TRACKED_CLIENTS = 512;

/** Configurable per-minute request cap (default 12). */
export function diagnosticsRateLimitMaxPerMinute(): number {
  const raw = Number.parseInt(process.env.NETPULSE_DIAGNOSTICS_MAX_PER_MINUTE ?? '', 10);
  return Number.isFinite(raw) && raw > 0 ? raw : DEFAULT_DIAGNOSTICS_MAX_PER_MINUTE;
}

export interface RateLimitDecision {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfterSeconds: number;
  resetAt: number;
}

export interface RateLimitOptions {
  now?: number;
  maxPerMinute?: number;
  windowMs?: number;
  /** Hard cap on distinct client keys kept in memory (LRU eviction). */
  maxTrackedClients?: number;
  /** How often expired client entries are swept even below the key cap. */
  sweepIntervalMs?: number;
}

export interface SlidingWindowRateLimiter {
  check(clientKey: string, options?: RateLimitOptions): RateLimitDecision;
  /** Remove expired client entries; returns how many keys were dropped. */
  prune(now?: number, windowMs?: number): number;
  /** Current number of tracked client keys (for memory-hygiene tests). */
  size(): number;
  reset(): void;
}

/** Sliding-window counter with periodic expiry sweeps and a hard key cap. */
export function createSlidingWindowRateLimiter(): SlidingWindowRateLimiter {
  const hits = new Map<string, number[]>();
  let lastSweepAt: number | null = null;

  const pruneExpired = (now: number, windowMs: number): number => {
    const cutoff = now - windowMs;
    let removed = 0;
    for (const [key, timestamps] of hits) {
      const recent = timestamps.filter((ts) => ts > cutoff && ts <= now);
      if (recent.length === 0) {
        hits.delete(key);
        removed += 1;
      } else if (recent.length !== timestamps.length) {
        hits.set(key, recent);
      }
    }
    return removed;
  };

  return {
    check(clientKey: string, options: RateLimitOptions = {}): RateLimitDecision {
      const now = options.now ?? Date.now();
      const limit = Math.max(1, Math.floor(options.maxPerMinute ?? diagnosticsRateLimitMaxPerMinute()));
      const windowMs = Math.max(1, Math.floor(options.windowMs ?? RATE_LIMIT_WINDOW_MS));
      const maxTracked = Math.max(1, Math.floor(options.maxTrackedClients ?? MAX_TRACKED_CLIENTS));
      const sweepIntervalMs = Math.max(1_000, Math.floor(options.sweepIntervalMs ?? DEFAULT_SWEEP_INTERVAL_MS));
      const cutoff = now - windowMs;

      if (lastSweepAt === null || now - lastSweepAt >= sweepIntervalMs || now < lastSweepAt) {
        pruneExpired(now, windowMs);
        lastSweepAt = now;
      }

      const previous = hits.get(clientKey) ?? [];
      const recent = previous.filter((ts) => ts > cutoff && ts <= now);
      if (recent.length >= limit) {
        hits.delete(clientKey);
        hits.set(clientKey, recent);
        const oldest = recent[0] ?? now;
        return {
          allowed: false,
          limit,
          remaining: 0,
          retryAfterSeconds: Math.max(1, Math.ceil((oldest + windowMs - now) / 1000)),
          resetAt: oldest + windowMs,
        };
      }
      recent.push(now);
      // Delete + set makes Map insertion order track most-recent activity so
      // the cap evicts the oldest clients first.
      hits.delete(clientKey);
      hits.set(clientKey, recent);
      while (hits.size > maxTracked) {
        const oldest = hits.keys().next();
        if (oldest.done) break;
        hits.delete(oldest.value);
      }
      return {
        allowed: true,
        limit,
        remaining: Math.max(0, limit - recent.length),
        retryAfterSeconds: 0,
        resetAt: (recent[0] ?? now) + windowMs,
      };
    },
    prune(now = Date.now(), windowMs = RATE_LIMIT_WINDOW_MS): number {
      return pruneExpired(now, windowMs);
    },
    size(): number {
      return hits.size;
    },
    reset(): void {
      hits.clear();
      lastSweepAt = null;
    },
  };
}

const singleton: SlidingWindowRateLimiter = createSlidingWindowRateLimiter();

export function checkDiagnosticsRateLimit(clientKey: string, options: RateLimitOptions = {}): RateLimitDecision {
  return singleton.check(clientKey, options);
}

/** Exposed for tests and server reloads. */
export function resetDiagnosticsRateLimit(): void {
  singleton.reset();
}

function sanitizeClientKey(raw: string | null): string | null {
  if (!raw) return null;
  const first = raw.split(',')[0]?.trim().toLowerCase() ?? '';
  if (!first || first.length > 64) return null;
  return /^[0-9a-f:.%\[\]_-]+$/.test(first) ? first : null;
}

/** Best-effort client identity per request/process (local app -> usually loopback). */
export function clientKeyFromRequest(request: Request): string {
  const forwarded = sanitizeClientKey(request.headers.get('x-forwarded-for'));
  if (forwarded) return `xff:${forwarded}`;
  const realIp = sanitizeClientKey(request.headers.get('x-real-ip'));
  if (realIp) return `ip:${realIp}`;
  return 'local';
}
