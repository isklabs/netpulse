import { describe, expect, it } from 'vitest';
import {
  classifyConnectionContext,
  connectionKindLabel,
  inferInterfaceType,
  isAppleOui,
  isDisconnectedConnectionContext,
  isIosHotspotGateway,
  isPrivate172Gateway,
  routerAutomationGuard,
} from '../src/lib/connection-context';
import { demoDiagnostics } from '../src/lib/demo';
import { diagnosticsHistoryRecord } from '../src/lib/diagnostics-store';
import { compareTrendConnections, generateDemoTrendSamples } from '../src/lib/trend';
import type { DiagnosticsHistoryRecord, TrendSample } from '../src/lib/types';

const base = {
  gatewayIp: '192.168.18.1',
  bssid: '98:F0:83:22:6B:D8',
  interfaceType: 'wifi' as const,
  wifiScanAvailable: true,
};

describe('connection context classifier', () => {
  it('classifies iOS Personal Hotspot by 172.20.10.0/24 or Apple BSSID', () => {
    const byGateway = classifyConnectionContext({ ...base, gatewayIp: '172.20.10.1', bssid: null });
    expect(byGateway.kind).toBe('ios-hotspot');
    expect(byGateway.mobileHotspot).toBe(true);
    expect(byGateway.routerAutomationAllowed).toBe(false);
    expect(byGateway.advancedOverrideRequired).toBe(true);
    expect(byGateway.channelRecommendationNotice).toContain('managed automatically by iOS/Android');
    expect(isIosHotspotGateway('172.20.10.1')).toBe(true);
    expect(isIosHotspotGateway('172.20.11.1')).toBe(false);

    const byAppleOui = classifyConnectionContext({
      ...base,
      gatewayIp: '192.168.1.1',
      bssid: 'F0:18:98:12:34:56',
    });
    expect(byAppleOui.kind).toBe('ios-hotspot');
    expect(isAppleOui('F0:18:98:12:34:56')).toBe(true);
    expect(isAppleOui('AA:BB:CC:DD:EE:FF')).toBe(false);
  });

  it('classifies Android and Windows mobile hotspot gateways', () => {
    for (const gatewayIp of ['192.168.43.1', '192.168.137.1']) {
      const context = classifyConnectionContext({ ...base, gatewayIp, bssid: null });
      expect(context.kind).toBe('android-hotspot');
      expect(context.mobileHotspot).toBe(true);
      expect(context.routerAutomationAllowed).toBe(false);
    }
  });

  it('classifies standard routers, including 192.168.18.1', () => {
    const context = classifyConnectionContext(base);
    expect(context.kind).toBe('router');
    expect(context.mobileHotspot).toBe(false);
    expect(context.routerAutomationAllowed).toBe(true);
    expect(context.channelRecommendationNotice).toBeNull();

    const tenNetwork = classifyConnectionContext({ ...base, gatewayIp: '10.0.0.1', bssid: null });
    expect(tenNetwork.kind).toBe('router');
  });

  it('classifies wired/USB tethering when no Wi-Fi scan interface is available', () => {
    const context = classifyConnectionContext({
      gatewayIp: '192.168.1.1',
      bssid: null,
      interfaceType: 'usb',
      wifiScanAvailable: false,
    });
    expect(context.kind).toBe('wired-or-usb');
    expect(context.mobileHotspot).toBe(false);
    expect(context.routerAutomationAllowed).toBe(true);
    expect(context.channelRecommendationNotice).toContain('Wi-Fi scans are unavailable');

    const wired = classifyConnectionContext({
      gatewayIp: '192.168.1.1',
      bssid: null,
      interfaceType: 'wired',
      wifiScanAvailable: false,
    });
    expect(wired.kind).toBe('wired-or-usb');
  });

  it('infers interface types from OS interface names', () => {
    expect(inferInterfaceType({ interfaceName: 'Wi-Fi', wifiConnected: true, wifiInterfacePresent: true })).toBe('wifi');
    expect(
      inferInterfaceType({ interfaceName: 'Apple Mobile Device Ethernet', wifiConnected: false, wifiInterfacePresent: false }),
    ).toBe('usb');
    expect(
      inferInterfaceType({ interfaceName: 'Ethernet 2', wifiConnected: false, wifiInterfacePresent: false }),
    ).toBe('wired');
    expect(inferInterfaceType({ interfaceName: null, wifiConnected: false, wifiInterfacePresent: false })).toBe('unknown');
  });

  it('keeps 172.20.x.x gateways outside 172.20.10.0/24 as router or wired-or-usb', () => {
    expect(isIosHotspotGateway('172.20.10.0')).toBe(true);
    expect(isIosHotspotGateway('172.20.10.255')).toBe(true);
    expect(isIosHotspotGateway('172.20.10.256')).toBe(false);
    expect(isIosHotspotGateway('172.20.1.1')).toBe(false);
    expect(isIosHotspotGateway('172.20.11.1')).toBe(false);

    expect(isPrivate172Gateway('172.16.0.1')).toBe(true);
    expect(isPrivate172Gateway('172.20.1.1')).toBe(true);
    expect(isPrivate172Gateway('172.31.255.254')).toBe(true);
    expect(isPrivate172Gateway('172.15.0.1')).toBe(false);
    expect(isPrivate172Gateway('172.32.0.1')).toBe(false);
    expect(isPrivate172Gateway('192.168.1.1')).toBe(false);

    const router172 = classifyConnectionContext({ ...base, gatewayIp: '172.20.1.1', bssid: null });
    expect(router172.kind).toBe('router');
    expect(router172.mobileHotspot).toBe(false);
    expect(router172.routerAutomationAllowed).toBe(true);
    expect(router172.detail).toContain('outside the iOS 172.20.10.0/24 hotspot subnet');

    const router17216 = classifyConnectionContext({ ...base, gatewayIp: '172.16.0.1', bssid: null });
    expect(router17216.kind).toBe('router');

    const disconnected = classifyConnectionContext({
      gatewayIp: null,
      bssid: null,
      interfaceType: 'unknown',
      wifiScanAvailable: false,
    });
    expect(isDisconnectedConnectionContext(disconnected)).toBe(true);
    expect(isDisconnectedConnectionContext(router172)).toBe(false);

    const wired172 = classifyConnectionContext({
      gatewayIp: '172.20.1.1',
      bssid: null,
      interfaceType: 'wired',
      wifiScanAvailable: false,
    });
    expect(wired172.kind).toBe('wired-or-usb');
    expect(wired172.detail).toContain('outside the iOS 172.20.10.0/24 hotspot subnet');

    const wired172NoScan = classifyConnectionContext({
      gatewayIp: '172.20.1.1',
      bssid: null,
      interfaceType: 'unknown',
      wifiScanAvailable: false,
    });
    expect(wired172NoScan.kind).toBe('wired-or-usb');

    const hotspot = classifyConnectionContext({ ...base, gatewayIp: '172.20.10.1', bssid: null });
    expect(hotspot.kind).toBe('ios-hotspot');
    expect(connectionKindLabel('ios-hotspot')).toBe('iPhone Hotspot');
    expect(connectionKindLabel('android-hotspot')).toBe('Android Hotspot');
    expect(connectionKindLabel('wired-or-usb')).toBe('USB Tethering / Wired');
    expect(connectionKindLabel('router')).toBe('Home Wi-Fi Router');
  });
});

describe('router automation hotspot guard', () => {
  it('rejects preview/apply on 172.20.10.1 unless advanced override is enabled', () => {
    const context = classifyConnectionContext({ ...base, gatewayIp: '172.20.10.1', bssid: null });
    const blocked = routerAutomationGuard(context);
    expect(blocked.allowed).toBe(false);
    expect(blocked.error).toContain('iOS Personal Hotspot');
    expect(blocked.detail).toContain('172.20.10.0/24');

    const overridden = routerAutomationGuard(context, true);
    expect(overridden.allowed).toBe(true);
    expect(overridden.error).toBeNull();
  });

  it('allows router and wired contexts without an override', () => {
    expect(routerAutomationGuard(classifyConnectionContext(base)).allowed).toBe(true);
    expect(
      routerAutomationGuard(
        classifyConnectionContext({
          gatewayIp: '192.168.1.1',
          bssid: null,
          interfaceType: 'wired',
          wifiScanAvailable: false,
        }),
      ).allowed,
    ).toBe(true);
    expect(routerAutomationGuard(null).allowed).toBe(true);
  });
});

describe('connection comparison aggregation', () => {
  const baseTs = 1_700_000_000_000;
  const trendSample = (overrides: Partial<TrendSample> & { ts: number }): TrendSample => ({
    gatewayMs: 2,
    internetMs: 15,
    jitterMs: 1,
    lossPct: 0,
    dnsMs: 8,
    healthScore: 90,
    gatewayIp: '192.168.1.1',
    ...overrides,
  });

  it('aggregates latency, jitter, loss and bufferbloat across multiple connection types', () => {
    const samples: TrendSample[] = [
      {
        ts: baseTs,
        gatewayMs: 2,
        internetMs: 14,
        jitterMs: 1.2,
        lossPct: 0,
        dnsMs: 8,
        healthScore: 90,
        connectionKind: 'router',
        gatewayIp: '192.168.1.1',
        bufferbloatGrade: 'A',
      },
      {
        ts: baseTs + 1000,
        gatewayMs: 2.4,
        internetMs: 16,
        jitterMs: 1.8,
        lossPct: 0.5,
        dnsMs: 10,
        healthScore: 88,
        connectionKind: 'router',
        gatewayIp: '192.168.1.1',
      },
      {
        ts: baseTs + 2000,
        gatewayMs: 5,
        internetMs: 42,
        jitterMs: 6,
        lossPct: 2,
        dnsMs: 20,
        healthScore: 70,
        connectionKind: 'ios-hotspot',
        gatewayIp: '172.20.10.1',
        bufferbloatGrade: 'C',
      },
      {
        ts: baseTs + 3000,
        gatewayMs: 1.1,
        internetMs: 18,
        jitterMs: 0.4,
        lossPct: 0,
        dnsMs: 7,
        healthScore: 92,
        connectionKind: 'wired-or-usb',
        gatewayIp: '192.168.1.1',
      },
    ];
    const diagnosticsRecords: DiagnosticsHistoryRecord[] = [
      {
        ts: baseTs + 4000,
        connectionKind: 'ios-hotspot',
        gatewayIp: '172.20.10.1',
        gatewayMs: 6,
        internetMs: 46,
        jitterMs: 7,
        lossPct: 3,
        dnsMs: 24,
        bufferbloatGrade: 'D',
        healthScore: null,
      },
      {
        ts: baseTs + 5000,
        connectionKind: 'wired-or-usb',
        gatewayIp: '192.168.1.1',
        gatewayMs: 1,
        internetMs: 16,
        jitterMs: 0.4,
        lossPct: 0,
        dnsMs: 6,
        bufferbloatGrade: 'A+',
        healthScore: null,
      },
    ];

    const comparison = compareTrendConnections(samples, diagnosticsRecords);
    expect(comparison).not.toBeNull();
    if (!comparison) return;

    expect(comparison.contexts).toHaveLength(3);
    expect(comparison.sampleCount).toBe(6);
    expect(comparison.bestKind).toBe('wired-or-usb');
    expect(comparison.bestLabel).toBe('USB Tethering / Wired');
    expect(comparison.contexts[0]?.kind).toBe('wired-or-usb');
    expect(comparison.insight).toContain('performs best overall');

    const router = comparison.contexts.find((context) => context.kind === 'router');
    expect(router?.sampleCount).toBe(2);
    expect(router?.avgGatewayMs).toBe(2.2);
    expect(router?.avgInternetMs).toBe(15);
    expect(router?.avgJitterMs).toBe(1.5);
    expect(router?.avgLossPct).toBe(0.3);
    expect(router?.gatewayIps).toEqual(['192.168.1.1']);
    expect(router?.bufferbloatGrade).toBe('A');

    const ios = comparison.contexts.find((context) => context.kind === 'ios-hotspot');
    expect(ios?.sampleCount).toBe(2);
    expect(ios?.avgInternetMs).toBe(44);
    expect(ios?.avgJitterMs).toBe(6.5);
    expect(ios?.avgLossPct).toBe(2.5);
    expect(ios?.bufferbloatGrade).toBe('D');
    expect(ios?.gatewayIps).toEqual(['172.20.10.1']);

    const wired = comparison.contexts.find((context) => context.kind === 'wired-or-usb');
    expect(wired?.sampleCount).toBe(2);
    expect(wired?.avgInternetMs).toBe(17);
    expect(wired?.avgJitterMs).toBe(0.4);
    expect(wired?.avgLossPct).toBe(0);
    expect(wired?.bufferbloatGrade).toBe('A+');
  });

  it('returns null until samples exist from more than one connection type', () => {
    const single: TrendSample = {
      ts: baseTs,
      gatewayMs: 2,
      internetMs: 15,
      jitterMs: 1,
      lossPct: 0,
      dnsMs: 8,
      healthScore: 90,
      connectionKind: 'router',
      gatewayIp: '192.168.1.1',
    };
    expect(compareTrendConnections([single])).toBeNull();
    expect(compareTrendConnections([{ ...single, connectionKind: undefined }])).toBeNull();
    expect(compareTrendConnections([])).toBeNull();
    expect(compareTrendConnections([single, { ...single, connectionKind: 'ios-hotspot' }])).not.toBeNull();
  });

  it('tags generated demo trend samples across multiple connection types', () => {
    const samples = generateDemoTrendSamples(baseTs);
    const kinds = new Set(samples.map((sample) => sample.connectionKind));
    expect(kinds.size).toBeGreaterThan(1);
    expect(samples.every((sample) => typeof sample.gatewayIp === 'string')).toBe(true);
    expect(samples.every((sample) => sample.mode === 'demo')).toBe(true);
    const comparison = compareTrendConnections(samples, [], { mode: 'demo', window: '24h', now: baseTs });
    expect(comparison).not.toBeNull();
    expect(comparison?.contexts.length).toBeGreaterThan(1);
    expect(compareTrendConnections(samples, [], { mode: 'live', window: '24h', now: baseTs })).toBeNull();
  });

  it('tags recorded diagnostics with connectionKind, gatewayIp and bufferbloat grade', () => {
    const diagnostics = demoDiagnostics();
    expect(diagnostics.connectionKind).toBe('router');
    expect(diagnostics.gatewayIp).toBe('192.168.1.1');
    const record = diagnosticsHistoryRecord(diagnostics);
    expect(record.connectionKind).toBe('router');
    expect(record.gatewayIp).toBe('192.168.1.1');
    expect(record.bufferbloatGrade).toBe('A');
    expect(record.internetMs).toBeGreaterThan(0);
    expect(record.mode).toBe('demo');
  });

  it('filters comparison samples by 1h / 24h / 7d time windows', () => {
    const now = baseTs;
    const samples: TrendSample[] = [
      trendSample({ ts: now - 30 * 60_000, internetMs: 10, connectionKind: 'router', mode: 'live' }),
      trendSample({
        ts: now - 20 * 60_000,
        internetMs: 40,
        jitterMs: 4,
        lossPct: 1,
        connectionKind: 'ios-hotspot',
        gatewayIp: '172.20.10.1',
        mode: 'live',
      }),
      trendSample({ ts: now - 3 * 3_600_000, internetMs: 100, connectionKind: 'router', mode: 'live' }),
      trendSample({ ts: now - 3 * 24 * 3_600_000, internetMs: 20, connectionKind: 'wired-or-usb', mode: 'live' }),
    ];

    const lastHour = compareTrendConnections(samples, [], { mode: 'live', window: '1h', now });
    expect(lastHour).not.toBeNull();
    expect(lastHour?.sampleCount).toBe(2);
    expect(lastHour?.contexts.find((context) => context.kind === 'router')?.avgInternetMs).toBe(10);
    expect(lastHour?.contexts.some((context) => context.kind === 'wired-or-usb')).toBe(false);

    const last24h = compareTrendConnections(samples, [], { mode: 'live', window: '24h', now });
    expect(last24h?.sampleCount).toBe(3);
    expect(last24h?.contexts.find((context) => context.kind === 'router')?.avgInternetMs).toBe(55);
    expect(last24h?.contexts.some((context) => context.kind === 'wired-or-usb')).toBe(false);

    const last7d = compareTrendConnections(samples, [], { mode: 'live', window: '7d', now });
    expect(last7d?.sampleCount).toBe(4);
    expect(last7d?.contexts).toHaveLength(3);
    expect(last7d?.contexts.find((context) => context.kind === 'wired-or-usb')?.avgInternetMs).toBe(20);
    expect(last7d?.window).toBe('7d');
    expect(last7d?.mode).toBe('live');
  });

  it('strictly excludes demo samples in live mode and demo records from live comparisons', () => {
    const now = baseTs;
    const samples: TrendSample[] = [
      trendSample({ ts: now - 1000, internetMs: 10, connectionKind: 'router', mode: 'live' }),
      trendSample({ ts: now - 900, internetMs: 20, connectionKind: 'router' }),
      trendSample({
        ts: now - 800,
        internetMs: 30,
        connectionKind: 'ios-hotspot',
        gatewayIp: '172.20.10.1',
        mode: 'live',
      }),
      trendSample({
        ts: now - 700,
        internetMs: 999,
        connectionKind: 'ios-hotspot',
        gatewayIp: '172.20.10.1',
        mode: 'demo',
      }),
      trendSample({ ts: now - 600, internetMs: 1, connectionKind: 'wired-or-usb', mode: 'demo' }),
    ];
    const diagnosticsRecords: DiagnosticsHistoryRecord[] = [
      {
        ts: now - 500,
        connectionKind: 'router',
        gatewayIp: '192.168.1.1',
        gatewayMs: 2,
        internetMs: 14,
        jitterMs: 1,
        lossPct: 0,
        dnsMs: 8,
        bufferbloatGrade: 'A',
        healthScore: null,
        mode: 'live',
      },
      {
        ts: now - 400,
        connectionKind: 'router',
        gatewayIp: '192.168.1.1',
        gatewayMs: 2,
        internetMs: 500,
        jitterMs: 1,
        lossPct: 0,
        dnsMs: 8,
        bufferbloatGrade: 'F',
        healthScore: null,
        mode: 'demo',
      },
    ];

    const live = compareTrendConnections(samples, diagnosticsRecords, { mode: 'live', window: '24h', now });
    expect(live).not.toBeNull();
    expect(live?.sampleCount).toBe(4);
    expect(live?.contexts.some((context) => context.kind === 'wired-or-usb')).toBe(false);
    const liveRouter = live?.contexts.find((context) => context.kind === 'router');
    expect(liveRouter?.sampleCount).toBe(3);
    expect(liveRouter?.avgInternetMs).toBe(14.7);
    expect(liveRouter?.bufferbloatGrade).toBe('A');
    const liveIos = live?.contexts.find((context) => context.kind === 'ios-hotspot');
    expect(liveIos?.sampleCount).toBe(1);
    expect(liveIos?.avgInternetMs).toBe(30);

    const demo = compareTrendConnections(samples, diagnosticsRecords, { mode: 'demo', window: '24h', now });
    expect(demo).not.toBeNull();
    expect(demo?.sampleCount).toBe(3);
    expect(demo?.contexts.map((context) => context.kind).sort()).toEqual(['ios-hotspot', 'router', 'wired-or-usb']);
    expect(demo?.contexts.find((context) => context.kind === 'ios-hotspot')?.avgInternetMs).toBe(999);
    expect(demo?.contexts.find((context) => context.kind === 'router')?.avgInternetMs).toBe(500);

    expect(
      compareTrendConnections(
        samples.filter((sample) => sample.mode === 'demo'),
        [],
        { mode: 'live', window: '24h', now },
      ),
    ).toBeNull();
  });
});
