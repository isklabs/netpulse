import { NextResponse } from 'next/server';
import { parseFiveGhzProfileParam, parseMode } from '@/lib/api-utils';
import { classifyConnectionContext, inferInterfaceType } from '@/lib/connection-context';
import { demoGateway, demoScan } from '@/lib/demo';
import { demoSecurity } from '@/lib/demo-extras';
import {
  applyResolvedGateway,
  normalizeRouterGateway,
  resolveRouterGateway,
  routerGatewayEnvOverride,
  type GatewaySource,
} from '@/lib/gateway-resolution';
import { getGatewayInfo } from '@/lib/network-info';
import { analyzeScan } from '@/lib/optimizer';
import { getRouterAdapter, listRouterAdapters } from '@/lib/router-adapter';
import { buildRouterGuide, buildRouterPlan, detectBrandFromAdmin } from '@/lib/router-guide';
import { parseFiveGhzProfile, type FiveGhzProfileId } from '@/lib/regulatory';
import { getSecuritySnapshot, resetGatewayBaseline } from '@/lib/security';
import type { ConnectionContext, GatewayInfo, RouterBrand } from '@/lib/types';
import { scanWifi } from '@/lib/wifi-scanner';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 90;

function buildConnectionContext(
  scan: Awaited<ReturnType<typeof scanWifi>>,
  gateway: GatewayInfo,
): ConnectionContext {
  const connectedAp = scan.accessPoints.find((ap) => ap.connected);
  const wifiConnected = scan.interface?.state.toLowerCase() === 'connected';
  return classifyConnectionContext({
    gatewayIp: gateway.ip,
    bssid: scan.interface?.bssid ?? connectedAp?.bssid ?? null,
    interfaceType: inferInterfaceType({
      interfaceName: gateway.interfaceName,
      wifiConnected,
      wifiInterfacePresent: scan.interface !== null,
    }),
    wifiScanAvailable: wifiConnected,
  });
}

async function loadRouterContext(
  mode: 'live' | 'demo',
  requestedGateway: string | null = null,
): Promise<{
  gateway: GatewayInfo;
  scan: Awaited<ReturnType<typeof scanWifi>>;
  brandTitle: string | null;
  detectedGatewayIp: string | null;
  gatewaySource: GatewaySource;
  connectionContext: ConnectionContext;
}> {
  const scan = mode === 'demo' ? demoScan() : await scanWifi();
  if (mode === 'demo') {
    const demo = demoGateway();
    return {
      gateway: demo,
      scan,
      brandTitle: null,
      detectedGatewayIp: demo.ip,
      gatewaySource: 'os',
      connectionContext: buildConnectionContext(scan, demo),
    };
  }

  const osGateway = await getGatewayInfo(scan.interface?.ssid ?? null);
  const resolution = resolveRouterGateway({
    explicit: requestedGateway,
    envOverride: routerGatewayEnvOverride(),
    osDetected: osGateway.ip,
  });
  let gateway = applyResolvedGateway(osGateway, resolution);
  let brandTitle: string | null = null;
  if (gateway.brand === 'Generic' || gateway.brand === 'Unknown') {
    const detected = await detectBrandFromAdmin(gateway.ip);
    if (detected && detected.brand !== 'Generic') {
      gateway = { ...gateway, brand: detected.brand };
      brandTitle = detected.title;
    }
  }
  return {
    gateway,
    scan,
    brandTitle,
    detectedGatewayIp: osGateway.ip,
    gatewaySource: resolution.source,
    connectionContext: buildConnectionContext(scan, gateway),
  };
}

export async function GET(request: Request): Promise<NextResponse> {
  const mode = parseMode(request);
  const fiveGhzProfile = parseFiveGhzProfileParam(request);
  const requestedGateway = normalizeRouterGateway(new URL(request.url).searchParams.get('gateway'));
  try {
    const { gateway, scan, brandTitle, detectedGatewayIp, gatewaySource, connectionContext } =
      await loadRouterContext(mode, requestedGateway);
    const report = analyzeScan(scan, { fiveGhzProfile });
    const guide = buildRouterGuide({ gateway, scan, report });
    const plan = buildRouterPlan(report, gateway, scan);
    return NextResponse.json({
      gateway,
      guide,
      plan,
      adapters: listRouterAdapters(),
      brandTitle,
      fiveGhzProfile,
      detectedGatewayIp,
      gatewaySource,
      connectionContext,
    });
  } catch (error) {
    return NextResponse.json(
      {
        error: 'Router discovery failed',
        detail: error instanceof Error ? error.message : String(error),
        action: 'Verify the default gateway is reachable and retry, or use Demo Mode.',
      },
      { status: 500 },
    );
  }
}

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      action?: string;
      adapterId?: string;
      dryRun?: boolean;
      mode?: 'live' | 'demo';
      profile?: string;
      gateway?: string;
    };
    const mode = body.mode === 'demo' ? 'demo' : parseMode(request);
    const fiveGhzProfile: FiveGhzProfileId =
      parseFiveGhzProfile(body.profile) ?? parseFiveGhzProfileParam(request);
    if (body.action === 'reset-mac') {
      if (mode === 'demo') {
        return NextResponse.json({
          ok: true,
          security: { security: demoSecurity(), gateway: demoGateway(), warnings: [] },
        });
      }
      const gateway = await getGatewayInfo();
      await resetGatewayBaseline(gateway);
      const security = await getSecuritySnapshot(null, gateway, null);
      return NextResponse.json({ ok: true, security });
    }

    const { gateway, scan, detectedGatewayIp, gatewaySource, connectionContext } = await loadRouterContext(
      mode,
      normalizeRouterGateway(body.gateway),
    );
    const report = analyzeScan(scan, { fiveGhzProfile });
    const plan = buildRouterPlan(report, gateway, scan);
    const guide = buildRouterGuide({ gateway, scan, report });
    const adapter = getRouterAdapter(body.adapterId ?? null, gateway.brand as RouterBrand);
    const dryRun = body.dryRun !== false;
    const result = await adapter.apply({ gateway, plan, brand: gateway.brand, dryRun });
    return NextResponse.json({
      result,
      plan,
      guide,
      gateway,
      adapters: listRouterAdapters(),
      fiveGhzProfile,
      detectedGatewayIp,
      gatewaySource,
      connectionContext,
    });
  } catch (error) {
    return NextResponse.json(
      {
        error: 'Router adapter failed',
        detail: error instanceof Error ? error.message : String(error),
        action: 'Use the dry-run mock adapter; vendor auto-apply requires extending src/lib/router-adapter.ts.',
      },
      { status: 500 },
    );
  }
}

