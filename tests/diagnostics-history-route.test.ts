import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { DELETE, GET, POST } from '../src/app/api/diagnostics-history/route';
import { demoDiagnostics } from '../src/lib/demo';
import {
  clearDiagnosticsHistory,
  listDiagnosticsHistory,
  recordDiagnosticsHistory,
} from '../src/lib/diagnostics-store';
import type { SpeedDiagnostics } from '../src/lib/types';

let tempDir = '';
let previousDir: string | undefined;

beforeAll(async () => {
  previousDir = process.env.NETPULSE_DATA_DIR;
  tempDir = await mkdtemp(path.join(os.tmpdir(), 'netpulse-delete-route-'));
  process.env.NETPULSE_DATA_DIR = tempDir;
});

afterAll(async () => {
  if (previousDir === undefined) delete process.env.NETPULSE_DATA_DIR;
  else process.env.NETPULSE_DATA_DIR = previousDir;
  await rm(tempDir, { recursive: true, force: true });
});

const BASE_HEADERS: Record<string, string> = {
  host: 'localhost:3000',
  'content-type': 'application/json',
  origin: 'http://localhost:3000',
  referer: 'http://localhost:3000/',
  'x-requested-with': 'XMLHttpRequest',
};

function deleteRequest(
  headerOverrides: Record<string, string | null> = {},
  options: { confirm?: boolean; mode?: 'live' | 'demo' } = {},
): Request {
  const headers = new Headers();
  for (const [key, value] of Object.entries(BASE_HEADERS)) headers.set(key, value);
  for (const [key, value] of Object.entries(headerOverrides)) {
    if (value === null) headers.delete(key);
    else headers.set(key, value);
  }
  const mode = options.mode ?? 'live';
  return new Request(`http://localhost:3000/api/diagnostics-history?mode=${mode}`, {
    method: 'DELETE',
    headers,
    body: JSON.stringify({ confirm: options.confirm ?? true }),
  });
}

function importRequest(
  payload: unknown,
  headerOverrides: Record<string, string | null> = {},
  mode: 'live' | 'demo' = 'live',
): Request {
  const headers = new Headers();
  for (const [key, value] of Object.entries(BASE_HEADERS)) headers.set(key, value);
  for (const [key, value] of Object.entries(headerOverrides)) {
    if (value === null) headers.delete(key);
    else headers.set(key, value);
  }
  return new Request(`http://localhost:3000/api/diagnostics-history?mode=${mode}`, {
    method: 'POST',
    headers,
    body: typeof payload === 'string' ? payload : JSON.stringify(payload),
  });
}

function liveDiagnostics(index: number): SpeedDiagnostics {
  const base = demoDiagnostics();
  return {
    ...base,
    mode: 'live',
    timestamp: new Date(Date.now() - 10_000 + index * 1000).toISOString(),
    connectionKind: 'router',
    gatewayIp: '192.168.1.1',
    internet: base.internet ? { ...base.internet, avgMs: 10 + index } : null,
  };
}

describe('DELETE /api/diagnostics-history security', () => {
  it('rejects missing or invalid X-Requested-With headers', async () => {
    const missing = await DELETE(deleteRequest({ 'x-requested-with': null }));
    expect(missing.status).toBe(403);
    const wrong = await DELETE(deleteRequest({ 'x-requested-with': 'fetch' }));
    expect(wrong.status).toBe(403);
  });

  it('rejects mismatched Origin and Referer values', async () => {
    const badOrigin = await DELETE(deleteRequest({ origin: 'http://evil.example' }));
    expect(badOrigin.status).toBe(403);
    const badReferer = await DELETE(deleteRequest({ referer: 'http://evil.example/page' }));
    expect(badReferer.status).toBe(403);
  });

  it('rejects proxied x-forwarded-for clients and host spoofing', async () => {
    const remoteForwarded = await DELETE(deleteRequest({ 'x-forwarded-for': '203.0.113.5' }));
    expect(remoteForwarded.status).toBe(403);
    const chainedForwarded = await DELETE(deleteRequest({ 'x-forwarded-for': '127.0.0.1, 203.0.113.5' }));
    expect(chainedForwarded.status).toBe(403);
    const spoofedHost = await DELETE(
      deleteRequest({ host: '192.168.1.50:3000', 'x-forwarded-for': '127.0.0.1' }),
    );
    expect(spoofedHost.status).toBe(403);
    const loopbackForwarded = await DELETE(deleteRequest({ 'x-forwarded-for': '127.0.0.1' }, { confirm: false }));
    expect(loopbackForwarded.status).toBe(400);
  });

  it('requires explicit confirmation for allowed local requests', async () => {
    const unconfirmed = await DELETE(deleteRequest({}, { confirm: false }));
    expect(unconfirmed.status).toBe(400);
  });

  it('clears live history via secure request while demo mode is a no-op', async () => {
    await clearDiagnosticsHistory();
    await recordDiagnosticsHistory(liveDiagnostics(1));
    expect(await listDiagnosticsHistory()).toHaveLength(1);

    const demoResponse = await DELETE(deleteRequest({}, { mode: 'demo' }));
    expect(demoResponse.status).toBe(200);
    expect(await demoResponse.json()).toMatchObject({ ok: true, cleared: 0, storageBackend: 'demo' });
    expect(await listDiagnosticsHistory()).toHaveLength(1);

    const liveResponse = await DELETE(deleteRequest({}, { mode: 'live' }));
    expect(liveResponse.status).toBe(200);
    expect(await liveResponse.json()).toMatchObject({ ok: true, cleared: 1 });
    expect(await listDiagnosticsHistory()).toHaveLength(0);
  });

  it('imports validated JSON backups via secured POST and stays idempotent', async () => {
    await clearDiagnosticsHistory();
    const ts = Date.now() - 5_000;
    const payload = {
      schemaVersion: 1,
      mode: 'live',
      records: [
        {
          ts,
          connectionKind: 'router',
          label: 'Home Router',
          gatewayIp: '192.168.1.1',
          gatewayMs: 2,
          internetMs: 14,
          jitterMs: 1,
          lossPct: 0,
          dnsMs: 8,
          bufferbloatGrade: 'A',
          healthScore: 90,
          mode: 'live',
        },
      ],
    };

    const rejected = await POST(importRequest(payload, { 'x-requested-with': null }));
    expect(rejected.status).toBe(403);
    const demoRejected = await POST(importRequest(payload, {}, 'demo'));
    expect(demoRejected.status).toBe(400);
    const badPayload = await POST(importRequest({ schemaVersion: 1, mode: 'live', records: [{ ts: -1 }] }));
    expect(badPayload.status).toBe(400);
    const tooLarge = await POST(importRequest(payload, { 'content-length': String(3 * 1024 * 1024) }));
    expect(tooLarge.status).toBe(413);

    const imported = await POST(importRequest(payload));
    expect(imported.status).toBe(200);
    expect(await imported.json()).toMatchObject({
      ok: true,
      imported: 1,
      duplicates: 0,
      skipped: 0,
      total: 1,
      storageBackend: 'local-disk',
    });
    const repeated = await POST(importRequest(payload));
    expect(await repeated.json()).toMatchObject({ ok: true, imported: 0, duplicates: 1, total: 1 });

    const getResponse = await GET(new Request('http://localhost:3000/api/diagnostics-history?mode=live'));
    expect(getResponse.status).toBe(200);
    const listed = (await getResponse.json()) as { records: Array<{ ts: number; label?: string }>; count: number };
    expect(listed.count).toBe(1);
    expect(listed.records[0]?.ts).toBe(ts);
    expect(listed.records[0]?.label).toBe('Home Router');

    await clearDiagnosticsHistory();
  });
});
