import type {
  AccessPoint,
  CafeReadinessResult,
  CaptivePortalResult,
  DnsBenchmarkEntry,
  GatewayInfo,
  LanDevice,
  LanScanResult,
  PreflightResult,
  SavedNetworksResult,
  ScanResult,
  SecuritySnapshot,
  SpeedDiagnostics,
  TelemetrySample,
  TrendAnalysis,
  TrendPayload,
  WifiBand,
  WifiStandard,
  SecurityProtocol,
} from './types';

type ApSeed = Pick<AccessPoint, 'ssid' | 'bssid' | 'channel' | 'band' | 'rssi' | 'standard' | 'security'> &
  Partial<AccessPoint>;

function makeAp(seed: ApSeed): AccessPoint {
  const frequencyMhz =
    seed.band === '2.4' ? 2407 + seed.channel * 5 : seed.band === '5' ? 5000 + seed.channel * 5 : 5950 + seed.channel * 5;
  return {
    frequencyMhz,
    widthMhz: 20,
    widthInferred: false,
    signalPercent: Math.max(0, Math.min(100, Math.round((seed.rssi + 100) / 2))),
    cipher: seed.security === 'Open' ? null : 'CCMP',
    wps: false,
    hidden: false,
    connected: false,
    vendor: null,
    stationCount: null,
    channelUtilization: null,
    isDfs: seed.band === '5' && seed.channel >= 52 && seed.channel <= 144,
    phyRateMbps: null,
    ...seed,
  };
}

function jitter(base: number, spread = 1): number {
  return Math.round((base + (Math.random() - 0.5) * spread) * 10) / 10;
}

const DEMO_APS: AccessPoint[] = [
  makeAp({
    ssid: 'Studio_5G_Core',
    bssid: '74:83:C2:9A:14:02',
    channel: 36,
    band: '5',
    widthMhz: 80,
    rssi: -44,
    standard: '802.11ax',
    security: 'WPA3',
    connected: true,
    channelUtilization: 6,
    vendor: 'Apple',
    stationCount: 7,
    phyRateMbps: 1201,
  }),
  makeAp({
    ssid: 'Studio_Guest_5G',
    bssid: '74:83:C2:9A:14:03',
    channel: 149,
    band: '5',
    widthMhz: 80,
    rssi: -51,
    standard: '802.11ax',
    security: 'WPA2',
    channelUtilization: 9,
    vendor: 'Apple',
    stationCount: 3,
  }),
  makeAp({
    ssid: 'Neighbor_Mesh_5G',
    bssid: 'AC:84:C6:41:8E:10',
    channel: 52,
    band: '5',
    widthMhz: 80,
    rssi: -67,
    standard: '802.11ac',
    security: 'WPA2',
    channelUtilization: 32,
    vendor: 'TP-Link',
    stationCount: 5,
  }),
  makeAp({
    ssid: 'Cafe_Roastery_5G',
    bssid: 'D8:07:B6:22:9F:C4',
    channel: 157,
    band: '5',
    widthMhz: 40,
    rssi: -74,
    standard: '802.11ax',
    security: 'WPA2',
    channelUtilization: 44,
    vendor: 'TP-Link',
    stationCount: 12,
  }),
  makeAp({
    ssid: 'Skyline_Office_5G',
    bssid: '18:E8:29:77:02:A1',
    channel: 44,
    band: '5',
    widthMhz: 80,
    rssi: -81,
    standard: '802.11ac',
    security: 'WPA2-Enterprise',
    channelUtilization: 18,
    vendor: 'Ubiquiti',
  }),
  makeAp({
    ssid: 'Hotel_Orbit_5G',
    bssid: '9C:5C:8E:44:71:B0',
    channel: 100,
    band: '5',
    widthMhz: 80,
    rssi: -86,
    standard: '802.11ax',
    security: 'WPA2',
    channelUtilization: 12,
    vendor: 'ASUSTek',
  }),
  makeAp({
    ssid: 'Studio_6E_Mesh',
    bssid: '74:83:C2:9A:14:10',
    channel: 37,
    band: '6',
    widthMhz: 160,
    rssi: -58,
    standard: '802.11be',
    security: 'WPA3',
    channelUtilization: 4,
    vendor: 'Apple',
  }),
  makeAp({
    ssid: 'Studio_IoT_24',
    bssid: '74:83:C2:9A:14:01',
    channel: 11,
    band: '2.4',
    rssi: -48,
    standard: '802.11n',
    security: 'WPA2',
    channelUtilization: 12,
    vendor: 'Apple',
    stationCount: 9,
  }),
  makeAp({
    ssid: 'xfinitywifi',
    bssid: 'E4:5F:01:7B:33:A8',
    channel: 6,
    band: '2.4',
    widthMhz: 40,
    rssi: -62,
    standard: '802.11n',
    security: 'Open',
    channelUtilization: 58,
    vendor: 'Raspberry Pi Foundation',
    stationCount: 14,
  }),
  makeAp({
    ssid: 'HP-Print-LaserJet',
    bssid: '3C:2A:F4:19:08:71',
    channel: 1,
    band: '2.4',
    rssi: -71,
    standard: '802.11n',
    security: 'WPA2',
    wps: true,
    channelUtilization: 8,
    vendor: 'Brother',
  }),
  makeAp({
    ssid: 'CoffeeShop_Guest',
    bssid: '50:C7:BF:0D:42:11',
    channel: 1,
    band: '2.4',
    rssi: -76,
    standard: '802.11n',
    security: 'Open',
    channelUtilization: 22,
    vendor: 'TP-Link',
  }),
  makeAp({
    ssid: 'NETGEAR73',
    bssid: '08:36:C9:73:AA:20',
    channel: 6,
    band: '2.4',
    rssi: -80,
    standard: '802.11n',
    security: 'WPA2',
    channelUtilization: 10,
    vendor: 'NETGEAR',
  }),
  makeAp({
    ssid: 'DIRECT-roku-4A1C',
    bssid: 'C8:3A:35:4A:1C:66',
    channel: 6,
    band: '2.4',
    rssi: -74,
    standard: '802.11n',
    security: 'WPA2',
    channelUtilization: 15,
    vendor: 'Tenda',
  }),
  makeAp({
    ssid: '',
    bssid: 'C4:41:1E:11:9D:03',
    channel: 11,
    band: '2.4',
    rssi: -83,
    standard: '802.11n',
    security: 'WPA2',
    hidden: true,
  }),
  makeAp({
    ssid: 'Airport_Express',
    bssid: '48:8F:5A:2C:71:88',
    channel: 1,
    band: '2.4',
    rssi: -84,
    standard: '802.11n',
    security: 'WPA2',
    channelUtilization: 5,
    vendor: 'Apple',
  }),
];

/** Deterministic-ish demo scan that still moves slightly on every refresh. */
export function demoScan(): ScanResult {
  const accessPoints = DEMO_APS.map((ap) => {
    const drift = jitter(0, 3);
    const rssi = Math.max(-90, Math.min(-38, Math.round(ap.rssi + drift)));
    return {
      ...ap,
      rssi,
      signalPercent: Math.max(0, Math.min(100, Math.round((rssi + 100) / 2))),
      channelUtilization:
        ap.channelUtilization === null ? null : Math.max(1, Math.min(90, Math.round(jitter(ap.channelUtilization, 4)))),
    };
  });
  return {
    scannedAt: new Date().toISOString(),
    durationMs: 900 + Math.round(Math.random() * 400),
    source: 'demo',
    platform: 'demo',
    interface: {
      name: 'wlan0',
      description: 'Simulated Wi-Fi 6E adapter (Demo Mode)',
      mac: 'A4:83:E7:19:4B:C0',
      state: 'connected',
      ssid: 'Studio_5G_Core',
      bssid: '74:83:C2:9A:14:02',
      band: '5',
      channel: 36,
      widthMhz: 80,
      rssi: accessPoints.find((ap) => ap.connected)?.rssi ?? -44,
      standard: '802.11ax',
      security: 'WPA3',
      cipher: 'CCMP',
      rxRateMbps: 1201,
      txRateMbps: 1201,
      ipv4: '192.168.1.42',
    },
    accessPoints,
    warnings: [
      {
        code: 'demo-mode',
        message: 'Demo Mode is active — values are simulated, no radio hardware is being queried.',
        action: 'Toggle Demo Mode off to scan with netsh/nmcli/wdutil.',
      },
    ],
  };
}

export const DEMO_GATEWAY: GatewayInfo = {
  ip: '192.168.1.1',
  mac: '98:F0:83:22:6B:D8',
  vendor: 'ZTE',
  brand: 'ZTE',
  interfaceName: 'wlan0',
  localIp: '192.168.1.42',
  subnet: '192.168.1.0',
  subnetCidr: 24,
  adminUrl: 'http://192.168.1.1',
  ssid: 'Studio_5G_Core',
  dnsServers: ['192.168.1.1', '1.1.1.1'],
  dhcpEnabled: true,
};

export function demoGateway(): GatewayInfo {
  return { ...DEMO_GATEWAY };
}

export function demoPreflight(): PreflightResult {
  return {
    platform: 'demo',
    platformLabel: 'Simulation (no OS calls)',
    isAdmin: null,
    tools: [
      { name: 'netsh', available: true, purpose: 'WiFi scan + saved profile passwords', installHint: 'Built into Windows' },
      { name: 'arp', available: true, purpose: 'LAN neighbour discovery', installHint: 'Built into Windows' },
      { name: 'ping', available: true, purpose: 'Latency / jitter probes', installHint: 'Built into Windows' },
    ],
    checks: [
      { id: 'platform', label: 'OS tooling', status: 'pass', detail: 'Demo simulation active; all probes are synthetic.', action: null },
      { id: 'adapter', label: 'WiFi adapter', status: 'pass', detail: 'Simulated Wi-Fi 6E adapter with location access.', action: null },
      { id: 'permissions', label: 'Location services', status: 'pass', detail: 'BSSID / SSID visible in simulation.', action: null },
    ],
    adapterDetected: true,
    demoRecommended: false,
    timestamp: new Date().toISOString(),
  };
}

function demoSamples(averageMs: number, spread: number, count = 5): number[] {
  return Array.from({ length: count }, () => Math.max(0.3, jitter(averageMs, spread)));
}

function demoPing(target: string, averageMs: number, spread: number): SpeedDiagnostics['gateway'] {
  const samples = demoSamples(averageMs, spread);
  const avg = samples.reduce((sum, value) => sum + value, 0) / samples.length;
  let jitterTotal = 0;
  for (let i = 1; i < samples.length; i += 1) {
    jitterTotal += Math.abs((samples[i] ?? 0) - (samples[i - 1] ?? 0));
  }
  return {
    target,
    sent: samples.length,
    received: samples.length,
    lossPct: 0,
    minMs: Math.min(...samples),
    avgMs: Math.round(avg * 10) / 10,
    maxMs: Math.max(...samples),
    jitterMs: Math.round((jitterTotal / Math.max(1, samples.length - 1)) * 10) / 10,
    samples,
  };
}

const DEMO_DNS: DnsBenchmarkEntry[] = [
  { id: 'system', label: 'System DNS (router)', servers: ['192.168.1.1'], medianMs: 18.4, minMs: 12.1, maxMs: 32.8, successRate: 100, isSystem: true, note: 'Plaintext to the ISP router' },
  { id: 'cloudflare', label: 'Cloudflare', servers: ['1.1.1.1', '1.0.0.1'], medianMs: 6.4, minMs: 4.9, maxMs: 9.2, successRate: 100, isSystem: false, note: 'Fastest — DoH capable' },
  { id: 'google', label: 'Google', servers: ['8.8.8.8', '8.8.4.4'], medianMs: 9.1, minMs: 7.2, maxMs: 14.6, successRate: 100, isSystem: false, note: 'Reliable global anycast' },
  { id: 'quad9', label: 'Quad9', servers: ['9.9.9.9'], medianMs: 12.7, minMs: 10.3, maxMs: 21.5, successRate: 100, isSystem: false, note: 'Malware-blocking resolver' },
];

const DEMO_CAPTIVE: CaptivePortalResult = {
  detected: false,
  status: 'open',
  httpStatus: 204,
  portalUrl: null,
  detail: 'generate_204 returned HTTP 204 — no captive portal is intercepting traffic.',
};

export function demoCafeReadiness(): CafeReadinessResult {
  return {
    verdict: 'ready',
    score: 90,
    stun: {
      id: 'stun',
      label: 'WebRTC STUN (UDP 19302)',
      protocol: 'udp',
      host: 'stun.l.google.com',
      port: 19302,
      status: 'open',
      latencyMs: 24,
      detail: 'Binding response received — Zoom / Google Meet can negotiate media.',
    },
    ports: [
      { id: 'ssh', label: 'SSH', protocol: 'tcp', host: '1.1.1.1', port: 22, status: 'blocked', latencyMs: null, detail: 'Timed out — outbound SSH is filtered by the public firewall.' },
      { id: 'https', label: 'HTTPS', protocol: 'tcp', host: '1.1.1.1', port: 443, status: 'open', latencyMs: 18, detail: 'TLS reachable.' },
      { id: 'openvpn', label: 'OpenVPN', protocol: 'udp', host: 'vpn.example.net', port: 1194, status: 'unknown', latencyMs: null, detail: 'UDP probe is inconclusive; try TCP 443 fallback.' },
      { id: 'pptp', label: 'PPTP', protocol: 'tcp', host: 'vpn.example.net', port: 1723, status: 'blocked', latencyMs: null, detail: 'Legacy VPN port blocked (also insecure — avoid).' },
      { id: 'ike', label: 'IPsec IKE', protocol: 'udp', host: 'vpn.example.net', port: 500, status: 'unknown', latencyMs: null, detail: 'UDP 500 cannot be confirmed from a single probe.' },
      { id: 'wireguard', label: 'WireGuard', protocol: 'udp', host: 'vpn.example.net', port: 51820, status: 'unknown', latencyMs: null, detail: 'UDP is stateless; verify with your VPN client handshake.' },
    ],
    uploadMbps: 210,
    jitterMs: 0.8,
    notes: [
      'WebRTC/STUN is reachable — video calls should establish media without a TURN relay.',
      'SSH and PPTP are blocked. Use WireGuard or OpenVPN over TCP 443 on public WiFi.',
      'Upload 210 Mbps and jitter 0.8 ms are comfortably above 1080p call requirements.',
    ],
  };
}

export function demoDiagnostics(): SpeedDiagnostics {
  const bufferbloat = {
    grade: 'A',
    idleLatencyMs: 14.8,
    downloadLatencyMs: 18.6,
    uploadLatencyMs: 19.2,
    downloadIncreaseMs: 3.8,
    uploadIncreaseMs: 4.4,
    downloadMbps: 912,
    uploadMbps: 208,
    message: 'Latency rises only 4 ms under load — SQM is either active or the link is not saturated. Grade A.',
  };
  return {
    mode: 'demo',
    timestamp: new Date().toISOString(),
    durationMs: 4200,
    gateway: demoPing('192.168.1.1', 2.1, 1.2),
    internet: demoPing('1.1.1.1', 14.8, 3.5),
    dns: DEMO_DNS.map((entry) => ({
      ...entry,
      medianMs: entry.medianMs === null ? null : jitter(entry.medianMs, 1.2),
    })),
    bufferbloat,
    captivePortal: DEMO_CAPTIVE,
    cafeReadiness: demoCafeReadiness(),
    mtu: 1500,
    publicIp: '203.0.113.42',
    connectionKind: 'router',
    gatewayIp: '192.168.1.1',
    warnings: [],
  };
}

interface LanSeed {
  ip: string;
  mac: string;
  vendor: string;
  hostname: string;
  latency: number;
  hint: LanDevice['connectionHint'];
  isNew?: boolean;
}

const LAN_SEEDS: LanSeed[] = [
  { ip: '192.168.1.1', mac: '98:F0:83:22:6B:D8', vendor: 'ZTE', hostname: 'ZTE-ONT-Gateway', latency: 1.4, hint: 'wired' },
  { ip: '192.168.1.42', mac: 'A4:83:E7:19:4B:C0', vendor: 'Apple', hostname: 'MacBook-Pro-M3', latency: 1.9, hint: 'wireless' },
  { ip: '192.168.1.10', mac: '00:11:32:9C:55:1A', vendor: 'Synology', hostname: 'Synology-NAS-01', latency: 0.4, hint: 'wired' },
  { ip: '192.168.1.88', mac: '6E:12:4A:D0:81:99', vendor: 'Apple (private MAC)', hostname: 'iPhone-16-Pro', latency: 3.2, hint: 'wireless' },
  { ip: '192.168.1.114', mac: '5C:AA:FD:31:02:E4', vendor: 'Sonos', hostname: 'Sonos-Patio-Arc', latency: 11.4, hint: 'wireless' },
  { ip: '192.168.1.23', mac: '48:8F:5A:2C:71:88', vendor: 'Apple', hostname: 'Apple-TV-Living', latency: 4.2, hint: 'wireless' },
  { ip: '192.168.1.31', mac: '3C:2A:F4:19:08:71', vendor: 'Brother', hostname: 'HP-LaserJet', latency: 6.1, hint: 'wireless' },
  { ip: '192.168.1.37', mac: '3C:5A:B4:19:22:0D', vendor: 'Google', hostname: 'Nest-Thermostat', latency: 9.8, hint: 'wireless' },
  { ip: '192.168.1.44', mac: '44:65:0D:11:AB:32', vendor: 'Amazon', hostname: 'Ring-Doorbell', latency: 12.3, hint: 'wireless' },
  { ip: '192.168.1.52', mac: '00:22:07:45:1C:AA', vendor: 'FiberHome', hostname: 'Hue-Bridge', latency: 2.2, hint: 'wireless' },
  { ip: '192.168.1.61', mac: '74:83:C2:9A:14:88', vendor: 'Apple', hostname: 'MacBook-Air-Guest', latency: 5.4, hint: 'wireless' },
  { ip: '192.168.1.72', mac: '74:83:C2:9A:14:99', vendor: 'Apple', hostname: 'iPad-Pro', latency: 4.8, hint: 'wireless' },
  { ip: '192.168.1.80', mac: '00:26:5A:8F:22:11', vendor: 'D-Link', hostname: 'PlayStation-5', latency: 0.8, hint: 'wired' },
  { ip: '192.168.1.91', mac: '54:48:E6:73:2A:0F', vendor: 'Beijing Xiaomi', hostname: 'Pixel-9', latency: 7.7, hint: 'wireless' },
  { ip: '192.168.1.104', mac: '00:80:77:3C:44:21', vendor: 'Brother', hostname: 'Printer-Brother', latency: 1.2, hint: 'wired' },
  { ip: '192.168.1.126', mac: 'C8:9F:2C:11:44:AB', vendor: 'Private / randomised', hostname: 'android-9f2c', latency: 18.2, hint: 'wireless', isNew: true },
  { ip: '192.168.1.133', mac: '24:6F:28:4A:1C:02', vendor: 'Espressif', hostname: 'ESP-4A1C', latency: 21.7, hint: 'wireless', isNew: true },
  { ip: '192.168.1.142', mac: 'CC:15:31:C3:49:A7', vendor: 'Intel', hostname: 'Work-Laptop-ThinkPad', latency: 6.6, hint: 'wireless' },
];

export function demoLanScan(): LanScanResult {
  const now = new Date().toISOString();
  const devices: LanDevice[] = LAN_SEEDS.map((seed) => ({
    ip: seed.ip,
    mac: seed.mac,
    vendor: seed.vendor,
    hostname: seed.hostname,
    latencyMs: jitter(seed.latency, 1.4),
    isGateway: seed.ip === '192.168.1.1',
    isSelf: seed.ip === '192.168.1.42',
    isStatic: ['192.168.1.1', '192.168.1.10', '192.168.1.80', '192.168.1.104'].includes(seed.ip),
    isRandomMac: seed.mac.startsWith('6E:') || seed.mac.startsWith('C8:9F:'),
    isNew: seed.isNew === true,
    firstSeen: seed.isNew ? new Date(Date.now() - 90 * 60 * 1000).toISOString() : new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString(),
    lastSeen: now,
    connectionHint: seed.hint,
  }));
  return {
    scannedAt: now,
    durationMs: 6100,
    source: 'demo',
    subnet: '192.168.1.0/24',
    gatewayIp: '192.168.1.1',
    selfIp: '192.168.1.42',
    devices,
    unknownDevices: devices.filter((device) => device.isNew),
    warnings: [],
  };
}



