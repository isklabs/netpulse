import { NextResponse } from 'next/server';
import { isLoopbackRequest, parseMode } from '@/lib/api-utils';
import { MAX_IMPORT_FILE_BYTES, parseImportedHistoryJson, utf8ByteLength } from '@/lib/comparison-export';
import {
  clearDiagnosticsHistory,
  importDiagnosticsHistory,
  listDiagnosticsHistory,
} from '@/lib/diagnostics-store';
import { getStorageBackendStatus } from '@/lib/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function forbidden(error: string, detail: string): NextResponse {
  return NextResponse.json({ error, detail }, { status: 403 });
}

function isLoopbackForwardedHop(hop: string): boolean {
  const normalized = hop.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (normalized === 'localhost' || normalized === '::1') return true;
  const ipv4 = normalized.startsWith('::ffff:') ? normalized.slice(7) : normalized;
  const parts = ipv4.split('.');
  if (parts.length !== 4 || parts[0] !== '127') return false;
  return parts.every((part) => {
    if (!/^\d{1,3}$/.test(part)) return false;
    const octet = Number(part);
    return octet >= 0 && octet <= 255;
  });
}

/** Reject proxied requests whose forwarded chain includes a non-loopback client. */
function forwardedForAllowsLoopback(request: Request): boolean {
  const forwarded = request.headers.get('x-forwarded-for');
  if (!forwarded) return true;
  const hops = forwarded
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
  return hops.length > 0 && hops.every(isLoopbackForwardedHop);
}

function urlHostMatchesHostHeader(hostHeader: string, value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.host.toLowerCase() === hostHeader.trim().toLowerCase();
  } catch {
    return false;
  }
}

function validateLocalHistoryRequest(request: Request): NextResponse | null {
  if (!isLoopbackRequest(request)) {
    return forbidden(
      'Diagnostics history can only be changed from this device',
      'Open http://localhost:3000 on the machine running the server.',
    );
  }
  if (!forwardedForAllowsLoopback(request)) {
    return forbidden(
      'Proxied diagnostics history request rejected',
      'x-forwarded-for contains a non-loopback client; run the request from localhost directly.',
    );
  }
  const host = request.headers.get('host');
  const origin = request.headers.get('origin');
  if (origin && (!host || !urlHostMatchesHostHeader(host, origin))) {
    return forbidden('Cross-origin history request rejected', 'Origin does not match the Host header.');
  }
  const referer = request.headers.get('referer');
  if (referer && (!host || !urlHostMatchesHostHeader(host, referer))) {
    return forbidden('Cross-origin history request rejected', 'Referer does not match the Host header.');
  }
  const requestedWith = request.headers.get('x-requested-with');
  if (!requestedWith || requestedWith.trim().toLowerCase() !== 'xmlhttprequest') {
    return forbidden(
      'Missing X-Requested-With header',
      'Send X-Requested-With: XMLHttpRequest with same-origin history mutations.',
    );
  }
  return null;
}

export async function GET(request: Request): Promise<NextResponse> {
  const mode = parseMode(request);
  if (mode === 'demo') {
    return NextResponse.json({ records: [], count: 0, storageBackend: 'demo' });
  }
  const records = await listDiagnosticsHistory();
  return NextResponse.json({
    records,
    count: records.length,
    storageBackend: getStorageBackendStatus(),
  });
}

export async function POST(request: Request): Promise<NextResponse> {
  const rejection = validateLocalHistoryRequest(request);
  if (rejection) return rejection;
  const mode = parseMode(request);
  if (mode === 'demo') {
    return NextResponse.json(
      {
        error: 'Import is unavailable in demo mode',
        detail: 'Demo history is simulated and ephemeral; switch to live mode to restore exported diagnostics.',
      },
      { status: 400 },
    );
  }
  const declaredLength = Number.parseInt(request.headers.get('content-length') ?? '', 10);
  if (Number.isFinite(declaredLength) && declaredLength > MAX_IMPORT_FILE_BYTES) {
    return NextResponse.json(
      { error: 'Import file too large', detail: 'History import JSON must be 2 MiB or smaller.' },
      { status: 413 },
    );
  }
  const raw = await request.text().catch(() => '');
  if (utf8ByteLength(raw) > MAX_IMPORT_FILE_BYTES) {
    return NextResponse.json(
      { error: 'Import file too large', detail: 'History import JSON must be 2 MiB or smaller.' },
      { status: 413 },
    );
  }
  const parsed = parseImportedHistoryJson(raw);
  if (!parsed.ok) {
    return NextResponse.json(
      {
        error: 'Invalid history import',
        detail: parsed.error,
        skipped: parsed.skipped,
      },
      { status: 400 },
    );
  }
  try {
    const summary = await importDiagnosticsHistory(parsed.records);
    return NextResponse.json({
      ok: true,
      imported: summary.imported,
      duplicates: parsed.duplicates + summary.duplicates,
      skipped: parsed.skipped + summary.skipped,
      total: summary.total,
      storageBackend: getStorageBackendStatus(),
    });
  } catch (error) {
    return NextResponse.json(
      {
        error: 'Could not import diagnostics history',
        detail: error instanceof Error ? error.message : String(error),
      },
      { status: 500 },
    );
  }
}

export async function DELETE(request: Request): Promise<NextResponse> {
  const rejection = validateLocalHistoryRequest(request);
  if (rejection) return rejection;
  const mode = parseMode(request);
  if (mode === 'demo') {
    return NextResponse.json({ ok: true, cleared: 0, storageBackend: 'demo' });
  }
  const body = (await request.json().catch(() => null)) as { confirm?: unknown } | null;
  if (!body || body.confirm !== true) {
    return NextResponse.json(
      {
        error: 'Confirmation required',
        detail: 'Send { "confirm": true } to clear live local diagnostics history.',
      },
      { status: 400 },
    );
  }
  try {
    const cleared = await clearDiagnosticsHistory();
    return NextResponse.json({ ok: true, cleared, storageBackend: getStorageBackendStatus() });
  } catch (error) {
    return NextResponse.json(
      {
        error: 'Could not clear diagnostics history',
        detail: error instanceof Error ? error.message : String(error),
      },
      { status: 500 },
    );
  }
}

