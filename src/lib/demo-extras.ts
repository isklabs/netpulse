import type { ConnectionComparisonWindow, SavedNetworksResult, SecuritySnapshot, TelemetrySample, TrendPayload } from './types';
import { analyzeTrend, compareTrendConnections, generateDemoTrendSamples } from './trend';

export function demoSecurity(): SecuritySnapshot {
  return {
    openNetwork: false,
    openSsid: null,
    evilTwinRisk: 'suspicious',
    evilTwinDetail:
      'Studio_5G_Core is protected by WPA3, but one open SSID with a similar name (Studio Guest) is broadcasting nearby. Verify the BSSID before joining.',
    gatewayMacChanged: false,
    gatewayMacCurrent: '98:F0:83:22:6B:D8',
    gatewayMacBaseline: '98:F0:83:22:6B:D8',
    networkProfile: {
      profile: 'Public',
      interfaceName: 'wlan0',
      detail: 'OS network profile is set to Public — file sharing and discovery are hidden from other clients.',
      warning: null,
    },
    dnsLeak: {
      status: 'warning',
      vpnDetected: false,
      vpnInterfaces: [],
      encryptedDns: 'unknown',
      dnsServers: ['192.168.1.1', '1.1.1.1'],
      systemDnsPointsToGateway: true,
      detail:
        'No VPN is active. Primary DNS is the local gateway (plaintext), so the ISP can see queries. Once a VPN is connected, re-run this check to confirm DNS does not fall back to the router.',
    },
    vpnDetected: false,
    vpnInterfaces: [],
    encryptedDns: 'unknown',
    findings: [
      {
        id: 'open-neighbours',
        severity: 'warning',
        title: 'Open WiFi networks in range',
        detail: 'Cafe_Roastery_Guest and CoffeeShop_Guest broadcast without encryption. Attackers can clone these SSIDs.',
        recommendation: 'When joining a cafe, verify the exact SSID with staff and prefer an SSID that uses WPA2/WPA3.',
      },
      {
        id: 'doh-off',
        severity: 'info',
        title: 'Encrypted DNS not confirmed',
        detail: 'System DNS points at the local router. On public WiFi, DNS queries can be observed or spoofed.',
        recommendation: 'Enable DoH in the browser/OS or connect a VPN that tunnels DNS before browsing on public WiFi.',
      },
    ],
  };
}

export function demoSavedNetworks(): SavedNetworksResult {
  return {
    supported: true,
    platform: 'demo',
    networks: [
      { name: 'Studio_5G_Core', security: 'WPA3-Personal', password: 'sunrise-maple-94', error: null },
      { name: 'Studio_IoT_24', security: 'WPA2-Personal', password: 'iot-isolate-24', error: null },
      { name: 'Cafe_Roastery_Guest', security: 'Open', password: null, error: 'Open networks have no stored key.' },
      { name: 'Cafe_Roastery_5G', security: 'WPA2-Personal', password: 'oat-latte-2024', error: null },
      { name: '^_^', security: 'WPA2-Personal', password: 'home-lab-2026', error: null },
    ],
    error: null,
  };
}

export function demoTrend(): TrendPayload {
  const now = Date.now();
  const samples = generateDemoTrendSamples(now);
  const compareWindow = (window: ConnectionComparisonWindow) =>
    compareTrendConnections(samples, [], { mode: 'demo', window, now });
  const connectionComparisons = {
    '1h': compareWindow('1h'),
    '24h': compareWindow('24h'),
    '7d': compareWindow('7d'),
  };
  return {
    mode: 'demo',
    intervalMinutes: 30,
    samples,
    analysis: analyzeTrend(samples),
    nextRunAt: new Date(now + 30 * 60_000).toISOString(),
    connectionComparison: connectionComparisons['24h'],
    connectionComparisons,
    storageBackend: 'demo',
    diagnosticsHistoryCount: 0,
  };
}

/** Random-walk telemetry used by the SSE demo stream, including mesh roaming. */
export function demoTelemetrySample(previous: TelemetrySample | null): TelemetrySample {
  const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));
  const nodes = [
    { bssid: '98:F0:83:9A:14:02', ssid: 'Studio_5G_Core', band: '5' as const, speed: 1201 },
    { bssid: '98:F0:83:9A:14:10', ssid: 'Studio_6E_Mesh', band: '6' as const, speed: 2402 },
    { bssid: '98:F0:83:9A:14:01', ssid: 'Studio_IoT_24', band: '2.4' as const, speed: 144 },
  ];
  const fallbackNode = { bssid: '98:F0:83:9A:14:02', ssid: 'Studio_5G_Core', band: '5' as const, speed: 1201 };
  const previousNode = nodes.find((candidate) => candidate.bssid === previous?.bssid) ?? fallbackNode;
  const node = (Math.random() < 0.04 ? nodes[Math.floor(Math.random() * nodes.length)] : undefined) ?? previousNode;
  const nodeOffset = node.band === '2.4' ? -8 : node.band === '6' ? 4 : 0;
  const rssi = previous?.rssi ?? -44;
  const gateway = previous?.gatewayMs ?? 2.1;
  const internet = previous?.internetMs ?? 14.8;
  const next: TelemetrySample = {
    ts: Date.now(),
    rssi: Math.round(clamp(rssi + nodeOffset + (Math.random() - 0.5) * 3, -78, -38)),
    gatewayMs: Math.round(clamp(gateway + (Math.random() - 0.5) * 0.8, 1, 13) * 10) / 10,
    internetMs: Math.round(clamp(internet + (Math.random() - 0.5) * 4, 8, 90) * 10) / 10,
    jitterMs: Math.round(clamp((previous?.jitterMs ?? 0.8) + (Math.random() - 0.5) * 0.9, 0.2, 8) * 10) / 10,
    lossPct: Math.random() < 0.06 ? Math.round(Math.random() * 30) / 10 : 0,
    healthScore: null,
    mode: 'demo',
    bssid: node.bssid,
    ssid: node.ssid,
    band: node.band,
    linkSpeedMbps: Math.round(node.speed * (0.85 + Math.random() * 0.15)),
  };
  const rssiScore = clamp(((next.rssi ?? -60) + 100) / 60, 0, 1) * 100;
  const latencyPenalty = (next.internetMs ?? 20) / 3;
  next.healthScore = Math.round(clamp(72 + rssiScore * 0.2 - latencyPenalty - (next.lossPct ?? 0) * 4, 20, 99));
  return next;
}

