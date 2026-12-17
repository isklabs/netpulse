import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { GET } from '../src/app/api/speed-diagnostics/route';
import {
  checkDiagnosticsRateLimit,
  createSlidingWindowRateLimiter,
  resetDiagnosticsRateLimit,
} from '../src/lib/rate-limit';

function diagnosticsRequest(clientIp: string): Request {
  return new Request('http://localhost:3000/api/speed-diagnostics?mode=demo', {
    headers: {
      host: 'localhost:3000',
      'x-forwarded-for': clientIp,
    },
  });
}

describe('/api/speed-diagnostics rate guard', () => {
  let previousMax: string | undefined;

  beforeEach(() => {
    previousMax = process.env.NETPULSE_DIAGNOSTICS_MAX_PER_MINUTE;
    process.env.NETPULSE_DIAGNOSTICS_MAX_PER_MINUTE = '2';
    resetDiagnosticsRateLimit();
  });

  afterEach(() => {
    resetDiagnosticsRateLimit();
    if (previousMax === undefined) delete process.env.NETPULSE_DIAGNOSTICS_MAX_PER_MINUTE;
    else process.env.NETPULSE_DIAGNOSTICS_MAX_PER_MINUTE = previousMax;
  });

  it('returns 429 with Retry-After once the per-client per-minute cap is hit', async () => {
    const first = await GET(diagnosticsRequest('203.0.113.10'));
    expect(first.status).toBe(200);
    const second = await GET(diagnosticsRequest('203.0.113.10'));
    expect(second.status).toBe(200);

    const limited = await GET(diagnosticsRequest('203.0.113.10'));
    expect(limited.status).toBe(429);
    const retryAfter = limited.headers.get('retry-after');
    expect(retryAfter).toBeTruthy();
    const retrySeconds = Number(retryAfter);
    expect(Number.isInteger(retrySeconds)).toBe(true);
    expect(retrySeconds).toBeGreaterThanOrEqual(1);
    expect(retrySeconds).toBeLessThanOrEqual(60);
    expect(limited.headers.get('cache-control')).toBe('no-store');
    const body = (await limited.json()) as { error?: string; retryAfterSeconds?: number };
    expect(body.error).toContain('Too many diagnostics requests');
    expect(body.retryAfterSeconds).toBe(retrySeconds);

    // A different client key has its own sliding window.
    const otherClient = await GET(diagnosticsRequest('203.0.113.11'));
    expect(otherClient.status).toBe(200);
  });

  it('sliding window releases slots after old timestamps expire', () => {
    resetDiagnosticsRateLimit();
    const key = 'test-client';
    const options = { maxPerMinute: 2, windowMs: 60_000 };
    expect(checkDiagnosticsRateLimit(key, { ...options, now: 1_000_000 }).allowed).toBe(true);
    expect(checkDiagnosticsRateLimit(key, { ...options, now: 1_000_000 + 1_500 }).allowed).toBe(true);
    const blocked = checkDiagnosticsRateLimit(key, { ...options, now: 1_000_000 + 2_000 });
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBe(58);
    expect(checkDiagnosticsRateLimit(key, { ...options, now: 1_000_000 + 60_001 }).allowed).toBe(true);
  });

  it('prunes expired client entries periodically and caps tracked keys', () => {
    const limiter = createSlidingWindowRateLimiter();
    const base = 2_000_000;
    const options = { maxPerMinute: 5, windowMs: 60_000, sweepIntervalMs: 30_000, maxTrackedClients: 3 };

    for (let index = 0; index < 8; index += 1) {
      expect(limiter.check(`client-${index}`, { ...options, now: base + index }).allowed).toBe(true);
      expect(limiter.size()).toBeLessThanOrEqual(3);
    }
    // Periodic sweep removes every client whose timestamps fell out of the window.
    expect(limiter.check('fresh-client', { ...options, now: base + 120_000 }).allowed).toBe(true);
    expect(limiter.size()).toBe(1);
    expect(limiter.prune(base + 200_000, 60_000)).toBe(1);
    expect(limiter.size()).toBe(0);
  });
});
