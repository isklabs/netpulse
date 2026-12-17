import type { ConnectionComparison, ConnectionContextSummary, DataMode, TrendSample } from './types';

export type StabilityLabel = 'Stable' | 'Variable' | 'Unstable' | 'Unknown';

export interface NetworkHealthSummary {
  sampleCount: number;
  averageLatencyMs: number | null;
  averageJitterMs: number | null;
  /** Population variance across valid internet latency samples (ms²). */
  latencyVarianceMs: number | null;
  /** Population variance across jitter samples (ms²). */
  jitterVarianceMs: number | null;
  stabilityLabel: StabilityLabel;
  latestLatencyMs: number | null;
  baselineLatencyMs: number | null;
  spikeRatio: number | null;
  latencySpike: boolean;
}

function finiteNonNegative(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
}

function round1(value: number | null): number | null {
  return value === null ? null : Math.round(value * 10) / 10;
}

function mean(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function populationVariance(values: number[]): number | null {
  if (values.length < 2) return null;
  const avg = mean(values);
  if (avg === null) return null;
  return values.reduce((sum, value) => sum + (value - avg) ** 2, 0) / values.length;
}

function weightedContextAverage(
  contexts: readonly ConnectionContextSummary[],
  pick: (context: ConnectionContextSummary) => number | null,
): number | null {
  let totalWeight = 0;
  let weightedSum = 0;
  for (const context of contexts) {
    const value = finiteNonNegative(pick(context));
    const weight = finiteNonNegative(context.sampleCount) ?? 0;
    if (value === null || weight <= 0) continue;
    totalWeight += weight;
    weightedSum += value * weight;
  }
  return totalWeight > 0 ? weightedSum / totalWeight : null;
}

function classifyStability(jitterMs: number | null, latencyStdDevMs: number | null): StabilityLabel {
  if (jitterMs === null && latencyStdDevMs === null) return 'Unknown';
  const jitter = jitterMs ?? 0;
  const spread = latencyStdDevMs ?? 0;
  if (jitter <= 5 && spread <= 10) return 'Stable';
  if (jitter <= 15 && spread <= 25) return 'Variable';
  return 'Unstable';
}

export interface SummarizeNetworkHealthInput {
  samples?: readonly TrendSample[] | null;
  contexts?: readonly ConnectionContextSummary[] | null;
  comparison?: ConnectionComparison | null;
  mode?: DataMode;
  /** Multiple above baseline that counts as a spike (default 2 = >2x). */
  spikeThreshold?: number;
}

/**
 * Build a compact health summary from live trend samples, falling back to the
 * comparison context averages when raw samples are unavailable. A spike is
 * flagged only for live-mode data when the latest internet latency is strictly
 * greater than `spikeThreshold` times the historical baseline (all earlier
 * valid samples).
 */
export function summarizeNetworkHealth(input: SummarizeNetworkHealthInput): NetworkHealthSummary {
  const activeMode: DataMode = input.mode ?? input.comparison?.mode ?? 'live';
  const threshold =
    typeof input.spikeThreshold === 'number' && Number.isFinite(input.spikeThreshold) && input.spikeThreshold > 0
      ? input.spikeThreshold
      : 2;
  const rawSamples = input.samples ?? [];
  const matchingSamples = rawSamples
    .filter((sample) => {
      if (typeof sample.ts !== 'number' || !Number.isFinite(sample.ts)) return false;
      const sampleMode: DataMode = sample.mode ?? 'live';
      return activeMode === 'demo' ? sampleMode === 'demo' : sampleMode !== 'demo';
    })
    .slice()
    .sort((a, b) => a.ts - b.ts);

  const latencyPoints = matchingSamples
    .map((sample) => ({ ts: sample.ts, latency: finiteNonNegative(sample.internetMs) }))
    .filter((point): point is { ts: number; latency: number } => point.latency !== null);
  const jitterValues = matchingSamples
    .map((sample) => finiteNonNegative(sample.jitterMs))
    .filter((value): value is number => value !== null);
  const contexts = input.contexts ?? input.comparison?.contexts ?? [];

  if (latencyPoints.length === 0) {
    const fallbackLatency = weightedContextAverage(contexts, (context) => context.avgInternetMs);
    const fallbackJitter = weightedContextAverage(contexts, (context) => context.avgJitterMs);
    return {
      sampleCount: contexts.reduce((sum, context) => sum + Math.max(0, Math.floor(context.sampleCount ?? 0)), 0),
      averageLatencyMs: round1(fallbackLatency),
      averageJitterMs: round1(fallbackJitter),
      latencyVarianceMs: null,
      jitterVarianceMs: null,
      stabilityLabel: classifyStability(fallbackJitter, null),
      latestLatencyMs: null,
      baselineLatencyMs: null,
      spikeRatio: null,
      latencySpike: false,
    };
  }

  const latencies = latencyPoints.map((point) => point.latency);
  const averageLatency = mean(latencies);
  const latencyVariance = populationVariance(latencies);
  const jitterVariance = populationVariance(jitterValues);
  const averageJitter = jitterValues.length > 0 ? mean(jitterValues) : weightedContextAverage(contexts, (context) => context.avgJitterMs);
  const latestLatency = latencies[latencies.length - 1] ?? null;
  const priorLatencies = latencies.slice(0, -1);
  const baselineLatency = mean(priorLatencies);
  const spikeRatio =
    latestLatency !== null && baselineLatency !== null && baselineLatency > 0
      ? latestLatency / baselineLatency
      : null;
  const latencySpike =
    activeMode === 'live' &&
    latestLatency !== null &&
    baselineLatency !== null &&
    baselineLatency > 0 &&
    latestLatency > baselineLatency * threshold;
  const stdDev = latencyVariance === null ? null : Math.sqrt(latencyVariance);

  return {
    sampleCount: latencyPoints.length,
    averageLatencyMs: round1(averageLatency),
    averageJitterMs: round1(averageJitter),
    latencyVarianceMs: round1(latencyVariance),
    jitterVarianceMs: round1(jitterVariance),
    stabilityLabel: classifyStability(averageJitter, stdDev),
    latestLatencyMs: round1(latestLatency),
    baselineLatencyMs: round1(baselineLatency),
    spikeRatio: spikeRatio === null ? null : Math.round(spikeRatio * 100) / 100,
    latencySpike,
  };
}
