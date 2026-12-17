import { describe, expect, it } from 'vitest';
import {
  PASSWORD_REVEAL_TIMEOUT_MS,
  checkLocalRequest,
  isLoopbackHost,
  isSensitiveReadPath,
  requiresStrictRequestChecks,
} from '../src/lib/local-security';

const valid = {
  host: '127.0.0.1:3000',
  method: 'POST',
  pathname: '/api/lan-scan',
  origin: 'http://127.0.0.1:3000',
  secFetchSite: 'same-origin',
  protocol: 'http',
  cookieToken: 'token-abc',
  expectedToken: 'token-abc',
};

describe('local CSRF / DNS-rebinding checks', () => {
  it('accepts same-origin loopback requests with the per-boot token', () => {
    expect(checkLocalRequest(valid)).toEqual({ ok: true, reason: null });
    expect(checkLocalRequest({ ...valid, host: 'localhost:3000', origin: 'http://localhost:3000' }).ok).toBe(true);
    expect(checkLocalRequest({ ...valid, host: '[::1]:3000', origin: 'http://[::1]:3000' }).ok).toBe(true);
  });

  it('rejects missing tokens, non-loopback Host, cross-origin and cross-site requests', () => {
    expect(checkLocalRequest({ ...valid, cookieToken: null }).reason).toBe('missing-session-token');
    expect(checkLocalRequest({ ...valid, cookieToken: 'wrong' }).reason).toBe('missing-session-token');
    expect(checkLocalRequest({ ...valid, host: 'evil.example:3000', origin: 'http://evil.example:3000' }).reason).toBe('non-loopback-host');
    expect(checkLocalRequest({ ...valid, origin: 'https://evil.example' }).reason).toBe('cross-origin');
    expect(checkLocalRequest({ ...valid, secFetchSite: 'cross-site' }).reason).toBe('cross-site');
    expect(isLoopbackHost('192.168.1.10:3000')).toBe(false);
  });

  it('enforces strict checks for all writes and sensitive reads', () => {
    expect(requiresStrictRequestChecks('GET', '/api/passwords')).toBe(true);
    expect(requiresStrictRequestChecks('DELETE', '/api/history')).toBe(true);
    expect(requiresStrictRequestChecks('GET', '/api/preflight')).toBe(false);
    expect(isSensitiveReadPath('/api/lan-scan')).toBe(true);
    expect(PASSWORD_REVEAL_TIMEOUT_MS).toBe(15_000);
    const safeRead = { ...valid, method: 'GET', pathname: '/api/preflight', origin: 'https://evil.example', secFetchSite: 'cross-site' };
    expect(checkLocalRequest(safeRead).ok).toBe(true);
  });
});
