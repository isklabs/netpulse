import { historicalRecordKey, sanitizeImportedRecord } from './comparison-export';
import { mutateStore, readStore } from './store';
import type { DiagnosticsHistoryRecord, SpeedDiagnostics } from './types';

interface DiagnosticsHistoryStore {
  records: DiagnosticsHistoryRecord[];
}

const STORE_FILE = 'diagnostics.json';
export const MAX_DIAGNOSTICS_RECORDS = 500;
export const MAX_DIAGNOSTICS_BYTES = 512 * 1024;
export const DIAGNOSTICS_WRITE_THROTTLE_MS = 5_000;
export const DEFAULT_RETENTION_DAYS = 30;
const DAY_MS = 24 * 3600 * 1000;
const EMPTY_STORE: DiagnosticsHistoryStore = { records: [] };

function envPositiveInt(name: string, fallback: number): number {
  const raw = Number.parseInt(process.env[name] ?? '', 10);
  return Number.isFinite(raw) && raw > 0 ? raw : fallback;
}

export function diagnosticsMaxRecords(): number {
  return envPositiveInt('NETPULSE_DIAGNOSTICS_MAX_RECORDS', MAX_DIAGNOSTICS_RECORDS);
}

export function diagnosticsMaxBytes(): number {
  return envPositiveInt('NETPULSE_DIAGNOSTICS_MAX_BYTES', MAX_DIAGNOSTICS_BYTES);
}

export function diagnosticsRetentionDays(): number {
  return envPositiveInt('NETPULSE_DIAGNOSTICS_RETENTION_DAYS', DEFAULT_RETENTION_DAYS);
}

export interface DiagnosticsRetentionOptions {
  retentionDays?: number;
  now?: number;
  maxRecords?: number;
  maxBytes?: number;
}

/** Lazy auto-pruning helper keyed by retentionDays (default 30) + hard caps. */
export function pruneDiagnosticsByRetention(
  records: DiagnosticsHistoryRecord[],
  options: DiagnosticsRetentionOptions = {},
): DiagnosticsHistoryRecord[] {
  const now = options.now ?? Date.now();
  const retentionDays = Math.max(0, options.retentionDays ?? diagnosticsRetentionDays());
  return pruneDiagnosticsHistory(
    records,
    now,
    retentionDays * DAY_MS,
    options.maxRecords ?? diagnosticsMaxRecords(),
    options.maxBytes ?? diagnosticsMaxBytes(),
  );
}

interface DiagnosticsThrottleGlobals {
  __netpulseDiagnosticsLastWrites?: Map<string, { ts: number; fingerprint: string }>;
}

const throttleGlobals = globalThis as typeof globalThis & DiagnosticsThrottleGlobals;

function lastWrites(): Map<string, { ts: number; fingerprint: string }> {
  throttleGlobals.__netpulseDiagnosticsLastWrites ??= new Map<string, { ts: number; fingerprint: string }>();
  return throttleGlobals.__netpulseDiagnosticsLastWrites;
}

function recordFingerprint(record: DiagnosticsHistoryRecord): string {
  return JSON.stringify([
    record.connectionKind,
    record.gatewayIp,
    record.gatewayMs,
    record.internetMs,
    record.jitterMs,
    record.lossPct,
    record.dnsMs,
    record.bufferbloatGrade,
  ]);
}

function serializedStoreBytes(records: DiagnosticsHistoryRecord[]): number {
  return Buffer.byteLength(`${JSON.stringify({ records }, null, 2)}\n`, 'utf8');
}

/**
 * Time-prune, cap by record count, then enforce a hard serialized-byte ceiling
 * (keep newest records that fit) so bursts cannot exhaust local disk space.
 */
export function pruneDiagnosticsHistory(
  records: DiagnosticsHistoryRecord[],
  now = Date.now(),
  maxAgeMs = diagnosticsRetentionDays() * DAY_MS,
  maxRecords = diagnosticsMaxRecords(),
  maxBytes = diagnosticsMaxBytes(),
): DiagnosticsHistoryRecord[] {
  const recordLimit = Number.isFinite(maxRecords) ? Math.max(0, Math.floor(maxRecords)) : diagnosticsMaxRecords();
  const byteLimit = Number.isFinite(maxBytes) && maxBytes > 0 ? Math.floor(maxBytes) : diagnosticsMaxBytes();
  const filtered = records
    .filter((record) => Number.isFinite(record.ts) && record.ts >= now - maxAgeMs)
    .sort((a, b) => a.ts - b.ts);
  if (recordLimit === 0) return [];
  const limited = filtered.slice(-recordLimit);
  if (limited.length === 0 || serializedStoreBytes(limited) <= byteLimit) return limited;

  const kept: DiagnosticsHistoryRecord[] = [];
  for (let index = limited.length - 1; index >= 0; index -= 1) {
    const record = limited[index];
    if (!record) continue;
    kept.unshift(record);
    if (serializedStoreBytes(kept) > byteLimit) {
      kept.shift();
      // Keep scanning older rows in case a smaller record still fits.
      if (kept.length === 0) continue;
    }
  }
  return kept;
}

/** Convert a tagged SpeedDiagnostics run into a compact persisted comparison record. */
export function diagnosticsHistoryRecord(diagnostics: SpeedDiagnostics): DiagnosticsHistoryRecord {
  const systemDns = diagnostics.dns.find((entry) => entry.isSystem);
  const grade = diagnostics.bufferbloat.grade.trim();
  return {
    ts: Date.parse(diagnostics.timestamp) || Date.now(),
    connectionKind: diagnostics.connectionKind,
    gatewayIp: diagnostics.gatewayIp,
    gatewayMs: diagnostics.gateway?.avgMs ?? null,
    internetMs: diagnostics.internet?.avgMs ?? null,
    jitterMs: diagnostics.internet?.jitterMs ?? null,
    lossPct: diagnostics.internet?.lossPct ?? null,
    dnsMs: systemDns?.medianMs ?? null,
    bufferbloatGrade: grade.length > 0 && grade !== '—' && grade !== '-' ? grade : null,
    healthScore: null,
    mode: diagnostics.mode,
  };
}

/**
 * Persist a live diagnostics run. Delegates to mutateStore, which serializes
 * every read-modify-write for diagnostics.json behind a per-file promise queue
 * and writes to a hidden .tmp file before atomic rename, so concurrent writers
 * from the diagnostics API / trend monitor cannot lose updates or expose a
 * partially written JSON document. Failures are swallowed because history is
 * best-effort.
 */
export async function recordDiagnosticsHistory(diagnostics: SpeedDiagnostics): Promise<void> {
  if (diagnostics.mode !== 'live') return;
  const record = diagnosticsHistoryRecord(diagnostics);
  const now = Date.now();
  const throttleKey = `${record.connectionKind ?? 'unknown'}|${record.gatewayIp ?? 'unknown'}`;
  const fingerprint = recordFingerprint(record);
  const writes = lastWrites();
  const previous = writes.get(throttleKey);
  if (previous && previous.fingerprint === fingerprint && now - previous.ts < DIAGNOSTICS_WRITE_THROTTLE_MS) {
    return;
  }
  writes.set(throttleKey, { ts: now, fingerprint });
  await mutateStore<DiagnosticsHistoryStore>(STORE_FILE, EMPTY_STORE, (store) => ({
    records: pruneDiagnosticsByRetention([...store.records, record], { now }),
  })).catch(() => undefined);
}

/** Clear live diagnostics history only; demo data is generated in memory and never stored. */
export async function clearDiagnosticsHistory(): Promise<number> {
  let cleared = 0;
  await mutateStore<DiagnosticsHistoryStore>(STORE_FILE, EMPTY_STORE, (store) => {
    cleared = store.records.length;
    return { records: [] };
  });
  lastWrites().clear();
  return cleared;
}

export interface DiagnosticsImportSummary {
  imported: number;
  duplicates: number;
  skipped: number;
  total: number;
}

/**
 * Merge validated live diagnostics records into the active store (local disk or
 * bounded memory fallback). Re-validates every record defensively, deduplicates
 * by timestamp + connection context + gateway, and prunes by retention so
 * repeated imports of the same backup are idempotent.
 */
export async function importDiagnosticsHistory(
  records: readonly unknown[],
  options: { now?: number } = {},
): Promise<DiagnosticsImportSummary> {
  const now = options.now ?? Date.now();
  let duplicates = 0;
  let skipped = 0;
  let imported = 0;
  let total = 0;
  await mutateStore<DiagnosticsHistoryStore>(STORE_FILE, EMPTY_STORE, (store) => {
    const keys = new Set(store.records.map(historicalRecordKey));
    const additions: DiagnosticsHistoryRecord[] = [];
    for (const raw of records) {
      const record = sanitizeImportedRecord(raw);
      if (!record) {
        skipped += 1;
        continue;
      }
      const key = historicalRecordKey(record);
      if (keys.has(key)) {
        duplicates += 1;
        continue;
      }
      keys.add(key);
      additions.push(record);
    }
    const merged = pruneDiagnosticsByRetention([...store.records, ...additions], { now });
    const mergedKeys = new Set(merged.map(historicalRecordKey));
    imported = additions.reduce((count, record) => count + (mergedKeys.has(historicalRecordKey(record)) ? 1 : 0), 0);
    total = merged.length;
    return { records: merged };
  });
  if (imported > 0) lastWrites().clear();
  return { imported, duplicates, skipped, total };
}

export async function listDiagnosticsHistory(sinceMs?: number): Promise<DiagnosticsHistoryRecord[]> {
  const store = await readStore<DiagnosticsHistoryStore>(STORE_FILE, EMPTY_STORE);
  const records = pruneDiagnosticsByRetention(store.records);
  return sinceMs === undefined ? records : records.filter((record) => record.ts >= sinceMs);
}
