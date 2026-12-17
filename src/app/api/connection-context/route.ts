import { NextResponse } from 'next/server';
import { parseMode } from '@/lib/api-utils';
import { classifyConnectionContext, inferInterfaceType } from '@/lib/connection-context';
import { detectLiveConnectionContext } from '@/lib/connection-context-server';
import { demoGateway, demoScan } from '@/lib/demo';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request): Promise<NextResponse> {
  const mode = parseMode(request);
  try {
    if (mode === 'demo') {
      const scan = demoScan();
      const gateway = demoGateway();
      const connectedAp = scan.accessPoints.find((ap) => ap.connected);
      const connectionContext = classifyConnectionContext({
        gatewayIp: gateway.ip,
        bssid: scan.interface?.bssid ?? connectedAp?.bssid ?? null,
        interfaceType: inferInterfaceType({
          interfaceName: gateway.interfaceName,
          wifiConnected: true,
          wifiInterfacePresent: scan.interface !== null,
        }),
        wifiScanAvailable: true,
      });
      return NextResponse.json({ connectionContext });
    }
    const connectionContext = await detectLiveConnectionContext();
    return NextResponse.json({ connectionContext });
  } catch (error) {
    return NextResponse.json(
      {
        error: 'Connection context check failed',
        detail: error instanceof Error ? error.message : String(error),
      },
      { status: 500 },
    );
  }
}
