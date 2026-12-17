import { NextResponse } from 'next/server';
import { parseMode } from '@/lib/api-utils';
import { demoGateway, demoScan } from '@/lib/demo';
import { buildSnapshot, listSnapshots } from '@/lib/history-store';
import { getGatewayInfo } from '@/lib/network-info';
import { analyzeScan } from '@/lib/optimizer';
import { buildJsonReport, buildMarkdownReport } from '@/lib/report';
import type { Snapshot } from '@/lib/types';
import { scanWifi } from '@/lib/wifi-scanner';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 90;

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const format = url.searchParams.get('format') === 'json' ? 'json' : 'markdown';
  const id = url.searchParams.get('id');
  const mode = parseMode(request);

  try {
    const snapshots = await listSnapshots();
    let snapshot: Snapshot | null = id ? snapshots.find((entry) => entry.id === id) ?? null : snapshots[0] ?? null;

    if (!snapshot) {
      const scan = mode === 'demo' ? demoScan() : await scanWifi();
      const gateway = mode === 'demo' ? demoGateway() : await getGatewayInfo(scan.interface?.ssid ?? null);
      const report = analyzeScan(scan);
      snapshot = buildSnapshot(scan, report, null, 'On-demand report', gateway.ip);
    }

    const stamp = new Date(snapshot.createdAt).toISOString().replace(/[:.]/g, '-').slice(0, 19);
    if (format === 'json') {
      const body = JSON.stringify(buildJsonReport(snapshot), null, 2);
      return new Response(body, {
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Content-Disposition': `attachment; filename="netpulse-report-${stamp}.json"`,
          'Cache-Control': 'no-store',
        },
      });
    }
    const markdown = buildMarkdownReport(snapshot);
    return new Response(markdown, {
      headers: {
        'Content-Type': 'text/markdown; charset=utf-8',
        'Content-Disposition': `attachment; filename="netpulse-report-${stamp}.md"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    return NextResponse.json(
      {
        error: 'Report generation failed',
        detail: error instanceof Error ? error.message : String(error),
        action: 'Try saving a snapshot first, or retry with Demo Mode.',
      },
      { status: 500 },
    );
  }
}
