import { NextResponse } from 'next/server';
import { parseBoolean, parseMode } from '@/lib/api-utils';
import { detectConnectionContext } from '@/lib/connection-context-server';
import { demoDiagnostics, demoGateway } from '@/lib/demo';
import { runSpeedDiagnostics } from '@/lib/diagnostics';
import { recordDiagnosticsHistory } from '@/lib/diagnostics-store';
import { getGatewayInfo } from '@/lib/network-info';
import { checkDiagnosticsRateLimit, clientKeyFromRequest } from '@/lib/rate-limit';
import { getStorageBackendStatus } from '@/lib/store';
import { getWifiInterface } from '@/lib/wifi-scanner';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 120;

export async function GET(request: Request): Promise<NextResponse> {
  const rate = checkDiagnosticsRateLimit(clientKeyFromRequest(request));
  if (!rate.allowed) {
    return NextResponse.json(
      {
        error: 'Too many diagnostics requests',
        detail: `Rate limit is ${rate.limit} requests per minute. Retry in ${rate.retryAfterSeconds}s to avoid saturating your connection.`,
        retryAfterSeconds: rate.retryAfterSeconds,
      },
      {
        status: 429,
        headers: {
          'Retry-After': String(rate.retryAfterSeconds),
          'Cache-Control': 'no-store',
        },
      },
    );
  }
  const mode = parseMode(request);
  const full = parseBoolean(request, 'full');
  const quick = parseBoolean(request, 'quick');
  try {
    if (mode === 'demo') {
      return NextResponse.json({ diagnostics: demoDiagnostics(), gateway: demoGateway(), storageBackend: 'demo' });
    }
    const [gateway, iface] = await Promise.all([getGatewayInfo(), getWifiInterface()]);
    const connectionContext = await detectConnectionContext(gateway.ip, {
      wifiInterface: iface,
      gatewayInterfaceName: gateway.interfaceName,
    });
    const diagnostics = await runSpeedDiagnostics({
      mode,
      gatewayIp: gateway.ip,
      dnsServers: gateway.dnsServers.length > 0 ? gateway.dnsServers : gateway.ip ? [gateway.ip] : ['1.1.1.1'],
      interfaceName: iface?.name ?? gateway.interfaceName,
      connectionContext,
      full,
      skipBufferbloat: quick,
      skipCafe: quick,
      signal: request.signal,
    });
    if (request.signal.aborted) {
      return NextResponse.json(
        { error: 'Diagnostics cancelled', detail: 'The request was cancelled before diagnostics finished.' },
        { status: 499, headers: { 'Cache-Control': 'no-store' } },
      );
    }
    await recordDiagnosticsHistory(diagnostics);
    return NextResponse.json({ diagnostics, gateway, connectionContext, storageBackend: getStorageBackendStatus() });
  } catch (error) {
    return NextResponse.json(
      {
        error: 'Diagnostics failed',
        detail: error instanceof Error ? error.message : String(error),
        action: 'Check your network connection and retry. DNS/ICMP may be filtered on this network.',
      },
      { status: 500 },
    );
  }
}

export const POST = GET;
