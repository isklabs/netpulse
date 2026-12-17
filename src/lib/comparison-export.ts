import type {
  ConnectionComparison,
  ConnectionComparisonWindow,
  ConnectionContextKind,
  DiagnosticsHistoryRecord,
} from './types';

export const MAX_IMPORT_FILE_BYTES = 2 * 1024 * 1024;
export const MAX_IMPORT_RECORDS = 5000;
export const MAX_IMPORT_LABEL_LENGTH = 80;
export const MAX_IMPORT_GATEWAY_LENGTH = 64;
export const MAX_IMPORT_GATEWAYS_PER_CONTEXT = 16;
const MAX_IMPORT_JSON_DEPTH = 8;
const ALLOWED_CONTEXT_KINDS: readonly ConnectionContextKind[] = [
  'router',
  'ios-hotspot',
  'android-hotspot',
  'wired-or-usb',
];
const FORBIDDEN_IMPORT_KEYS = new Set(['__proto__', 'prototype', 'constructor']);

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

export function formatComparisonFileStamp(date: Date): string {
  return `${date.getFullYear()}${pad2(date.getMonth() + 1)}${pad2(date.getDate())}-${pad2(date.getHours())}${pad2(
    date.getMinutes(),
  )}${pad2(date.getSeconds())}`;
}

export function comparisonFileToken(value: string): string {
  return (
    value
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'unknown'
  );
}

export function comparisonFilename(
  mode: string,
  selectedWindow: ConnectionComparisonWindow,
  extension: 'json' | 'csv',
  date: Date,
): string {
  return `connection-comparison-${comparisonFileToken(mode)}-${selectedWindow}-${formatComparisonFileStamp(date)}.${extension}`;
}

/** Prefix spreadsheet formula triggers so CSV cells are treated as plain text. */
export function sanitizeCsvFormulaValue(value: string): string {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

/** RFC-4180 field escaping plus spreadsheet formula-injection protection for strings. */
export function csvField(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  const raw = typeof value === 'number' ? String(value) : sanitizeCsvFormulaValue(value);
  return /[",\r\n]/.test(raw) ? `"${raw.replace(/"/g, '""')}"` : raw;
}

export function buildComparisonCsv(
  comparison: ConnectionComparison,
  selectedWindow: ConnectionComparisonWindow,
  generatedAt: Date,
  mode: string,
): string {
  const header = [
    'generated_at',
    'mode',
    'window',
    'connection_kind',
    'connection_label',
    'sample_count',
    'gateway_ips',
    'avg_gateway_ms',
    'avg_internet_ms',
    'avg_jitter_ms',
    'avg_loss_pct',
    'avg_dns_ms',
    'bufferbloat_grade',
    'composite_score',
    'is_best',
  ];
  const lines = [header.map(csvField).join(',')];
  for (const context of comparison.contexts) {
    lines.push(
      [
        generatedAt.toISOString(),
        mode,
        selectedWindow,
        context.kind,
        context.label,
        context.sampleCount,
        context.gatewayIps.join('; '),
        context.avgGatewayMs,
        context.avgInternetMs,
        context.avgJitterMs,
        context.avgLossPct,
        context.avgDnsMs,
        context.bufferbloatGrade,
        context.score,
        context.kind === comparison.bestKind ? 'yes' : 'no',
      ]
        .map(csvField)
        .join(','),
    );
  }
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

/* ------------------------------------------------------------------ */
/* Portable history import validation                                  */
/* ------------------------------------------------------------------ */

export interface ParsedHistoryImport {
  ok: boolean;
  error: string | null;
  records: DiagnosticsHistoryRecord[];
  duplicates: number;
  skipped: number;
}

export function utf8ByteLength(value: string): number {
  return new TextEncoder().encode(value).length;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/** Deep payloads are rejected before validation to avoid recursive stack abuse. */
export function exceedsMaxImportDepth(value: unknown, depth = 0): boolean {
  if (depth > MAX_IMPORT_JSON_DEPTH) return true;
  if (typeof value !== 'object' || value === null) return false;
  if (Array.isArray(value)) return value.some((entry) => exceedsMaxImportDepth(entry, depth + 1));
  for (const key of Object.keys(value)) {
    if (FORBIDDEN_IMPORT_KEYS.has(key)) continue;
    if (exceedsMaxImportDepth((value as Record<string, unknown>)[key], depth + 1)) return true;
  }
  return false;
}

/**
 * Recursively clone parsed JSON while dropping dangerous prototype keys.
 * Output objects are built with defineProperty so `__proto__` can never touch
 * Object.prototype even if a hostile key slips through.
 */
export function stripDangerousImportKeys(value: unknown, depth = 0): unknown {
  if (depth > MAX_IMPORT_JSON_DEPTH) return null;
  if (typeof value !== 'object' || value === null) return value;
  if (Array.isArray(value)) return value.map((entry) => stripDangerousImportKeys(entry, depth + 1));
  const clean: Record<string, unknown> = {};
  for (const key of Object.keys(value)) {
    if (FORBIDDEN_IMPORT_KEYS.has(key)) continue;
    Object.defineProperty(clean, key, {
      value: stripDangerousImportKeys((value as Record<string, unknown>)[key], depth + 1),
      enumerable: true,
      configurable: true,
      writable: true,
    });
  }
  return clean;
}

/** Strip control chars/whitespace and cap string length before storing imported labels. */
export function sanitizeImportedText(value: unknown, maxLength: number): string | null {
  if (typeof value !== 'string') return null;
  const cleaned = value
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length === 0) return null;
  return cleaned.slice(0, Math.max(0, Math.floor(maxLength)));
}

/** Gateways must be sane IP-ish tokens; oversized or malformed values become null. */
export function sanitizeImportedGateway(value: unknown): string | null {
  const text = sanitizeImportedText(value, MAX_IMPORT_GATEWAY_LENGTH);
  if (!text) return null;
  const compact = text.replace(/\s+/g, '');
  return /^[0-9a-zA-Z:.%\[\]_-]{1,64}$/.test(compact) ? compact.slice(0, MAX_IMPORT_GATEWAY_LENGTH) : null;
}

function isAllowedKind(value: unknown): value is ConnectionContextKind {
  return typeof value === 'string' && (ALLOWED_CONTEXT_KINDS as readonly string[]).includes(value);
}

/** Reject NaN/Infinity/negative/oversized numbers; null/undefined stay null. */
export function parseStrictNumber(value: unknown, max: number, min = 0): { ok: boolean; value: number | null } {
  if (value === undefined || value === null) return { ok: true, value: null };
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
    return { ok: false, value: null };
  }
  return { ok: true, value: Math.round(value * 100) / 100 };
}

function isValidTimestamp(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 && value <= 8.64e15;
}

function parseGrade(value: unknown): string | null {
  const cleaned = sanitizeImportedText(value, 4);
  if (!cleaned) return null;
  const upper = cleaned.toUpperCase();
  return /^[A-F][+-]?$/.test(upper) ? upper : null;
}

export function historicalRecordKey(record: DiagnosticsHistoryRecord): string {
  return `${record.ts}|${record.connectionKind ?? ''}|${record.gatewayIp ?? ''}`;
}

/** Strictly validate one imported record before it can reach storage. */
export function sanitizeImportedRecord(value: unknown): DiagnosticsHistoryRecord | null {
  if (!isPlainObject(value)) return null;
  const ts = value.ts;
  if (!isValidTimestamp(ts)) return null;
  const kind = value.connectionKind;
  if (!isAllowedKind(kind)) return null;
  if (value.mode !== undefined && value.mode !== 'live') return null;

  let gatewayIp: string | null = null;
  if (value.gatewayIp !== undefined && value.gatewayIp !== null) {
    if (typeof value.gatewayIp !== 'string') return null;
    gatewayIp = sanitizeImportedGateway(value.gatewayIp);
  }
  const label = value.label === undefined || value.label === null
    ? null
    : sanitizeImportedText(value.label, MAX_IMPORT_LABEL_LENGTH);

  const gatewayMs = parseStrictNumber(value.gatewayMs, 600_000);
  const internetMs = parseStrictNumber(value.internetMs, 600_000);
  const latencyMs = parseStrictNumber(value.latencyMs, 600_000);
  const jitterMs = parseStrictNumber(value.jitterMs, 600_000);
  const lossPct = parseStrictNumber(value.lossPct, 100);
  const dnsMs = parseStrictNumber(value.dnsMs, 600_000);
  const healthScore = parseStrictNumber(value.healthScore, 100);
  const downloadMbps = parseStrictNumber(value.downloadMbps, 100_000);
  const uploadMbps = parseStrictNumber(value.uploadMbps, 100_000);
  if (
    !gatewayMs.ok ||
    !internetMs.ok ||
    !latencyMs.ok ||
    !jitterMs.ok ||
    !lossPct.ok ||
    !dnsMs.ok ||
    !healthScore.ok ||
    !downloadMbps.ok ||
    !uploadMbps.ok
  ) {
    return null;
  }

  const record: DiagnosticsHistoryRecord = {
    ts: Math.round(ts),
    connectionKind: kind,
    label,
    gatewayIp,
    gatewayMs: gatewayMs.value,
    internetMs: internetMs.value,
    jitterMs: jitterMs.value,
    lossPct: lossPct.value,
    dnsMs: dnsMs.value,
    bufferbloatGrade: parseGrade(value.bufferbloatGrade),
    healthScore: healthScore.value,
    mode: 'live',
  };
  if (latencyMs.value !== null) record.latencyMs = latencyMs.value;
  if (downloadMbps.value !== null) record.downloadMbps = downloadMbps.value;
  if (uploadMbps.value !== null) record.uploadMbps = uploadMbps.value;
  return record;
}

/**
 * Backward-compatible restore from summary-only comparison exports: synthesize
 * one live record per context, sanitizing labels/gateways. Exact record backups
 * are preferred when the payload contains a records array.
 */
function parseComparisonReportRecords(payload: Record<string, unknown>): {
  records: DiagnosticsHistoryRecord[];
  skipped: number;
} | null {
  const comparison = payload.comparison;
  if (!isPlainObject(comparison)) return null;
  const contexts = comparison.contexts;
  if (!Array.isArray(contexts)) return null;

  let ts: number | null = null;
  if (isValidTimestamp(comparison.generatedAt)) {
    ts = comparison.generatedAt;
  } else if (typeof payload.generatedAt === 'string') {
    const parsedDate = Date.parse(payload.generatedAt);
    if (isValidTimestamp(parsedDate)) ts = parsedDate;
  }
  if (ts === null) return null;

  const records: DiagnosticsHistoryRecord[] = [];
  let skipped = 0;
  for (const context of contexts.slice(0, MAX_IMPORT_RECORDS)) {
    if (!isPlainObject(context)) {
      skipped += 1;
      continue;
    }
    const kind = context.kind;
    if (!isAllowedKind(kind)) {
      skipped += 1;
      continue;
    }
    const label = sanitizeImportedText(context.label, MAX_IMPORT_LABEL_LENGTH);
    let gatewayIp: string | null = null;
    if (Array.isArray(context.gatewayIps)) {
      for (const raw of context.gatewayIps.slice(0, MAX_IMPORT_GATEWAYS_PER_CONTEXT)) {
        const sanitized = sanitizeImportedGateway(raw);
        if (sanitized) {
          gatewayIp = sanitized;
          break;
        }
      }
    } else if (typeof context.gatewayIp === 'string') {
      gatewayIp = sanitizeImportedGateway(context.gatewayIp);
    }

    const gatewayMs = parseStrictNumber(context.avgGatewayMs, 600_000);
    const internetMs = parseStrictNumber(context.avgInternetMs, 600_000);
    const jitterMs = parseStrictNumber(context.avgJitterMs, 600_000);
    const lossPct = parseStrictNumber(context.avgLossPct, 100);
    const dnsMs = parseStrictNumber(context.avgDnsMs, 600_000);
    if (!gatewayMs.ok || !internetMs.ok || !jitterMs.ok || !lossPct.ok || !dnsMs.ok) {
      skipped += 1;
      continue;
    }
    records.push({
      ts: Math.round(ts),
      connectionKind: kind,
      label,
      gatewayIp,
      gatewayMs: gatewayMs.value,
      internetMs: internetMs.value,
      jitterMs: jitterMs.value,
      lossPct: lossPct.value,
      dnsMs: dnsMs.value,
      bufferbloatGrade: parseGrade(context.bufferbloatGrade),
      healthScore: null,
      mode: 'live',
    });
  }
  return { records, skipped };
}

function importError(error: string, skipped = 0): ParsedHistoryImport {
  return { ok: false, error, records: [], duplicates: 0, skipped };
}

/**
 * Strictly validate an imported JSON history backup. Enforces the 2 MiB limit,
 * maximum nesting depth, schemaVersion 1, live-only data, dangerous-key
 * stripping (prototype pollution), strict numeric validation, string length
 * caps, and timestamp/context dedupe.
 */
export function parseImportedHistoryJson(rawText: string): ParsedHistoryImport {
  if (typeof rawText !== 'string' || rawText.trim().length === 0) {
    return importError('Import file is empty.');
  }
  if (utf8ByteLength(rawText) > MAX_IMPORT_FILE_BYTES) {
    return importError('Import file exceeds the 2 MiB limit.');
  }
  let parsedRaw: unknown;
  try {
    parsedRaw = JSON.parse(rawText);
  } catch {
    return importError('Import file is not valid JSON.');
  }
  if (!isPlainObject(parsedRaw)) return importError('Import JSON root must be an object.');
  if (exceedsMaxImportDepth(parsedRaw)) {
    return importError(`Import JSON exceeds maximum nesting depth (${MAX_IMPORT_JSON_DEPTH}).`);
  }
  const parsed = stripDangerousImportKeys(parsedRaw) as Record<string, unknown>;
  if (parsed.schemaVersion !== 1) {
    return importError('Unsupported or missing schemaVersion (expected 1).');
  }
  if (parsed.mode !== undefined && parsed.mode !== 'live') {
    return importError('Only live-mode diagnostics history can be imported.');
  }

  const rawRecords = parsed.records;
  if (rawRecords !== undefined && rawRecords !== null && !Array.isArray(rawRecords)) {
    return importError('Import records must be an array.');
  }

  let candidates: DiagnosticsHistoryRecord[] = [];
  let skipped = 0;
  if (Array.isArray(rawRecords)) {
    if (rawRecords.length > MAX_IMPORT_RECORDS) skipped += rawRecords.length - MAX_IMPORT_RECORDS;
    for (const entry of rawRecords.slice(0, MAX_IMPORT_RECORDS)) {
      const record = sanitizeImportedRecord(entry);
      if (!record) {
        skipped += 1;
        continue;
      }
      candidates.push(record);
    }
  } else {
    const fallback = parseComparisonReportRecords(parsed);
    if (!fallback) {
      return importError('Import JSON must contain a records array or a comparison report with contexts.');
    }
    candidates = fallback.records;
    skipped += fallback.skipped;
  }

  if (candidates.length === 0) {
    return importError('No valid live diagnostics records found in the import file.', skipped);
  }

  const seen = new Set<string>();
  const records: DiagnosticsHistoryRecord[] = [];
  let duplicates = 0;
  for (const record of candidates) {
    const key = historicalRecordKey(record);
    if (seen.has(key)) {
      duplicates += 1;
      continue;
    }
    seen.add(key);
    records.push(record);
  }
  return { ok: true, error: null, records, duplicates, skipped };
}
