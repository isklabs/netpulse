import { reverse } from 'node:dns/promises';
import { runCommand } from './exec';
import { annotateKnownDevices } from './known-devices';
import { getPlatformNetworkInfo } from './network-info';
import { parseArpTable, vendorFromMac } from './parsers/arp';
import { parsePingOutput } from './ping';
import type { LanDevice, LanScanResult, ScanWarning } from './types';
import { intToIp, ipToInt, isLocallyAdministeredMac, normalizeMac, prefixToMask } from './wifi-utils';
import { getWifiInterface } from './wifi-scanner';

const MAX_SWEEP_HOSTS = 512;
const SWEEP_CONCURRENCY = 48;

function pingArgs(ip: string): string[] {
  if (process.platform === 'win32') return ['-n', '1', '-w', '450', ip];
  if (process.platform === 'darwin') return ['-c', '1', '-W', '450', ip];
  return ['-c', '1', '-W', '1', ip];
}

async function pingLatency(ip: string): Promise<number | null> {
  const result = await runCommand('ping', pingArgs(ip), { timeoutMs: 2500 });
  if (!result.ok && !result.stdout.trim()) return null;
  const parsed = parsePingOutput(result.stdout, 1);
  return parsed.avgMs;
}

export function hostsInSubnet(subnet: string, cidr: number, limit = MAX_SWEEP_HOSTS): string[] {
  const network = ipToInt(subnet);
  if (network === null) return [];
  const mask = prefixToMask(cidr);
  const broadcast = (network | (~mask >>> 0)) >>> 0;
  const hosts: string[] = [];
  for (let value = network + 1; value < broadcast && hosts.length < limit; value += 1) {
    hosts.push(intToIp(value));
  }
  return hosts;
}

function withinSubnet(ip: string, subnet: string, cidr: number): boolean {
  const ipInt = ipToInt(ip);
  const netInt = ipToInt(subnet);
  if (ipInt === null || netInt === null) return false;
  const mask = prefixToMask(cidr);
  return (ipInt & mask) === (netInt & mask);
}

async function mapConcurrent<T, R>(items: T[], limit: number, worker: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array<R>(items.length);
  let cursor = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      const item = items[index];
      if (item === undefined) continue;
      results[index] = await worker(item);
    }
  });
  await Promise.all(runners);
  return results;
}

async function reverseLookup(ip: string): Promise<string | null> {
  try {
    const names = await Promise.race([reverse(ip), new Promise<string[]>((resolve) => setTimeout(() => resolve([]), 700))]);
    const first = names[0];
    return first ? first.replace(/\.local$|\.lan$|\.home$/, '') : null;
  } catch {
    return null;
  }
}

function guessConnection(isGateway: boolean, isSelfWireless: boolean): LanDevice['connectionHint'] {
  if (isGateway) return 'wired';
  if (isSelfWireless) return 'wireless';
  return 'unknown';
}

/**
 * Discover LAN clients with a bounded ICMP sweep of the local subnet followed
 * by an ARP-table harvest (which also yields MAC + vendor). Results are merged
 * with the persistent known-device baseline to flag newcomers.
 */
export async function scanLan(): Promise<LanScanResult> {
  const started = Date.now();
  const warnings: ScanWarning[] = [];
  const [info, selfInterface] = await Promise.all([getPlatformNetworkInfo(), getWifiInterface()]);
  const subnet = info.subnet;
  const cidr = info.subnetCidr ?? 24;

  if (subnet === null || info.subnetCidr === null || info.localIp === null) {
    warnings.push({
      code: 'lan-no-subnet',
      message: 'Could not determine the local IPv4 subnet, so the ping sweep was skipped.',
      action: 'Ensure the machine has a private IPv4 address (`ipconfig` / `ip addr`) and retry.',
    });
    return {
      scannedAt: new Date().toISOString(),
      durationMs: Date.now() - started,
      source: 'live',
      subnet,
      gatewayIp: info.gatewayIp,
      selfIp: info.localIp,
      devices: [],
      unknownDevices: [],
      warnings,
    };
  }

  const hosts = hostsInSubnet(subnet, cidr);
  if (hosts.length >= MAX_SWEEP_HOSTS) {
    warnings.push({
      code: 'lan-sweep-truncated',
      message: `Subnet is larger than /23; the sweep was capped at ${MAX_SWEEP_HOSTS} hosts.`,
      action: 'Use a /24 LAN segment for complete discovery.',
    });
  }

  const latencyEntries = await mapConcurrent(hosts, SWEEP_CONCURRENCY, async (ip) => ({ ip, latency: await pingLatency(ip) }));
  const latencyByIp = new Map(latencyEntries.map((entry) => [entry.ip, entry.latency]));

  const arpResult = await runCommand('arp', ['-a'], { timeoutMs: 10_000 });
  const arpEntries = parseArpTable(arpResult.stdout).filter((entry) => withinSubnet(entry.ip, subnet, cidr));
  if (info.localIp && selfInterface?.mac && !arpEntries.some((entry) => entry.ip === info.localIp)) {
    arpEntries.push({
      ip: info.localIp,
      mac: selfInterface.mac,
      interfaceName: info.interfaceName,
      isStatic: false,
      isGatewayCandidate: false,
    });
  }
  if (arpEntries.length === 0) {
    warnings.push({
      code: 'lan-no-arp',
      message: 'The ARP table is empty after the sweep. This is normal if the network uses client isolation.',
      action: 'Public/cafe WiFi often blocks peer-to-peer traffic; guest VLAN isolation hides other clients.',
    });
  }

  const selfWireless = Boolean(info.interfaceName && /wi-?fi|wlan|wl|en0/i.test(info.interfaceName));
  const hostnameTargets = arpEntries.slice(0, 40);
  const hostnames =
    process.env.NETPULSE_REVERSE_DNS === '0'
      ? new Map<string, string | null>()
      : new Map(
          await mapConcurrent(
            hostnameTargets,
            12,
            async (entry) => [entry.ip, await reverseLookup(entry.ip)] as const,
          ),
        );

  const devices: LanDevice[] = arpEntries.map((entry) => {
    const isSelf = entry.ip === info.localIp;
    const isGateway = entry.ip === info.gatewayIp;
    return {
      ip: entry.ip,
      mac: normalizeMac(entry.mac),
      vendor: vendorFromMac(entry.mac),
      hostname: hostnames.get(entry.ip) ?? null,
      latencyMs: latencyByIp.get(entry.ip) ?? null,
      isGateway,
      isSelf,
      isStatic: entry.isStatic,
      isRandomMac: isLocallyAdministeredMac(entry.mac),
      isNew: false,
      firstSeen: null,
      lastSeen: new Date().toISOString(),
      connectionHint: guessConnection(isGateway, isSelf && selfWireless),
    };
  });

  const { devices: annotated } = await annotateKnownDevices(devices);
  annotated.sort((a, b) => (ipToInt(a.ip) ?? 0) - (ipToInt(b.ip) ?? 0));
  const unknownDevices = annotated.filter((device) => device.isNew);
  if (unknownDevices.length > 0) {
    warnings.push({
      code: 'lan-new-devices',
      message: `${unknownDevices.length} previously unseen MAC address${unknownDevices.length === 1 ? '' : 'es'} joined this network.`,
      action: 'Verify the devices in LAN Devices. If unknown, change the WiFi password and review the router DHCP lease list.',
    });
  }

  return {
    scannedAt: new Date().toISOString(),
    durationMs: Date.now() - started,
    source: 'live',
    subnet: `${subnet}/${cidr}`,
    gatewayIp: info.gatewayIp,
    selfIp: info.localIp,
    devices: annotated,
    unknownDevices,
    warnings,
  };
}

