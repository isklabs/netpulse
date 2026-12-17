import { NextResponse } from 'next/server';
import { parseMode } from '@/lib/api-utils';
import { getCollectorStatus, startTrendMonitor } from '@/lib/trend-monitor';
import { startRouterArtifactCleanup } from '@/lib/router-automation/artifacts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request): Promise<NextResponse> {
  const mode = parseMode(request);
  startRouterArtifactCleanup();
  try {
    if (mode === 'live') startTrendMonitor();
    return NextResponse.json(await getCollectorStatus(mode));
  } catch (error) {
    return NextResponse.json(
      {
        error: 'Could not read collector status',
        detail: error instanceof Error ? error.message : String(error),
      },
      { status: 500 },
    );
  }
}
