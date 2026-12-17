import { detectEncryptedDns, detectVpn, evaluateDnsLeak, getNetworkProfile } from './network-info';
import { readStore, writeStore } from './store';
import { detectEvilTwin, detectOpenConnection } from './security-analysis';
import { securityFindings } from './security-findings';
import type { GatewayInfo, ScanResult, SecuritySnapshot, WifiInterfaceInfo } from './types';

interface GatewayBaselineRecord {
  ip: string | null;
  mac: string;
  firstSeen: string;
  lastSeen: string;
  changeDetectedAt: string | null;
}

const BASELINE_FILE = 'gateway-baseline.json';

async function checkGatewayBaseline(gateway: GatewayInfo): Promise<{
  changed: boolean;
  current: string | null;
  baseline: string | null;
}> {
  if (!gateway.mac) return { changed: false, current: null, baseline: null };
  const stored = await readStore<GatewayBaselineRecord | null>(BASELINE_FILE, null);
  const now = new Date().toISOString();
  if (!stored || stored.ip !== gateway.ip) {
    await writeStore(BASELINE_FILE, {
      ip: gateway.ip,
      mac: gateway.mac,
      firstSeen: now,
      lastSeen: now,
      changeDetectedAt: null,
    } satisfies GatewayBaselineRecord);
    return { changed: false, current: gateway.mac, baseline: gateway.mac };
  }
  if (stored.mac !== gateway.mac) {
    stored.lastSeen = now;
    stored.changeDetectedAt = stored.changeDetectedAt ?? now;
    await writeStore(BASELINE_FILE, stored);
    return { changed: true, current: gateway.mac, baseline: stored.mac };
  }
  stored.lastSeen = now;
  await writeStore(BASELINE_FILE, stored);
  return { changed: false, current: gateway.mac, baseline: stored.mac };
}

export async function resetGatewayBaseline(gateway: GatewayInfo): Promise<void> {
  if (!gateway.mac) return;
  const now = new Date().toISOString();
  await writeStore(BASELINE_FILE, {
    ip: gateway.ip,
    mac: gateway.mac,
    firstSeen: now,
    lastSeen: now,
    changeDetectedAt: null,
  } satisfies GatewayBaselineRecord);
}

/**
 * Public-WiFi security audit: open link detection, evil-twin heuristics,
 * gateway MAC baseline drift, OS profile category, VPN presence, encrypted DNS
 * and DNS-leak correlation.
 */
export async function getSecuritySnapshot(
  scan: ScanResult | null,
  gateway: GatewayInfo,
  iface: WifiInterfaceInfo | null,
): Promise<SecuritySnapshot> {
  const accessPoints = scan?.accessPoints ?? [];
  const open = detectOpenConnection(accessPoints, iface?.bssid ?? null);
  const interfaceOpen = iface?.security === 'Open' || iface?.security === 'OWE';
  const evilTwin = detectEvilTwin(accessPoints);
  const [baseline, profile, vpn, encryptedDns] = await Promise.all([
    checkGatewayBaseline(gateway),
    getNetworkProfile(iface?.ssid ?? gateway.ssid, gateway.interfaceName),
    detectVpn(),
    detectEncryptedDns(gateway.dnsServers),
  ]);
  const dnsLeak = evaluateDnsLeak(vpn, gateway.dnsServers, gateway.ip, encryptedDns);
  const findings = securityFindings({
    openNetwork: open.open || interfaceOpen,
    openSsid: open.ssid ?? iface?.ssid ?? null,
    evilTwin,
    gatewayMacChanged: baseline.changed,
    gatewayMacCurrent: baseline.current,
    gatewayMacBaseline: baseline.baseline,
    profileWarning: profile.warning,
    dnsLeakStatus: dnsLeak.status,
    dnsLeakDetail: dnsLeak.detail,
    vpnDetected: vpn.detected,
    encryptedDns,
  });

  return {
    openNetwork: open.open || interfaceOpen,
    openSsid: open.ssid ?? iface?.ssid ?? null,
    evilTwinRisk: evilTwin.risk,
    evilTwinDetail: evilTwin.detail,
    gatewayMacChanged: baseline.changed,
    gatewayMacCurrent: baseline.current,
    gatewayMacBaseline: baseline.baseline,
    networkProfile: profile,
    dnsLeak,
    vpnDetected: vpn.detected,
    vpnInterfaces: vpn.interfaces,
    encryptedDns,
    findings,
  };
}
