import { createSocket } from 'node:dgram';
import { randomBytes } from 'node:crypto';
import { benchmarkDns } from './dns-benchmark';
import { pingHost } from './ping';
import { probeTcp, runCommand } from './exec';
import { PROBE_TIMEOUT_MS, createProbeAbort } from './probe-control';
import type {
  BufferbloatResult,
  CafeReadinessResult,
  CaptivePortalResult,
  ConnectionContext,
  PingSummary,
  PortProbeResult,
  ScanWarning,
  SpeedDiagnostics,
} from './types';

const CONNECTIVITY_URL = 'http://connectivitycheck.gstatic.com/generate_204';
const SPEEDTEST_DOWN = 'https://speed.cloudflare.com/__down?bytes=';
const SPEEDTEST_UP = 'https://speed.cloudflare.com/__up';

export async function getMtu(interfaceName: string | null): Promise<number | null> {
  if (process.platform === 'win32') {
    const result = await runCommand('netsh', ['interface', 'ipv4', 'show', 'subinterfaces'], { timeoutMs: 5000 });
    for (const line of result.stdout.split(/\r?\n/)) {
      const match = /^\s*(\d+)\s+\d+\s+\d+\s+(.+)$/.exec(line);
      if (!match) continue;
      if (!interfaceName || (match[2] ?? '').toLowerCase().includes(interfaceName.toLowerCase())) {
        return Number.parseInt(match[1] ?? '', 10) || null;
      }
    }
    return null;
  }
  if (process.platform === 'darwin' && interfaceName) {
    const result = await runCommand('ifconfig', [interfaceName], { timeoutMs: 4000 });
    const match = /mtu\s+(\d+)/.exec(result.stdout);
    return match ? Number.parseInt(match[1] ?? '', 10) : null;
  }
  const result = await runCommand('ip', ['link', 'show'], { timeoutMs: 4000 });
  const match = /mtu\s+(\d+)/.exec(result.stdout);
  return match ? Number.parseInt(match[1] ?? '', 10) : null;
}

export async function getPublicIp(signal?: AbortSignal): Promise<string | null> {
  const abort = createProbeAbort(signal, 4000);
  try {
    const response = await fetch('https://api.ipify.org?format=json', {
      signal: abort.signal,
      cache: 'no-store',
    });
    if (!response.ok) return null;
    const payload = (await response.json()) as { ip?: unknown };
    return typeof payload.ip === 'string' ? payload.ip : null;
  } catch {
    return null;
  } finally {
    abort.cleanup();
  }
}

/**
 * Probe the standard Android/Chrome captive-portal check. A 204 means traffic
 * reached the internet unmodified; any other response indicates interception.
 */
export async function detectCaptivePortal(signal?: AbortSignal): Promise<CaptivePortalResult> {
  const abort = createProbeAbort(signal, 5000);
  try {
    const response = await fetch(CONNECTIVITY_URL, {
      redirect: 'manual',
      cache: 'no-store',
      signal: abort.signal,
      headers: { 'cache-control': 'no-cache' },
    });
    const status = response.status;
    if (status === 204) {
      return {
        detected: false,
        status: 'open',
        httpStatus: status,
        portalUrl: null,
        detail: 'generate_204 returned HTTP 204 — no captive portal is intercepting traffic.',
      };
    }
    if (status >= 300 && status < 400) {
      return {
        detected: true,
        status: 'portal',
        httpStatus: status,
        portalUrl: response.headers.get('location') ?? CONNECTIVITY_URL,
        detail: `HTTP ${status} redirect — a captive portal is likely intercepting traffic.`,
      };
    }
    if (status >= 200 && status < 300) {
      return {
        detected: true,
        status: 'portal',
        httpStatus: status,
        portalUrl: CONNECTIVITY_URL,
        detail: `HTTP ${status} instead of 204 — a login portal or proxy is returning content.`,
      };
    }
    return {
      detected: true,
      status: 'blocked',
      httpStatus: status,
      portalUrl: null,
      detail: `Connectivity check returned HTTP ${status}; internet access appears blocked.`,
    };
  } catch (error) {
    const detail = signal?.aborted
      ? 'Captive-portal probe cancelled.'
      : abort.didTimeout()
        ? 'Captive-portal probe timed out after 5 seconds.'
        : `Connectivity probe failed (${error instanceof Error ? error.name : 'error'}). The network may block plain HTTP or DNS.`;
    return {
      detected: false,
      status: 'blocked',
      httpStatus: null,
      portalUrl: null,
      detail,
    };
  } finally {
    abort.cleanup();
  }
}

/**
 * RFC 5389 STUN binding request. Verifies that UDP egress works for WebRTC.
 */
export function probeStun(
  host = 'stun.l.google.com',
  port = 19302,
  timeoutMs = 2000,
  signal?: AbortSignal,
): Promise<PortProbeResult> {
  return new Promise((resolve) => {
    const started = Date.now();
    const socket = createSocket('udp4');
    const transactionId = randomBytes(12);
    const request = Buffer.alloc(20);
    request.writeUInt16BE(0x0001, 0);
    request.writeUInt16BE(0, 2);
    request.writeUInt32BE(0x2112a442, 4);
    transactionId.copy(request, 8);
    let settled = false;
    const effectiveTimeout = Math.min(Math.max(1, timeoutMs), PROBE_TIMEOUT_MS);
    const onAbort = (): void =>
      finish({
        id: 'stun',
        label: 'WebRTC STUN (UDP 19302)',
        protocol: 'udp',
        host,
        port,
        status: 'unknown',
        latencyMs: null,
        detail: 'STUN probe cancelled or timed out.',
      });
    const finish = (result: PortProbeResult): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      socket.close();
      resolve(result);
    };
    const timer = setTimeout(
      () =>
        finish({
          id: 'stun',
          label: 'WebRTC STUN (UDP 19302)',
          protocol: 'udp',
          host,
          port,
          status: 'blocked',
          latencyMs: null,
          detail: `No STUN response within ${effectiveTimeout} ms — UDP may be filtered (video calls will fall back to TURN relays).`,
        }),
      effectiveTimeout,
    );
    if (signal) {
      if (signal.aborted) {
        onAbort();
        return;
      }
      signal.addEventListener('abort', onAbort, { once: true });
    }
    socket.once('error', (error) =>
      finish({
        id: 'stun',
        label: 'WebRTC STUN (UDP 19302)',
        protocol: 'udp',
        host,
        port,
        status: 'unknown',
        latencyMs: null,
        detail: `STUN socket error: ${error.message}`,
      }),
    );
    socket.once('message', (message) => {
      const valid = message.length >= 20 && message.readUInt32BE(4) === 0x2112a442;
      finish({
        id: 'stun',
        label: 'WebRTC STUN (UDP 19302)',
        protocol: 'udp',
        host,
        port,
        status: valid ? 'open' : 'unknown',
        latencyMs: valid ? Date.now() - started : null,
        detail: valid
          ? 'STUN binding response received — Zoom / Google Meet can negotiate media directly.'
          : 'UDP response was not a valid STUN message; UDP egress may still work.',
      });
    });
    socket.send(request, port, host, (error) => {
      if (error) {
        finish({
          id: 'stun',
          label: 'WebRTC STUN (UDP 19302)',
          protocol: 'udp',
          host,
          port,
          status: 'unknown',
          latencyMs: null,
          detail: `STUN send failed: ${error.message}`,
        });
      }
    });
  });
}

export async function testCafeReadiness(full: boolean, signal?: AbortSignal): Promise<CafeReadinessResult> {
  const [stun, ssh, https, openvpnTcp, pptp] = await Promise.all([
    probeStun(undefined, undefined, 2000, signal),
    probeTcp('portquiz.net', 22, 2500, signal),
    probeTcp('1.1.1.1', 443, 2500, signal),
    probeTcp('portquiz.net', 1194, 2500, signal),
    probeTcp('portquiz.net', 1723, 2500, signal),
  ]);

  const toPort = (
    id: string,
    label: string,
    protocol: 'tcp' | 'udp',
    host: string,
    port: number,
    result: { open: boolean; latencyMs: number | null; detail: string },
  ): PortProbeResult => ({
    id,
    label,
    protocol,
    host,
    port,
    status: result.open ? 'open' : 'blocked',
    latencyMs: result.latencyMs,
    detail: result.detail,
  });

  const ports: PortProbeResult[] = [
    toPort('ssh', 'SSH (outbound TCP 22)', 'tcp', 'portquiz.net', 22, ssh),
    toPort('https', 'HTTPS (TCP 443 baseline)', 'tcp', '1.1.1.1', 443, https),
    toPort('openvpn', 'OpenVPN TCP fallback (1194)', 'tcp', 'portquiz.net', 1194, openvpnTcp),
    toPort('pptp', 'PPTP (TCP 1723, legacy)', 'tcp', 'portquiz.net', 1723, pptp),
    {
      id: 'wireguard',
      label: 'WireGuard / OpenVPN UDP',
      protocol: 'udp',
      host: stun.host,
      port: 51820,
      status: stun.status === 'open' ? 'open' : 'unknown',
      latencyMs: null,
      detail:
        stun.status === 'open'
          ? 'UDP egress is confirmed via STUN; individual VPN UDP ports are not probed, but the tunnel should negotiate.'
          : 'UDP egress could not be confirmed. Expect VPN handshakes to fail; try TCP 443 fallback.',
    },
  ];

  const notes: string[] = [];
  let score = 100;
  if (stun.status !== 'open') {
    score -= 30;
    notes.push('WebRTC STUN failed — video calls may relay through TURN with higher latency.');
  } else {
    notes.push(`STUN reachable in ${stun.latencyMs ?? '—'} ms — Zoom / Meet can use direct media paths.`);
  }
  if (!https.open) {
    score -= 25;
    notes.push('Outbound TCP 443 failed — the portal firewall is blocking HTTPS or DNS is broken.');
  }
  if (!ssh.open) {
    score -= 10;
    notes.push('Outbound SSH (22) is filtered by this network. Use HTTPS-based git remotes or a VPN.');
  }
  if (!openvpnTcp.open) {
    score -= 10;
    notes.push('TCP 1194 is blocked. Use OpenVPN over TCP 443 or WireGuard if your provider supports it.');
  }
  if (pptp.open) {
    notes.push('PPTP is reachable — but it is cryptographically broken. Do not use it for privacy.');
  }
  if (!full) {
    notes.push('Upload speed / jitter not measured in quick mode — run Full diagnostics for cafe call readiness.');
  }

  const ready = stun.status === 'open' && https.open;
  const verdict: CafeReadinessResult['verdict'] = ready ? (score >= 80 ? 'ready' : 'degraded') : score >= 50 ? 'degraded' : 'not-ready';
  return {
    verdict,
    score: Math.max(0, Math.min(100, score)),
    stun,
    ports,
    uploadMbps: null,
    jitterMs: null,
    notes,
  };
}

async function measureDownload(
  bytes: number,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<{ mbps: number | null; latencyMs: number }> {
  const abort = createProbeAbort(signal, Math.min(timeoutMs, PROBE_TIMEOUT_MS));
  const started = Date.now();
  try {
    const pingsPromise = (async (): Promise<number> => {
      await new Promise((resolve) => setTimeout(resolve, 250));
      if (abort.signal.aborted) return 0;
      const summary = await pingHost('1.1.1.1', 4, {
        signal: abort.signal,
        timeoutMs: Math.min(8000, PROBE_TIMEOUT_MS),
      });
      return summary.avgMs ?? 0;
    })();
    const response = await fetch(`${SPEEDTEST_DOWN}${bytes}`, { signal: abort.signal, cache: 'no-store' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const buffer = await response.arrayBuffer();
    const elapsedSeconds = (Date.now() - started) / 1000;
    const loadedLatency = await pingsPromise;
    return {
      mbps: elapsedSeconds > 0.15 ? Math.round(((buffer.byteLength * 8) / elapsedSeconds / 1_000_000) * 10) / 10 : null,
      latencyMs: loadedLatency,
    };
  } catch {
    return { mbps: null, latencyMs: 0 };
  } finally {
    abort.cleanup();
  }
}

async function measureUpload(
  bytes: number,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<{ mbps: number | null; latencyMs: number }> {
  const abort = createProbeAbort(signal, Math.min(timeoutMs, PROBE_TIMEOUT_MS));
  const payload = Buffer.alloc(bytes, 0x5a);
  const started = Date.now();
  try {
    const pingsPromise = (async (): Promise<number> => {
      await new Promise((resolve) => setTimeout(resolve, 250));
      if (abort.signal.aborted) return 0;
      const summary = await pingHost('1.1.1.1', 4, {
        signal: abort.signal,
        timeoutMs: Math.min(8000, PROBE_TIMEOUT_MS),
      });
      return summary.avgMs ?? 0;
    })();
    const response = await fetch(SPEEDTEST_UP, {
      method: 'POST',
      body: payload,
      signal: abort.signal,
      cache: 'no-store',
      headers: { 'content-type': 'application/octet-stream' },
    });
    await response.arrayBuffer();
    const elapsedSeconds = (Date.now() - started) / 1000;
    const loadedLatency = await pingsPromise;
    return {
      mbps: response.ok && elapsedSeconds > 0.2 ? Math.round(((bytes * 8) / elapsedSeconds / 1_000_000) * 10) / 10 : null,
      latencyMs: loadedLatency,
    };
  } catch {
    return { mbps: null, latencyMs: 0 };
  } finally {
    abort.cleanup();
  }
}

function bufferbloatGrade(increaseMs: number | null): string {
  if (increaseMs === null) return '—';
  if (increaseMs <= 5) return 'A+';
  if (increaseMs <= 30) return 'A';
  if (increaseMs <= 60) return 'B';
  if (increaseMs <= 100) return 'C';
  if (increaseMs <= 200) return 'D';
  return 'F';
}

/** Measure loaded latency while saturating download + upload. */
export async function measureBufferbloat(
  idleLatencyMs: number | null,
  full: boolean,
  signal?: AbortSignal,
): Promise<BufferbloatResult> {
  const downloadBytes = full ? 20_000_000 : 4_000_000;
  const uploadBytes = full ? 4_000_000 : 1_000_000;
  if (signal?.aborted) {
    return {
      grade: '—',
      idleLatencyMs,
      downloadLatencyMs: null,
      uploadLatencyMs: null,
      downloadIncreaseMs: null,
      uploadIncreaseMs: null,
      downloadMbps: null,
      uploadMbps: null,
      message: 'Load-latency test cancelled or timed out before completion.',
    };
  }
  const [download, upload] = await Promise.all([
    measureDownload(downloadBytes, full ? PROBE_TIMEOUT_MS : 10_000, signal),
    measureUpload(uploadBytes, full ? PROBE_TIMEOUT_MS : 10_000, signal),
  ]);

  const downloadIncrease =
    idleLatencyMs !== null && download.latencyMs > 0 ? Math.round((download.latencyMs - idleLatencyMs) * 10) / 10 : null;
  const uploadIncrease =
    idleLatencyMs !== null && upload.latencyMs > 0 ? Math.round((upload.latencyMs - idleLatencyMs) * 10) / 10 : null;
  const worstIncrease =
    downloadIncrease === null && uploadIncrease === null
      ? null
      : Math.max(downloadIncrease ?? 0, uploadIncrease ?? 0);
  const cancelled = signal?.aborted === true;
  const grade = cancelled ? '—' : bufferbloatGrade(worstIncrease);
  const message = cancelled
    ? 'Load-latency test cancelled or timed out before completion.'
    : grade === '—'
      ? 'Load test could not complete (Cloudflare speed endpoints blocked, or no idle baseline). Bufferbloat grade unavailable.'
      : worstIncrease !== null && worstIncrease > 60
        ? `Latency rises ${worstIncrease.toFixed(0)} ms under load. Enable SQM (cake/fq_codel) or Adaptive QoS and cap WAN bandwidth to ~90% of the plan.`
        : worstIncrease !== null && worstIncrease > 30
          ? `Moderate bufferbloat (+${worstIncrease.toFixed(0)} ms). SQM will noticeably stabilise video calls during uploads.`
          : `Latency rises only ${worstIncrease?.toFixed(0) ?? 0} ms under load — the link handles saturation well. Grade ${grade}.`;

  return {
    grade,
    idleLatencyMs,
    downloadLatencyMs: download.latencyMs > 0 ? download.latencyMs : null,
    uploadLatencyMs: upload.latencyMs > 0 ? upload.latencyMs : null,
    downloadIncreaseMs: downloadIncrease,
    uploadIncreaseMs: uploadIncrease,
    downloadMbps: download.mbps,
    uploadMbps: upload.mbps,
    message,
  };
}

/** Fold measured upload throughput and jitter into the cafe readiness score. */
export function applySpeedToCafe(
  cafe: CafeReadinessResult,
  uploadMbps: number | null,
  jitterMs: number | null,
): CafeReadinessResult {
  const notes = [...cafe.notes];
  let score = cafe.score;
  if (uploadMbps !== null) {
    if (uploadMbps < 3) {
      score -= 25;
      notes.push(`Upload is only ${uploadMbps} Mbps — below the 3 Mbps floor for a stable 1080p call.`);
    } else if (uploadMbps < 8) {
      score -= 10;
      notes.push(`Upload ${uploadMbps} Mbps is marginal for HD video; lower camera resolution if the call stutters.`);
    } else {
      notes.push(`Upload ${uploadMbps} Mbps is sufficient for 1080p conferencing.`);
    }
  }
  if (jitterMs !== null && jitterMs > 10) {
    score -= jitterMs > 30 ? 15 : 5;
    notes.push(`Jitter ${jitterMs.toFixed(1)} ms — raise QoS priority for your call app or move closer to the AP.`);
  }
  score = Math.max(0, Math.min(100, score));
  return {
    ...cafe,
    score,
    uploadMbps,
    jitterMs,
    notes,
    verdict: cafe.verdict === 'not-ready' ? 'not-ready' : score >= 80 ? 'ready' : score >= 50 ? 'degraded' : 'not-ready',
  };
}

export interface DiagnosticsOptions {
  mode: 'live' | 'demo';
  gatewayIp: string | null;
  dnsServers: string[];
  interfaceName: string | null;
  /** Connection context so the recorded diagnostics are tagged by link type. */
  connectionContext?: ConnectionContext | null;
  /** Full mode enables larger load-test payloads and cafe upload scoring. */
  full: boolean;
  /** Skip the bandwidth load test (used when saving a lightweight snapshot). */
  skipBufferbloat?: boolean;
  /** Skip STUN/port probing (used by the background trend monitor). */
  skipCafe?: boolean;
  /** User cancellation signal; aborts all in-flight probes promptly. */
  signal?: AbortSignal;
}

/**
 * Run the full diagnostics suite. Latency/DNS/captive/port probes run in
 * parallel first, then the load-latency test runs in isolation so it does not
 * corrupt idle measurements.
 */
export async function runSpeedDiagnostics(options: DiagnosticsOptions): Promise<SpeedDiagnostics> {
  const started = Date.now();
  const warnings: ScanWarning[] = [];
  const cafeFallback: CafeReadinessResult = {
    verdict: 'unknown',
    score: 0,
    stun: {
      id: 'stun',
      label: 'WebRTC STUN (UDP 19302)',
      protocol: 'udp',
      host: 'stun.l.google.com',
      port: 19302,
      status: 'unknown',
      latencyMs: null,
      detail: 'Port probes were skipped in this lightweight run.',
    },
    ports: [],
    uploadMbps: null,
    jitterMs: null,
    notes: ['Cafe readiness was skipped in this lightweight run.'],
  };

  const signal = options.signal;
  const [gateway, internet, dnsResults, captivePortal, cafeBase, mtu, publicIp] = await Promise.all([
    options.gatewayIp ? pingHost(options.gatewayIp, 5, { signal }) : Promise.resolve(null),
    pingHost('1.1.1.1', 5, { signal }),
    benchmarkDns(options.dnsServers, undefined, signal),
    detectCaptivePortal(signal),
    options.skipCafe ? Promise.resolve(cafeFallback) : testCafeReadiness(options.full, signal),
    getMtu(options.interfaceName),
    getPublicIp(signal),
  ]);

  const bufferbloat =
    options.skipBufferbloat || signal?.aborted
      ? {
          grade: '—',
          idleLatencyMs: internet.avgMs,
          downloadLatencyMs: null,
          uploadLatencyMs: null,
          downloadIncreaseMs: null,
          uploadIncreaseMs: null,
          downloadMbps: null,
          uploadMbps: null,
          message: signal?.aborted
            ? 'Load-latency test cancelled or timed out before completion.'
            : 'Load-latency test skipped. Run Full diagnostics to measure bufferbloat.',
        }
      : await measureBufferbloat(internet.avgMs, options.full, signal);
  const cafeReadiness =
    options.full && !options.skipCafe && !signal?.aborted
      ? applySpeedToCafe(cafeBase, bufferbloat.uploadMbps, internet.jitterMs)
      : cafeBase;

  if (signal?.aborted) {
    warnings.push({
      code: 'diagnostics-cancelled',
      message: 'Diagnostics were cancelled or timed out before every probe completed.',
      action: 'Retry when the connection is responsive, or check whether the target network is blocking probes.',
    });
  }


  if (!gateway) {
    warnings.push({
      code: 'gateway-unresolved',
      message: 'No default gateway was detected, so local-router latency could not be measured.',
      action: 'Check that you are connected to WiFi and that `ipconfig` / `ip route` reports a default gateway.',
    });
  } else if (gateway.lossPct >= 100 || gateway.avgMs === null) {
    warnings.push({
      code: 'gateway-unreachable',
      message: 'The default gateway did not answer ICMP. Some routers rate-limit ping, but this can also indicate a broken local link.',
      action: 'Open the router admin page to confirm it is responsive, or test from a wired connection.',
    });
  }

  if (internet.lossPct >= 50 || internet.avgMs === null) {
    warnings.push({
      code: 'internet-unreachable',
      message: '1.1.1.1 did not respond reliably. Internet latency and loss figures are unreliable.',
      action: 'If you are behind a captive portal, sign in first. Otherwise verify WAN status on the router.',
    });
  }

  if (captivePortal.detected) {
    warnings.push({
      code: 'captive-portal',
      message: 'A captive portal appears to be intercepting traffic. Internet access is not fully open.',
      action: captivePortal.portalUrl
        ? `Sign in at ${captivePortal.portalUrl} before running benchmarks.`
        : 'Open a browser and complete the WiFi login page.',
    });
  }

  const systemDns = dnsResults.find((entry) => entry.isSystem);
  const bestDns = [...dnsResults]
    .filter((entry) => entry.medianMs !== null && !entry.isSystem)
    .sort((a, b) => (a.medianMs ?? 0) - (b.medianMs ?? 0))[0];
  if (systemDns && systemDns.medianMs === null) {
    warnings.push({
      code: 'dns-system-failed',
      message: 'The system resolver failed every benchmark query. DNS may be hijacked or the upstream resolver is down.',
      action: 'Set router DNS to Cloudflare 1.1.1.1 / 1.0.0.1 or Google 8.8.8.8 / 8.8.4.4 and re-run.',
    });
  } else if (
    systemDns &&
    bestDns &&
    systemDns.medianMs !== null &&
    bestDns.medianMs !== null &&
    bestDns.medianMs + 8 < systemDns.medianMs
  ) {
    warnings.push({
      code: 'dns-slow',
      message: `System DNS is ${systemDns.medianMs} ms vs ${bestDns.medianMs} ms for ${bestDns.label}. Switching resolvers would cut lookup latency.`,
      action: `Configure the router with ${bestDns.servers.join(' / ')} (or enable DoH) and flush the DNS cache.`,
    });
  }

  if (mtu !== null && mtu < 1500) {
    warnings.push({
      code: 'mtu-low',
      message: `Interface MTU is ${mtu}, below the standard 1500-byte Ethernet MTU. This can reduce throughput and break some VPNs.`,
      action: 'Set MTU 1500 on the WAN/interface, or 1492 for PPPoE. Verify with a DF-ping test.',
    });
  }

  if (['C', 'D', 'F'].includes(bufferbloat.grade[0] ?? '')) {
    warnings.push({
      code: 'bufferbloat',
      message: `Bufferbloat grade ${bufferbloat.grade} — latency degrades badly under load.`,
      action: 'Enable SQM (cake/fq_codel) or Adaptive QoS on the router and cap bandwidth to ~90% of the measured rate.',
    });
  }

  if (cafeReadiness.verdict === 'not-ready') {
    warnings.push({
      code: 'cafe-not-ready',
      message: 'This network is not ready for video calls or VPN work.',
      action: 'Move closer to the AP, use a personal hotspot, or configure a VPN over TCP 443.',
    });
  }

  return {
    mode: options.mode,
    timestamp: new Date().toISOString(),
    durationMs: Date.now() - started,
    gateway,
    internet,
    dns: dnsResults,
    bufferbloat,
    captivePortal,
    cafeReadiness,
    mtu,
    publicIp,
    connectionKind: options.connectionContext?.kind ?? null,
    gatewayIp: options.gatewayIp ?? options.connectionContext?.gatewayIp ?? null,
    warnings,
  };
}




