import { isLocallyAdministeredMac, normalizeMac } from '../wifi-utils';

export interface ArpEntry {
  ip: string;
  mac: string;
  interfaceName: string | null;
  isStatic: boolean;
  isGatewayCandidate: boolean;
}

const IPV4 = /^(\d{1,3}(?:\.\d{1,3}){3})$/;
const MAC = /^([0-9a-f]{2}(?:[:-][0-9a-f]{2}){5})$/i;

function validIp(ip: string): boolean {
  const parts = ip.split('.').map((part) => Number.parseInt(part, 10));
  return parts.length === 4 && parts.every((part) => Number.isFinite(part) && part >= 0 && part <= 255);
}

function isNoiseMac(mac: string): boolean {
  const normalized = mac.toLowerCase();
  return (
    normalized === 'ff:ff:ff:ff:ff:ff' ||
    normalized === '00:00:00:00:00:00' ||
    normalized.startsWith('01:00:5e') ||
    normalized.startsWith('33:33')
  );
}

/**
 * Parse `arp -a` output on Windows, macOS and Linux.
 *
 * Windows:  `  192.168.1.1     98-f0-83-22-6b-d8     dynamic`
 * Unix:     `gateway (192.168.1.1) at 98:f0:83:22:6b:d8 [ether] on en0`
 */
export function parseArpTable(output: string): ArpEntry[] {
  const entries: ArpEntry[] = [];
  const seen = new Set<string>();

  for (const rawLine of output.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    let ip: string | null = null;
    let mac: string | null = null;
    let interfaceName: string | null = null;
    let isStatic = false;
    let isGatewayCandidate = false;

    const windowsMatch = /^(\d{1,3}(?:\.\d{1,3}){3})\s+([0-9a-f]{2}(?:[-:][0-9a-f]{2}){5})\s+(\w+)/i.exec(line);
    if (windowsMatch) {
      ip = windowsMatch[1] ?? null;
      mac = windowsMatch[2] ?? null;
      isStatic = /static/i.test(windowsMatch[3] ?? '');
    } else {
      const unixMatch = /^(?:(\S+)\s+)?\(?(\d{1,3}(?:\.\d{1,3}){3})\)?\s+at\s+([0-9a-f:]+)\s*(.*)$/i.exec(line);
      if (unixMatch) {
        const hostname = unixMatch[1] ?? null;
        ip = unixMatch[2] ?? null;
        mac = unixMatch[3] ?? null;
        isGatewayCandidate = hostname === '?' ? false : /gateway|router|_gateway/i.test(hostname ?? '');
        const onMatch = /\bon\s+(\S+)$/i.exec(unixMatch[4] ?? '');
        if (onMatch) interfaceName = onMatch[1] ?? null;
      }
    }

    if (!ip || !mac) continue;
    if (!IPV4.test(ip) || !validIp(ip)) continue;
    if (!MAC.test(mac)) continue;
    const normalized = normalizeMac(mac);
    if (isNoiseMac(normalized)) continue;
    const normalizedIp = ip;
    if (seen.has(normalizedIp)) continue;
    seen.add(normalizedIp);
    entries.push({
      ip: normalizedIp,
      mac: normalized,
      interfaceName,
      isStatic,
      isGatewayCandidate,
    });
  }
  return entries;
}

/** Pick the gateway MAC from an ARP table using the known gateway IP. */
export function findGatewayMac(entries: ArpEntry[], gatewayIp: string | null): string | null {
  if (!gatewayIp) return null;
  const match = entries.find((entry) => entry.ip === gatewayIp);
  return match?.mac ?? null;
}

/** Best-effort vendor hint from a handful of known OUI prefixes. */
export function vendorFromMac(mac: string): string {
  const oui = normalizeMac(mac).slice(0, 8);
  return VENDOR_OUI[oui] ?? (isLocallyAdministeredMac(mac) ? 'Private / randomised' : 'Unknown vendor');
}

/**
 * Curated subset of the IEEE OUI registry covering consumer networking gear,
 * phones and laptops commonly seen on home / cafe LANs. Extend freely.
 */
export const VENDOR_OUI: Record<string, string> = {
  '00:11:32': 'Synology',
  '00:1E:73': 'ZTE',
  '00:22:07': 'FiberHome',
  '00:26:5A': 'D-Link',
  '00:50:56': 'VMware',
  '00:80:77': 'Brother',
  '04:18:D6': 'Ubiquiti',
  '08:36:C9': 'NETGEAR',
  '0C:47:C9': 'Amazon',
  '10:27:F5': 'TP-Link',
  '14:CC:20': 'TP-Link',
  '18:E8:29': 'Ubiquiti',
  '24:6F:28': 'Espressif',
  '2C:3A:FD': 'Xiaomi',
  '2C:F0:5D': 'Micro-Star (MSI)',
  '30:DE:4B': 'TP-Link',
  '34:60:F9': 'TP-Link',
  '3C:2A:F4': 'Brother',
  '3C:5A:B4': 'Google',
  '3C:84:6A': 'TP-Link',
  '40:ED:00': 'TP-Link',
  '44:65:0D': 'Amazon',
  '48:8F:5A': 'Apple',
  '50:C7:BF': 'TP-Link',
  '54:48:E6': 'Beijing Xiaomi',
  '58:EF:68': 'Belkin',
  '5C:AA:FD': 'Sonos',
  '60:38:E0': 'Belkin',
  '64:66:B3': 'TP-Link',
  '6C:5A:B0': 'TP-Link',
  '70:54:D2': 'Intel',
  '74:83:C2': 'Apple',
  '78:8A:20': 'Ubiquiti',
  '84:16:F9': 'TP-Link',
  '9C:5C:8E': 'ASUSTek',
  '98:F0:83': 'Huawei',
  'A4:83:E7': 'Apple',
  'A4:DA:32': 'Texas Instruments',
  'AC:84:C6': 'TP-Link',
  'B0:BE:76': 'TP-Link',
  'B4:0F:3B': 'Cisco Meraki',
  'C0:56:27': 'Belkin',
  'C4:41:1E': 'Belkin',
  'C8:3A:35': 'Tenda',
  'CC:15:31': 'Intel',
  'CC:2D:E0': 'Routerboard (MikroTik)',
  'D8:07:B6': 'TP-Link',
  'D8:32:14': 'Tenda',
  'E4:5F:01': 'Raspberry Pi Foundation',
  'E8:65:D4': 'Tenda',
  'F4:0F:24': 'Apple',
  'F4:EC:38': 'TP-Link',
  'F8:1A:67': 'TP-Link',
  'FC:EC:DA': 'Ubiquiti',
};
