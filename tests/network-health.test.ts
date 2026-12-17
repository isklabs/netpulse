import { describe, expect, it } from 'vitest';
import { summarizeNetworkHealth } from '../src/lib/network-health';
import type { TrendSample } from '../src/lib/types';

function sample(
  ts: number,
  internetMs: number,
  jitterMs: number,
  mode: 'live' | 'demo' = 'live',
): TrendSample {
  return {
    ts,
    mode,
    gatewayMs: internetMs / 2,
    internetMs,
    jitterMs,
    lossPct: 0,
    dnsMs: 10,
    healthScore: 90,
    bufferbloatGrade: 'A',
    connectionKind: 'router',
    gatewayIp: '192.168.1.1',
  };
}

describe('network health & anomaly summary', () => {
  it('computes average latency, jitter, and stability variance across live samples', () => {
    const summary = summarizeNetworkHealth({
      mode: 'live',
      samples: [sample(1, 40, 2), sample(2, 42, 4), sample(3, 44, 6)],
    });
    expect(summary.sampleCount).toBe(3);
    expect(summary.averageLatencyMs).toBe(42);
    expect(summary.averageJitterMs).toBe(4);
    expect(summary.latencyVarianceMs).toBe(2.7);
    expect(summary.jitterVarianceMs).toBe(2.7);
    expect(summary.latestLatencyMs).toBe(44);
    expect(summary.baselineLatencyMs).toBe(41);
    expect(summary.latencySpike).toBe(false);
    expect(summary.stabilityLabel).toBe('Stable');
  });

  it('flags a subtle latency spike when the latest live probe exceeds 2x baseline', () => {
    const summary = summarizeNetworkHealth({
      mode: 'live',
      samples: [sample(1, 40, 3), sample(2, 50, 3), sample(3, 60, 3), sample(4, 120, 5)],
    });
    expect(summary.baselineLatencyMs).toBe(50);
    expect(summary.latestLatencyMs).toBe(120);
    expect(summary.spikeRatio).toBe(2.4);
    expect(summary.latencySpike).toBe(true);
    expect(summary.stabilityLabel).toBe('Unstable');
  });

  it('does not flag exactly 2x or demo-mode spikes as live anomalies', () => {
    const boundary = summarizeNetworkHealth({
      mode: 'live',
      samples: [sample(1, 30, 2), sample(2, 50, 2), sample(3, 80, 2)],
    });
    expect(boundary.baselineLatencyMs).toBe(40);
    expect(boundary.spikeRatio).toBe(2);
    expect(boundary.latencySpike).toBe(false);

    const demoSpike = summarizeNetworkHealth({
      mode: 'demo',
      samples: [sample(1, 40, 2, 'demo'), sample(2, 200, 2, 'demo')],
    });
    expect(demoSpike.latestLatencyMs).toBe(200);
    expect(demoSpike.latencySpike).toBe(false);
  });

  it('ignores invalid values and mixes live/demo tags correctly', () => {
    const summary = summarizeNetworkHealth({
      mode: 'live',
      samples: [
        sample(1, 30, 1, 'live'),
        sample(2, 200, 1, 'demo'),
        { ...sample(3, 50, 2), internetMs: Number.NaN },
        { ...sample(4, 50, 2), jitterMs: Number.POSITIVE_INFINITY },
        sample(5, 40, 3, 'live'),
      ],
    });
    expect(summary.sampleCount).toBe(3);
    expect(summary.averageLatencyMs).toBe(40);
    expect(summary.averageJitterMs).toBe(2);
    expect(summary.latencySpike).toBe(false);
  });

  it('falls back to weighted comparison context averages when raw samples are missing', () => {
    const summary = summarizeNetworkHealth({
      mode: 'live',
      samples: [],
      contexts: [
        {
          kind: 'router',
          label: 'Home Router',
          sampleCount: 1,
          gatewayIps: ['192.168.1.1'],
          avgGatewayMs: 5,
          avgInternetMs: 20,
          avgJitterMs: 2,
          avgLossPct: 0,
          avgDnsMs: 10,
          bufferbloatGrade: 'A',
          score: 24,
        },
        {
          kind: 'ios-hotspot',
          label: 'Mobile Hotspot',
          sampleCount: 3,
          gatewayIps: ['192.168.43.1'],
          avgGatewayMs: 20,
          avgInternetMs: 40,
          avgJitterMs: 8,
          avgLossPct: 1,
          avgDnsMs: 20,
          bufferbloatGrade: 'C',
          score: 80,
        },
      ],
    });
    expect(summary.sampleCount).toBe(4);
    expect(summary.averageLatencyMs).toBe(35);
    expect(summary.averageJitterMs).toBe(6.5);
    expect(summary.latencyVarianceMs).toBeNull();
    expect(summary.latencySpike).toBe(false);
  });
});
