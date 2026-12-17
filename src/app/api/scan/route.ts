import { NextResponse } from 'next/server';
import { parseFiveGhzProfileParam, parseMode } from '@/lib/api-utils';
import { classifyConnectionContext, inferInterfaceType } from '@/lib/connection-context';
import { demoGateway, demoScan } from '@/lib/demo';
import { getGatewayInfo } from '@/lib/network-info';
import { analyzeScan } from '@/lib/optimizer';
import type { ScanResult } from '@/lib/types';
import { startTrendMonitor } from '@/lib/trend-monitor';
import { scanWifi } from '@/lib/wifi-scanner';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(request: Request): Promise<NextResponse> {
  const mode = parseMode(request);
  const fiveGhzProfile = parseFiveGhzProfileParam(request);
  try {
    const scan: ScanResult = mode === 'demo' ? demoScan() : await scanWifi();
    const gateway = mode === 'demo' ? demoGateway() : await getGatewayInfo(scan.interface?.ssid ?? null);
    if (scan.interface) {
      scan.interface.ipv4 = gateway.localIp ?? scan.interface.ipv4;
      const own = scan.accessPoints.find((ap) => ap.connected);
      if (own) {
        scan.interface.rssi = scan.interface.rssi ?? own.rssi;
        scan.interface.band = scan.interface.band ?? own.band;
        scan.interface.channel = scan.interface.channel ?? own.channel;
        scan.interface.widthMhz = scan.interface.widthMhz ?? own.widthMhz;
      }
    }
    const analysis = analyzeScan(scan, { fiveGhzProfile });
    const connectedAp = scan.accessPoints.find((ap) => ap.connected);
    const wifiConnected = scan.interface?.state.toLowerCase() === 'connected';
    const connectionContext = classifyConnectionContext({
      gatewayIp: gateway.ip,
      bssid: scan.interface?.bssid ?? connectedAp?.bssid ?? null,
      interfaceType: inferInterfaceType({
        interfaceName: gateway.interfaceName,
        wifiConnected,
        wifiInterfacePresent: scan.interface !== null,
      }),
      wifiScanAvailable: wifiConnected,
    });
    if (mode === 'live') startTrendMonitor();
    return NextResponse.json({ scan, gateway, analysis, fiveGhzProfile, connectionContext });
  } catch (error) {
    return NextResponse.json(
      {
        error: 'WiFi scan failed',
        detail: error instanceof Error ? error.message : String(error),
        action: 'Verify Location Services / NetworkManager, then retry. Demo Mode is always available.',
      },
      { status: 500 },
    );
  }
}

export const POST = GET;
