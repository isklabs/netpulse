import { afterEach, describe, expect, it } from 'vitest';
import { parseMode } from '../src/lib/api-utils';
import { checkLocalRequest } from '../src/lib/local-security';
import {
  isPublicDemoBlockedPath,
  isPublicDemoMode,
  isPublicDemoRequestAllowed,
} from '../src/lib/public-demo';

const originalEnv = process.env.NETPULSE_PUBLIC_DEMO;

afterEach(() => {
  if (originalEnv === undefined) delete process.env.NETPULSE_PUBLIC_DEMO;
  else process.env.NETPULSE_PUBLIC_DEMO = originalEnv;
});

describe('public demo guardrails', () => {
  it('activates only when NETPULSE_PUBLIC_DEMO is explicitly enabled', () => {
    delete process.env.NETPULSE_PUBLIC_DEMO;
    expect(isPublicDemoMode()).toBe(false);
    process.env.NETPULSE_PUBLIC_DEMO = '1';
    expect(isPublicDemoMode()).toBe(true);
    process.env.NETPULSE_PUBLIC_DEMO = 'true';
    expect(isPublicDemoMode()).toBe(true);
    process.env.NETPULSE_PUBLIC_DEMO = '0';
    expect(isPublicDemoMode()).toBe(false);
  });

  it('forces every API route into demo mode regardless of the requested mode', () => {
    const liveRequest = new Request('http://demo.example/api/scan?mode=live');
    expect(parseMode(liveRequest)).toBe('live');
    process.env.NETPULSE_PUBLIC_DEMO = '1';
    expect(parseMode(liveRequest)).toBe('demo');
    expect(parseMode(new Request('http://demo.example/api/preflight'))).toBe('demo');
  });

  it('allowlists only demo-safe routes and blocks credential/router automation routes', () => {
    expect(isPublicDemoRequestAllowed('GET', '/api/scan')).toBe(true);
    expect(isPublicDemoRequestAllowed('GET', '/api/preflight')).toBe(true);
    expect(isPublicDemoRequestAllowed('GET', '/api/diagnostics-history')).toBe(true);
    expect(isPublicDemoRequestAllowed('GET', '/api/passwords')).toBe(false);
    expect(isPublicDemoRequestAllowed('POST', '/api/passwords')).toBe(false);
    expect(isPublicDemoRequestAllowed('GET', '/api/router-apply')).toBe(false);
    expect(isPublicDemoRequestAllowed('POST', '/api/security')).toBe(false);
    expect(isPublicDemoRequestAllowed('POST', '/api/router')).toBe(true);
    expect(isPublicDemoRequestAllowed('POST', '/api/waitlist')).toBe(true);
    expect(isPublicDemoRequestAllowed('PUT', '/api/waitlist')).toBe(false);
    expect(isPublicDemoRequestAllowed('DELETE', '/api/waitlist')).toBe(false);
    expect(isPublicDemoRequestAllowed('GET', '/api/unknown')).toBe(false);
    expect(isPublicDemoBlockedPath('/api/passwords/extra')).toBe(true);
    expect(isPublicDemoBlockedPath('/api/router-apply')).toBe(true);
    expect(isPublicDemoBlockedPath('/api/router')).toBe(false);
  });

  it('allows non-loopback hosts only for allowed demo routes when public demo is enabled', () => {
    const base = {
      host: 'netpulse.vercel.app',
      method: 'GET',
      pathname: '/api/scan',
      origin: 'https://netpulse.vercel.app',
      secFetchSite: 'same-origin',
      protocol: 'https',
      cookieToken: 'token',
      expectedToken: 'token',
    };
    expect(checkLocalRequest(base).reason).toBe('non-loopback-host');
    expect(checkLocalRequest({ ...base, publicDemo: true })).toEqual({ ok: true, reason: null });
    expect(checkLocalRequest({ ...base, publicDemo: true, pathname: '/api/passwords' }).reason).toBe(
      'non-loopback-host',
    );
    expect(
      checkLocalRequest({ ...base, publicDemo: true, pathname: '/api/security', method: 'POST' }).reason,
    ).toBe('non-loopback-host');
    expect(checkLocalRequest({ ...base, publicDemo: true, cookieToken: null }).reason).toBe(
      'missing-session-token',
    );
    expect(
      checkLocalRequest({
        ...base,
        publicDemo: true,
        method: 'POST',
        pathname: '/api/router',
        secFetchSite: 'cross-site',
      }).reason,
    ).toBe('cross-site');
    expect(
      checkLocalRequest({
        ...base,
        publicDemo: true,
        method: 'POST',
        pathname: '/api/router',
        origin: 'https://evil.example',
      }).reason,
    ).toBe('cross-origin');
  });
});
