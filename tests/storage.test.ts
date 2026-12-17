import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { atomicWriteFile, mutateStore, readStore, writeStore } from '../src/lib/store';
import { listSnapshots, saveSnapshot } from '../src/lib/history-store';
import { pruneTrendSamples } from '../src/lib/trend';
import type { Snapshot, TrendSample } from '../src/lib/types';

let tempDir = '';
let previousDir: string | undefined;

beforeAll(async () => {
  previousDir = process.env.NETPULSE_DATA_DIR;
  tempDir = await mkdtemp(path.join(os.tmpdir(), 'netpulse-store-'));
  process.env.NETPULSE_DATA_DIR = tempDir;
});

afterAll(async () => {
  if (previousDir === undefined) delete process.env.NETPULSE_DATA_DIR;
  else process.env.NETPULSE_DATA_DIR = previousDir;
  await rm(tempDir, { recursive: true, force: true });
});

function snapshot(index: number): Snapshot {
  return {
    id: `snap-${index}`,
    createdAt: new Date(1_700_000_000_000 + index * 1000).toISOString(),
    label: `Snapshot ${index}`,
    mode: 'demo',
    gatewayIp: null,
    accessPoints: [],
    diagnosticsSummary: null,
    analysis: {
      healthScore: 80,
      best24Channel: 1,
      best5Channel: 36,
      best5Width: 80,
      securityGrade: 'B',
      issueCount: 2,
      gatewayMs: 2,
      internetMs: 15,
      lossPct: 0,
      ssid: 'test',
      bssid: null,
      rssi: -50,
      accessPointCount: 0,
    },
  };
}

describe('atomic JSON persistence', () => {
  it('serializes concurrent writes so the last queued value wins', async () => {
    await Promise.all(Array.from({ length: 30 }, (_, index) => writeStore('atomic.json', { value: index })));
    const stored = await readStore<{ value: number }>('atomic.json', { value: -1 });
    expect(stored.value).toBe(29);
    const files = await readdir(tempDir);
    expect(files.filter((file) => file.endsWith('.tmp'))).toHaveLength(0);
  });

  it('serializes concurrent atomicWriteFile calls per file path without tmp races', async () => {
    const total = 25;
    await Promise.all(
      Array.from({ length: total }, (_, index) => atomicWriteFile('direct-atomic.json', { value: index })),
    );
    const stored = await readStore<{ value: number }>('direct-atomic.json', { value: -1 });
    expect(stored.value).toBe(total - 1);
    const files = await readdir(tempDir);
    expect(files.filter((file) => file.endsWith('.tmp'))).toHaveLength(0);
  });

  it('serializes concurrent read-modify-write mutations without lost updates', async () => {
    await Promise.all(
      Array.from({ length: 40 }, () =>
        mutateStore<{ count: number }>('counter.json', { count: 0 }, (current) => ({ count: current.count + 1 })),
      ),
    );
    expect((await readStore<{ count: number }>('counter.json', { count: 0 })).count).toBe(40);
  });

  it('quarantines truncated JSON to a .corrupt.<timestamp>.bak file and recovers with fallback', async () => {
    const corruptPayload = '{"ok": true, "records": [';
    await writeFile(path.join(tempDir, 'broken.json'), corruptPayload, 'utf8');
    const value = await readStore<{ ok: boolean }>('broken.json', { ok: true });
    expect(value.ok).toBe(true);
    const files = await readdir(tempDir);
    const backup = files.find((file) => /^broken\.json\.corrupt\.\d+\.bak$/.test(file));
    expect(backup).toBeTruthy();
    expect(await readFile(path.join(tempDir, backup ?? ''), 'utf8')).toBe(corruptPayload);
    await expect(readFile(path.join(tempDir, 'broken.json'), 'utf8')).rejects.toThrow();
  });

  it('retains at most 50 history snapshots', async () => {
    for (let index = 0; index < 55; index += 1) await saveSnapshot(snapshot(index));
    const snapshots = await listSnapshots();
    expect(snapshots).toHaveLength(50);
    expect(snapshots[0]?.label).toBe('Snapshot 54');
    expect(snapshots[49]?.label).toBe('Snapshot 5');
  });

  it('prunes trend samples older than 7 days and caps at 2000', () => {
    const now = Date.now();
    const samples: TrendSample[] = [
      { ts: now - 8 * 24 * 3600 * 1000, gatewayMs: 2, internetMs: 10, jitterMs: 0.5, lossPct: 0, dnsMs: 5, healthScore: 90 },
      { ts: now - 3600_000, gatewayMs: 2, internetMs: 12, jitterMs: 0.5, lossPct: 0, dnsMs: 5, healthScore: 90 },
      ...Array.from({ length: 2100 }, (_, index) => ({
        ts: now - 2 * 24 * 3600 * 1000 + index * 1000,
        gatewayMs: 2,
        internetMs: 12,
        jitterMs: 0.5,
        lossPct: 0,
        dnsMs: 5,
        healthScore: 90,
      })),
    ];
    const pruned = pruneTrendSamples(samples, now);
    expect(pruned).toHaveLength(2000);
    expect(pruned.every((sample) => sample.ts >= now - 7 * 24 * 3600 * 1000)).toBe(true);
  });
});
