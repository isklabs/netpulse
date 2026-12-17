import { describe, expect, it } from 'vitest';
import { auditSecurity } from '../src/lib/security-audit';
import { detectEvilTwin } from '../src/lib/security-analysis';
import { scoreChannel, recommend24, recommend5 } from '../src/lib/channel-scoring';
import {
  dfsFallbackChannels,
  isAllowedFiveGhzChannel,
  isFiveGhzWidthAllowed,
  resolveFiveGhzProfile,
} from '../src/lib/regulatory';
import { analyzeScan, computeHealthScore, interpolateScore } from '../src/lib/optimizer';
import type { AccessPoint, ScanResult } from '../src/lib/types';
import { analyzeTrend } from '../src/lib/trend';

function makeAp(partial: Partial<AccessPoint> & Pick<AccessPoint, 'ssid' | 'bssid' | 'channel' | 'band' | 'rssi' | 'standard' | 'security'>): AccessPoint {
  const primary = partial.band === '2.4' ? 2407 + partial.channel * 5 : partial.band === '5' ? 5000 + partial.channel * 5 : 5950 + partial.channel * 5;
  return {
    frequencyMhz: primary,
    widthMhz: 20,
    widthInferred: false,
    signalPercent: Math.round((partial.rssi + 100) / 2),
    cipher: partial.security === 'Open' ? null : 'CCMP',
    wps: false,
    hidden: false,
    connected: false,
    vendor: null,
    stationCount: null,
    channelUtilization: null,
    isDfs: partial.band === '5' && partial.channel >= 52 && partial.channel <= 144,
    phyRateMbps: null,
    ...partial,
  };
}

describe('channel scoring', () => {
  it('scores an empty channel at 100', () => {
    const candidate = scoreChannel([], { band: '2.4', channel: 6, widthMhz: 20 });
    expect(candidate.score).toBe(100);
    expect(candidate.neighborCount).toBe(0);
    expect(candidate.frequencyMhz).toBe(2437);
    expect(candidate.dfs).toBe(false);
  });

  it('penalises overlapping neighbours and avoids the busy 2.4 GHz channel', () => {
    const aps = [
      makeAp({ ssid: 'Noisy', bssid: 'AA:AA:AA:AA:AA:01', channel: 6, band: '2.4', rssi: -42, standard: '802.11n', security: 'WPA2', widthMhz: 40 }),
      makeAp({ ssid: 'Weak', bssid: 'AA:AA:AA:AA:AA:02', channel: 1, band: '2.4', rssi: -84, standard: '802.11n', security: 'WPA2' }),
    ];
    const ch6 = scoreChannel(aps, { band: '2.4', channel: 6, widthMhz: 20 });
    const ch11 = scoreChannel(aps, { band: '2.4', channel: 11, widthMhz: 20 });
    expect(ch6.score).toBeLessThan(ch11.score);
    expect(ch6.coChannelCount).toBe(1);
    const recommendation = recommend24(aps);
    expect(recommendation.channel).not.toBe(6);
    expect([1, 11]).toContain(recommendation.channel);
    expect(recommendation.widthMhz).toBe(20);
    expect(recommendation.alternatives.length).toBeGreaterThan(0);
  });

  it('applies a 2.4 GHz wide-channel penalty', () => {
    const wide = scoreChannel([], { band: '2.4', channel: 6, widthMhz: 40 });
    expect(wide.score).toBe(90);
  });

  it('flags and penalises DFS channels', () => {
    const nonDfs = scoreChannel([], { band: '5', channel: 36, widthMhz: 80 });
    const dfs = scoreChannel([], { band: '5', channel: 52, widthMhz: 80 });
    expect(dfs.dfs).toBe(true);
    expect(nonDfs.dfs).toBe(false);
    expect(dfs.score).toBe(nonDfs.score - 7);
  });

  it('recommends a clean non-DFS 5 GHz channel at 80 MHz', () => {
    const aps = [
      makeAp({ ssid: 'Busy36', bssid: 'BB:BB:BB:BB:BB:01', channel: 36, band: '5', widthMhz: 80, rssi: -35, standard: '802.11ax', security: 'WPA3' }),
    ];
    const recommendation = recommend5(aps);
    expect(recommendation.widthMhz).toBe(80);
    expect(recommendation.dfs).toBe(false);
    expect(recommendation.channel).not.toBe(36);
    expect(recommendation.score).toBeGreaterThan(70);
  });

  it('honors the Indonesian 5.8 GHz consumer profile and excludes illegal channels', () => {
    const recommendation = recommend5([], [], 'ID_CONSUMER_58');
    expect(recommendation.channel).toBe(149);
    expect(recommendation.widthMhz).toBe(80);
    expect([149, 153, 157, 161, 165]).toContain(recommendation.channel);
    expect(recommendation.alternatives.every((alt) => alt.channel >= 149)).toBe(true);

    expect(isAllowedFiveGhzChannel(36, 'ID_CONSUMER_58')).toBe(false);
    expect(isAllowedFiveGhzChannel(100, 'ID_CONSUMER_58')).toBe(false);
    expect(isAllowedFiveGhzChannel(149, 'ID_CONSUMER_58')).toBe(true);

    expect(isAllowedFiveGhzChannel(36, 'ID_INDOOR')).toBe(true);
    expect(isAllowedFiveGhzChannel(52, 'ID_INDOOR')).toBe(true);
    expect(isAllowedFiveGhzChannel(100, 'ID_INDOOR')).toBe(false);
    expect(isAllowedFiveGhzChannel(100, 'GLOBAL')).toBe(true);
  });

  it('enforces the strict Indonesian profile and never suggests CH 165 or CH 36', () => {
    for (const channel of [149, 153, 157, 161]) {
      expect(isAllowedFiveGhzChannel(channel, 'ID_58_STRICT')).toBe(true);
    }
    expect(isAllowedFiveGhzChannel(165, 'ID_58_STRICT')).toBe(false);
    expect(isAllowedFiveGhzChannel(36, 'ID_58_STRICT')).toBe(false);
    expect(isAllowedFiveGhzChannel(100, 'ID_58_STRICT')).toBe(false);
    expect(isFiveGhzWidthAllowed(149, 80, 'ID_58_STRICT')).toBe(true);
    expect(isFiveGhzWidthAllowed(157, 40, 'ID_58_STRICT')).toBe(true);
    expect(isFiveGhzWidthAllowed(157, 80, 'ID_58_STRICT')).toBe(false);
    expect(isFiveGhzWidthAllowed(165, 20, 'ID_58_STRICT')).toBe(false);

    const recommendation = recommend5([], [], 'ID_58_STRICT');
    expect(recommendation.channel).toBe(149);
    expect(recommendation.widthMhz).toBe(80);

    for (const profile of ['ID_CONSUMER_58', 'ID_58_STRICT'] as const) {
      const channels = dfsFallbackChannels(profile).map((fallback) => fallback.channel);
      expect(channels).not.toContain(36);
      expect(channels).toEqual(expect.arrayContaining([149, 157]));
    }
    expect(dfsFallbackChannels('ID_INDOOR').map((fallback) => fallback.channel)).toContain(36);

    const runtime = resolveFiveGhzProfile('id_58_strict', 'ID_CONSUMER_58');
    expect(runtime).toBe('ID_58_STRICT');
    expect(resolveFiveGhzProfile(undefined, 'ID_INDOOR')).toBe('ID_INDOOR');
    expect(resolveFiveGhzProfile('bogus', 'GLOBAL')).toBe('GLOBAL');
  });

  it('steps 80 MHz down to a clean 40 MHz pair when a strong neighbour occupies the block', () => {
    const aps = [
      makeAp({ ssid: 'Neighbour_149', bssid: 'CC:CC:CC:CC:CC:01', channel: 149, band: '5', rssi: -50, standard: '802.11ax', security: 'WPA3' }),
    ];
    const recommendation = recommend5(aps, [], 'ID_CONSUMER_58');
    expect(recommendation.widthMhz).toBe(40);
    expect(recommendation.channel).toBe(157);
    expect(recommendation.rationale).toContain('40 MHz');
    expect(recommendation.rationale).toContain('strong neighbour');
  });

  it('steps down to the 20 MHz CH 165 extension when 149–161 is fully occupied', () => {
    const aps = [149, 153, 157, 161].map((channel, index) =>
      makeAp({
        ssid: `Crowded_${channel}`,
        bssid: `DD:DD:DD:DD:DD:0${index + 1}`,
        channel,
        band: '5',
        rssi: -45,
        standard: '802.11ax',
        security: 'WPA2',
      }),
    );
    const consumer = recommend5(aps, [], 'ID_CONSUMER_58');
    expect(consumer.widthMhz).toBe(20);
    expect(consumer.channel).toBe(165);
    expect(consumer.rationale).toContain('20 MHz');

    const strict = recommend5(aps, [], 'ID_58_STRICT');
    expect(strict.widthMhz).toBe(20);
    expect(strict.channel).not.toBe(165);
    expect(strict.channel).toBeGreaterThanOrEqual(149);
    expect(strict.channel).toBeLessThanOrEqual(161);
  });

  it('excludes the connected/own BSSID from strong-neighbour width downgrades', () => {
    const own = makeAp({
      ssid: 'Home_5G',
      bssid: 'EE:EE:EE:EE:EE:01',
      channel: 149,
      band: '5',
      widthMhz: 80,
      rssi: -40,
      standard: '802.11ax',
      security: 'WPA3',
      connected: true,
    });
    const ownExcluded = recommend5([own], [own.bssid], 'ID_CONSUMER_58');
    expect(ownExcluded.channel).toBe(149);
    expect(ownExcluded.widthMhz).toBe(80);
    expect(ownExcluded.score).toBe(100);

    const treatedAsNeighbour = recommend5([own], [], 'ID_CONSUMER_58');
    expect(treatedAsNeighbour.widthMhz).toBe(20);
    expect(treatedAsNeighbour.channel).toBe(165);
  });

  it('interpolates health stops monotonically', () => {
    expect(interpolateScore(-90, [[-100, 0], [-40, 100]])).toBeCloseTo(16.67, 1);
    expect(interpolateScore(-40, [[-100, 0], [-40, 100]])).toBe(100);
  });
});
