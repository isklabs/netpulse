import { NextResponse, type NextRequest } from 'next/server';
import {
  NETPULSE_SESSION_COOKIE,
  checkLocalRequest,
  isApiPath,
} from '@/lib/local-security';

// One high-entropy token per middleware/server boot. It is never injected into HTML
// or JS; browsers receive it as an HttpOnly SameSite=Strict cookie on the page load.
const SESSION_TOKEN = `${crypto.randomUUID().replace(/-/g, '')}${crypto.randomUUID().replace(/-/g, '')}`;

function forbidden(reason: string | null): NextResponse {
  return NextResponse.json(
    {
      error: 'Local security check failed',
      detail:
        reason === 'non-loopback-host'
          ? 'Only localhost / 127.0.0.1 is allowed.'
          : 'Refresh the dashboard and retry. Cross-site and DNS-rebinding requests are rejected.',
      code: reason,
    },
    { status: 403, headers: { 'Cache-Control': 'no-store' } },
  );
}

export function middleware(request: NextRequest): NextResponse {
  const host = request.headers.get('host');
  const pathname = request.nextUrl.pathname;

  // Public readiness probe for uptime monitors / Vercel health checks.
  if (pathname === '/api/health' && (request.method === 'GET' || request.method === 'HEAD')) {
    return NextResponse.next();
  }

  if (isApiPath(pathname)) {
    const cookie = request.cookies.get(NETPULSE_SESSION_COOKIE)?.value ?? null;
    const protocol = request.headers.get('x-forwarded-proto') ?? request.nextUrl.protocol.replace(':', '') ?? 'http';
    const check = checkLocalRequest({
      host,
      method: request.method,
      pathname,
      origin: request.headers.get('origin'),
      secFetchSite: request.headers.get('sec-fetch-site'),
      protocol,
      cookieToken: cookie,
      expectedToken: SESSION_TOKEN,
    });
    if (!check.ok) return forbidden(check.reason);
    return NextResponse.next();
  }

  const response = NextResponse.next();
  const cookie = request.cookies.get(NETPULSE_SESSION_COOKIE)?.value;
  if (cookie !== SESSION_TOKEN) {
    response.cookies.set({
      name: NETPULSE_SESSION_COOKIE,
      value: SESSION_TOKEN,
      httpOnly: true,
      sameSite: 'strict',
      secure: false,
      path: '/',
    });
  }
  return response;
}

export const config = {
  matcher: ['/', '/api/:path*'],
};
