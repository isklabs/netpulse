import { spawn, type ChildProcess } from 'node:child_process';
import { createServer as createNetServer } from 'node:net';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Page } from 'playwright-core';
import { classifyConnectionContext } from '../src/lib/connection-context';
import { demoDiagnostics, demoGateway, demoPreflight, demoScan } from '../src/lib/demo';
import { demoSecurity } from '../src/lib/demo-extras';
import { analyzeScan } from '../src/lib/optimizer';
import { listRouterAdapters } from '../src/lib/router-adapter';
import { buildRouterGuide, buildRouterPlan } from '../src/lib/router-guide';
import { launchRouterBrowser, type LaunchedRouterBrowser } from '../src/lib/router-automation/browser';
import type { DiagnosticsHistoryRecord, TrendSample } from '../src/lib/types';

const ROOT = process.cwd();
const NEXT_BIN = path.join(ROOT, 'node_modules', 'next', 'dist', 'bin', 'next');

let tempDir = '';
let server: ChildProcess | null = null;
let serverLog = '';
let baseUrl = '';
let launched: LaunchedRouterBrowser | null = null;
let browserAvailable = false;

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createNetServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const address = probe.address();
      if (!address || typeof address === 'string') {
        probe.close();
        reject(new Error('Could not allocate a local port.'));
        return;
      }
      const { port } = address;
      probe.close(() => resolve(port));
    });
  });
}

async function waitForServer(url: string, timeoutMs = 90_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let lastError = '';
  while (Date.now() < deadline) {
    if (server && server.exitCode !== null) {
      throw new Error(`Next dev server exited early (${server.exitCode}). ${serverLog.slice(-1500)}`);
    }
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(4000), redirect: 'manual' });
      if (response.status < 500) return;
      lastError = `HTTP ${response.status}`;
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
    }
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  throw new Error(`Timed out waiting for ${url}: ${lastError}. ${serverLog.slice(-1500)}`);
}

async function stopServer(): Promise<void> {
  if (!server || server.pid === undefined) return;
  const child = server;
  server = null;
  await new Promise<void>((resolve) => {
    if (child.exitCode !== null) {
      resolve();
      return;
    }
    const timer = setTimeout(resolve, 3000);
    child.once('exit', () => {
      clearTimeout(timer);
      resolve();
    });
    if (process.platform === 'win32') {
      spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
    } else {
      child.kill('SIGTERM');
    }
  });
}

function liveSeedRecords(now: number): DiagnosticsHistoryRecord[] {
  return [
    {
      ts: now - 5_000,
      connectionKind: 'router',
      label: 'Home Wi-Fi Router',
      gatewayIp: '192.168.1.1',
      gatewayMs: 2,
      internetMs: 14,
      latencyMs: 14,
      downloadMbps: 95.5,
      uploadMbps: 20,
      jitterMs: 1,
      lossPct: 0,
      dnsMs: 8,
      bufferbloatGrade: 'A',
      healthScore: 90,
      mode: 'live',
    },
    {
      ts: now - 3_000,
      connectionKind: 'ios-hotspot',
      label: 'iPhone Hotspot',
      gatewayIp: '172.20.10.1',
      gatewayMs: 4,
      internetMs: 31,
      jitterMs: 3.5,
      lossPct: 0,
      dnsMs: 12,
      bufferbloatGrade: 'B',
      healthScore: 82,
      mode: 'live',
    },
  ];
}

async function storedRecords(): Promise<DiagnosticsHistoryRecord[]> {
  try {
    const raw = await readFile(path.join(tempDir, 'diagnostics.json'), 'utf8');
    const parsed = JSON.parse(raw) as { records?: DiagnosticsHistoryRecord[] };
    return Array.isArray(parsed.records) ? parsed.records : [];
  } catch {
    return [];
  }
}

async function waitForCondition(check: () => Promise<boolean>, timeoutMs = 15_000): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await check()) return true;
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  return false;
}

function beforeUnloadPrevented(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const event = new Event('beforeunload', { cancelable: true });
    return !window.dispatchEvent(event);
  });
}

beforeAll(async () => {
  try {
    launched = await launchRouterBrowser();
    browserAvailable = true;
  } catch {
    browserAvailable = false;
  }
  if (!browserAvailable) return;

  tempDir = await mkdtemp(path.join(os.tmpdir(), 'netpulse-portability-e2e-'));
  const now = Date.now();
  await writeFile(
    path.join(tempDir, 'diagnostics.json'),
    `${JSON.stringify({ records: liveSeedRecords(now) }, null, 2)}\n`,
    'utf8',
  );
  const sample: TrendSample = {
    ts: now - 1_000,
    gatewayMs: 2,
    internetMs: 14,
    jitterMs: 1,
    lossPct: 0,
    dnsMs: 8,
    healthScore: 90,
    connectionKind: 'router',
    gatewayIp: '192.168.1.1',
    mode: 'live',
    bufferbloatGrade: 'A',
  };
  await writeFile(
    path.join(tempDir, 'trend.json'),
    `${JSON.stringify({ samples: [sample], lastRunAt: new Date(now).toISOString(), lastError: null }, null, 2)}\n`,
    'utf8',
  );

  const port = await freePort();
  baseUrl = `http://127.0.0.1:${port}`;
  const env = {
    ...process.env,
    NETPULSE_DATA_DIR: tempDir,
    NETPULSE_TREND_INTERVAL_MINUTES: '180',
    NEXT_TELEMETRY_DISABLED: '1',
  };
  server = spawn(process.execPath, [NEXT_BIN, 'dev', '-p', String(port), '-H', '127.0.0.1'], {
    cwd: ROOT,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });
  const appendLog = (chunk: Buffer): void => {
    serverLog = `${serverLog}${chunk.toString('utf8')}`.slice(-6000);
  };
  server.stdout?.on('data', appendLog);
  server.stderr?.on('data', appendLog);
  await waitForServer(baseUrl);
}, 120_000);

afterAll(async () => {
  if (launched) await launched.browser.close().catch(() => undefined);
  await stopServer();
  if (tempDir) await rm(tempDir, { recursive: true, force: true }).catch(() => undefined);
});

function createStubPayloads() {
  const scan = demoScan();
  const gateway = demoGateway();
  const connectionContext = classifyConnectionContext({
    gatewayIp: gateway.ip,
    bssid: null,
    interfaceType: 'wifi',
    wifiScanAvailable: true,
  });
  const report = analyzeScan(scan, { fiveGhzProfile: 'ID_CONSUMER_58' });
  const plan = buildRouterPlan(report, gateway, scan);
  const guide = buildRouterGuide({ gateway, scan, report });
  const liveDiagnostics = {
    ...demoDiagnostics(),
    mode: 'live' as const,
    timestamp: new Date().toISOString(),
    connectionKind: 'router' as const,
    gatewayIp: '192.168.1.1',
  };
  return { scan, gateway, connectionContext, report, plan, guide, liveDiagnostics };
}

async function installStubRoutes(page: Page, isRateLimited: () => boolean = () => false): Promise<void> {
  const payloads = createStubPayloads();
  const { scan, gateway, connectionContext, report, plan, guide, liveDiagnostics } = payloads;
  await page.route('**/api/**', async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    if (pathname === '/api/stream') {
      // 204 tells EventSource to stop reconnecting in this deterministic test.
      await route.fulfill({ status: 204 });
      return;
    }
    if (pathname === '/api/preflight') {
      await route.fulfill({ json: demoPreflight() });
      return;
    }
    if (pathname === '/api/scan') {
      await route.fulfill({
        json: { scan, gateway, analysis: report, fiveGhzProfile: 'ID_CONSUMER_58', connectionContext },
      });
      return;
    }
    if (pathname === '/api/connection-context') {
      await route.fulfill({ json: { connectionContext } });
      return;
    }
    if (pathname === '/api/router') {
      await route.fulfill({
        json: {
          gateway,
          guide,
          plan,
          adapters: listRouterAdapters(),
          brandTitle: null,
          fiveGhzProfile: 'ID_CONSUMER_58',
          detectedGatewayIp: gateway.ip,
          gatewaySource: 'os',
          connectionContext,
        },
      });
      return;
    }
    if (pathname === '/api/security') {
      await route.fulfill({ json: { security: demoSecurity(), gateway, warnings: [] } });
      return;
    }
    if (pathname === '/api/speed-diagnostics') {
      if (isRateLimited()) {
        await route.fulfill({
          status: 429,
          headers: { 'Retry-After': '30', 'content-type': 'application/json' },
          body: JSON.stringify({
            error: 'Too many diagnostics requests',
            detail: 'Rate limit is 12 requests per minute. Retry in 30s.',
          }),
        });
        return;
      }
      await route.fulfill({
        json: {
          diagnostics: liveDiagnostics,
          gateway,
          connectionContext,
          storageBackend: 'memory-fallback',
        },
      });
      return;
    }
    // /api/diagnostics-history (GET/POST/DELETE), /api/trend, /api/history and /api/collector hit the real server.
    await route.continue();
  });
}

describe('portability lifecycle end-to-end (Playwright)', () => {
  it(
    'warns before unload for ephemeral live data, exports, clears, restores, and resets the guard',
    async (context) => {
      if (!browserAvailable || !launched) {
        context.skip();
        return;
      }
      const page = launched.page;
      page.on('pageerror', (error) => console.log('[e2e pageerror]', error.message));
      let rateLimited = false;
      await installStubRoutes(page, () => rateLimited);

      const response = await page.goto(`${baseUrl}/app`, { waitUntil: 'domcontentloaded' });
      expect(response?.headers()['x-content-type-options']).toBe('nosniff');
      expect(response?.headers()['x-frame-options']).toBe('DENY');
      expect(response?.headers()['referrer-policy']).toBe('strict-origin-when-cross-origin');
      expect(response?.headers()['permissions-policy']).toContain('camera=()');
      expect(response?.headers()['content-security-policy']).toContain("default-src 'self'");
      const apiResponse = await page.request.get(`${baseUrl}/api/diagnostics-history?mode=live`);
      expect(apiResponse.headers()['x-content-type-options']).toBe('nosniff');
      expect(apiResponse.headers()['x-frame-options']).toBe('DENY');
      expect(apiResponse.headers()['content-security-policy']).toContain("frame-ancestors 'none'");
      page.on('pageerror', (error) => console.log('[e2e pageerror]', error.message));
      // Wait for hydration + initial stubbed scan to finish before switching tabs.
      await page.getByText('Studio_5G_Core').first().waitFor({ state: 'visible', timeout: 30_000 });
      await page.getByRole('tab', { name: /Diagnostics/ }).click();
      await page.getByText('Path & DNS Diagnostics').waitFor({ state: 'visible', timeout: 20_000 });
      await page.getByRole('button', { name: 'Quick refresh' }).waitFor({ state: 'visible', timeout: 20_000 });

      // Record live diagnostics while the server reports memory-fallback storage.
      await page.getByRole('button', { name: 'Quick refresh' }).click();
      expect(await waitForCondition(() => beforeUnloadPrevented(page))).toBe(true);

      const exportButton = page.getByRole('button', { name: 'Download Report (.json)' });
      const importButton = page.getByRole('button', { name: 'Import JSON' });
      await importButton.waitFor({ state: 'visible', timeout: 20_000 });
      expect(await waitForCondition(async () => exportButton.isEnabled())).toBe(true);

      // Export JSON (real GET /api/diagnostics-history returns the seeded live records).
      const downloadPromise = page.waitForEvent('download');
      await exportButton.click();
      const download = await downloadPromise;
      const exportPath = path.join(tempDir, 'connection-comparison-export.json');
      await download.saveAs(exportPath);
      const exported = JSON.parse(await readFile(exportPath, 'utf8')) as {
        schemaVersion: number;
        records: DiagnosticsHistoryRecord[];
      };
      expect(exported.schemaVersion).toBe(1);
      expect(exported.records).toHaveLength(2);
      // Export clears the unexported-data guard.
      expect(await waitForCondition(async () => !(await beforeUnloadPrevented(page)))).toBe(true);

      // Clear live history through the real DELETE route; verify inline confirmation focus + announcements.
      const clearButton = page.getByRole('button', { name: 'Clear live history' });
      await clearButton.click();
      const confirmButton = page.getByRole('button', { name: 'Confirm clear' });
      await confirmButton.waitFor({ state: 'visible' });
      expect(
        await waitForCondition(
          async () => (await page.evaluate(() => document.activeElement?.textContent?.trim() ?? '')) === 'Confirm clear',
        ),
      ).toBe(true);
      await page.getByRole('button', { name: 'Cancel', exact: true }).click();
      await clearButton.waitFor({ state: 'visible' });
      expect(
        await waitForCondition(
          async () => (await page.evaluate(() => document.activeElement?.textContent?.trim() ?? '')) === 'Clear live history',
        ),
      ).toBe(true);
      await clearButton.click();
      await confirmButton.waitFor({ state: 'visible' });
      await confirmButton.click();
      await page
        .getByRole('status')
        .filter({ hasText: /Cleared 2 live diagnostics records/ })
        .waitFor({ state: 'visible', timeout: 15_000 });
      expect(await waitForCondition(async () => (await storedRecords()).length === 0)).toBe(true);
      expect(await beforeUnloadPrevented(page)).toBe(false);

      // Import the exported JSON back through the real POST route.
      const [chooser] = await Promise.all([
        page.waitForEvent('filechooser'),
        importButton.click(),
      ]);
      await chooser.setFiles(exportPath);
      const summary = page.getByRole('status').filter({ hasText: /Import complete/ });
      await summary.waitFor({ state: 'visible', timeout: 15_000 });
      expect(await summary.textContent()).toContain('Import complete — 2 restored');
      expect(await summary.textContent()).toContain('0 duplicates skipped');
      expect(await summary.textContent()).toContain('0 invalid entries skipped');

      expect(await waitForCondition(async () => (await storedRecords()).length === 2)).toBe(true);
      const restored = await storedRecords();
      expect(new Set(restored.map((record) => record.ts))).toEqual(
        new Set(exported.records.map((record) => record.ts)),
      );
      // Imported records are persisted, so the beforeunload guard stays reset.
      expect(await beforeUnloadPrevented(page)).toBe(false);
      expect(await waitForCondition(async () => exportButton.isEnabled())).toBe(true);

      // Rate-limit notice is announced via role=status and clears on the next successful probe.
      const quickButton = page.getByRole('button', { name: 'Quick refresh' });
      const fullButton = page.getByRole('button', { name: 'Full load test' });
      rateLimited = true;
      await quickButton.click();
      const rateNotice = page.getByRole('status').filter({ hasText: /Diagnostics rate limit reached/ });
      await rateNotice.waitFor({ state: 'visible', timeout: 10_000 });
      expect(await rateNotice.textContent()).toContain('Retry in 30s');
      rateLimited = false;
      await quickButton.click();
      expect(
        await waitForCondition(
          async () => (await page.getByRole('status').filter({ hasText: /Diagnostics rate limit reached/ }).count()) === 0,
        ),
      ).toBe(true);

      // Offline UI: clear Offline badge/status, disable live probes, re-enable when back online.
      await launched.context.setOffline(true);
      const offlineStatusBadge = page.getByRole('status').filter({ hasText: /^Offline$/ });
      await offlineStatusBadge.first().waitFor({ state: 'visible', timeout: 10_000 });
      expect(await offlineStatusBadge.count()).toBeGreaterThan(0);
      expect(
        await waitForCondition(async () => (await page.getByRole('status').filter({ hasText: /Offline/ }).count()) > 0),
      ).toBe(true);
      expect(await waitForCondition(async () => quickButton.isDisabled())).toBe(true);
      expect(await fullButton.isDisabled()).toBe(true);
      await launched.context.setOffline(false);
      expect(await waitForCondition(async () => !(await quickButton.isDisabled()))).toBe(true);
      expect(await waitForCondition(async () => (await offlineStatusBadge.count()) === 0)).toBe(true);
    },
    180_000,
  );

  it(
    'offline simulation: renders Offline badge, disables live probes, and recovers without console errors',
    async (context) => {
      if (!browserAvailable || !launched) {
        context.skip();
        return;
      }
      const offlineContext = await launched.browser.newContext({
        viewport: { width: 1440, height: 1000 },
      });
      const page = await offlineContext.newPage();
      const consoleErrors: string[] = [];
      page.on('pageerror', (error) => consoleErrors.push(error.message));
      page.on('console', (message) => {
        if (message.type() === 'error') consoleErrors.push(message.text());
      });
      try {
        await installStubRoutes(page);
        await page.goto(`${baseUrl}/app`, { waitUntil: 'domcontentloaded' });
        await page.getByText('Studio_5G_Core').first().waitFor({ state: 'visible', timeout: 30_000 });
        const healthResponse = await fetch(`${baseUrl}/api/health`);
        expect(healthResponse.status).toBe(200);
        expect(healthResponse.headers.get('cache-control')).toBe('no-store');
        const health = (await healthResponse.json()) as {
          ok?: boolean;
          storageBackend?: string;
          timestamp?: string;
        };
        expect(health.ok).toBe(true);
        expect(['local-disk', 'memory-fallback']).toContain(health.storageBackend);
        expect(Number.isNaN(Date.parse(health.timestamp ?? ''))).toBe(false);
        const manifestResponse = await page.request.get(`${baseUrl}/manifest.webmanifest`);
        expect(manifestResponse.status()).toBe(200);
        const manifestJson = (await manifestResponse.json()) as { short_name?: string };
        expect(manifestJson.short_name).toBe('NetPulse');
        const swResponse = await page.request.get(`${baseUrl}/sw.js`);
        expect(swResponse.status()).toBe(200);
        expect(await swResponse.text()).toContain("self.addEventListener('fetch'");
        expect(await page.locator('link[rel="manifest"]').getAttribute('href')).toBe('/manifest.webmanifest');
        await page.getByRole('tab', { name: /Diagnostics/ }).click();
        const quickButton = page.getByRole('button', { name: 'Quick refresh' });
        const fullButton = page.getByRole('button', { name: 'Full load test' });
        await quickButton.waitFor({ state: 'visible', timeout: 20_000 });
        expect(await quickButton.isEnabled()).toBe(true);
        expect(await fullButton.isEnabled()).toBe(true);
        expect(await page.getByRole('status').filter({ hasText: /^Offline$/ }).count()).toBe(0);

        // Toggle offline and verify badge, status announcement, and disabled live probes.
        await offlineContext.setOffline(true);
        const offlineStatusBadge = page.getByRole('status').filter({ hasText: /^Offline$/ });
        await offlineStatusBadge.first().waitFor({ state: 'visible', timeout: 10_000 });
        expect(await offlineStatusBadge.count()).toBeGreaterThan(0);
        expect(
          await waitForCondition(async () => (await page.getByRole('status').filter({ hasText: /Offline/ }).count()) > 0),
        ).toBe(true);
        expect(await waitForCondition(async () => quickButton.isDisabled())).toBe(true);
        expect(await fullButton.isDisabled()).toBe(true);
        expect(await page.getByTitle(/reconnect to run live diagnostics/i).count()).toBeGreaterThan(0);

        // Recover connectivity and verify UI returns to normal without console errors.
        await offlineContext.setOffline(false);
        expect(await waitForCondition(async () => !(await quickButton.isDisabled()))).toBe(true);
        expect(await fullButton.isEnabled()).toBe(true);
        expect(await waitForCondition(async () => (await offlineStatusBadge.count()) === 0)).toBe(true);
        await new Promise((resolve) => setTimeout(resolve, 500));
        expect(consoleErrors).toEqual([]);
      } finally {
        await offlineContext.close();
      }
    },
    120_000,
  );
});
