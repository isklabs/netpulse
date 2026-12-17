import { NextResponse } from 'next/server';
import { parseMode } from '@/lib/api-utils';
import { demoPreflight } from '@/lib/demo';
import { runPreflight } from '@/lib/preflight';
import { startRouterArtifactCleanup } from '@/lib/router-automation/artifacts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request): Promise<NextResponse> {
  const mode = parseMode(request);
  startRouterArtifactCleanup();
  try {
    if (mode === 'demo') return NextResponse.json(demoPreflight());
    return NextResponse.json(await runPreflight());
  } catch (error) {
    return NextResponse.json(
      {
        error: 'Preflight failed',
        detail: error instanceof Error ? error.message : String(error),
        action: 'Check OS permissions and retry, or enable Demo Mode.',
      },
      { status: 500 },
    );
  }
}
