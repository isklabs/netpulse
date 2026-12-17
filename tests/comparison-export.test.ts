import { describe, expect, it } from 'vitest';
import {
  MAX_IMPORT_FILE_BYTES,
  MAX_IMPORT_GATEWAY_LENGTH,
  MAX_IMPORT_LABEL_LENGTH,
  buildComparisonCsv,
  comparisonFilename,
  csvField,
  historicalRecordKey,
  parseImportedHistoryJson,
  parseStrictNumber,
  sanitizeCsvFormulaValue,
  sanitizeImportedGateway,
  sanitizeImportedRecord,
  sanitizeImportedText,
} from '../src/lib/comparison-export';
import type { ConnectionComparison } from '../src/lib/types';

describe('connection comparison export safety', () => {
  it('prefixes spreadsheet formula triggers in CSV string fields', () => {
    expect(sanitizeCsvFormulaValue('=1+1')).toBe("'=1+1");
    expect(csvField('=1+1')).toBe("'=1+1");
    expect(csvField('+SUM(A1)')).toBe("'+SUM(A1)");
    expect(csvField('-2+3')).toBe("'-2+3");
    expect(csvField('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(csvField('\t=cmd')).toBe("'\t=cmd");
    expect(csvField('\r=cmd')).toBe("\"'\r=cmd\"");
    expect(csvField('=SUM(A1,A2)')).toBe("\"'=SUM(A1,A2)\"");
    expect(csvField('normal "quoted"')).toBe('"normal ""quoted"""');
    expect(csvField('Home Wi-Fi Router')).toBe('Home Wi-Fi Router');
    expect(csvField(-5)).toBe('-5');
    expect(csvField(null)).toBe('');
  });

  it('sanitizes malicious labels and gateway strings in generated CSV rows', () => {
    const comparison: ConnectionComparison = {
      contexts: [
        {
          kind: 'router',
          label: '=HYPERLINK("http://evil.example","click")',
          sampleCount: 2,
          gatewayIps: ['+1+1', '@SUM(A1)', '-2+3', '192.168.1.1'],
          avgGatewayMs: 2,
          avgInternetMs: 15,
          avgJitterMs: 1.2,
          avgLossPct: 0,
          avgDnsMs: 8,
          bufferbloatGrade: 'A',
          score: 20,
        },
        {
          kind: 'ios-hotspot',
          label: 'iPhone Hotspot',
          sampleCount: 1,
          gatewayIps: ['172.20.10.1'],
          avgGatewayMs: 4,
          avgInternetMs: 32,
          avgJitterMs: 5,
          avgLossPct: 1,
          avgDnsMs: 15,
          bufferbloatGrade: 'B',
          score: 55,
        },
      ],
      bestKind: 'router',
      bestLabel: 'Home Wi-Fi Router',
      insight: 'Home Wi-Fi Router performs best overall.',
      sampleCount: 3,
      mode: 'live',
      window: '24h',
    };
    const csv = buildComparisonCsv(comparison, '24h', new Date('2026-01-02T03:04:05.000Z'), 'live');
    expect(csv.startsWith('\uFEFF')).toBe(true);
    const lines = csv.replace(/^\uFEFF/, '').trimEnd().split('\r\n');
    expect(lines).toHaveLength(3);
    expect(lines[0]).toContain('connection_label');
    expect(csv).toContain("\"'=HYPERLINK(\"\"http://evil.example\"\",\"\"click\"\")\"");
    expect(csv).toContain("'+1+1; @SUM(A1); -2+3; 192.168.1.1");
    expect(csv).toContain(',iPhone Hotspot,');
    expect(lines[1]?.endsWith(',yes')).toBe(true);
    expect(lines[2]?.endsWith(',no')).toBe(true);
  });

  it('prepends a UTF-8 BOM for Excel-compatible CSV exports', () => {
    const csv = buildComparisonCsv(
      {
        contexts: [],
        bestKind: null,
        bestLabel: null,
        insight: '',
        sampleCount: 0,
        mode: 'live',
        window: '24h',
      },
      '24h',
      new Date('2026-01-02T03:04:05.000Z'),
      'live',
    );
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv.slice(1, 15)).toBe('generated_at,m');
  });

  it('builds clean JSON and CSV filenames with mode, window and timestamp', () => {
    const stamp = new Date(2026, 11, 16, 22, 10, 40);
    expect(comparisonFilename('live', '24h', 'json', stamp)).toBe(
      'connection-comparison-live-24h-20261216-221040.json',
    );
    expect(comparisonFilename('demo', '7d', 'csv', stamp)).toBe(
      'connection-comparison-demo-7d-20261216-221040.csv',
    );
  });
});

describe('portable diagnostics history import validation', () => {
  const ts = 1_700_000_000_000;
  const baseRecord = {
    ts,
    connectionKind: 'router',
    gatewayIp: '192.168.1.1',
    gatewayMs: 2,
    internetMs: 15,
    jitterMs: 1.2,
    lossPct: 0,
    dnsMs: 8,
    bufferbloatGrade: 'a+',
    healthScore: 92,
    mode: 'live',
  };

  it('sanitizes labels and gateways and caps oversized strings', () => {
    expect(sanitizeImportedText('  Home\nRouter\u0000  ', MAX_IMPORT_LABEL_LENGTH)).toBe('Home Router');
    expect(sanitizeImportedText('x'.repeat(200), MAX_IMPORT_LABEL_LENGTH)).toHaveLength(MAX_IMPORT_LABEL_LENGTH);
    expect(sanitizeImportedGateway(' 192.168.1.1 ')).toBe('192.168.1.1');
    expect(sanitizeImportedGateway('1'.repeat(200))).toHaveLength(MAX_IMPORT_GATEWAY_LENGTH);
    expect(sanitizeImportedGateway('<script>alert(1)</script>')).toBeNull();
  });

  it('validates schema, sanitizes fields, skips invalid rows and dedupes by timestamp/context', () => {
    const payload = {
      schemaVersion: 1,
      mode: 'live',
      records: [
        { ...baseRecord, label: `  Home\n${'x'.repeat(200)}`, bufferbloatGrade: 'a+' },
        { ...baseRecord, label: 'duplicate should be dropped' },
        { ...baseRecord, ts: ts + 1000, connectionKind: 'ios-hotspot', gatewayIp: '9'.repeat(200) },
        { ...baseRecord, ts: -1 },
        { ...baseRecord, ts: ts + 2000, connectionKind: 'unknown-link' },
        { ...baseRecord, ts: ts + 3000, gatewayMs: 'fast' },
        { ...baseRecord, ts: ts + 4000, mode: 'demo' },
      ],
    };
    const parsed = parseImportedHistoryJson(JSON.stringify(payload));
    expect(parsed.ok).toBe(true);
    expect(parsed.records).toHaveLength(2);
    expect(parsed.duplicates).toBe(1);
    expect(parsed.skipped).toBe(4);
    const first = parsed.records[0];
    expect(first?.connectionKind).toBe('router');
    expect(first?.label).toBe('Home ' + 'x'.repeat(MAX_IMPORT_LABEL_LENGTH - 5));
    expect(first?.bufferbloatGrade).toBe('A+');
    expect(first?.mode).toBe('live');
    const second = parsed.records[1];
    expect(second?.connectionKind).toBe('ios-hotspot');
    expect(second?.gatewayIp).toHaveLength(MAX_IMPORT_GATEWAY_LENGTH);
    expect(historicalRecordKey(first!)).not.toBe(historicalRecordKey(second!));
  });

  it('rejects malformed JSON, wrong schema, demo payloads and oversized files', () => {
    expect(parseImportedHistoryJson('not json').ok).toBe(false);
    expect(parseImportedHistoryJson(JSON.stringify({ schemaVersion: 2, records: [] })).ok).toBe(false);
    expect(parseImportedHistoryJson(JSON.stringify({ schemaVersion: 1, mode: 'demo', records: [baseRecord] })).ok).toBe(
      false,
    );
    const oversized = JSON.stringify({
      schemaVersion: 1,
      mode: 'live',
      records: [baseRecord],
      padding: 'z'.repeat(MAX_IMPORT_FILE_BYTES),
    });
    const parsed = parseImportedHistoryJson(oversized);
    expect(parsed.ok).toBe(false);
    expect(parsed.error).toContain('2 MiB');
  });

  it('strips prototype-pollution keys without mutating Object.prototype', () => {
    const hostileRecord = `{"ts":${ts},"connectionKind":"router","gatewayIp":"192.168.1.1","gatewayMs":2,"internetMs":15,"jitterMs":1,"lossPct":0,"dnsMs":8,"bufferbloatGrade":"A","healthScore":90,"mode":"live","__proto__":{"polluted":true},"constructor":{"prototype":{"bad":true}}}`;
    const raw = `{"schemaVersion":1,"mode":"live","__proto__":{"topLevel":true},"prototype":{"x":1},"records":[${hostileRecord}]}`;
    const parsed = parseImportedHistoryJson(raw);
    expect(parsed.ok).toBe(true);
    expect(parsed.records).toHaveLength(1);
    expect(parsed.records[0]?.ts).toBe(ts);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(({} as Record<string, unknown>).topLevel).toBeUndefined();
    expect(Object.prototype).not.toHaveProperty('bad');
  });

  it('rejects deeply nested payloads', () => {
    let nested: unknown = { value: 1 };
    for (let depth = 0; depth < 40; depth += 1) nested = { nested };
    const raw = JSON.stringify({
      schemaVersion: 1,
      mode: 'live',
      records: [baseRecord],
      extra: nested,
    });
    const parsed = parseImportedHistoryJson(raw);
    expect(parsed.ok).toBe(false);
    expect(parsed.error).toContain('nesting depth');
  });

  it('strictly rejects NaN, Infinity and negative numeric fields', () => {
    expect(parseStrictNumber(Number.NaN, 100).ok).toBe(false);
    expect(parseStrictNumber(Number.POSITIVE_INFINITY, 100).ok).toBe(false);
    expect(parseStrictNumber(-0.1, 100).ok).toBe(false);
    expect(parseStrictNumber('NaN', 100).ok).toBe(false);
    expect(parseStrictNumber(null, 100)).toEqual({ ok: true, value: null });

    const invalidPatches: Array<Record<string, unknown>> = [
      { latencyMs: -1 },
      { latencyMs: 'NaN' },
      { downloadMbps: -0.5 },
      { downloadMbps: 'Infinity' },
      { uploadMbps: -3 },
      { uploadMbps: 'NaN' },
      { jitterMs: -0.2 },
      { healthScore: 101 },
      { ts: -1000 },
      { ts: 'NaN' },
      { ts: Number.POSITIVE_INFINITY },
    ];
    for (const patch of invalidPatches) {
      expect(sanitizeImportedRecord({ ...baseRecord, ...patch })).toBeNull();
    }

    const valid = sanitizeImportedRecord({
      ...baseRecord,
      latencyMs: 12.345,
      downloadMbps: 95.5,
      uploadMbps: 20,
    });
    expect(valid?.latencyMs).toBe(12.35);
    expect(valid?.downloadMbps).toBe(95.5);
    expect(valid?.uploadMbps).toBe(20);

    const jsonParsed = parseImportedHistoryJson(
      JSON.stringify({
        schemaVersion: 1,
        mode: 'live',
        records: [{ ...baseRecord, latencyMs: 'NaN' }],
      }),
    );
    expect(jsonParsed.ok).toBe(false);
    expect(jsonParsed.skipped).toBe(1);
  });

  it('restores summary-only comparison reports with sanitized labels/gateways and dedupe', () => {
    const report = {
      schemaVersion: 1,
      generatedAt: new Date(ts).toISOString(),
      mode: 'live',
      window: '24h',
      comparison: {
        generatedAt: ts,
        contexts: [
          {
            kind: 'router',
            label: `  Home\n${'y'.repeat(200)}`,
            gatewayIps: ['<img src=x>', '192.168.1.1'],
            avgGatewayMs: 2,
            avgInternetMs: 15,
            avgJitterMs: 1,
            avgLossPct: 0,
            avgDnsMs: 8,
            bufferbloatGrade: 'B',
          },
          {
            kind: 'router',
            label: 'Duplicate context',
            gatewayIps: ['192.168.1.1'],
            avgGatewayMs: 2,
            avgInternetMs: 15,
            avgJitterMs: 1,
            avgLossPct: 0,
            avgDnsMs: 8,
            bufferbloatGrade: 'B',
          },
          {
            kind: 'ios-hotspot',
            label: 'iPhone Hotspot',
            gatewayIps: ['172.20.10.1'],
            avgGatewayMs: 4,
            avgInternetMs: 30,
            avgJitterMs: 3,
            avgLossPct: 0,
            avgDnsMs: 12,
            bufferbloatGrade: 'A',
          },
        ],
      },
    };
    const parsed = parseImportedHistoryJson(JSON.stringify(report));
    expect(parsed.ok).toBe(true);
    expect(parsed.records).toHaveLength(2);
    expect(parsed.duplicates).toBe(1);
    const first = parsed.records[0];
    expect(first?.ts).toBe(ts);
    expect(first?.gatewayIp).toBe('192.168.1.1');
    expect(first?.label).toBe('Home ' + 'y'.repeat(MAX_IMPORT_LABEL_LENGTH - 5));
    expect(first?.mode).toBe('live');
  });
});
