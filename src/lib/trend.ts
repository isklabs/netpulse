import { connectionKindLabel } from './connection-context';
import type {
  ConnectionComparison,
  ConnectionComparisonWindow,
  ConnectionContextKind,
  ConnectionContextSummary,
  DataMode,
  DiagnosticsHistoryRecord,
  TrendAnalysis,
  TrendSample,
} from './types';

function mean(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid] ?? null;
  const a = sorted[mid - 1];
  const b = sorted[mid];
  return a === undefined || b === undefined ? null : (a + b) / 2;
}

const CONTEXT_ORDER: ConnectionContextKind[] = ['router', 'ios-hotspot', 'android-hotspot', 'wired-or-usb'];
const GRADE_PENALTY: Record<string, number> = { 'A+': 0, A: 0, B: 10, C: 25, D: 45, F: 70 };

export const CONNECTION_COMPARISON_WINDOWS: ConnectionComparisonWindow[] = ['1h', '24h', '7d'];
export const CONNECTION_COMPARISON_WINDOW_MS: Record<ConnectionComparisonWindow, number> = {
  '1h': 60 * 60 * 1000,
  '24h': 24 * 60 * 60 * 1000,
  '7d': 7 * 24 * 60 * 60 * 1000,
};

export interface CompareTrendConnectionsOptions {
  /** Active data mode. Live mode strictly excludes demo-tagged samples. */
  mode?: DataMode;
  /** Optional rolling time window (1h / 24h / 7d). */
  window?: ConnectionComparisonWindow;
  /** Optional custom rolling window in milliseconds (overrides nothing when `window` is set). */
  windowMs?: number;
  /** Reference clock for window filtering (defaults to Date.now()). */
  now?: number;
}

function matchesComparisonMode(itemMode: DataMode | undefined, activeMode: DataMode): boolean {
  if (activeMode === 'demo') return itemMode === 'demo';
  return itemMode !== 'demo';
}

interface ContextAccumulator {
  kind: ConnectionContextKind;
  sampleCount: number;
  gatewayIps: Set<string>;
  gatewayMs: number[];
  internetMs: number[];
  jitterMs: number[];
  lossPct: number[];
  dnsMs: number[];
  bufferbloatGrade: string | null;
  bufferbloatGradeTs: number;
}

function round1(value: number | null): number | null {
  return value === null ? null : Math.round(value * 10) / 10;
}

function validGrade(grade: string | null | undefined): string | null {
  if (typeof grade !== 'string') return null;
  const trimmed = grade.trim();
  if (trimmed.length === 0 || trimmed === '—' || trimmed === '-') return null;
  return trimmed;
}

function accumulatorFor(
  map: Map<ConnectionContextKind, ContextAccumulator>,
  kind: ConnectionContextKind,
): ContextAccumulator {
  const existing = map.get(kind);
  if (existing) return existing;
  const created: ContextAccumulator = {
    kind,
    sampleCount: 0,
    gatewayIps: new Set<string>(),
    gatewayMs: [],
    internetMs: [],
    jitterMs: [],
    lossPct: [],
    dnsMs: [],
    bufferbloatGrade: null,
    bufferbloatGradeTs: Number.NEGATIVE_INFINITY,
  };
  map.set(kind, created);
  return created;
}

function pushMetric(target: number[], value: number | null | undefined): void {
  if (typeof value === 'number' && Number.isFinite(value)) target.push(value);
}

interface AccumulatedMetrics {
  gatewayMs: number | null;
  internetMs: number | null;
  jitterMs: number | null;
  lossPct: number | null;
  dnsMs: number | null;
  bufferbloatGrade?: string | null;
}

function accumulateSample(
  acc: ContextAccumulator,
  ts: number,
  gatewayIp: string | null | undefined,
  metrics: AccumulatedMetrics,
): void {
  acc.sampleCount += 1;
  if (typeof gatewayIp === 'string' && gatewayIp.trim().length > 0) acc.gatewayIps.add(gatewayIp.trim());
  pushMetric(acc.gatewayMs, metrics.gatewayMs);
  pushMetric(acc.internetMs, metrics.internetMs);
  pushMetric(acc.jitterMs, metrics.jitterMs);
  pushMetric(acc.lossPct, metrics.lossPct);
  pushMetric(acc.dnsMs, metrics.dnsMs);
  const grade = validGrade(metrics.bufferbloatGrade);
  if (grade && Number.isFinite(ts) && ts >= acc.bufferbloatGradeTs) {
    acc.bufferbloatGrade = grade;
    acc.bufferbloatGradeTs = ts;
  }
}

function compositeScore(
  summary: Pick<ConnectionContextSummary, 'avgInternetMs' | 'avgJitterMs' | 'avgLossPct' | 'bufferbloatGrade'>,
): number {
  const latency = summary.avgInternetMs ?? 250;
  const jitter = summary.avgJitterMs ?? 25;
  const loss = summary.avgLossPct ?? 5;
  const gradePenalty = summary.bufferbloatGrade ? (GRADE_PENALTY[summary.bufferbloatGrade] ?? 5) : 0;
  return Math.round((latency + jitter * 2 + loss * 10 + gradePenalty) * 10) / 10;
}

/**
 * Aggregate trend samples and recorded diagnostics by connection context so the
 * dashboard can objectively compare Home Router vs iPhone/Android hotspot vs
 * USB/wired tethering. Live mode strictly excludes demo-tagged rows, and an
 * optional 1h/24h/7d window filters by timestamp. Returns null until at least
 * two link types have data in the selected mode/window.
 */
export function compareTrendConnections(
  samples: TrendSample[],
  diagnosticsRecords: DiagnosticsHistoryRecord[] = [],
  options: CompareTrendConnectionsOptions = {},
): ConnectionComparison | null {
  const activeMode: DataMode = options.mode ?? 'live';
  const now = options.now ?? Date.now();
  const windowMs = options.window
    ? CONNECTION_COMPARISON_WINDOW_MS[options.window]
    : typeof options.windowMs === 'number' && Number.isFinite(options.windowMs) && options.windowMs > 0
      ? options.windowMs
      : null;
  const cutoff = windowMs === null ? null : now - windowMs;
  const inWindow = (ts: number): boolean => Number.isFinite(ts) && (cutoff === null || ts >= cutoff);
  const map = new Map<ConnectionContextKind, ContextAccumulator>();

  for (const sample of samples) {
    if (!matchesComparisonMode(sample.mode, activeMode) || !inWindow(sample.ts)) continue;
    const kind = sample.connectionKind ?? null;
    if (!kind) continue;
    const acc = accumulatorFor(map, kind);
    accumulateSample(acc, sample.ts, sample.gatewayIp, {
      gatewayMs: sample.gatewayMs,
      internetMs: sample.internetMs,
      jitterMs: sample.jitterMs,
      lossPct: sample.lossPct,
      dnsMs: sample.dnsMs,
      bufferbloatGrade: sample.bufferbloatGrade,
    });
  }

  for (const record of diagnosticsRecords) {
    if (!matchesComparisonMode(record.mode, activeMode) || !inWindow(record.ts)) continue;
    const kind = record.connectionKind;
    if (!kind) continue;
    const acc = accumulatorFor(map, kind);
    accumulateSample(acc, record.ts, record.gatewayIp, {
      gatewayMs: record.gatewayMs,
      internetMs: record.internetMs,
      jitterMs: record.jitterMs,
      lossPct: record.lossPct,
      dnsMs: record.dnsMs,
      bufferbloatGrade: record.bufferbloatGrade,
    });
  }

  const contexts: ConnectionContextSummary[] = [...map.values()]
    .filter((acc) => acc.sampleCount > 0)
    .map((acc) => {
      const summary: ConnectionContextSummary = {
        kind: acc.kind,
        label: connectionKindLabel(acc.kind),
        sampleCount: acc.sampleCount,
        gatewayIps: [...acc.gatewayIps].sort(),
        avgGatewayMs: round1(mean(acc.gatewayMs)),
        avgInternetMs: round1(mean(acc.internetMs)),
        avgJitterMs: round1(mean(acc.jitterMs)),
        avgLossPct: round1(mean(acc.lossPct)),
        avgDnsMs: round1(mean(acc.dnsMs)),
        bufferbloatGrade: acc.bufferbloatGrade,
        score: 0,
      };
      summary.score = compositeScore(summary);
      return summary;
    });

  if (contexts.length < 2) return null;

  contexts.sort((a, b) => {
    if (a.score !== b.score) return a.score - b.score;
    return CONTEXT_ORDER.indexOf(a.kind) - CONTEXT_ORDER.indexOf(b.kind);
  });

  const best = contexts[0];
  if (!best) return null;
  const sampleCount = contexts.reduce((sum, context) => sum + context.sampleCount, 0);
  const lossText = best.avgLossPct === null ? '—' : `${best.avgLossPct}%`;
  const insight = `${best.label} performs best overall (${round1(best.avgInternetMs) ?? '—'} ms avg RTT, ${
    round1(best.avgJitterMs) ?? '—'
  } ms jitter, ${lossText} loss${best.bufferbloatGrade ? `, bufferbloat ${best.bufferbloatGrade}` : ''}).`;

  return {
    contexts,
    bestKind: best.kind,
    bestLabel: best.label,
    insight,
    sampleCount,
    mode: activeMode,
    window: options.window,
    generatedAt: now,
  };
}

export function pruneTrendSamples(
  samples: TrendSample[],
  now = Date.now(),
  maxAgeMs = 7 * 24 * 3600 * 1000,
  maxSamples = 2000,
): TrendSample[] {
  return samples
    .filter((sample) => Number.isFinite(sample.ts) && sample.ts >= now - maxAgeMs)
    .sort((a, b) => a.ts - b.ts)
    .slice(-maxSamples);
}

/**
 * Detect the worst hourly latency window and quantify how far it degrades from
 * the 24h median. Used to surface peak-hour ISP congestion / throttling.
 */
export function analyzeTrend(samples: TrendSample[]): TrendAnalysis {
  const valid = samples.filter((sample) => sample.internetMs !== null);
  if (valid.length < 3) {
    return {
      peakHourLabel: null,
      peakInternetMs: null,
      baselineInternetMs: null,
      degradationPct: null,
      insight: 'Not enough samples yet. Keep NetPulse running (or run the check manually) to build a 24-hour baseline.',
    };
  }

  const buckets = new Map<number, number[]>();
  for (const sample of valid) {
    if (sample.internetMs === null) continue;
    const hour = new Date(sample.ts).getHours();
    const bucket = buckets.get(hour) ?? [];
    bucket.push(sample.internetMs);
    buckets.set(hour, bucket);
  }

  let peakHour: number | null = null;
  let peakValue: number | null = null;
  const hourlyAverages: number[] = [];
  for (const [hour, values] of buckets) {
    const avg = mean(values);
    if (avg === null) continue;
    hourlyAverages.push(avg);
    if (peakValue === null || avg > peakValue) {
      peakValue = avg;
      peakHour = hour;
    }
  }

  const baseline = median(hourlyAverages);
  const degradationPct =
    baseline !== null && baseline > 0 && peakValue !== null ? Math.round(((peakValue - baseline) / baseline) * 100) : null;
  const nextHour = peakHour === null ? null : (peakHour + 1) % 24;
  const label =
    peakHour === null || nextHour === null
      ? null
      : `${String(peakHour).padStart(2, '0')}:00–${String(nextHour).padStart(2, '0')}:00`;

  let insight: string;
  if (peakValue !== null && baseline !== null && degradationPct !== null && degradationPct >= 60) {
    insight = `Clear peak-hour degradation: internet RTT climbs ${degradationPct}% above the 24h median around ${label}. This pattern usually points to ISP congestion or oversubscribed backhaul, not WiFi.`;
  } else if (degradationPct !== null && degradationPct >= 25) {
    insight = `Moderate evening congestion (+${degradationPct}% around ${label}). Enable SQM/QoS and retest; if the pattern persists, include this chart in an ISP ticket.`;
  } else {
    insight = `Latency is stable across the last 24 hours${label ? ` (worst window ${label})` : ''}. No evidence of peak-hour throttling.`;
  }

  return {
    peakHourLabel: label,
    peakInternetMs: peakValue === null ? null : Math.round(peakValue * 10) / 10,
    baselineInternetMs: baseline === null ? null : Math.round(baseline * 10) / 10,
    degradationPct,
    insight,
  };
}

/**
 * Generate a realistic 24-hour demo series with an evening peak, jitter and a
 * light sprinkling of loss so every chart has something to render.
 */
export function generateDemoTrendSamples(now = Date.now(), count = 48, intervalMinutes = 30): TrendSample[] {
  const samples: TrendSample[] = [];
  for (let index = count - 1; index >= 0; index -= 1) {
    const ts = now - index * intervalMinutes * 60_000;
    const hour = new Date(ts).getHours();
    const evening = 17 * Math.exp(-Math.pow(hour - 21, 2) / 7);
    const workday = 6 * Math.exp(-Math.pow(hour - 11, 2) / 9);
    const linkKind: ConnectionContextKind =
      hour >= 22 || hour < 6 ? 'wired-or-usb' : hour >= 18 ? 'ios-hotspot' : 'router';
    const gatewayIp = linkKind === 'ios-hotspot' ? '172.20.10.1' : '192.168.1.1';
    const bufferbloatGrade = linkKind === 'wired-or-usb' ? 'A+' : linkKind === 'ios-hotspot' ? 'B' : 'A';
    const internet = 12 + evening + workday + (linkKind === 'ios-hotspot' ? 8 : 0) + (Math.random() - 0.5) * 4;
    const gateway =
      (linkKind === 'wired-or-usb' ? 1.2 : linkKind === 'ios-hotspot' ? 4.5 : 2) + (Math.random() - 0.5) * 1.2;
    const jitterBase = linkKind === 'wired-or-usb' ? 0.35 : linkKind === 'ios-hotspot' ? 2.4 : 0.8;
    const jitter = jitterBase + evening / 12 + Math.random() * 1.4;
    const lossChance = linkKind === 'ios-hotspot' ? 0.09 : 0.04;
    const loss =
      Math.random() < lossChance
        ? Math.round(Math.random() * (linkKind === 'ios-hotspot' ? 30 : 18)) / 10
        : 0;
    const dns = 6 + Math.random() * 5 + evening / 4 + (linkKind === 'ios-hotspot' ? 6 : 0);
    samples.push({
      ts,
      gatewayMs: Math.round(gateway * 10) / 10,
      internetMs: Math.round(internet * 10) / 10,
      jitterMs: Math.round(jitter * 10) / 10,
      lossPct: loss,
      dnsMs: Math.round(dns * 10) / 10,
      healthScore: Math.max(55, Math.min(98, Math.round(97 - internet / 2 - loss * 4))),
      connectionKind: linkKind,
      gatewayIp,
      mode: 'demo',
      bufferbloatGrade,
    });
  }
  return samples;
}
