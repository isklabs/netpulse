import { NextResponse } from 'next/server';
import { getStorageBackendStatus } from '@/lib/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

/** Fast, unauthenticated readiness probe that never triggers network probes. */
export async function GET(): Promise<NextResponse> {
  return NextResponse.json(
    {
      ok: true,
      storageBackend: getStorageBackendStatus(),
      timestamp: new Date().toISOString(),
    },
    {
      status: 200,
      headers: { 'Cache-Control': 'no-store' },
    },
  );
}
