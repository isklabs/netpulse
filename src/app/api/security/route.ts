import { NextResponse } from 'next/server';
import { parseMode } from '@/lib/api-utils';
import { demoGateway } from '@/lib/demo';
import { demoSecurity } from '@/lib/demo-extras';
import { getGatewayInfo } from '@/lib/network-info';
import { isPublicDemoMode } from '@/lib/public-demo';
import { getSecuritySnapshot, resetGatewayBaseline } from '@/lib/security';
import { scanWifi } from '@/lib/wifi-scanner';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 90;

export async function GET(request: Request): Promise<NextResponse> {
  const mode = parseMode(request);
  try {
    if (mode === 'demo') {
      return NextResponse.json({ security: demoSecurity(), gateway: demoGateway(), warnings: [] });
    }
    const scan = await scanWifi();
    const iface = scan.interface;
    const gateway = await getGatewayInfo(iface?.ssid ?? null);
    const security = await getSecuritySnapshot(scan, gateway, iface);
    return NextResponse.json({ security, gateway, warnings: scan.warnings });
  } catch (error) {
    return NextResponse.json(
      {
        error: 'Security audit failed',
        detail: error instanceof Error ? error.message : String(error),
        action: 'Retry while connected to WiFi, or use Demo Mode.',
      },
      { status: 500 },
    );
  }
}

export async function POST(request: Request): Promise<NextResponse> {
  if (isPublicDemoMode()) {
    return NextResponse.json(
      {
        error: 'Security mutations are disabled in the public demo',
        detail: 'Reset MAC baseline requires the loopback-only local app.',
      },
      { status: 403 },
    );
  }
  try {
    const body = (await request.json().catch(() => ({}))) as { action?: string };
    if (body.action === 'reset-mac') {
      const gateway = await getGatewayInfo();
      await resetGatewayBaseline(gateway);
      return NextResponse.json({ ok: true, gatewayMac: gateway.mac, gatewayIp: gateway.ip });
    }
    return NextResponse.json({ error: 'Unsupported action. Use {"action":"reset-mac"}.' }, { status: 400 });
  } catch (error) {
    return NextResponse.json(
      { error: 'Security action failed', detail: error instanceof Error ? error.message : String(error) },
      { status: 500 },
    );
  }
}
