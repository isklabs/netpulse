import type {
  ConnectionContext,
  ConnectionContextKind,
  ConnectionInterfaceType,
  RouterAutomationGuard,
} from './types';
import { vendorFromMac } from './parsers/arp';
import { normalizeMac } from './wifi-utils';

/**
 * Curated Apple OUI prefixes commonly seen on iPhone/iPad Personal Hotspot
 * BSSIDs. The shared OUI table covers a few more; this set adds consumer
 * iPhone ranges without shipping the full IEEE registry.
 */
const APPLE_OUI_PREFIXES = new Set([
  '00:03:93', '00:0A:27', '00:0A:95', '00:0D:93', '00:11:24', '00:16:CB', '00:17:F2', '00:1B:63',
  '00:1C:B3', '00:1E:C2', '00:1F:F3', '00:21:E9', '00:23:12', '00:23:DF', '00:25:00', '00:25:BC',
  '00:26:08', '00:26:4A', '00:26:B0', '00:26:BB', '00:30:65', '00:50:E4', '00:56:CD', '00:61:71',
  '00:6D:52', '00:88:65', '00:9D:6B', '00:A0:40', '00:C6:10', '00:CD:FE', '00:DB:70', '00:E3:B2',
  '00:F4:B9', '00:F7:6F', '04:0C:CE', '04:15:52', '04:1E:64', '04:26:65', '04:48:9A', '04:52:F3',
  '04:54:53', '04:69:F8', '04:99:BB', '04:B1:67', '04:BC:87', '04:D3:CF', '04:D9:F5', '04:DB:56',
  '04:E5:36', '04:F1:3E', '04:F7:E8', '04:FE:7F', '08:00:07', '08:66:98', '08:6D:41', '08:70:45',
  '08:74:02', '08:89:94', '08:8E:90', '08:96:D0', '0C:30:21', '0C:3E:9F', '0C:4D:E9', '0C:51:01',
  '0C:74:C2', '0C:77:1A', '0C:BC:9F', '0C:D7:46', '10:1C:0C', '10:40:F3', '10:41:7F', '10:93:E9',
  '10:9A:DD', '10:DD:B1', '14:10:9F', '14:20:5E', '14:5A:05', '14:7D:DA', '14:8F:C6', '14:99:E2',
  '18:34:51', '18:65:90', '18:81:0E', '18:AF:61', '18:E7:F4', '1C:1A:C0', '1C:36:BB', '1C:57:DC',
  'F0:18:98', 'F0:24:75', 'F4:0F:24', '74:83:C2', 'A4:83:E7', '48:8F:5A', 'D0:81:7A', 'D0:23:DB',
  'C8:BC:C8', 'F8:FF:C2', 'BC:EC:5D', '9C:FC:01', 'F0:DB:E2', 'F0:D1:A9', 'F0:98:9D', '84:38:35',
  'A8:BB:CF', 'B8:E8:56', '04:F7:E8', '0C:74:C2',
]);

const IOS_HOTSPOT_GATEWAY = /^172\.20\.10\.(?:[0-9]{1,2}|1[0-9]{2}|2[0-4][0-9]|25[0-5])$/;
const PRIVATE_172_GATEWAY = /^172\.(?:1[6-9]|2\d|3[01])\.(\d{1,3})\.(\d{1,3})$/;
const ANDROID_HOTSPOT_GATEWAYS = new Set([
  '192.168.43.1',
  '192.168.137.1',
  '192.168.42.1',
  '192.168.42.129',
  '192.168.44.1',
  '192.168.49.1',
]);

export function isIosHotspotGateway(gatewayIp: string | null | undefined): boolean {
  return typeof gatewayIp === 'string' && IOS_HOTSPOT_GATEWAY.test(gatewayIp.trim());
}

/**
 * Any RFC1918 172.16.0.0–172.31.255.255 gateway. Only 172.20.10.0/24 is the iOS
 * Personal Hotspot subnet; the rest of 172.16/12 (e.g. 172.20.1.1 or
 * 172.16.0.1) is an ordinary private router network.
 */
export function isPrivate172Gateway(gatewayIp: string | null | undefined): boolean {
  if (typeof gatewayIp !== 'string') return false;
  const match = PRIVATE_172_GATEWAY.exec(gatewayIp.trim());
  if (!match) return false;
  return [match[1], match[2]].every((part) => {
    if (part === undefined) return false;
    const octet = Number(part);
    return Number.isInteger(octet) && octet >= 0 && octet <= 255;
  });
}

export function connectionKindLabel(kind: ConnectionContextKind | null | undefined): string {
  switch (kind) {
    case 'ios-hotspot':
      return 'iPhone Hotspot';
    case 'android-hotspot':
      return 'Android Hotspot';
    case 'wired-or-usb':
      return 'USB Tethering / Wired';
    case 'router':
      return 'Home Wi-Fi Router';
    default:
      return 'Unknown network';
  }
}

/** True when the OS currently reports no gateway/BSSID (e.g. during Wi-Fi roaming). */
export function isDisconnectedConnectionContext(context: ConnectionContext | null | undefined): boolean {
  if (!context) return false;
  return context.gatewayIp === null && context.bssid === null;
}

export function isAndroidHotspotGateway(gatewayIp: string | null | undefined): boolean {
  return typeof gatewayIp === 'string' && ANDROID_HOTSPOT_GATEWAYS.has(gatewayIp.trim());
}

export function isAppleOui(bssid: string | null | undefined): boolean {
  if (!bssid) return false;
  const normalized = normalizeMac(bssid);
  return vendorFromMac(normalized) === 'Apple' || APPLE_OUI_PREFIXES.has(normalized.slice(0, 8));
}

export function inferInterfaceType(input: {
  interfaceName: string | null;
  wifiConnected: boolean;
  wifiInterfacePresent: boolean;
}): ConnectionInterfaceType {
  const name = (input.interfaceName ?? '').toLowerCase();
  if (/(usb|rndis|remote ndis|apple mobile|iphone|android|tether|mobile device)/.test(name)) return 'usb';
  if (/(ethernet|local area|wired|^eth\d|^enp\d|^eno\d)/.test(name)) return 'wired';
  if (input.wifiConnected) return 'wifi';
  if (/(wi-?fi|wlan|wireless|airport)/.test(name)) return 'wifi';
  return 'unknown';
}

export interface ClassifyConnectionContextInput {
  gatewayIp: string | null;
  bssid: string | null;
  interfaceType: ConnectionInterfaceType;
  wifiScanAvailable: boolean;
}

/**
 * Pure connection classifier. The iPhone hotspot range takes precedence over
 * the generic private-router classification; Apple BSSIDs are a fallback when
 * the gateway address was rewritten by a USB tethering driver.
 */
export function classifyConnectionContext(input: ClassifyConnectionContextInput): ConnectionContext {
  const gatewayIp = input.gatewayIp?.trim() ?? null;
  const bssid = input.bssid ? normalizeMac(input.bssid) : null;
  const iosGateway = isIosHotspotGateway(gatewayIp);
  const appleBssid = isAppleOui(bssid);
  const androidGateway = isAndroidHotspotGateway(gatewayIp);
  const noWifiScan = !input.wifiScanAvailable;
  const private172NonHotspot = !iosGateway && isPrivate172Gateway(gatewayIp);

  const kind: ConnectionContextKind = iosGateway || appleBssid
    ? 'ios-hotspot'
    : androidGateway
      ? 'android-hotspot'
      : noWifiScan && gatewayIp !== null
        ? 'wired-or-usb'
        : 'router';

  if (kind === 'ios-hotspot') {
    return {
      kind,
      gatewayIp,
      bssid,
      interfaceType: input.interfaceType,
      wifiScanAvailable: input.wifiScanAvailable,
      mobileHotspot: true,
      routerAutomationAllowed: false,
      advancedOverrideRequired: true,
      label: 'iPhone Personal Hotspot',
      detail: `Gateway ${gatewayIp ?? 'unknown'} is in the iOS Personal Hotspot range (172.20.10.0/24)${bssid ? ` or an Apple BSSID (${bssid})` : ''}. iOS manages this hotspot; it has no router admin interface.`,
      channelRecommendationNotice:
        'Channel managed automatically by iOS/Android — router channel recommendations apply only when connected to your home Wi-Fi router.',
    };
  }

  if (kind === 'android-hotspot') {
    return {
      kind,
      gatewayIp,
      bssid,
      interfaceType: input.interfaceType,
      wifiScanAvailable: input.wifiScanAvailable,
      mobileHotspot: true,
      routerAutomationAllowed: false,
      advancedOverrideRequired: true,
      label: 'Mobile / Android Hotspot',
      detail: `Gateway ${gatewayIp ?? 'unknown'} is a common mobile-hotspot range. The phone manages the hotspot and does not expose router admin settings.`,
      channelRecommendationNotice:
        'Channel managed automatically by iOS/Android — router channel recommendations apply only when connected to your home Wi-Fi router.',
    };
  }

  if (kind === 'wired-or-usb') {
    return {
      kind,
      gatewayIp,
      bssid,
      interfaceType: input.interfaceType,
      wifiScanAvailable: input.wifiScanAvailable,
      mobileHotspot: false,
      routerAutomationAllowed: true,
      advancedOverrideRequired: false,
      label: 'USB Tethering / Wired Mode',
      detail: private172NonHotspot
        ? `Gateway ${gatewayIp ?? 'unknown'} is a private 172.16.0.0/12 address outside the iOS 172.20.10.0/24 hotspot subnet, but no active Wi-Fi scan interface is available. Ping, jitter, DNS benchmark, bufferbloat and 24h trend remain available.`
        : 'A default gateway is present, but no active Wi-Fi scan interface is available. Ping, jitter, DNS benchmark, bufferbloat and 24h trend remain available.',
      channelRecommendationNotice:
        'Wi-Fi scans are unavailable in USB tethering/wired mode — channel analysis requires a Wi-Fi adapter.',
    };
  }

  return {
    kind: 'router',
    gatewayIp,
    bssid,
    interfaceType: input.interfaceType,
    wifiScanAvailable: input.wifiScanAvailable,
    mobileHotspot: false,
    routerAutomationAllowed: true,
    advancedOverrideRequired: false,
    label: 'Home / Office Router',
    detail: private172NonHotspot
      ? `Gateway ${gatewayIp ?? 'unknown'} is a private 172.16.0.0/12 address outside the iOS 172.20.10.0/24 hotspot subnet; it looks like a standard router on an active Wi-Fi connection.`
      : `Gateway ${gatewayIp ?? 'unknown'} looks like a standard private router on an active Wi-Fi connection.`,
    channelRecommendationNotice: null,
  };
}

/** Shared backend/frontend guard used before preview/apply. */
export function routerAutomationGuard(
  context: ConnectionContext | null,
  advancedOverride = false,
): RouterAutomationGuard {
  if (!context || advancedOverride || !context.mobileHotspot) {
    return { allowed: true, error: null, detail: null, action: null };
  }
  if (context.kind === 'ios-hotspot') {
    return {
      allowed: false,
      error: 'iOS Personal Hotspot cannot be configured via router admin automation',
      detail:
        'iPhone Personal Hotspot (172.20.10.0/24) is managed entirely by iOS. It has no Huawei/router administration UI, so Preview and Apply are blocked.',
      action:
        'Optimize the hotspot from Settings → Personal Hotspot on the iPhone, or enable Advanced override only if you know the gateway exposes a router admin UI.',
    };
  }
  return {
    allowed: false,
    error: 'Mobile hotspot cannot be configured via router admin automation',
    detail: 'The phone manages this hotspot and does not expose standard router administration settings.',
    action: 'Use the phone hotspot settings or enable the advanced override to attempt access anyway.',
  };
}

