import { readFile } from 'node:fs/promises';
import { runCommand } from './exec';
import { findGatewayMac, parseArpTable, vendorFromMac } from './parsers/arp';
import type { GatewayInfo, NetworkProfileResult, RouterBrand } from './types';
import { ipToInt, prefixToMask } from './wifi-utils';

export interface PlatformNetworkInfo {
  gatewayIp: string | null;
  interfaceName: string | null;
  localIp: string | null;
  subnet: string | null;
  subnetCidr: number | null;
  dnsServers: string[];
  dhcpEnabled: boolean | null;
}

function maskToCidr(mask: string): number | null {
  const int = ipToInt(mask);
  if (int === null) return null;
  let cidr = 0;
  for (let bit = 31; bit >= 0; bit -= 1) {
    if ((int >>> bit) & 1) cidr += 1;
    else break;
  }
  return cidr;
}

export function subnetFromIp(ip: string, cidr: number): string | null {
  const int = ipToInt(ip);
  if (int === null) return null;
  const mask = prefixToMask(cidr);
  return [24, 16, 8, 0].map((shift) => ((int & mask) >>> shift) & 255).join('.');
}

const PRIVATE_IP = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/;

function firstPrivateIp(value: string): string | null {
  const matches = value.match(/\d{1,3}(?:\.\d{1,3}){3}/g) ?? [];
  return matches.find((ip) => PRIVATE_IP.test(ip)) ?? null;
}

function emptyInfo(): PlatformNetworkInfo {
  return {
    gatewayIp: null,
    interfaceName: null,
    localIp: null,
    subnet: null,
    subnetCidr: null,
    dnsServers: [],
    dhcpEnabled: null,
  };
}

async function getWindowsNetworkInfo(): Promise<PlatformNetworkInfo> {
  const result = await runCommand('ipconfig', ['/all'], { timeoutMs: 10_000 });
  const info = emptyInfo();
  let current: Record<string, string> = {};
  const blocks: Array<Record<string, string>> = [];
  let lastKey: string | null = null;

  for (const rawLine of result.stdout.split(/\r?\n/)) {
    if (/^\S/.test(rawLine) && /adapter|适配器/i.test(rawLine)) {
      current = {};
      const headerName = rawLine.replace(/:\s*$/, '').split(/adapter/i).pop()?.trim();
      if (headerName) current.__name = headerName;
      blocks.push(current);
      lastKey = null;
      continue;
    }
    const kv = /^\s+([^:]+?)\s*:\s*(.*)$/.exec(rawLine);
    if (kv) {
      lastKey = (kv[1] ?? '').replace(/[\s.]+$/, '').trim();
      current[lastKey] = (kv[2] ?? '').trim();
      continue;
    }
    if (lastKey && /^\s{8,}\S/.test(rawLine) && current[lastKey]) {
      current[lastKey] = `${current[lastKey]} ${rawLine.trim()}`;
    }
  }

  for (const block of blocks) {
    const gatewayValue = block['Default Gateway'];
    const gatewayIp = gatewayValue ? firstPrivateIp(gatewayValue) : null;
    if (!gatewayIp) continue;
    const ipv4Key = Object.keys(block).find((key) => key.toLowerCase().startsWith('ipv4 address'));
    const maskKey = Object.keys(block).find((key) => key.toLowerCase().startsWith('subnet mask'));
    const localRaw = ipv4Key ? block[ipv4Key] ?? '' : '';
    const localIp = localRaw.match(/\d{1,3}(?:\.\d{1,3}){3}/)?.[0] ?? null;
    const mask = maskKey ? block[maskKey] ?? '' : '';
    const cidr = mask ? maskToCidr(mask) : null;
    info.gatewayIp = gatewayIp;
    info.localIp = localIp;
    info.subnetCidr = cidr;
    info.subnet = localIp && cidr !== null ? subnetFromIp(localIp, cidr) : null;
    const dnsKey = Object.keys(block).find((key) => /dns servers/i.test(key));
    if (dnsKey) {
      info.dnsServers = (block[dnsKey] ?? '').match(/\d{1,3}(?:\.\d{1,3}){3}/g)?.filter((ip) => !/^127\./.test(ip)) ?? [];
    }
    const description = Object.keys(block).find((key) => /description/i.test(key));
    info.interfaceName = block.__name ?? (description ? (block[description]?.split(' ')[0] ?? null) : null);
    const dhcp = block['DHCP Enabled'];
    info.dhcpEnabled = dhcp ? /yes/i.test(dhcp) : null;
    break;
  }
  return info;
}

async function getLinuxNetworkInfo(): Promise<PlatformNetworkInfo> {
  const info = emptyInfo();
  const route = await runCommand('ip', ['route', 'show', 'default'], { timeoutMs: 5000 });
  const routeMatch = /default\s+via\s+(\d{1,3}(?:\.\d{1,3}){3})(?:\s+dev\s+(\S+))?/.exec(route.stdout);
  info.gatewayIp = routeMatch?.[1] ?? null;
  info.interfaceName = routeMatch?.[2] ?? null;

  const addr = await runCommand('ip', ['-o', '-4', 'addr', 'show'], { timeoutMs: 5000 });
  for (const line of addr.stdout.split('\n')) {
    const match = /^\d+:\s+(\S+)\s+inet\s+(\d{1,3}(?:\.\d{1,3}){3})\/(\d{1,2})/.exec(line);
    if (!match) continue;
    if (info.interfaceName && match[1] !== info.interfaceName) continue;
    if (!PRIVATE_IP.test(match[2] ?? '')) continue;
    info.localIp = match[2] ?? null;
    info.subnetCidr = Number.parseInt(match[3] ?? '24', 10);
    info.subnet = info.localIp ? subnetFromIp(info.localIp, info.subnetCidr) : null;
    break;
  }

  const resolved = await runCommand('resolvectl', ['status'], { timeoutMs: 5000 });
  if (resolved.ok) {
    for (const line of resolved.stdout.split('\n')) {
      const match = /DNS Servers:\s*(.*)/i.exec(line);
      if (!match) continue;
      for (const ip of (match[1] ?? '').match(/\d{1,3}(?:\.\d{1,3}){3}/g) ?? []) {
        if (!info.dnsServers.includes(ip)) info.dnsServers.push(ip);
      }
    }
  }
  if (info.dnsServers.length === 0) {
    try {
      const resolv = await readFile('/etc/resolv.conf', 'utf8');
      info.dnsServers = resolv
        .split('\n')
        .map((line) => /^nameserver\s+(\S+)/.exec(line)?.[1] ?? null)
        .filter((value): value is string => value !== null && !value.includes(':'));
    } catch {
      // /etc/resolv.conf is absent in minimal containers
    }
  }
  return info;
}

async function getMacNetworkInfo(): Promise<PlatformNetworkInfo> {
  const info = emptyInfo();
  const route = await runCommand('route', ['-n', 'get', 'default'], { timeoutMs: 5000 });
  info.gatewayIp = /gateway:\s*(\d{1,3}(?:\.\d{1,3}){3})/.exec(route.stdout)?.[1] ?? null;
  info.interfaceName = /interface:\s*(\S+)/.exec(route.stdout)?.[1] ?? null;
  if (info.interfaceName) {
    const local = await runCommand('ipconfig', ['getifaddr', info.interfaceName], { timeoutMs: 4000 });
    info.localIp = local.stdout.trim() || null;
  }
  info.subnetCidr = 24;
  info.subnet = info.localIp ? subnetFromIp(info.localIp, 24) : null;
  const dns = await runCommand('scutil', ['--dns'], { timeoutMs: 5000 });
  for (const match of dns.stdout.matchAll(/nameserver\[\d+\]\s*:\s*(\d{1,3}(?:\.\d{1,3}){3})/g)) {
    const ip = match[1];
    if (ip && !info.dnsServers.includes(ip)) info.dnsServers.push(ip);
  }
  return info;
}

export async function getPlatformNetworkInfo(): Promise<PlatformNetworkInfo> {
  if (process.platform === 'win32') return getWindowsNetworkInfo();
  if (process.platform === 'darwin') return getMacNetworkInfo();
  if (process.platform === 'linux') return getLinuxNetworkInfo();
  return emptyInfo();
}

export function detectRouterBrand(vendor: string | null, gatewayIp: string | null): RouterBrand {
  const value = (vendor ?? '').toLowerCase();
  if (value.includes('zte')) return 'ZTE';
  if (value.includes('huawei')) return 'Huawei';
  if (value.includes('fiberhome')) return 'FiberHome';
  if (value.includes('tp-link') || value.includes('tplink')) return 'TP-Link';
  if (value.includes('netgear')) return 'Netgear';
  if (value.includes('asus')) return 'ASUS';
  if (value.includes('ubiquiti')) return 'Ubiquiti';
  if (value.includes('mikrotik') || value.includes('routerboard')) return 'MikroTik';
  if (value.includes('google')) return 'Google Nest';
  if (value.includes('eero')) return 'Eero';
  return gatewayIp ? 'Generic' : 'Unknown';
}

async function pingOnce(target: string): Promise<void> {
  if (process.platform === 'win32') {
    await runCommand('ping', ['-n', '1', '-w', '600', target], { timeoutMs: 3000 });
    return;
  }
  await runCommand('ping', ['-c', '1', target], { timeoutMs: 3000 });
}

async function readGatewayMac(gatewayIp: string | null): Promise<string | null> {
  if (!gatewayIp) return null;
  const first = await runCommand('arp', ['-a'], { timeoutMs: 6000 });
  let mac = findGatewayMac(parseArpTable(first.stdout), gatewayIp);
  if (mac) return mac;
  await pingOnce(gatewayIp);
  const second = await runCommand('arp', ['-a'], { timeoutMs: 6000 });
  mac = findGatewayMac(parseArpTable(second.stdout), gatewayIp);
  return mac;
}

/** Discover default gateway, subnet, DNS and router vendor/brand. */
export async function getGatewayInfo(ssid: string | null = null): Promise<GatewayInfo> {
  const info = await getPlatformNetworkInfo();
  const mac = await readGatewayMac(info.gatewayIp);
  const vendor = mac ? vendorFromMac(mac) : null;
  return {
    ip: info.gatewayIp,
    mac,
    vendor,
    brand: detectRouterBrand(vendor, info.gatewayIp),
    interfaceName: info.interfaceName,
    localIp: info.localIp,
    subnet: info.subnet,
    subnetCidr: info.subnetCidr,
    adminUrl: info.gatewayIp ? `http://${info.gatewayIp}` : null,
    ssid,
    dnsServers: info.dnsServers,
    dhcpEnabled: info.dhcpEnabled,
  };
}

interface RawConnectionProfile {
  Name?: string;
  NetworkCategory?: string | number;
  InterfaceAlias?: string;
}

const mapCategory = (value: string | number | undefined): NetworkProfileResult['profile'] => {
  const normalized = String(value ?? '').toLowerCase();
  if (normalized === '1' || normalized === 'private') return 'Private';
  if (normalized === '2' || normalized === 'domainauthenticated' || normalized === 'domain') return 'Domain';
  if (normalized === '0' || normalized === 'public') return 'Public';
  return 'Unknown';
};

/** Windows Public/Private network category via PowerShell, registry fallback. */
export async function getNetworkProfile(ssid: string | null, interfaceName: string | null): Promise<NetworkProfileResult> {
  if (process.platform !== 'win32') {
    return {
      profile: 'Unknown',
      interfaceName,
      detail:
        process.platform === 'darwin'
          ? 'macOS does not expose a firewall zone per WiFi network. The application firewall (System Settings → Network → Firewall) governs inbound traffic instead.'
          : 'Public/Private network profiles are a Windows concept. Check `nmcli connection show` firewall zones on Linux.',
      warning: null,
    };
  }

  const powershell = await runCommand(
    'powershell.exe',
    [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      'Get-NetConnectionProfile | Select-Object Name,NetworkCategory,InterfaceAlias | ConvertTo-Json -Compress',
    ],
    { timeoutMs: 8000 },
  );
  if (powershell.ok && powershell.stdout.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(powershell.stdout.trim()) as RawConnectionProfile | RawConnectionProfile[];
      const list = Array.isArray(parsed) ? parsed : [parsed];
      const matched =
        list.find((profile) => ssid !== null && profile.Name === ssid) ??
        list.find((profile) => interfaceName !== null && profile.InterfaceAlias === interfaceName) ??
        list[0];
      if (matched) {
        const profileCategory = mapCategory(matched.NetworkCategory);
        return {
          profile: profileCategory,
          interfaceName: matched.InterfaceAlias ?? interfaceName,
          detail: `Windows classifies “${matched.Name ?? ssid ?? 'this network'}” as ${profileCategory}.`,
          warning:
            profileCategory === 'Private'
              ? 'Private profile exposes file sharing, mDNS and inbound ports to other clients on this network. Set it to Public on cafe/airport WiFi.'
              : null,
        };
      }
    } catch {
      // fall through to the registry
    }
  }

  const reg = await runCommand(
    'reg',
    ['query', 'HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\NetworkList\\Profiles', '/s'],
    { timeoutMs: 8000 },
  );
  if (reg.ok) {
    let name = '';
    let category = '';
    let best: { name: string; category: string } | null = null;
    for (const line of reg.stdout.split(/\r?\n/)) {
      const nameMatch = /ProfileName\s+REG_SZ\s+(.*)/.exec(line);
      if (nameMatch) {
        name = (nameMatch[1] ?? '').trim();
        category = '';
        continue;
      }
      const categoryMatch = /Category\s+REG_DWORD\s+0x([0-9a-f]+)/i.exec(line);
      if (categoryMatch) {
        category = String(Number.parseInt(categoryMatch[1] ?? '0', 16));
        if (ssid && name === ssid) best = { name, category };
        else if (!best) best = { name, category };
      }
    }
    if (best) {
      const profileCategory = mapCategory(best.category);
      return {
        profile: profileCategory,
        interfaceName,
        detail: `Registry network profile “${best.name}” is ${profileCategory}.`,
        warning:
          profileCategory === 'Private'
            ? 'Private profile exposes local sharing to other clients on untrusted WiFi.'
            : null,
      };
    }
  }

  return {
    profile: 'Unknown',
    interfaceName,
    detail: 'Could not read the Windows network category. Check Settings → Network & internet → Wi-Fi → network properties.',
    warning: null,
  };
}

const VPN_PATTERN = /(vpn|wireguard|tailscale|openvpn|proton|nordlynx|mullvad|zerotier|wintun|tap-windows|pptp|l2tp|ipsec|tunnel)/i;

/** Detect active VPN tunnels without prompting for credentials. */
export async function detectVpn(): Promise<{ detected: boolean; interfaces: string[] }> {
  const interfaces = new Set<string>();
  if (process.platform === 'win32') {
    const result = await runCommand('ipconfig', ['/all'], { timeoutMs: 8000 });
    let header = '';
    let block: string[] = [];
    const flush = (): void => {
      if (!header || block.length === 0) return;
      const body = block.join('\n');
      const description = /Description[^:]*:\s*(.*)/i.exec(body)?.[1]?.trim() ?? '';
      const isVpn = VPN_PATTERN.test(header) || VPN_PATTERN.test(description);
      const isDisconnected = /Media State[^:]*:\s*Media disconnected/i.test(body);
      const hasAddress = /IPv4 Address|IPv6 Address|Default Gateway/i.test(body);
      if (isVpn && !isDisconnected && hasAddress) {
        interfaces.add(description ? `${header.replace(/:\s*$/, '')} (${description})` : header.replace(/:\s*$/, ''));
      }
    };
    for (const line of result.stdout.split(/\r?\n/)) {
      if (/^\S/.test(line) && /adapter/i.test(line)) {
        flush();
        header = line.trim();
        block = [];
        continue;
      }
      if (header) block.push(line);
    }
    flush();
  } else if (process.platform === 'darwin') {
    const nc = await runCommand('scutil', ['--nc', 'list'], { timeoutMs: 6000 });
    for (const line of nc.stdout.split('\n')) {
      if (/connected/i.test(line)) {
        const name = line.split(/\s{2,}/).filter(Boolean).pop();
        if (name) interfaces.add(name.trim());
      }
    }
  } else {
    const links = await runCommand('ip', ['-o', 'link', 'show'], { timeoutMs: 5000 });
    for (const line of links.stdout.split('\n')) {
      const match = /^\d+:\s+([^:@\s]+)[^>]*>\s*(.*)$/.exec(line);
      if (!match) continue;
      const name = match[1]?.trim();
      const rest = match[2] ?? '';
      if (name && VPN_PATTERN.test(name) && !/state DOWN/i.test(rest)) interfaces.add(name);
    }
  }
  return { detected: interfaces.size > 0, interfaces: [...interfaces] };
}

/** Best-effort check whether the OS is using DoH/DoT for its resolvers. */
export async function detectEncryptedDns(dnsServers: string[]): Promise<'yes' | 'no' | 'unknown'> {
  if (process.platform === 'win32') {
    const result = await runCommand('netsh', ['dns', 'show', 'encryption'], { timeoutMs: 5000 });
    if (!result.ok) return 'unknown';
    for (const server of dnsServers) {
      const index = result.stdout.indexOf(server);
      if (index === -1) continue;
      const block = result.stdout.slice(index, index + 240);
      if (/DoH:\s*(yes|true|enabled)/i.test(block) || /AutoUpgrade:\s*yes/i.test(block)) return 'yes';
    }
    return /DoH/i.test(result.stdout) ? 'no' : 'unknown';
  }
  if (process.platform === 'linux') {
    const resolved = await runCommand('resolvectl', ['status'], { timeoutMs: 5000 });
    if (!resolved.ok) return 'unknown';
    return /DNSOverTLS=yes|DNS over TLS:\s*yes|\+DNSOverTLS/i.test(resolved.stdout) ? 'yes' : 'no';
  }
  const dns = await runCommand('scutil', ['--dns'], { timeoutMs: 5000 });
  return /doh|dns over https|dns over tls/i.test(dns.stdout) ? 'yes' : 'unknown';
}

/** Correlate VPN state, resolver placement and encryption to detect DNS leaks. */
export function evaluateDnsLeak(
  vpn: { detected: boolean; interfaces: string[] },
  dnsServers: string[],
  gatewayIp: string | null,
  encryptedDns: 'yes' | 'no' | 'unknown',
): {
  status: 'ok' | 'warning' | 'critical' | 'unknown';
  vpnDetected: boolean;
  vpnInterfaces: string[];
  encryptedDns: 'yes' | 'no' | 'unknown';
  dnsServers: string[];
  systemDnsPointsToGateway: boolean;
  detail: string;
} {
  const pointsToGateway = gatewayIp !== null && dnsServers.includes(gatewayIp);
  const base = {
    vpnDetected: vpn.detected,
    vpnInterfaces: vpn.interfaces,
    encryptedDns,
    dnsServers,
    systemDnsPointsToGateway: pointsToGateway,
  };
  if (dnsServers.length === 0) {
    return { ...base, status: 'unknown', detail: 'Could not enumerate the OS DNS servers, so leak status is unknown.' };
  }
  if (!vpn.detected) {
    return {
      ...base,
      status: pointsToGateway ? 'warning' : 'ok',
      detail: pointsToGateway
        ? `No VPN is active. DNS queries go to the gateway (${gatewayIp}) in plaintext and are visible to the network operator. Enable a VPN + DoH on public WiFi.`
        : `No VPN is active, so there is nothing to leak. Resolvers: ${dnsServers.join(', ')}.${encryptedDns === 'yes' ? ' Encrypted DNS is enabled.' : ''}`,
    };
  }
  if (pointsToGateway) {
    return {
      ...base,
      status: 'critical',
      detail: `VPN tunnel is up (${vpn.interfaces.join(', ')}) but DNS still points at the local gateway ${gatewayIp}. Your queries can bypass the tunnel — classic DNS leak.`,
    };
  }
  if (encryptedDns === 'no') {
    return {
      ...base,
      status: 'warning',
      detail: `VPN is active and DNS uses ${dnsServers.join(', ')}, but encryption is not confirmed. If those resolvers belong to the ISP, queries are visible outside the tunnel.`,
    };
  }
  return {
    ...base,
    status: 'ok',
    detail: `VPN tunnel (${vpn.interfaces.join(', ')}) owns DNS via ${dnsServers.join(', ')}${encryptedDns === 'yes' ? ' with encrypted DNS confirmed' : ''}. No obvious leak.`,
  };
}



