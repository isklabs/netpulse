import { runCommand } from '@/lib/exec';
import { parseInteger, parseMode } from '@/lib/api-utils';
import { demoTelemetrySample } from '@/lib/demo-extras';
import { getGatewayInfo } from '@/lib/network-info';
import { computeHealthScore } from '@/lib/optimizer';
import { findGatewayMac, parseArpTable } from '@/lib/parsers/arp';
import { pingHost } from '@/lib/ping';
import type { TelemetryAlert, TelemetryFrame, TelemetrySample, WifiInterfaceInfo } from '@/lib/types';
import { getWifiInterface } from '@/lib/wifi-scanner';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
// Vercel Pro rejects values above 1800s (Hobby caps at 300s). Browsers reconnect
// EventSource automatically when a long-lived SSE function hits this limit.
export const maxDuration = 1800;

function buildAlerts(sample: TelemetrySample): TelemetryAlert[] {
  const alerts: TelemetryAlert[] = [];
  const now = Date.now();
  if (sample.lossPct !== null && sample.lossPct > 2) {
    alerts.push({
      id: 'packet-loss',
      severity: sample.lossPct > 10 ? 'critical' : 'warning',
      title: `Packet loss ${sample.lossPct.toFixed(1)}%`,
      detail: 'Loss above 2% breaks video calls and triggers TCP retransmits. Check the local link before blaming the ISP.',
      ts: now,
    });
  }
  if (sample.internetMs !== null && sample.internetMs > 150) {
    alerts.push({
      id: 'wan-latency',
      severity: sample.internetMs > 300 ? 'critical' : 'warning',
      title: `Internet latency spike ${Math.round(sample.internetMs)} ms`,
      detail: 'WAN RTT is elevated. Compare with gateway RTT to separate WiFi retries from upstream congestion.',
      ts: now,
    });
  }
  if (sample.gatewayMs !== null && sample.gatewayMs > 20) {
    alerts.push({
      id: 'gateway-latency',
      severity: 'warning',
      title: `Gateway latency ${Math.round(sample.gatewayMs)} ms`,
      detail: 'The local router is slow to answer — likely WiFi retries, airtime contention or router CPU load.',
      ts: now,
    });
  }
  if (sample.jitterMs !== null && sample.jitterMs > 15) {
    alerts.push({
      id: 'jitter',
      severity: 'warning',
      title: `Jitter ${sample.jitterMs.toFixed(1)} ms`,
      detail: 'Jitter above 15 ms causes robotic audio and video stutter. Prefer 5 GHz and enable QoS.',
      ts: now,
    });
  }
  if (sample.rssi !== null && sample.rssi < -70) {
    alerts.push({
      id: 'weak-rssi',
      severity: sample.rssi < -78 ? 'critical' : 'warning',
      title: `Weak signal ${sample.rssi} dBm`,
      detail: 'You are entering a dead zone. Move closer to the AP or add a mesh node with wired backhaul.',
      ts: now,
    });
  }
  return alerts;
}

async function liveSample(gatewayIp: string | null): Promise<{ sample: TelemetrySample; iface: WifiInterfaceInfo | null }> {
  const [iface, gatewayPing, internetPing] = await Promise.all([
    getWifiInterface(),
    gatewayIp ? pingHost(gatewayIp, 2) : Promise.resolve(null),
    pingHost('1.1.1.1', 2),
  ]);
  const health = computeHealthScore({
    rssi: iface?.rssi ?? null,
    congestion: 80,
    gatewayMs: gatewayPing?.avgMs ?? null,
    internetMs: internetPing.avgMs,
    jitterMs: internetPing.jitterMs,
    packetLossPct: internetPing.lossPct,
    securityScore: 85,
  });
  return {
    iface,
    sample: {
      ts: Date.now(),
      rssi: iface?.rssi ?? null,
      gatewayMs: gatewayPing?.avgMs ?? null,
      internetMs: internetPing.avgMs,
      jitterMs: internetPing.jitterMs,
      lossPct: internetPing.lossPct,
      healthScore: health.score,
      mode: 'live',
      bssid: iface?.bssid ?? null,
      ssid: iface?.ssid ?? null,
      band: iface?.band ?? null,
      linkSpeedMbps: iface?.txRateMbps ?? iface?.rxRateMbps ?? null,
    },
  };
}

/**
 * Server-Sent Events telemetry stream. Each frame contains a live RSSI /
 * gateway / internet sample plus threshold alerts. Low overhead by design:
 * one short ping burst per interval, no scanning.
 */
export async function GET(request: Request): Promise<Response> {
  const mode = parseMode(request);
  const intervalMs = parseInteger(request, 'interval', 2500, 1200, 10_000);
  const encoder = new TextEncoder();
  let closed = false;
  let gatewayIp: string | null = null;
  let gatewayBaselineMac: string | null = null;
  let helloInterface: WifiInterfaceInfo | null = null;

  if (mode === 'live') {
    try {
      const [gateway, iface] = await Promise.all([getGatewayInfo(), getWifiInterface()]);
      gatewayIp = gateway.ip;
      gatewayBaselineMac = gateway.mac;
      helloInterface = iface;
    } catch {
      gatewayIp = null;
    }
  }

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (frame: TelemetryFrame): void => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(frame)}\n\n`));
        } catch {
          closed = true;
        }
      };

      request.signal.addEventListener('abort', () => {
        closed = true;
        try {
          controller.close();
        } catch {
          // already closed
        }
      });

      send({
        type: 'hello',
        interface: helloInterface,
        message:
          mode === 'demo'
            ? 'Demo telemetry stream active — synthetic RSSI and latency walk values.'
            : `Live telemetry streaming every ${intervalMs / 1000}s to ${gatewayIp ?? 'gateway unavailable'} and 1.1.1.1.`,
      });

      let previous: TelemetrySample | null = null;
      let tick = 0;
      while (!closed) {
        try {
          if (mode === 'demo') {
            previous = demoTelemetrySample(previous);
            send({ type: 'telemetry', sample: previous, alerts: buildAlerts(previous) });
          } else {
            const { sample, iface } = await liveSample(gatewayIp);
            previous = sample;
            send({ type: 'telemetry', sample, alerts: buildAlerts(sample), interface: iface ?? undefined });
          }
        } catch (error) {
          send({
            type: 'alert',
            alerts: [
              {
                id: 'stream-error',
                severity: 'warning',
                title: 'Telemetry sample failed',
                detail: error instanceof Error ? error.message : String(error),
                ts: Date.now(),
              },
            ],
          });
        }

        tick += 1;
        if (mode === 'live' && gatewayIp && gatewayBaselineMac && tick % 10 === 0) {
          try {
            const arp = await runCommand('arp', ['-a'], { timeoutMs: 5000 });
            const currentMac = findGatewayMac(parseArpTable(arp.stdout), gatewayIp);
            if (currentMac && currentMac !== gatewayBaselineMac) {
              send({
                type: 'alert',
                alerts: [
                  {
                    id: 'gateway-mac-change',
                    severity: 'critical',
                    title: 'Gateway MAC changed during this session',
                    detail: `Expected ${gatewayBaselineMac}, saw ${currentMac}. Could indicate ARP spoofing, a rogue AP or a router swap.`,
                    ts: Date.now(),
                  },
                ],
              });
            }
          } catch {
            // ARP polling is best-effort; keep the telemetry stream alive.
          }
        }

        await new Promise((resolve) => setTimeout(resolve, intervalMs));
      }
      try {
        controller.close();
      } catch {
        // noop
      }
    },
    cancel() {
      closed = true;
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}

