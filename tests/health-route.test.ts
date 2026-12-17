import { describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { GET } from '../src/app/api/health/route';
import { middleware } from '../src/middleware';

describe('/api/health', () => {
  it('returns readiness JSON with storage backend, timestamp, and no-store caching', async () => {
    const response = await GET();
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    const body = (await response.json()) as {
      ok?: boolean;
      storageBackend?: string;
      timestamp?: string;
    };
    expect(body.ok).toBe(true);
    expect(['local-disk', 'memory-fallback']).toContain(body.storageBackend);
    expect(typeof body.timestamp).toBe('string');
    expect(Number.isNaN(Date.parse(body.timestamp ?? ''))).toBe(false);
  });

  it('is publicly reachable without a session cookie while other APIs stay protected', () => {
    const publicHealth = middleware(
      new NextRequest('http://monitor.example/api/health', {
        method: 'GET',
        headers: { host: 'monitor.example' },
      }),
    );
    expect(publicHealth.status).not.toBe(403);
    expect(publicHealth.headers.get('x-middleware-next')).toBe('1');

    const protectedHistory = middleware(
      new NextRequest('http://monitor.example/api/history', {
        method: 'GET',
        headers: { host: 'monitor.example' },
      }),
    );
    expect(protectedHistory.status).toBe(403);
  });
});
