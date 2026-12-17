import { describe, expect, it } from 'vitest';
import { auditSecurity } from '../src/lib/security-audit';
import { detectEvilTwin } from '../src/lib/security-analysis';
import { analyzeScan, computeHealthScore } from '../src/lib/optimizer';
import type { AccessPoint, ScanResult } from '../src/lib/types';
import { analyzeTrend } from '../src/lib/trend';

function makeAp(
  partial: Partial<AccessPoint> & Pick<AccessPoint, 'ssid' | 'bssid' | 'channel' | 'band' | 'rssi' | 'standard' | 'security'>,
): AccessPoint {
  const primary =
    partial.band === '2.4' ? 2407 + partial.channel * 5 : partial.band === '5' ? 5000 + partial.channel * 5 : 5950 + partial.channel * 5;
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

const connected = makeAp({
  ssid: 'Cafe_Guest',
  bssid: 'AA:BB:CC:DD:EE:01',
  channel: 6,
  band: '2.4',
  rssi: -80,
  standard: '802.11n',
  security: 'Open',
  connected: true,
});
const neighbour = makeAp({
  ssid: 'Neighbour',
  bssid: 'AA:BB:CC:DD:EE:02',
  channel: 6,
  band: '2.4',
  rssi: -45,
  standard: '802.11n',
  security: 'WPA2',
  widthMhz: 40,
});
const fiveGhz = makeAp({
  ssid: 'Cafe_5G',
  bssid: 'AA:BB:CC:DD:EE:03',
  channel: 36,
  band: '5',
  widthMhz: 80,
  rssi: -72,
  standard: '802.11ac',
  security: 'WPA2',
});

const scan: ScanResult = {
  scannedAt: new Date().toISOString(),
  durationMs: 900,
  source: 'live',
  platform: 'win32',
  interface: {
    name: 'Wi-Fi',
    description: 'test adapter',
    mac: null,
    state: 'connected',
    ssid: 'Cafe_Guest',
    bssid: 'AA:BB:CC:DD:EE:01',
    band: '2.4',
    channel: 6,
    widthMhz: null,
    rssi: -80,
    standard: '802.11n',
    security: 'Open',
    cipher: null,
    rxRateMbps: null,
    txRateMbps: 72,
    ipv4: null,
  },
  accessPoints: [connected, neighbour, fiveGhz],
  warnings: [],
};

describe('optimizer analysis', () => {
  it('does not let the connected own 5 GHz BSSID trigger a width downgrade', () => {
    const ownFive = makeAp({
      ssid: 'Home_5G',
      bssid: 'AA:BB:CC:DD:EE:99',
      channel: 149,
      band: '5',
      widthMhz: 80,
      rssi: -40,
      standard: '802.11ax',
      security: 'WPA3',
      connected: true,
    });
    const ownScan: ScanResult = {
      ...scan,
      interface: {
        ...scan.interface!,
        ssid: 'Home_5G',
        bssid: ownFive.bssid,
        band: '5',
        channel: 149,
        widthMhz: 80,
        rssi: -40,
        standard: '802.11ax',
        security: 'WPA3',
      },
      accessPoints: [ownFive],
    };
    const report = analyzeScan(ownScan, { fiveGhzProfile: 'ID_CONSUMER_58' });
    expect(report.best5.channel).toBe(149);
    expect(report.best5.widthMhz).toBe(80);
    expect(report.best5.score).toBe(100);
  });

  it('scores excellent conditions high and terrible conditions low', () => {
    const good = computeHealthScore({
      rssi: -45,
      congestion: 92,
      gatewayMs: 2,
      internetMs: 12,
      jitterMs: 0.8,
      packetLossPct: 0,
      securityScore: 95,
    });
    expect(good.score).toBeGreaterThanOrEqual(90);
    expect(good.label).toBe('Optimal');

    const bad = computeHealthScore({
      rssi: -86,
      congestion: 15,
      gatewayMs: 55,
      internetMs: 320,
      jitterMs: 45,
      packetLossPct: 9,
      securityScore: 40,
    });
    expect(bad.score).toBeLessThan(45);
    expect(bad.label).toBe('Poor');
    expect(bad.factors).toHaveLength(6);
  });

  it('detects weak signal, open networks and slow path metrics', () => {
    const report = analyzeScan(scan, {
      gatewayMs: 25,
      internetMs: 180,
      jitterMs: 20,
      packetLossPct: 4,
      dnsMs: 60,
      bufferbloatGrade: 'F',
    });
    const ids = report.issues.map((issue) => issue.id);
    expect(ids).toContain('weak-signal');
    expect(ids).toContain('slow-gateway');
    expect(ids).toContain('slow-internet');
    expect(ids).toContain('packet-loss');
    expect(ids).toContain('high-jitter');
    expect(ids).toContain('slow-dns');
    expect(ids).toContain('bufferbloat');
    expect(report.healthScore).toBeLessThan(60);
    expect(report.best24.widthMhz).toBe(20);
    expect(report.best24.channel).not.toBe(6);
    expect(report.security.grade).not.toBe('A');
    expect(report.issues[0]?.severity).toBe('critical');
  });

  it('audits weak encryption, WPS and standards', () => {
    const aps = [
      makeAp({ ssid: 'WEP', bssid: '11:11:11:11:11:01', channel: 1, band: '2.4', rssi: -60, standard: '802.11g', security: 'WEP' }),
      makeAp({ ssid: 'WPA1', bssid: '11:11:11:11:11:02', channel: 6, band: '2.4', rssi: -55, standard: '802.11n', security: 'WPA' }),
      makeAp({ ssid: 'WPS', bssid: '11:11:11:11:11:03', channel: 11, band: '2.4', rssi: -50, standard: '802.11n', security: 'WPA2', wps: true }),
      makeAp({ ssid: 'Open', bssid: '11:11:11:11:11:04', channel: 36, band: '5', rssi: -65, standard: '802.11ac', security: 'Open' }),
      makeAp({ ssid: 'Best', bssid: '11:11:11:11:11:05', channel: 149, band: '5', rssi: -48, standard: '802.11ax', security: 'WPA3' }),
    ];
    const audit = auditSecurity(aps);
    const ids = audit.findings.map((finding) => finding.id);
    expect(ids).toContain('wep-detected');
    expect(ids).toContain('wpa1-detected');
    expect(ids).toContain('wps-enabled');
    expect(ids).toContain('open-networks');
    expect(audit.legacyCount).toBe(2);
    expect(audit.openCount).toBe(1);
    expect(audit.wpa3Count).toBe(1);
    expect(audit.grade).not.toBe('A');
    expect(audit.standards.some((entry) => entry.standard === '802.11ax')).toBe(true);
  });

  it('detects evil twins and look-alike open clones', () => {
    const duplicate = [
      makeAp({ ssid: 'Cafe', bssid: '22:22:22:22:22:01', channel: 1, band: '2.4', rssi: -50, standard: '802.11n', security: 'WPA2' }),
      makeAp({ ssid: 'Cafe', bssid: '22:22:22:22:22:02', channel: 6, band: '2.4', rssi: -45, standard: '802.11n', security: 'Open' }),
    ];
    expect(detectEvilTwin(duplicate).risk).toBe('high');

    const lookalike = [
      makeAp({ ssid: 'Cafe_Roastery', bssid: '33:33:33:33:33:01', channel: 1, band: '2.4', rssi: -60, standard: '802.11n', security: 'WPA2' }),
      makeAp({ ssid: 'Cafe_Roastery_Free', bssid: '33:33:33:33:33:02', channel: 6, band: '2.4', rssi: -55, standard: '802.11n', security: 'Open' }),
    ];
    expect(detectEvilTwin(lookalike).risk).toBe('suspicious');
    expect(detectEvilTwin([lookalike[0] as AccessPoint]).risk).toBe('none');
  });

  it('finds peak-hour degradation in 24h trend samples', () => {
    const base = new Date(2026, 0, 15, 0, 0, 0, 0).getTime();
    const samples = Array.from({ length: 24 }, (_, hour) => ({
      ts: base + hour * 3600_000,
      gatewayMs: 2,
      internetMs: hour === 21 ? 55 : 10,
      jitterMs: hour === 21 ? 6 : 0.5,
      lossPct: hour === 21 ? 2 : 0,
      dnsMs: 7,
      healthScore: 90,
    }));
    const analysis = analyzeTrend(samples);
    expect(analysis.peakHourLabel).toBe('21:00–22:00');
    expect(analysis.peakInternetMs).toBe(55);
    expect(analysis.baselineInternetMs).toBe(10);
    expect(analysis.degradationPct).toBe(450);
    expect(analysis.insight).toContain('peak-hour degradation');

    const insufficient = analyzeTrend([]);
    expect(insufficient.peakHourLabel).toBeNull();
    expect(insufficient.insight).toContain('Not enough samples');
  });
});

