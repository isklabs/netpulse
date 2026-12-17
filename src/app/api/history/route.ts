import { NextResponse } from 'next/server';
import { detectConnectionContext } from '@/lib/connection-context-server';
import { demoDiagnostics, demoGateway, demoScan } from '@/lib/demo';
import { runSpeedDiagnostics } from '@/lib/diagnostics';
import { recordDiagnosticsHistory } from '@/lib/diagnostics-store';
import { buildSnapshot, compareSnapshots, deleteSnapshot, listSnapshots, saveSnapshot } from '@/lib/history-store';
import { getGatewayInfo } from '@/lib/network-info';
import { analyzeScan } from '@/lib/optimizer';
import type { ConnectionContext, DataMode, OptimizationReport, ScanResult, SpeedDiagnostics } from '@/lib/types';
import { scanWifi } from '@/lib/wifi-scanner';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 120;

async function loadSnapshotState(): Promise<{ snapshots: Awaited<ReturnType<typeof listSnapshots>>; comparison: Awaited<ReturnType<typeof compareSnapshots>> }> {
  const [snapshots, comparison] = await Promise.all([listSnapshots(), compareSnapshots()]);
  return { snapshots, comparison };
}

export async function GET(): Promise<NextResponse> {
  try {
    return NextResponse.json(await loadSnapshotState());
  } catch (error) {
    return NextResponse.json(
      { error: 'Could not read snapshot history', detail: error instanceof Error ? error.message : String(error) },
      { status: 500 },
    );
  }
}

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      action?: string;
      label?: string;
      mode?: DataMode;
      beforeId?: string;
      afterId?: string;
    };
    const mode: DataMode = body.mode === 'demo' ? 'demo' : 'live';

    if (body.action === 'compare') {
      const comparison = await compareSnapshots(body.beforeId, body.afterId);
      return NextResponse.json({ comparison });
    }

    const scan: ScanResult = mode === 'demo' ? demoScan() : await scanWifi();
    const gateway = mode === 'demo' ? demoGateway() : await getGatewayInfo(scan.interface?.ssid ?? null);
    let connectionContext: ConnectionContext | null = null;
    let diagnostics: SpeedDiagnostics;
    if (mode === 'demo') {
      diagnostics = demoDiagnostics();
    } else {
      connectionContext = await detectConnectionContext(gateway.ip, {
        wifiInterface: scan.interface,
        gatewayInterfaceName: gateway.interfaceName,
      });
      diagnostics = await runSpeedDiagnostics({
        mode,
        gatewayIp: gateway.ip,
        dnsServers: gateway.dnsServers,
        interfaceName: scan.interface?.name ?? gateway.interfaceName,
        connectionContext,
        full: false,
        skipBufferbloat: true,
        skipCafe: true,
      });
      await recordDiagnosticsHistory(diagnostics);
    }
    const report: OptimizationReport = analyzeScan(scan, {
      gatewayMs: diagnostics.gateway?.avgMs ?? null,
      internetMs: diagnostics.internet?.avgMs ?? null,
      jitterMs: diagnostics.internet?.jitterMs ?? null,
      packetLossPct: diagnostics.internet?.lossPct ?? null,
      dnsMs: diagnostics.dns.find((entry) => entry.isSystem)?.medianMs ?? null,
      bufferbloatGrade: diagnostics.bufferbloat.grade,
    });
    const label = typeof body.label === 'string' && body.label.trim().length > 0 ? body.label.trim() : `${report.healthLabel} · ${new Date().toLocaleString()}`;
    const snapshot = buildSnapshot(scan, report, diagnostics, label, gateway.ip);
    const snapshots = await saveSnapshot(snapshot);
    const comparison = await compareSnapshots();
    return NextResponse.json({ snapshot, snapshots, comparison });
  } catch (error) {
    return NextResponse.json(
      {
        error: 'Could not save snapshot',
        detail: error instanceof Error ? error.message : String(error),
        action: 'Ensure WiFi is connected and retry, or use Demo Mode.',
      },
      { status: 500 },
    );
  }
}

export async function DELETE(request: Request): Promise<NextResponse> {
  try {
    const body = (await request.json().catch(() => ({}))) as { id?: string };
    if (typeof body.id !== 'string' || body.id.length === 0) {
      return NextResponse.json({ error: 'Missing snapshot id' }, { status: 400 });
    }
    const snapshots = await deleteSnapshot(body.id);
    return NextResponse.json({ snapshots, comparison: await compareSnapshots() });
  } catch (error) {
    return NextResponse.json(
      { error: 'Could not delete snapshot', detail: error instanceof Error ? error.message : String(error) },
      { status: 500 },
    );
  }
}

