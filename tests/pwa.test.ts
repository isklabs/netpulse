import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import manifest from '../src/app/manifest';

describe('offline-first PWA assets', () => {
  it('exposes an installable app manifest', () => {
    const config = manifest();
    expect(config.name).toContain('NetPulse Telemetry');
    expect(config.short_name).toBe('NetPulse');
    expect(config.start_url).toBe('/app');
    expect(config.display).toBe('standalone');
    expect(config.theme_color).toBe('#0B0F17');
    expect(config.icons?.length).toBeGreaterThan(0);
    expect(config.icons?.[0]?.src).toBe('/icon.svg');
  });

  it('ships a lightweight service worker that caches the shell and read-only APIs', () => {
    const source = readFileSync(resolve(process.cwd(), 'public/sw.js'), 'utf8');
    expect(source).toContain("self.addEventListener('install'");
    expect(source).toContain("self.addEventListener('activate'");
    expect(source).toContain("self.addEventListener('fetch'");
    expect(source).toContain("self.addEventListener('message'");
    expect(source).toContain('CACHE_URLS');
    expect(source).toContain("const VERSION = 'v3'");
    expect(source).toContain('const SHELL_CACHE = `netpulse-shell-${VERSION}`');
    expect(source).toContain('const STATIC_CACHE = `netpulse-static-${VERSION}`');
    expect(source).toContain('const API_CACHE = `netpulse-api-${VERSION}`');
    expect(source).toContain("const CACHE_PREFIX = 'netpulse-'");
    expect(source).toContain('key.startsWith(CACHE_PREFIX) && !keep.has(key)');
    expect(source).toContain('caches.delete(key)');
    expect(source).toContain('self.clients.claim()');
    expect(source).toContain("const SHELL_URLS = ['/app', '/demo', '/manifest.webmanifest', '/icon.svg']");
    expect(source).toContain("request.method !== 'GET'");
    expect(source).toContain("request.mode === 'navigate'");
    expect(source).toContain('/api/history');
    expect(source).toContain('/api/trend');
    expect(source).toContain('/api/diagnostics-history');
    expect(source).toContain("url.pathname === '/api/stream'");
    expect(source).toContain('handleApi');
    expect(source).toContain('cache.match(');
    expect(source).toContain('handleNavigation');
  });

  it('keeps cache versioning owned by the service worker', () => {
    const registrar = readFileSync(
      resolve(process.cwd(), 'src/components/ServiceWorkerRegistrar.tsx'),
      'utf8',
    );
    expect(registrar).toContain("postMessage({ type: 'CACHE_URLS', urls })");
    expect(registrar).not.toContain('netpulse-api-v');
    expect(registrar).not.toContain('caches.open(');
  });
});
