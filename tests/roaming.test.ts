import { describe, expect, it } from 'vitest';
import { DEMO_ROOMS, makeRoom } from '../src/lib/heatmap';
import { countBssidRoams, summarizeRoaming } from '../src/lib/roaming';
import type { TelemetrySample } from '../src/lib/types';

function sample(index: number, bssid: string, band: '2.4' | '5' | '6', speed: number): TelemetrySample {
  return {
    ts: 1_700_000_000_000 + index * 1000,
    rssi: -50 - index,
    gatewayMs: 2,
    internetMs: 15,
    jitterMs: 1,
    lossPct: 0,
    healthScore: 90,
    mode: 'demo',
    bssid,
    ssid: `SSID-${band}`,
    band,
    linkSpeedMbps: speed,
  };
}

describe('mesh / repeater roaming awareness', () => {
  it('counts BSSID changes and summarizes observed bands', () => {
    const samples = [
      sample(0, 'AA:AA:AA:AA:AA:01', '5', 1201),
      sample(1, 'AA:AA:AA:AA:AA:01', '5', 1043),
      sample(2, 'AA:AA:AA:AA:AA:02', '2.4', 144),
      sample(3, 'AA:AA:AA:AA:AA:02', '2.4', 144),
      sample(4, 'AA:AA:AA:AA:AA:03', '6', 2402),
    ];
    expect(countBssidRoams(samples)).toBe(2);
    const summary = summarizeRoaming(samples);
    expect(summary.roams).toBe(2);
    expect(summary.bands).toEqual(['2.4', '5', '6']);
    expect(summary.latestBssid).toBe('AA:AA:AA:AA:AA:03');
    expect(summary.latestBand).toBe('6');
    expect(summary.latestLinkSpeedMbps).toBe(2402);
  });

  it('captures BSSID, band and link speed into heatmap room samples', () => {
    const room = makeRoom('Patio', 10, 10, 20, 20, {
      rssi: -74,
      gatewayMs: 12,
      jitterMs: 4,
      lossPct: 2,
      bssid: 'AA:AA:AA:AA:AA:02',
      ssid: 'Extender-2.4',
      band: '2.4',
      linkSpeedMbps: 144,
    });
    expect(room.bssid).toBe('AA:AA:AA:AA:AA:02');
    expect(room.band).toBe('2.4');
    expect(room.linkSpeedMbps).toBe(144);
    expect(DEMO_ROOMS.some((zone) => zone.band === '5')).toBe(true);
    expect(DEMO_ROOMS.some((zone) => zone.band === '2.4')).toBe(true);
    expect(DEMO_ROOMS.some((zone) => zone.band === '6')).toBe(true);
  });
});
