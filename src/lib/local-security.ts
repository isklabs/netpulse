import { isPublicDemoRequestAllowed } from './public-demo';

export const NETPULSE_SESSION_COOKIE = 'netpulse_local_session';
/** Saved WiFi passphrases are auto-masked after this delay. */
export const PASSWORD_REVEAL_TIMEOUT_MS = 15_000;

export function isLoopbackHost(hostHeader: string | null | undefined): boolean {
  if (!hostHeader) return false;
  const host = hostHeader.trim().toLowerCase();
  if (!host) return false;
  if (host === 'localhost' || host.startsWith('localhost:')) return true;
  if (host === '127.0.0.1' || host.startsWith('127.0.0.1:')) return true;
  if (host === '[::1]' || host.startsWith('[::1]:')) return true;
  return false;
}

export function isMutatingMethod(method: string): boolean {
  return ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method.toUpperCase());
}

export function isSensitiveReadPath(pathname: string): boolean {
  return [
    '/api/passwords',
    '/api/lan-scan',
    '/api/router-apply',
    '/api/security',
    '/api/history',
    '/api/report',
  ].some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

/** Strict Origin/Sec-Fetch-Site checks are required for writes + sensitive reads. */
export function requiresStrictRequestChecks(method: string, pathname: string): boolean {
  return isMutatingMethod(method) || isSensitiveReadPath(pathname);
}

export function isSameOrigin(origin: string | null, protocol: string, host: string | null): boolean {
  if (!origin || !host) return false;
  try {
    const parsed = new URL(origin);
    const expectedHost = host.trim().toLowerCase();
    return parsed.protocol === `${protocol}:` && parsed.host.toLowerCase() === expectedHost;
  } catch {
    return false;
  }
}

export function isSameSiteFetch(secFetchSite: string | null): boolean {
  if (!secFetchSite) return true;
  const value = secFetchSite.toLowerCase();
  return value === 'same-origin' || value === 'none';
}

export interface LocalRequestCheckInput {
  host: string | null;
  method: string;
  pathname: string;
  origin: string | null;
  secFetchSite: string | null;
  protocol: string;
  cookieToken: string | null;
  expectedToken: string;
  /** Hosted public demo: allow non-loopback hosts for demo-safe API routes only. */
  publicDemo?: boolean;
}

export interface LocalRequestCheck {
  ok: boolean;
  reason: string | null;
}

/**
 * Validate a request against the ephemeral per-boot token, loopback Host,
 * Origin and Sec-Fetch-Site. DNS-rebinding requests fail the Host check; CSRF
 * requests fail the cookie/origin/site checks.
 */
export function checkLocalRequest(input: LocalRequestCheckInput): LocalRequestCheck {
  const nonLoopbackAllowed =
    input.publicDemo === true && isPublicDemoRequestAllowed(input.method, input.pathname);
  if (!isLoopbackHost(input.host) && !nonLoopbackAllowed) return { ok: false, reason: 'non-loopback-host' };
  if (!input.cookieToken || input.cookieToken !== input.expectedToken) return { ok: false, reason: 'missing-session-token' };
  if (requiresStrictRequestChecks(input.method, input.pathname)) {
    if (input.origin && !isSameOrigin(input.origin, input.protocol, input.host)) {
      return { ok: false, reason: 'cross-origin' };
    }
    if (!isSameSiteFetch(input.secFetchSite)) return { ok: false, reason: 'cross-site' };
  }
  return { ok: true, reason: null };
}

export function isApiPath(pathname: string): boolean {
  return pathname === '/api' || pathname.startsWith('/api/');
}
