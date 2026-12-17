import type {
  AccessPoint,
  GatewayInfo,
  GuideStep,
  OptimizationReport,
  RouterBrand,
  RouterConfigPlan,
  RouterGuide,
  ScanResult,
  SpeedDiagnostics,
  WifiStandard,
} from './types';
import { standardLabel } from './security-audit';

interface BrandProfile {
  defaults: string[];
  menus: string[];
  notes: string[];
}

export const BRAND_PROFILES: Record<RouterBrand, BrandProfile> = {
  ZTE: {
    defaults: ['http://192.168.1.1'],
    menus: ['Network → WLAN → Basic', 'Network → WLAN → 5G WLAN', 'Local Network → DHCP Server'],
    notes: [
      'ZTE ONT/CPE logins are usually printed on the sticker (admin / admin or a device-specific password).',
      'Disable “WLAN Auto-Config” if the ISP pushes channel settings.',
    ],
  },
  Huawei: {
    defaults: ['http://192.168.3.1', 'http://192.168.1.1'],
    menus: ['My Wi-Fi → Wi-Fi Settings', 'My Wi-Fi → Wi-Fi Advanced', 'More Functions → System Settings'],
    notes: [
      'Huawei ONT web UI often hides 2.4/5 split SSIDs under “Advanced Wi-Fi Settings”.',
      'Enable “5G Preferred” band steering only if you keep a single SSID.',
    ],
  },
  FiberHome: {
    defaults: ['http://192.168.1.1'],
    menus: ['Network → WLAN → Basic Settings', 'Network → WLAN → Advanced', 'Network → LAN → DHCP'],
    notes: [
      'FiberHome AN5506 units use admin / admin or the sticker password.',
      'Save + reboot after changing channel width; some builds ignore live changes.',
    ],
  },
  'TP-Link': {
    defaults: ['http://tplinkwifi.net', 'http://192.168.0.1', 'http://192.168.1.1'],
    menus: ['Basic → Wireless → 2.4 GHz / 5 GHz', 'Advanced → Wireless → Wireless Settings', 'Advanced → System → Firmware Update'],
    notes: ['TP-Link Deco uses the app; Archer routers use the web UI with Smart Connect toggled off for split SSIDs.'],
  },
  Netgear: {
    defaults: ['http://routerlogin.net', 'http://192.168.1.1'],
    menus: ['Wireless → Wireless Settings', 'Advanced → Setup → Wireless AP', 'Advanced → Administration → Firmware Update'],
    notes: ['Disable “Smart Connect” before pinning a 5 GHz channel.'],
  },
  ASUS: {
    defaults: ['http://router.asus.com', 'http://192.168.1.1'],
    menus: ['Wireless → General', 'Wireless → Professional', 'Administration → Firmware Upgrade'],
    notes: [
      'ASUS “Smart Connect” hides per-band SSIDs; disable it to split 2.4/5 GHz.',
      'Enable AiProtection and Adaptive QoS under Bandwidth Monitor.',
    ],
  },
  Ubiquiti: {
    defaults: ['https://unifi.ui.com', 'https://192.168.1.1'],
    menus: ['Settings → WiFi', 'Settings → Networks', 'Insights → WiFi'],
    notes: [
      'UniFi uses per-AP channel assignments; disable Auto-Optimize in dense RF before pinning channels.',
      'Prefer 80 MHz on 5 GHz and 20 MHz on 2.4 GHz as global defaults.',
    ],
  },
  MikroTik: {
    defaults: ['http://192.168.88.1', 'http://192.168.1.1'],
    menus: ['Wireless → Security Profiles', 'Wireless → Interfaces', 'IP → DHCP Server'],
    notes: ['RouterOS: set security-profile to wpa3 with wpa2 fallback, and channel-width 20mhz on 2.4 GHz.'],
  },
  'Google Nest': {
    defaults: ['http://192.168.86.1', 'https://home.google.com'],
    menus: ['Google Home app → Wi-Fi → Settings', 'Wi-Fi → Advanced networking'],
    notes: ['Nest WiFi manages channels automatically; recommendations are informational unless per-point diagnostics are available.'],
  },
  Eero: {
    defaults: ['https://eero.com', 'http://192.168.4.1'],
    menus: ['eero app → Settings → Advanced', 'Settings → Network'],
    notes: ['eero does not expose manual channel control; use the recommendations to place nodes and reduce interference.'],
  },
  Generic: {
    defaults: ['http://192.168.1.1', 'http://192.168.0.1'],
    menus: ['Wireless / WLAN settings', 'Advanced → Wireless', 'Network → DHCP / DNS'],
    notes: ['Use the gateway IP printed by NetPulse. Most consumer routers use admin / (sticker password).'],
  },
  Unknown: {
    defaults: [],
    menus: ['Wireless / WLAN settings', 'Network → DNS'],
    notes: ['Could not identify the router vendor. Find the admin URL on the router label.'],
  },
};

function ownAccessPoint(scan: ScanResult): AccessPoint | null {
  return scan.accessPoints.find((ap) => ap.connected) ?? null;
}

function strongestInBand(scan: ScanResult, band: '2.4' | '5'): AccessPoint | null {
  return [...scan.accessPoints].filter((ap) => ap.band === band).sort((a, b) => b.rssi - a.rssi)[0] ?? null;
}

function baseSsid(ssid: string | null): string {
  const fallback = 'HomeNet';
  if (!ssid) return fallback;
  const cleaned = ssid.replace(/[_\-.]?(5g|6e|6g|24g|2\.4g)$/i, '').trim();
  return cleaned.length >= 3 ? cleaned : ssid;
}

export function buildRouterPlan(report: OptimizationReport, gateway: GatewayInfo, scan: ScanResult): RouterConfigPlan {
  const base = baseSsid(scan.interface?.ssid ?? null);
  void gateway;
  return {
    ssid24: `${base}_2.4`,
    ssid5: `${base}_5G`,
    channel24: report.best24.channel,
    width24: 20,
    channel5: report.best5.channel,
    width5: report.best5.widthMhz,
    mode: report.recommendedStandard,
    dnsPrimary: '1.1.1.1',
    dnsSecondary: '1.0.0.1',
    security: 'WPA2/WPA3 (WPA2-AES fallback)',
    disableWps: true,
  };
}

function standardAtLeast(standard: WifiStandard, target: WifiStandard): boolean {
  const rank: Record<WifiStandard, number> = {
    unknown: 0,
    '802.11a': 1,
    '802.11b': 1,
    '802.11g': 2,
    '802.11n': 3,
    '802.11ac': 4,
    '802.11ax': 5,
    '802.11be': 6,
  };
  return rank[standard] >= rank[target];
}

/**
 * Generate a router-brand-aware optimization checklist. `verified` flags are
 * inferred from the scan where possible; the UI lets users confirm the rest.
 */
export function buildRouterGuide(input: {
  gateway: GatewayInfo;
  scan: ScanResult;
  report: OptimizationReport;
  diagnostics?: SpeedDiagnostics | null;
}): RouterGuide {
  const { gateway, scan, report, diagnostics } = input;
  const own = ownAccessPoint(scan);
  const own24 = own?.band === '2.4' ? own : strongestInBand(scan, '2.4');
  const own5 = own?.band === '5' ? own : strongestInBand(scan, '5');
  const brand = gateway.brand;
  const profile = BRAND_PROFILES[brand];
  const adminUrl = gateway.adminUrl ?? profile.defaults[0] ?? null;
  const dnsConfigured = gateway.dnsServers.some((server) =>
    ['1.1.1.1', '1.0.0.1', '8.8.8.8', '8.8.4.4', '9.9.9.9'].includes(server),
  );
  const ssidSplit = /(2\.4|24g|_5g|5g|6e)/i.test(scan.interface?.ssid ?? '');
  const wifi6 = own ? standardAtLeast(own.standard, '802.11ax') : false;
  const securityOk = own
    ? ['WPA2', 'WPA2-Enterprise', 'WPA3', 'WPA3-Enterprise', 'WPA2/WPA3'].includes(own.security)
    : false;
  const wpsOff = own?.wps === false;
  const bufferbloatGood = diagnostics ? ['A+', 'A', 'B'].includes(diagnostics.bufferbloat.grade) : false;
  const menu = (index: number): string | null => profile.menus[index] ?? profile.menus[0] ?? null;
  const base = baseSsid(scan.interface?.ssid ?? null);

  const steps: GuideStep[] = [
    {
      id: 'ssid-split',
      title: 'Split 2.4 GHz and 5 GHz SSIDs',
      detail: `Broadcast “${base}_2.4” and “${base}_5G” separately, then connect this machine to the 5 GHz SSID. Band steering hides which radio you are on and prevents pinning the 5 GHz channel.`,
      brandPath: menu(0),
      priority: 'recommended',
      verified: ssidSplit,
    },
    {
      id: 'channel-24',
      title: `Set 2.4 GHz to CH ${report.best24.channel} at 20 MHz`,
      detail: report.best24.rationale,
      brandPath: menu(0),
      priority: 'critical',
      verified: own24 ? own24.channel === report.best24.channel && own24.widthMhz <= 20 : false,
    },
    {
      id: 'channel-5',
      title: `Set 5 GHz to CH ${report.best5.channel} at ${report.best5.widthMhz} MHz`,
      detail: report.best5.rationale,
      brandPath: menu(1),
      priority: 'critical',
      verified: own5 ? own5.channel === report.best5.channel && own5.widthMhz === report.best5.widthMhz : false,
    },
    {
      id: 'security',
      title: 'Use WPA2-AES or WPA3 (no TKIP)',
      detail: `${own ? `Current link: ${own.security}${own.cipher ? ` (${own.cipher})` : ''}.` : 'No associated AP detected.'} Set WPA2-AES/CCMP at minimum, or WPA2/WPA3 mixed for legacy clients. Never use WEP, TKIP or open mode on a router you own.`,
      brandPath: menu(0),
      priority: 'critical',
      verified: securityOk && own?.cipher?.toUpperCase() !== 'TKIP',
    },
    {
      id: 'wps-off',
      title: 'Disable WPS / QSS',
      detail: 'WPS PINs are only 8 digits and brute-forceable in hours. Turn WPS off entirely; pair IoT devices with the normal passphrase.',
      brandPath: menu(1),
      priority: 'recommended',
      verified: wpsOff,
    },
    {
      id: 'wifi-mode',
      title: `Set radio mode to ${report.recommendedStandard}`,
      detail: `Best standard observed nearby is ${standardLabel(report.recommendedStandard)}. Use it with an 802.11ac fallback. Enable OFDMA/802.11ax only if your important clients support it.`,
      brandPath: menu(1),
      priority: 'recommended',
      verified: wifi6,
    },
    {
      id: 'dns',
      title: 'Use Cloudflare or Google DNS',
      detail: `Recommended: 1.1.1.1 / 1.0.0.1 (Cloudflare) or 8.8.8.8 / 8.8.4.4 (Google). Current gateway DNS: ${gateway.dnsServers.join(', ') || 'unknown'}. Enable DoH if the router supports it.`,
      brandPath: menu(2),
      priority: 'recommended',
      verified: dnsConfigured,
    },
    {
      id: 'sqm',
      title: 'Enable SQM / Adaptive QoS',
      detail: diagnostics
        ? `Bufferbloat grade ${diagnostics.bufferbloat.grade}${diagnostics.bufferbloat.downloadIncreaseMs !== null ? ` (+${diagnostics.bufferbloat.downloadIncreaseMs} ms DL, +${diagnostics.bufferbloat.uploadIncreaseMs ?? 0} ms UL)` : ''}. Enable cake/fq_codel or Adaptive QoS and set WAN bandwidth to ~90% of the plan.`
        : 'Run Full diagnostics to measure bufferbloat. If latency spikes under load, enable SQM / Adaptive QoS and cap WAN bandwidth to ~90% of the plan.',
      brandPath: menu(2),
      priority: 'recommended',
      verified: bufferbloatGood,
    },
    {
      id: 'guest-isolation',
      title: 'Isolate guest / cafe SSID (VLAN + client isolation)',
      detail: 'Put guest devices on a separate SSID with client isolation and no access to the management subnet. This blocks lateral movement between visitors.',
      brandPath: menu(2),
      priority: 'optional',
      verified: false,
    },
    {
      id: 'firmware',
      title: 'Update router firmware',
      detail: 'Firmware updates patch WPS/WPA2 downgrade flaws and improve band-steering logic. Check the brand’s admin page for an update now.',
      brandPath: menu(2),
      priority: 'optional',
      verified: false,
    },
  ];

  const verifiedCount = steps.filter((step) => step.verified).length;
  return {
    brand,
    adminUrl,
    gatewayIp: gateway.ip,
    menuHints: [...profile.menus, ...profile.notes],
    steps,
    summary: `${brand === 'Unknown' ? 'Unidentified router' : `${brand} router`} at ${gateway.ip ?? 'unknown gateway'} — ${verifiedCount}/${steps.length} checks already satisfied.`,
  };
}

const PRIVATE_HOST = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/;

/**
 * Best-effort brand detection from the router's admin page. Runs locally, only
 * against a private gateway IP, with a short timeout.
 */
export async function detectBrandFromAdmin(gatewayIp: string | null): Promise<{ brand: RouterBrand; title: string | null } | null> {
  if (!gatewayIp || !PRIVATE_HOST.test(gatewayIp)) return null;
  try {
    const response = await fetch(`http://${gatewayIp}/`, {
      redirect: 'follow',
      signal: AbortSignal.timeout(1800),
      headers: { accept: 'text/html' },
    });
    const body = (await response.text()).slice(0, 20_000);
    const server = (response.headers.get('server') ?? '').toLowerCase();
    const haystack = `${server} ${body}`.toLowerCase();
    const titleMatch = /<title[^>]*>([^<]{1,120})<\/title>/i.exec(body);
    let brand: RouterBrand = 'Generic';
    if (haystack.includes('zte')) brand = 'ZTE';
    else if (haystack.includes('huawei') || haystack.includes('echolife')) brand = 'Huawei';
    else if (haystack.includes('fiberhome')) brand = 'FiberHome';
    else if (haystack.includes('tp-link') || haystack.includes('tplink')) brand = 'TP-Link';
    else if (haystack.includes('netgear')) brand = 'Netgear';
    else if (haystack.includes('asus')) brand = 'ASUS';
    else if (haystack.includes('ubiquiti') || haystack.includes('unifi')) brand = 'Ubiquiti';
    else if (haystack.includes('mikrotik') || haystack.includes('routeros')) brand = 'MikroTik';
    else if (haystack.includes('google nest') || haystack.includes('google wifi')) brand = 'Google Nest';
    else if (haystack.includes('eero')) brand = 'Eero';
    return { brand, title: titleMatch?.[1]?.trim() ?? null };
  } catch {
    return null;
  }
}



