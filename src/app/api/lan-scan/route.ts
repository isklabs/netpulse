import { NextResponse } from 'next/server';
import { parseMode } from '@/lib/api-utils';
import { demoLanScan } from '@/lib/demo';
import { markDeviceKnown } from '@/lib/known-devices';
import { scanLan } from '@/lib/lan-scanner';
import { normalizeMac } from '@/lib/wifi-utils';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 120;

export async function GET(request: Request): Promise<NextResponse> {
  const mode = parseMode(request);
  try {
    if (mode === 'demo') return NextResponse.json(demoLanScan());
    return NextResponse.json(await scanLan());
  } catch (error) {
    return NextResponse.json(
      {
        error: 'LAN scan failed',
        detail: error instanceof Error ? error.message : String(error),
        action: 'Ensure ICMP/ARP are permitted on this network, or use Demo Mode.',
      },
      { status: 500 },
    );
  }
}

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const body = (await request.json().catch(() => ({}))) as { action?: string; mac?: string; label?: string };
    if (body.action === 'trust' && typeof body.mac === 'string') {
      const mac = normalizeMac(body.mac);
      if (!/^[0-9A-F]{2}(?::[0-9A-F]{2}){5}$/.test(mac)) {
        return NextResponse.json({ error: 'Invalid MAC address' }, { status: 400 });
      }
      const known = await markDeviceKnown(mac, body.label ?? null);
      return NextResponse.json({ ok: true, count: known.devices.length, mac });
    }
    return NextResponse.json({ error: 'Unsupported action. Use {"action":"trust","mac":"..."}.' }, { status: 400 });
  } catch (error) {
    return NextResponse.json(
      { error: 'Failed to update known devices', detail: error instanceof Error ? error.message : String(error) },
      { status: 500 },
    );
  }
}
