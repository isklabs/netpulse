import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtemp, readFile, readdir, rm, utimes, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { demoDiagnostics } from '../src/lib/demo';
import {
  clearDiagnosticsHistory,
  DEFAULT_RETENTION_DAYS,
  diagnosticsRetentionDays,
  importDiagnosticsHistory,
  listDiagnosticsHistory,
  MAX_DIAGNOSTICS_BYTES,
  MAX_DIAGNOSTICS_RECORDS,
  pruneDiagnosticsByRetention,
  pruneDiagnosticsHistory,
  recordDiagnosticsHistory,
} from '../src/lib/diagnostics-store';
import {
  ensureDataDir,
  getStorageBackendStatus,
  isFilesystemFallbackError,
  pruneMemoryFallbackEntries,
} from '../src/lib/store';
import type { DiagnosticsHistoryRecord, SpeedDiagnostics } from '../src/lib/types';

let tempDir = '';
let previousDir: string | undefined;
const baseTs = Date.now() - 60 * 60 * 1000;

beforeAll(async () => {
  previousDir = process.env.NETPULSE_DATA_DIR;
  tempDir = await mkdtemp(path.join(os.tmpdir(), 'netpulse-diagnostics-'));
  process.env.NETPULSE_DATA_DIR = tempDir;
});

afterAll(async () => {
  if (previousDir === undefined) delete process.env.NETPULSE_DATA_DIR;
  else process.env.NETPULSE_DATA_DIR = previousDir;
  await rm(tempDir, { recursive: true, force: true });
});

function liveDiagnostics(index: number): SpeedDiagnostics {
  const base = demoDiagnostics();
  return {
    ...base,
    mode: 'live',
    timestamp: new Date(baseTs + index * 1000).toISOString(),
    connectionKind: index % 2 === 0 ? 'router' : 'ios-hotspot',
    gatewayIp: index % 2 === 0 ? '192.168.1.1' : '172.20.10.1',
    internet: base.internet ? { ...base.internet, avgMs: 10 + index } : null,
  };
}

describe('diagnostics history store', () => {
  it('removes stale .tmp files older than 5 minutes during startup sweep', async () => {
    const stale = path.join(tempDir, '.diagnostics.json.999.stale.tmp');
    const fresh = path.join(tempDir, '.diagnostics.json.999.fresh.tmp');
    await writeFile(stale, 'partial write', 'utf8');
    await writeFile(fresh, 'in-progress write', 'utf8');
    const old = new Date(Date.now() - 10 * 60_000);
    await utimes(stale, old, old);

    await ensureDataDir();

    await expect(readFile(stale, 'utf8')).rejects.toThrow();
    expect(await readFile(fresh, 'utf8')).toBe('in-progress write');
    await rm(fresh, { force: true });
  });

  it(
    'serializes concurrent writes atomically without corrupting diagnostics.json',
    async () => {
      const total = 24;
      await Promise.all(Array.from({ length: total }, (_, index) => recordDiagnosticsHistory(liveDiagnostics(index))));

      const records = await listDiagnosticsHistory();
      expect(records).toHaveLength(total);
      expect(new Set(records.map((record) => record.ts)).size).toBe(total);
      expect(records.every((record) => record.mode === 'live')).toBe(true);
      expect(records.some((record) => record.connectionKind === 'router')).toBe(true);
      expect(records.some((record) => record.connectionKind === 'ios-hotspot')).toBe(true);

      const raw = await readFile(path.join(tempDir, 'diagnostics.json'), 'utf8');
      const parsed = JSON.parse(raw) as { records: Array<{ ts: number }> };
      expect(parsed.records).toHaveLength(total);
      const files = await readdir(tempDir);
      expect(files.filter((file) => file.endsWith('.tmp'))).toHaveLength(0);
    },
    15_000,
  );

  it('skips demo runs and prunes stale records', async () => {
    const before = await listDiagnosticsHistory();
    await recordDiagnosticsHistory(demoDiagnostics());
    expect(await listDiagnosticsHistory()).toHaveLength(before.length);

    const stale = liveDiagnostics(99);
    await recordDiagnosticsHistory({
      ...stale,
      timestamp: new Date(Date.now() - 35 * 24 * 3600 * 1000).toISOString(),
    });
    const after = await listDiagnosticsHistory();
    expect(after).toHaveLength(before.length);
    expect(after.every((record) => record.ts >= Date.now() - 30 * 24 * 3600 * 1000)).toBe(true);
    const files = await readdir(tempDir);
    expect(files.filter((file) => file.endsWith('.tmp'))).toHaveLength(0);
  });

  it('deduplicates rapid duplicate bursts via minimum write-interval guard', async () => {
    await clearDiagnosticsHistory();
    const first = liveDiagnostics(3);
    await recordDiagnosticsHistory(first);
    await recordDiagnosticsHistory({
      ...first,
      timestamp: new Date(Date.parse(first.timestamp) + 100).toISOString(),
    });
    expect(await listDiagnosticsHistory()).toHaveLength(1);

    const changed = {
      ...first,
      internet: first.internet ? { ...first.internet, avgMs: 120 } : null,
    };
    await recordDiagnosticsHistory(changed);
    expect(await listDiagnosticsHistory()).toHaveLength(2);
  });

  it('clears live history on request while never storing demo runs', async () => {
    const before = await listDiagnosticsHistory();
    expect(before.length).toBeGreaterThan(0);
    const cleared = await clearDiagnosticsHistory();
    expect(cleared).toBe(before.length);
    expect(await listDiagnosticsHistory()).toHaveLength(0);

    await recordDiagnosticsHistory(demoDiagnostics());
    expect(await listDiagnosticsHistory()).toHaveLength(0);
  });

  it('imports portable records into the active store with dedupe and retention pruning', async () => {
    await clearDiagnosticsHistory();
    const now = Date.now();
    const kind = (index: number) => (index === 0 ? ('router' as const) : ('ios-hotspot' as const));
    const incoming: DiagnosticsHistoryRecord[] = [
      {
        ts: now - 2000,
        connectionKind: kind(0),
        label: 'Home Router',
        gatewayIp: '192.168.1.1',
        gatewayMs: 2,
        internetMs: 12,
        jitterMs: 1,
        lossPct: 0,
        dnsMs: 8,
        bufferbloatGrade: 'A',
        healthScore: 90,
        mode: 'live',
      },
      {
        ts: now - 2000,
        connectionKind: kind(0),
        label: 'Duplicate router entry',
        gatewayIp: '192.168.1.1',
        gatewayMs: 2,
        internetMs: 99,
        jitterMs: 5,
        lossPct: 1,
        dnsMs: 20,
        bufferbloatGrade: 'C',
        healthScore: 40,
        mode: 'live',
      },
      {
        ts: now - 1000,
        connectionKind: kind(1),
        label: 'iPhone Hotspot',
        gatewayIp: '172.20.10.1',
        gatewayMs: 4,
        internetMs: 30,
        jitterMs: 3,
        lossPct: 0,
        dnsMs: 12,
        bufferbloatGrade: 'B',
        healthScore: 80,
        mode: 'live',
      },
      {
        ts: now - 40 * 24 * 3600 * 1000,
        connectionKind: kind(0),
        gatewayIp: '10.0.0.1',
        gatewayMs: 2,
        internetMs: 50,
        jitterMs: 2,
        lossPct: 0,
        dnsMs: 10,
        bufferbloatGrade: 'A',
        healthScore: 85,
        mode: 'live',
      },
    ];

    const first = await importDiagnosticsHistory(incoming);
    expect(first.imported).toBe(2);
    expect(first.duplicates).toBe(1);
    expect(first.total).toBe(2);
    const stored = await listDiagnosticsHistory();
    expect(stored.map((record) => record.internetMs)).toEqual([12, 30]);
    expect(stored[0]?.label).toBe('Home Router');

    const repeat = await importDiagnosticsHistory(incoming);
    expect(repeat.imported).toBe(0);
    expect(repeat.duplicates).toBe(3);
    expect(repeat.skipped).toBe(0);
    expect(repeat.total).toBe(2);

    const invalid = await importDiagnosticsHistory([
      { ...incoming[0], ts: -5 },
      { ...incoming[0], ts: now - 3000, latencyMs: -1 },
      { ...incoming[0], ts: now - 4000, downloadMbps: 'NaN' },
    ]);
    expect(invalid.skipped).toBe(3);
    expect(invalid.imported).toBe(0);
    expect(invalid.total).toBe(2);

    await clearDiagnosticsHistory();
    expect(await listDiagnosticsHistory()).toHaveLength(0);
  });

  it('classifies read-only and permission errors for memory fallback', () => {
    expect(isFilesystemFallbackError({ code: 'EROFS' })).toBe(true);
    expect(isFilesystemFallbackError({ code: 'EACCES' })).toBe(true);
    expect(isFilesystemFallbackError({ code: 'EPERM' })).toBe(true);
    expect(isFilesystemFallbackError({ code: 'ENOSPC' })).toBe(false);
    expect(isFilesystemFallbackError(new Error('disk error'))).toBe(false);
    expect(getStorageBackendStatus()).toBe('local-disk');
  });

  it('evicts oldest memory-fallback entries FIFO by count and byte limits', () => {
    const entries = new Map<string, string>();
    for (const key of ['a', 'b', 'c', 'd', 'e']) entries.set(key, key.repeat(10));
    const sizeOf = (value: string): number => Buffer.byteLength(value, 'utf8');
    expect(pruneMemoryFallbackEntries(entries, sizeOf, 3, 1000)).toBe(2);
    expect([...entries.keys()]).toEqual(['c', 'd', 'e']);
    expect(pruneMemoryFallbackEntries(entries, sizeOf, 10, 15)).toBe(2);
    expect([...entries.keys()]).toEqual(['e']);
  });

  it('auto-prunes with retentionDays default 30 days and configurable max caps', () => {
    const now = Date.now();
    const dayMs = 24 * 3600 * 1000;
    const base: DiagnosticsHistoryRecord = {
      ts: now,
      connectionKind: 'router',
      gatewayIp: '192.168.1.1',
      gatewayMs: 2,
      internetMs: 15,
      jitterMs: 1,
      lossPct: 0,
      dnsMs: 8,
      bufferbloatGrade: 'A',
      healthScore: null,
      mode: 'live',
    };
    expect(DEFAULT_RETENTION_DAYS).toBe(30);
    expect(diagnosticsRetentionDays()).toBe(30);
    const records: DiagnosticsHistoryRecord[] = [
      { ...base, ts: now - 31 * dayMs, internetMs: 1 },
      { ...base, ts: now - 29 * dayMs, internetMs: 2 },
      { ...base, ts: now - 12 * 3600 * 1000, internetMs: 3 },
    ];
    const retained = pruneDiagnosticsByRetention(records, { now });
    expect(retained.map((record) => record.internetMs)).toEqual([2, 3]);
    const oneDay = pruneDiagnosticsByRetention(records, { now, retentionDays: 1 });
    expect(oneDay.map((record) => record.internetMs)).toEqual([3]);

    const many: DiagnosticsHistoryRecord[] = Array.from({ length: 8 }, (_, index) => ({
      ...base,
      ts: now - (8 - index) * 1000,
      internetMs: index,
    }));
    const capped = pruneDiagnosticsByRetention(many, { now, maxRecords: 3 });
    expect(capped.map((record) => record.internetMs)).toEqual([5, 6, 7]);
  });

  it('honors configurable max-records env cap FIFO during writes', async () => {
    const previous = process.env.NETPULSE_DIAGNOSTICS_MAX_RECORDS;
    process.env.NETPULSE_DIAGNOSTICS_MAX_RECORDS = '3';
    try {
      await clearDiagnosticsHistory();
      for (let index = 0; index < 5; index += 1) {
        await recordDiagnosticsHistory(liveDiagnostics(index));
      }
      const records = await listDiagnosticsHistory();
      expect(records).toHaveLength(3);
      expect(records.map((record) => record.ts)).toEqual([
        baseTs + 2000,
        baseTs + 3000,
        baseTs + 4000,
      ]);
    } finally {
      if (previous === undefined) delete process.env.NETPULSE_DIAGNOSTICS_MAX_RECORDS;
      else process.env.NETPULSE_DIAGNOSTICS_MAX_RECORDS = previous;
      await clearDiagnosticsHistory();
    }
  });

  it('enforces hard record and byte caps alongside time-based pruning', () => {
    const now = Date.now();
    const base: DiagnosticsHistoryRecord = {
      ts: now,
      connectionKind: 'router',
      gatewayIp: '192.168.1.1',
      gatewayMs: 2,
      internetMs: 15,
      jitterMs: 1,
      lossPct: 0,
      dnsMs: 8,
      bufferbloatGrade: 'A',
      healthScore: null,
      mode: 'live',
    };
    const total = MAX_DIAGNOSTICS_RECORDS + 25;
    const records: DiagnosticsHistoryRecord[] = Array.from({ length: total }, (_, index) => ({
      ...base,
      ts: now - (total - index) * 1000,
    }));

    const byCount = pruneDiagnosticsHistory(records, now);
    expect(byCount).toHaveLength(MAX_DIAGNOSTICS_RECORDS);
    expect(byCount[byCount.length - 1]?.ts).toBe(records[records.length - 1]?.ts);

    const byteCap = 4096;
    const byBytes = pruneDiagnosticsHistory(records, now, 7 * 24 * 3600 * 1000, MAX_DIAGNOSTICS_RECORDS, byteCap);
    expect(byBytes.length).toBeGreaterThan(0);
    expect(byBytes.length).toBeLessThan(records.length);
    expect(
      Buffer.byteLength(`${JSON.stringify({ records: byBytes }, null, 2)}\n`, 'utf8'),
    ).toBeLessThanOrEqual(byteCap);
    expect(byBytes[byBytes.length - 1]?.ts).toBe(records[records.length - 1]?.ts);

    const hugeRecords: DiagnosticsHistoryRecord[] = Array.from({ length: 120 }, (_, index) => ({
      ...base,
      ts: now - (120 - index) * 1000,
      gatewayIp: 'x'.repeat(12_000),
    }));
    const defaultByteCapped = pruneDiagnosticsHistory(hugeRecords, now);
    expect(defaultByteCapped.length).toBeGreaterThan(0);
    expect(defaultByteCapped.length).toBeLessThan(hugeRecords.length);
    expect(
      Buffer.byteLength(`${JSON.stringify({ records: defaultByteCapped }, null, 2)}\n`, 'utf8'),
    ).toBeLessThanOrEqual(MAX_DIAGNOSTICS_BYTES);

    const stalePruned = pruneDiagnosticsHistory(
      [
        { ...base, ts: now - 31 * 24 * 3600 * 1000 },
        { ...base, ts: now - 1000 },
      ],
      now,
    );
    expect(stalePruned).toHaveLength(1);
    expect(stalePruned[0]?.ts).toBe(now - 1000);
  });
});
