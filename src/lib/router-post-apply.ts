import { Resolver } from 'node:dns/promises';
import type {
  AccessPoint,
  HuaweiApplyPlan,
  RouterApplyVerification,
  WifiBand,
  WifiInterfaceInfo,
} from './types';
import { getPlatformNetworkInfo } from './network-info';
import { getWifiInterface, scanWifi } from './wifi-scanner';

interface VerificationInput {
  plan: HuaweiApplyPlan;
  iface: WifiInterfaceInfo | null;
  accessPoints: AccessPoint[];
  dnsOk: boolean;
  dnsLatencyMs: number | null;
  systemDnsServers: string[];
  waitMs: number;
  now?: Date;
}

function bandChannel(plan: HuaweiApplyPlan, band: WifiBand | null): { channel: number | null; width: number | null } {
  if (band === '2.4') return { channel: plan.channel24, width: 20 };
  if (band === '5') return { channel: plan.channel5, width: plan.width5 };
  return { channel: null, width: null };
}

/** Pure evaluation used by the API verification and unit tests. */
export function evaluateApplyVerification(input: VerificationInput): RouterApplyVerification {
  const own =
    input.accessPoints.find((ap) => ap.connected) ??
    input.accessPoints.find((ap) => input.iface?.bssid && ap.bssid === input.iface.bssid) ??
    null;
  const iface = input.iface;
  const band = iface?.band ?? own?.band ?? null;
  const channel = iface?.channel ?? own?.channel ?? null;
  const width = iface?.widthMhz ?? own?.widthMhz ?? null;
  const expected = bandChannel(input.plan, band);
  const channelMatches = expected.channel === null ? null : channel === expected.channel;
  const widthMatches = expected.width === null || width === null ? null : width === expected.width;
  const dnsServersHaveCloudflare =
    input.systemDnsServers.includes(input.plan.dnsPrimary) || input.systemDnsServers.includes(input.plan.dnsSecondary);
  const notes: string[] = [];

  if (!iface) notes.push('No active WiFi association was detected yet — the radio may still be reconnecting or performing DFS radar CAC.');
  else notes.push(`Associated ${iface.ssid ?? 'SSID'} · ${iface.bssid ?? 'BSSID'} on ${band ?? 'unknown'} GHz, channel ${channel ?? '—'}.`);
  const observedRssi = iface?.rssi ?? own?.rssi ?? null;
  const observedLinkSpeed = iface?.txRateMbps ?? iface?.rxRateMbps ?? own?.phyRateMbps ?? null;
  if (observedRssi !== null) notes.push(`Associated RSSI is ${observedRssi} dBm.`);
  if (observedLinkSpeed !== null) notes.push(`Negotiated link speed is ${observedLinkSpeed} Mbps.`);
  if (channelMatches === true) notes.push(`Observed channel matches the plan (${expected.channel}).`);
  else if (channelMatches === false) {
    notes.push(
      `Observed channel ${channel ?? '—'} does not yet match planned ${expected.channel}. ${
        band === '5' && input.plan.channel5 >= 52 && input.plan.channel5 <= 144
          ? 'DFS channels can take 1–5 minutes for radar CAC before the 5 GHz SSID reappears.'
          : 'Allow the radio to settle and refresh the walk-test/scan.'
      }`,
    );
  }
  if (widthMatches === false) notes.push(`Observed width ${width ?? '—'} MHz differs from planned ${expected.width} MHz.`);
  if (input.dnsOk) notes.push(`DNS resolver ${input.plan.dnsPrimary} answered in ${input.dnsLatencyMs ?? '—'} ms.`);
  else notes.push(`DNS resolver ${input.plan.dnsPrimary} did not answer within the verification timeout.`);
  notes.push(
    dnsServersHaveCloudflare
      ? 'The OS DHCP lease now advertises the Cloudflare DNS servers.'
      : 'The OS DNS lease has not yet switched to Cloudflare; renew DHCP or reconnect WiFi to pick up the new router DNS.',
  );

  return {
    checkedAt: (input.now ?? new Date()).toISOString(),
    waitMs: input.waitMs,
    passed: channelMatches === true && widthMatches !== false && input.dnsOk,
    connectedSsid: iface?.ssid ?? own?.ssid ?? null,
    connectedBssid: iface?.bssid ?? own?.bssid ?? null,
    band,
    channel,
    widthMhz: width,
    rssi: iface?.rssi ?? own?.rssi ?? null,
    linkSpeedMbps: iface?.txRateMbps ?? iface?.rxRateMbps ?? own?.phyRateMbps ?? null,
    dnsTarget: input.plan.dnsPrimary,
    dnsOk: input.dnsOk,
    dnsLatencyMs: input.dnsLatencyMs,
    systemDnsServers: input.systemDnsServers,
    notes,
  };
}

async function testDns(plan: HuaweiApplyPlan): Promise<{ ok: boolean; latencyMs: number | null }> {
  const resolver = new Resolver({ timeout: 2200, tries: 1 });
  try {
    resolver.setServers([plan.dnsPrimary, plan.dnsSecondary]);
    const started = Date.now();
    await resolver.resolve4('example.com');
    return { ok: true, latencyMs: Date.now() - started };
  } catch {
    return { ok: false, latencyMs: null };
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export interface AssociationPollResult {
  iface: WifiInterfaceInfo | null;
  attempts: number;
  waitedMs: number;
  associated: boolean;
}

interface AssociationPollOptions {
  probe: () => Promise<WifiInterfaceInfo | null>;
  settleMs?: number;
  intervalMs?: number;
  timeoutMs?: number;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
}

function isAssociated(iface: WifiInterfaceInfo | null): boolean {
  return Boolean(iface && iface.state.toLowerCase() === 'connected' && (iface.bssid || iface.ssid));
}

/**
 * Windows WiFi adapters drop the association for 5–15 s while the router
 * changes channel/width. Poll until an active BSSID/SSID reappears instead of
 * trusting a single fixed sleep.
 */
export async function pollForAssociation(options: AssociationPollOptions): Promise<AssociationPollResult> {
  const settleMs = Math.max(0, options.settleMs ?? 4000);
  const intervalMs = Math.max(1, options.intervalMs ?? 2000);
  const timeoutMs = Math.max(0, options.timeoutMs ?? 25_000);
  const wait = options.sleep ?? sleep;
  const now = options.now ?? Date.now;
  const started = now();

  if (settleMs > 0) await wait(settleMs);
  let attempts = 0;
  let iface: WifiInterfaceInfo | null = null;
  const maxAttempts = Math.ceil(timeoutMs / intervalMs) + 2;

  for (;;) {
    attempts += 1;
    try {
      iface = await options.probe();
    } catch {
      iface = null;
    }
    if (isAssociated(iface)) {
      return { iface, attempts, waitedMs: now() - started, associated: true };
    }
    if (now() - started >= settleMs + timeoutMs || attempts >= maxAttempts) break;
    await wait(intervalMs);
  }

  return { iface, attempts, waitedMs: now() - started, associated: false };
}

/** Wait for the radio to reconnect, then verify channel/band + DNS reachability. */
export async function verifyAppliedConfig(plan: HuaweiApplyPlan): Promise<RouterApplyVerification> {
  const configuredSettle = Number.parseInt(process.env.ROUTER_APPLY_SETTLE_MS ?? '', 10);
  const configuredInterval = Number.parseInt(process.env.ROUTER_APPLY_POLL_MS ?? '', 10);
  const configuredTimeout = Number.parseInt(process.env.ROUTER_APPLY_POLL_TIMEOUT_MS ?? '', 10);
  const settleMs = Number.isFinite(configuredSettle) ? Math.min(30_000, Math.max(0, configuredSettle)) : 4000;
  const intervalMs = Number.isFinite(configuredInterval) ? Math.min(10_000, Math.max(500, configuredInterval)) : 2000;
  const timeoutMs = Number.isFinite(configuredTimeout) ? Math.min(60_000, Math.max(0, configuredTimeout)) : 25_000;
  const started = Date.now();

  const poll = await pollForAssociation({ probe: getWifiInterface, settleMs, intervalMs, timeoutMs });
  let iface = poll.iface;
  let accessPoints: AccessPoint[] = [];
  if (poll.associated) {
    try {
      const scan = await scanWifi();
      accessPoints = scan.accessPoints;
      iface = iface ?? scan.interface;
    } catch {
      // Keep the interface data gathered by the polling loop.
    }
  }

  const [dns, info] = await Promise.all([testDns(plan), getPlatformNetworkInfo()]);
  return evaluateApplyVerification({
    plan,
    iface,
    accessPoints,
    dnsOk: dns.ok,
    dnsLatencyMs: dns.latencyMs,
    systemDnsServers: info.dnsServers,
    waitMs: Date.now() - started,
  });
}
