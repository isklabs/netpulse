import { describe, expect, it } from 'vitest';
import nextConfig from '../next.config';
import {
  PERMISSIONS_POLICY,
  buildContentSecurityPolicy,
  securityHeaders,
} from '../src/lib/security-headers';

describe('production security headers', () => {
  it('defines hardened headers with a strict production CSP', () => {
    const headers = new Map(securityHeaders(false).map((header) => [header.key, header.value]));
    expect(headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(headers.get('X-Frame-Options')).toBe('DENY');
    expect(headers.get('Referrer-Policy')).toBe('strict-origin-when-cross-origin');
    expect(headers.get('Permissions-Policy')).toBe(PERMISSIONS_POLICY);
    expect(headers.get('Permissions-Policy')).toContain('camera=()');
    expect(headers.get('Permissions-Policy')).toContain('microphone=()');
    expect(headers.get('Permissions-Policy')).toContain('geolocation=()');

    const csp = headers.get('Content-Security-Policy') ?? '';
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("script-src 'self' 'unsafe-inline'");
    expect(csp).not.toContain("'unsafe-eval'");
    expect(csp).toContain("style-src 'self' 'unsafe-inline'");
    expect(csp).toContain("connect-src 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("base-uri 'self'");
  });

  it('allows dev-only Fast Refresh eval/websocket origins without weakening production', () => {
    const devCsp = buildContentSecurityPolicy(true);
    expect(devCsp).toContain("'unsafe-eval'");
    expect(devCsp).toContain("connect-src 'self' ws: wss:");
    const prodCsp = buildContentSecurityPolicy(false);
    expect(prodCsp).not.toContain("'unsafe-eval'");
    expect(prodCsp).not.toContain('ws:');
  });

  it('applies every hardening header to all routes via next.config', async () => {
    const rules = await nextConfig.headers?.();
    expect(rules?.[0]?.source).toBe('/(.*)');
    const keys = rules?.[0]?.headers.map((header) => header.key) ?? [];
    expect(keys).toEqual(
      expect.arrayContaining([
        'X-Content-Type-Options',
        'X-Frame-Options',
        'Referrer-Policy',
        'Permissions-Policy',
        'Content-Security-Policy',
      ]),
    );
    const values = new Map(rules?.[0]?.headers.map((header) => [header.key, header.value]));
    expect(values.get('X-Content-Type-Options')).toBe('nosniff');
    expect(values.get('X-Frame-Options')).toBe('DENY');
    expect(values.get('Referrer-Policy')).toBe('strict-origin-when-cross-origin');
  });
});
