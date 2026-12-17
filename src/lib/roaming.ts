import type { TelemetrySample } from './types';

/** Count BSSID transitions in a telemetry window (mesh/repeater roaming). */
export function countBssidRoams(samples: Array<Pick<TelemetrySample, 'bssid'>>): number {
  let changes = 0;
  for (let index = 1; index < samples.length; index += 1) {
    const previous = samples[index - 1];
    const current = samples[index];
    if (previous?.bssid && current?.bssid && previous.bssid !== current.bssid) changes += 1;
  }
  return changes;
}

export interface RoamSummary {
  roams: number;
  bands: Array<'2.4' | '5' | '6'>;
  latestBssid: string | null;
  latestSsid: string | null;
  latestBand: '2.4' | '5' | '6' | null;
  latestLinkSpeedMbps: number | null;
}

export function summarizeRoaming(samples: TelemetrySample[]): RoamSummary {
  const bands = new Set<'2.4' | '5' | '6'>();
  for (const sample of samples) {
    if (sample.band) bands.add(sample.band);
  }
  const latest = samples[samples.length - 1] ?? null;
  return {
    roams: countBssidRoams(samples),
    bands: [...bands].sort(),
    latestBssid: latest?.bssid ?? null,
    latestSsid: latest?.ssid ?? null,
    latestBand: latest?.band ?? null,
    latestLinkSpeedMbps: latest?.linkSpeedMbps ?? null,
  };
}
