/** Public demo guardrails: synthetic, read-only mode safe for hosted deployment. */

const PUBLIC_DEMO_SAFE_API_PREFIXES = [
  '/api/preflight',
  '/api/connection-context',
  '/api/scan',
  '/api/stream',
  '/api/speed-diagnostics',
  '/api/router',
  '/api/security',
  '/api/trend',
  '/api/diagnostics-history',
  '/api/collector',
  '/api/lan-scan',
  '/api/history',
  '/api/report',
  '/api/waitlist',
] as const;

/** Never available in a public demo, even on localhost. */
const PUBLIC_DEMO_BLOCKED_API_PREFIXES = ['/api/passwords', '/api/router-apply'] as const;

function matchesPrefix(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

export function isPublicDemoMode(): boolean {
  const raw = process.env.NETPULSE_PUBLIC_DEMO?.trim().toLowerCase();
  return raw === '1' || raw === 'true' || raw === 'yes';
}

export function isPublicDemoBlockedPath(pathname: string): boolean {
  return PUBLIC_DEMO_BLOCKED_API_PREFIXES.some((prefix) => matchesPrefix(pathname, prefix));
}

export function isPublicDemoAllowedPath(pathname: string): boolean {
  if (isPublicDemoBlockedPath(pathname)) return false;
  return PUBLIC_DEMO_SAFE_API_PREFIXES.some((prefix) => matchesPrefix(pathname, prefix));
}

/**
 * Public demo hosts may reach only demo-safe API routes. Mutating requests are
 * limited to the router dry-run endpoint (forced to demo mode server-side) and
 * the marketing landing page's Windows beta waitlist form.
 */
export function isPublicDemoRequestAllowed(method: string, pathname: string): boolean {
  if (!isPublicDemoAllowedPath(pathname)) return false;
  const normalized = method.toUpperCase();
  if (normalized === 'GET' || normalized === 'HEAD') return true;
  if (pathname === '/api/waitlist' && normalized === 'POST') return true;
  return pathname === '/api/router' && normalized === 'POST';
}
