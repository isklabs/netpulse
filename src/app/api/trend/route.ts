import { NextResponse } from 'next/server';
import { parseMode } from '@/lib/api-utils';
import { demoTrend } from '@/lib/demo-extras';
import { getTrendPayload, runTrendCheckNow } from '@/lib/trend-monitor';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(request: Request): Promise<NextResponse> {
  const mode = parseMode(request);
  try {
    if (mode === 'demo') return NextResponse.json(demoTrend());
    return NextResponse.json(await getTrendPayload('live'));
  } catch (error) {
    return NextResponse.json(
      {
        error: 'Trend monitor failed',
        detail: error instanceof Error ? error.message : String(error),
        action: 'Confirm the machine is connected; the 24h monitor requires the server to stay running.',
      },
      { status: 500 },
    );
  }
}

export async function POST(request: Request): Promise<NextResponse> {
  const mode = parseMode(request);
  try {
    if (mode === 'demo') return NextResponse.json(demoTrend());
    return NextResponse.json(await runTrendCheckNow());
  } catch (error) {
    return NextResponse.json(
      { error: 'Manual trend check failed', detail: error instanceof Error ? error.message : String(error) },
      { status: 500 },
    );
  }
}
