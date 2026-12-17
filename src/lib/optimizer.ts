import { recommend24, recommend5, scoreChannel } from './channel-scoring';
import { auditSecurity } from './security-audit';
import { getFiveGhzProfile, type FiveGhzProfileId } from './regulatory';
import type {
  AccessPoint,
  HealthFactor,
  HealthInput,
  HealthScore,
  OptimizationReport,
  ScanResult,
  SecurityAudit,
  WifiIssue,
  WifiStandard,
} from './types';
import { clamp, isDfsChannel } from './wifi-utils';

export interface DiagnosticsContext {
  gatewayMs?: number | null;
  internetMs?: number | null;
  jitterMs?: number | null;
  packetLossPct?: number | null;
  dnsMs?: number | null;
  bufferbloatGrade?: string | null;
  fiveGhzProfile?: FiveGhzProfileId;
}

type Stop = readonly [number, number];

/** Piecewise-linear interpolation over ascending (x, score) stops. */
export function interpolateScore(value: number, stops: readonly Stop[]): number {
  const first = stops[0];
  if (!first) return 0;
  if (value <= first[0]) return first[1];
  const last = stops[stops.length - 1];
  if (!last) return 0;
  if (value >= last[0]) return last[1];
  for (let i = 1; i < stops.length; i += 1) {
    const previous = stops[i - 1];
    const current = stops[i];
    if (!previous || !current) continue;
    if (value <= current[0]) {
      const ratio = (value - previous[0]) / (current[0] - previous[0]);
      return previous[1] + ratio * (current[1] - previous[1]);
    }
  }
  return last[1];
}

const RSSI_STOPS: readonly Stop[] = [[-100, 0], [-90, 14], [-80, 38], [-70, 62], [-60, 82], [-50, 94], [-40, 100], [-25, 100]];
const LATENCY_GATEWAY_STOPS: readonly Stop[] = [[0, 100], [2, 100], [5, 90], [10, 78], [20, 60], [30, 45], [50, 25], [100, 8], [500, 0]];
const LATENCY_INTERNET_STOPS: readonly Stop[] = [[0, 100], [10, 98], [20, 92], [30, 86], [50, 72], [80, 58], [120, 40], [200, 22], [300, 10], [1000, 0]];
const JITTER_STOPS: readonly Stop[] = [[0, 100], [1, 100], [2, 92], [5, 78], [10, 58], [20, 35], [50, 10], [200, 0]];
const LOSS_STOPS: readonly Stop[] = [[0, 100], [0.5, 92], [1, 84], [2, 70], [5, 40], [10, 15], [20, 0], [100, 0]];

export function healthLabel(score: number): HealthScore['label'] {
  if (score >= 85) return 'Optimal';
  if (score >= 70) return 'Good';
  if (score >= 50) return 'Fair';
  return 'Poor';
}

/** Weighted WiFi/network health score (0-100) with transparent factor breakdown. */
export function computeHealthScore(input: HealthInput): HealthScore {
  const rssiScore = input.rssi === null ? 72 : interpolateScore(input.rssi, RSSI_STOPS);
  const congestionScore = clamp(input.congestion, 0, 100);
  const latencySamples: Array<{ score: number; weight: number }> = [];
  if (input.gatewayMs !== null) {
    latencySamples.push({ score: interpolateScore(input.gatewayMs, LATENCY_GATEWAY_STOPS), weight: 0.4 });
  }
  if (input.internetMs !== null) {
    latencySamples.push({ score: interpolateScore(input.internetMs, LATENCY_INTERNET_STOPS), weight: 0.6 });
  }
  const totalWeight = latencySamples.reduce((sum, entry) => sum + entry.weight, 0);
  const latencyScore =
    totalWeight === 0
      ? 78
      : latencySamples.reduce((sum, entry) => sum + entry.score * entry.weight, 0) / totalWeight;
  const lossScore = input.packetLossPct === null ? 95 : interpolateScore(input.packetLossPct, LOSS_STOPS);
  const jitterScore = input.jitterMs === null ? 90 : interpolateScore(input.jitterMs, JITTER_STOPS);
  const securityScore = clamp(input.securityScore, 0, 100);

  const factors: HealthFactor[] = [
    { label: 'Signal (RSSI)', weight: 0.26, score: Math.round(rssiScore) },
    { label: 'Channel congestion', weight: 0.2, score: Math.round(congestionScore) },
    { label: 'Latency', weight: 0.22, score: Math.round(latencyScore) },
    { label: 'Packet loss', weight: 0.12, score: Math.round(lossScore) },
    { label: 'Jitter', weight: 0.08, score: Math.round(jitterScore) },
    { label: 'Security posture', weight: 0.12, score: Math.round(securityScore) },
  ];
  const score = Math.round(factors.reduce((sum, factor) => sum + factor.score * factor.weight, 0));
  return { score, label: healthLabel(score), factors };
}

export function connectedAp(scan: ScanResult): AccessPoint | null {
  const byBssid = scan.accessPoints.find((ap) => ap.connected || (scan.interface?.bssid && ap.bssid === scan.interface.bssid));
  if (byBssid) return byBssid;
  const bySsid = scan.accessPoints.find((ap) => scan.interface?.ssid && ap.ssid === scan.interface.ssid);
  if (bySsid) return bySsid;
  return [...scan.accessPoints].sort((a, b) => b.rssi - a.rssi)[0] ?? null;
}

export function ownBssids(scan: ScanResult): string[] {
  const ssid = scan.interface?.ssid ?? connectedAp(scan)?.ssid ?? null;
  const bssids = new Set<string>();
  if (scan.interface?.bssid) bssids.add(scan.interface.bssid);
  if (ssid) {
    for (const ap of scan.accessPoints) {
      if (ap.ssid === ssid) bssids.add(ap.bssid);
    }
  }
  return [...bssids];
}

function congestionScoreFor(scan: ScanResult, ap: AccessPoint | null): number {
  if (!ap) return 90;
  const candidate = scoreChannel(scan.accessPoints, {
    band: ap.band === '5' ? '5' : '2.4',
    channel: ap.channel || 36,
    widthMhz: ap.widthMhz || 20,
    excludeBssids: ownBssids(scan),
  });
  return candidate.score;
}

function noiseFloorFor(accessPoints: AccessPoint[]): number {
  return Math.round(clamp(-94 + accessPoints.length * 0.35, -100, -86));
}

function strongestInBand(accessPoints: AccessPoint[], band: '2.4' | '5'): AccessPoint | null {
  return [...accessPoints].filter((ap) => ap.band === band).sort((a, b) => b.rssi - a.rssi)[0] ?? null;
}

/** Rule engine that turns scan + latency telemetry into actionable findings. */
export function buildIssues(
  scan: ScanResult,
  security: SecurityAudit,
  context: DiagnosticsContext,
  best24Channel: number,
  best5Channel: number,
): WifiIssue[] {
  const issues: WifiIssue[] = [];
  const own = connectedAp(scan);
  const rssi = own?.rssi ?? scan.interface?.rssi ?? null;

  if (rssi !== null && rssi < -70) {
    issues.push({
      id: 'weak-signal',
      severity: rssi <= -78 ? 'critical' : 'warning',
      title: 'Weak WiFi signal',
      detail: `Associated RSSI is ${rssi} dBm (target ≥ -67 dBm for video calls). At this level retries and latency spikes are common.`,
      recommendation: 'Move closer to the AP, raise it above furniture, or add a wired-backhaul mesh node near the dead zone.',
    });
  }

  if (own && own.band === '2.4' && own.widthMhz > 20) {
    issues.push({
      id: '24-wide-channel',
      severity: 'warning',
      title: '2.4 GHz is using a wide channel',
      detail: `${own.widthMhz} MHz on 2.4 GHz consumes most of the band and overlaps every neighbour. The current link is on CH ${own.channel}.`,
      recommendation: 'Lock 2.4 GHz to 20 MHz on channels 1, 6 or 11. Reserve 40/80 MHz for 5 GHz only.',
    });
  }

  const own24 = own?.band === '2.4' ? own : strongestInBand(scan.accessPoints, '2.4');
  if (own24 && ![1, 6, 11].includes(own24.channel)) {
    issues.push({
      id: '24-non-standard-channel',
      severity: 'warning',
      title: '2.4 GHz is on an overlapping channel',
      detail: `CH ${own24.channel} overlaps adjacent channels. Only 1, 6 and 11 are non-overlapping in a 20 MHz plan.`,
      recommendation: `Move the 2.4 GHz radio to CH ${best24Channel} (scored cleanest in this scan).`,
    });
  }

  const sameChannelNeighbours = own24
    ? scan.accessPoints.filter(
        (ap) => ap.band === '2.4' && ap.channel === own24.channel && ap.ssid !== own24.ssid && ap.rssi > -72,
      ).length
    : 0;
  if (sameChannelNeighbours >= 2) {
    issues.push({
      id: '24-cochannel-congestion',
      severity: 'warning',
      title: 'Co-channel congestion on 2.4 GHz',
      detail: `${sameChannelNeighbours} neighbouring BSSIDs share CH ${own24?.channel} at > -72 dBm. Airtime contention will inflate latency during busy hours.`,
      recommendation: `Switch to CH ${best24Channel} at 20 MHz and keep high-throughput clients on 5 GHz.`,
    });
  }

  if (own && own.band === '5' && isDfsChannel(own.channel)) {
    const activeProfile = getFiveGhzProfile(context.fiveGhzProfile);
    const dfsBlocked = activeProfile.id === 'ID_CONSUMER_58' || activeProfile.id === 'ID_58_STRICT';
    issues.push({
      id: 'dfs-channel',
      severity: dfsBlocked ? 'warning' : 'info',
      title: dfsBlocked ? 'Connected on a channel blocked by the active profile' : 'Connected on a DFS channel',
      detail: `CH ${own.channel} is inside the DFS band (52-144). ${
        dfsBlocked
          ? `It is not permitted under ${activeProfile.shortLabel}; some ISP firmware may still allow it to associate.`
          : 'Radar detection can force a channel move and a brief outage.'
      }`,
      recommendation: dfsBlocked
        ? `Move 5 GHz to CH ${best5Channel} under the ${activeProfile.shortLabel} profile. CH 100-144 is not legal for Indonesian Wi-Fi.`
        : `Prefer CH ${best5Channel} in UNII-1 (36-48) or UNII-3 (149-161) for latency-sensitive work unless DFS is clean.`,
    });
  }

  const noFifth = scan.accessPoints.every((ap) => ap.band !== '5');
  if (noFifth && scan.accessPoints.length > 0) {
    issues.push({
      id: 'no-5ghz',
      severity: 'info',
      title: 'No 5 GHz AP detected',
      detail: 'All visible networks are on 2.4 GHz. The 5 GHz radio may be disabled or the adapter is scanning conservatively.',
      recommendation: 'Enable the 5 GHz radio on the router and separate the SSIDs so this device can pin itself to UNII-1/UNII-3.',
    });
  }

  if (own && own.channelUtilization !== null && own.channelUtilization > 60) {
    issues.push({
      id: 'high-airtime',
      severity: 'critical',
      title: 'High channel airtime utilisation',
      detail: `The AP reports ${own.channelUtilization}% channel utilisation via BSS Load. Service will feel degraded even with strong signal.`,
      recommendation: 'Shift traffic to 5 GHz, reduce 2.4 GHz channel width, and cap background sync on IoT devices.',
    });
  }

  if (context.gatewayMs !== null && context.gatewayMs !== undefined && context.gatewayMs > 10) {
    issues.push({
      id: 'slow-gateway',
      severity: context.gatewayMs > 30 ? 'critical' : 'warning',
      title: 'High gateway latency',
      detail: `Local gateway RTT is ${context.gatewayMs.toFixed(1)} ms (healthy < 5 ms). This usually means WiFi retries or router CPU pressure, not ISP congestion.`,
      recommendation: 'Test from the same room as the AP, then from another room. If only far rooms are slow, fix coverage; if everywhere, reboot/upgrade the router.',
    });
  }

  if (context.internetMs !== null && context.internetMs !== undefined && context.internetMs > 100) {
    issues.push({
      id: 'slow-internet',
      severity: context.internetMs > 250 ? 'critical' : 'warning',
      title: 'High internet latency',
      detail: `WAN RTT is ${context.internetMs.toFixed(1)} ms (healthy < 50 ms). Gateway latency is separate; a wide gap points upstream.`,
      recommendation: 'Run the bufferbloat test and DNS benchmark, then open an ISP ticket with the exported report if peak-hour trends repeat.',
    });
  }

  if (context.packetLossPct !== null && context.packetLossPct !== undefined && context.packetLossPct > 2) {
    issues.push({
      id: 'packet-loss',
      severity: 'critical',
      title: 'Packet loss exceeds 2%',
      detail: `${context.packetLossPct.toFixed(1)}% ICMP loss to the internet. Video calls will freeze and TCP throughput will collapse under retransmits.`,
      recommendation: 'Check coax/ONT cabling, rerun from a wired port, and escalate to the ISP with the exported report if loss persists.',
    });
  }

  if (context.jitterMs !== null && context.jitterMs !== undefined && context.jitterMs > 10) {
    issues.push({
      id: 'high-jitter',
      severity: 'warning',
      title: 'High jitter',
      detail: `Jitter is ${context.jitterMs.toFixed(1)} ms (RFC 3550). Voice/video jitter buffers will grow and add mouth-to-ear delay.`,
      recommendation: 'Enable SQM/QoS on the router, prefer 5 GHz, and isolate large uploads from the call device.',
    });
  }

  if (context.dnsMs !== null && context.dnsMs !== undefined && context.dnsMs > 45) {
    issues.push({
      id: 'slow-dns',
      severity: 'warning',
      title: 'Slow DNS resolution',
      detail: `System DNS median is ${context.dnsMs.toFixed(0)} ms. Every new connection waits on this lookup; slow DNS feels like slow internet.`,
      recommendation: 'Switch the router DNS to Cloudflare 1.1.1.1 / 1.0.0.1 or Google 8.8.8.8 / 8.8.4.4, or enable DoH on the router.',
    });
  }

  if (context.bufferbloatGrade && ['C', 'D', 'F'].includes(context.bufferbloatGrade.toUpperCase()[0] ?? '')) {
    issues.push({
      id: 'bufferbloat',
      severity: 'warning',
      title: 'Bufferbloat detected under load',
      detail: `Bufferbloat grade is ${context.bufferbloatGrade}. Latency spikes when the link saturates, causing call freezes during uploads.`,
      recommendation: 'Enable SQM (cake/fq_codel) or Adaptive QoS on the router and cap WAN bandwidth to ~90% of the measured rate.',
    });
  }

  const ownStandard = own?.standard ?? scan.interface?.standard ?? 'unknown';
  if (ownStandard === '802.11n' || ownStandard === '802.11ac' || ownStandard === 'unknown') {
    issues.push({
      id: 'legacy-phy',
      severity: 'info',
      title: 'Legacy PHY on the current link',
      detail: `The current association is ${ownStandard === 'unknown' ? 'an unidentified standard' : ownStandard}. Modern APs can use OFDMA, MU-MIMO and WPA3.`,
      recommendation: 'If the router supports Wi-Fi 6/6E, enable 802.11ax mode and match channel width to the band plan.',
    });
  }

  for (const finding of security.findings) {
    if (finding.severity === 'info') continue;
    if (issues.some((issue) => issue.id === finding.id)) continue;
    issues.push({
      id: `security-${finding.id}`,
      severity: finding.severity,
      title: finding.title,
      detail: finding.detail,
      recommendation: finding.recommendation,
    });
  }

  const order: Record<WifiIssue['severity'], number> = { critical: 0, warning: 1, info: 2 };
  return issues.sort((a, b) => order[a.severity] - order[b.severity]);
}

function recommendedStandard(accessPoints: AccessPoint[]): WifiStandard {
  if (accessPoints.some((ap) => ap.standard === '802.11be')) return '802.11be';
  if (accessPoints.some((ap) => ap.standard === '802.11ax')) return '802.11ax';
  if (accessPoints.some((ap) => ap.standard === '802.11ac')) return '802.11ac';
  return '802.11ax';
}

/**
 * Full analysis pipeline: channel scoring, issue detection, security audit and
 * health scoring. Pure and deterministic so it is used by both API routes and
 * the browser (for instant re-scoring when diagnostics land).
 */
export function analyzeScan(scan: ScanResult, context: DiagnosticsContext = {}): OptimizationReport {
  const own = connectedAp(scan);
  // Exclude the connected BSSID and every BSSID sharing its SSID (mesh nodes /
  // extenders) from congestion and 80→40→20 MHz fallback calculations.
  const exclude = ownBssids(scan);
  const security = auditSecurity(scan.accessPoints);
  const best24 = recommend24(scan.accessPoints, exclude);
  const best5 = recommend5(scan.accessPoints, exclude, context.fiveGhzProfile);
  const congestion = congestionScoreFor(scan, own);
  const rssi = own?.rssi ?? scan.interface?.rssi ?? null;
  const health = computeHealthScore({
    rssi,
    congestion,
    gatewayMs: context.gatewayMs ?? null,
    internetMs: context.internetMs ?? null,
    jitterMs: context.jitterMs ?? null,
    packetLossPct: context.packetLossPct ?? null,
    securityScore: security.score,
  });
  const issues = buildIssues(scan, security, context, best24.channel, best5.channel);

  return {
    healthScore: health.score,
    healthLabel: health.label,
    healthFactors: health.factors,
    best24,
    best5,
    issues,
    security,
    currentRssi: rssi,
    noiseFloorDbm: noiseFloorFor(scan.accessPoints),
    phyRateMbps: scan.interface?.txRateMbps ?? own?.phyRateMbps ?? null,
    recommendedStandard: recommendedStandard(scan.accessPoints),
    recommendedSecurity:
      security.wpa3Count > 0 || security.legacyCount > 0
        ? 'WPA3-SAE with WPA2-AES fallback for legacy clients'
        : 'WPA2-AES (CCMP) now; migrate to WPA3-SAE when clients allow',
  };
}

export { recommend24, recommend5, scoreChannel };



