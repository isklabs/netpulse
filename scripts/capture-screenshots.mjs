import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { spawn } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright-core';

const root = process.cwd();
const outDir = path.resolve(root, process.env.SCREENSHOT_OUT || 'docs/screenshots');
const externalUrl = process.env.SCREENSHOT_URL?.trim();
const isWindows = process.platform === 'win32';

function findFreePort(start = 3000, end = 3100) {
  return new Promise((resolve, reject) => {
    let port = start;
    const tryPort = () => {
      const tester = createServer();
      tester.unref();
      tester.once('error', () => {
        tester.close();
        port += 1;
        if (port > end) reject(new Error(`No free port between ${start}-${end}.`));
        else tryPort();
      });
      tester.once('listening', () => tester.close(() => resolve(port)));
      tester.listen(port, '127.0.0.1');
    };
    tryPort();
  });
}

function resolveExecutable() {
  const envPath = process.env.ROUTER_BROWSER_PATH?.trim();
  if (envPath) return envPath;
  const candidates =
    process.platform === 'win32'
      ? [
          'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
          'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
          'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
          'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
        ]
      : process.platform === 'darwin'
        ? [
            '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
            '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
            '/Applications/Chromium.app/Contents/MacOS/Chromium',
          ]
        : [
            '/usr/bin/google-chrome',
            '/usr/bin/google-chrome-stable',
            '/usr/bin/chromium',
            '/usr/bin/chromium-browser',
            '/usr/bin/microsoft-edge',
            '/snap/bin/chromium',
          ];
  return candidates.find((candidate) => existsSync(candidate)) ?? null;
}

async function waitForServer(url, timeoutMs = 60_000) {
  const deadline = Date.now() + timeoutMs;
  let lastError = '';
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(3000), redirect: 'manual' });
      if (response.status < 500) return;
      lastError = `HTTP ${response.status}`;
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
    }
    await new Promise((resolve) => setTimeout(resolve, 350));
  }
  throw new Error(`Timed out waiting for ${url}: ${lastError}`);
}

async function startServer() {
  if (!existsSync(path.join(root, '.next', 'BUILD_ID'))) {
    throw new Error('No production build found. Run "npm run build" first.');
  }
  const port = await findFreePort(3000, 3100);
  const url = `http://127.0.0.1:${port}`;
  const dataDir = path.join(os.tmpdir(), `netpulse-screenshots-${process.pid}`);
  mkdirSync(dataDir, { recursive: true });
  const child = spawn(
    process.execPath,
    [path.join(root, 'node_modules', 'next', 'dist', 'bin', 'next'), 'start', '-p', String(port), '-H', '127.0.0.1'],
    {
      cwd: root,
      env: { ...process.env, NETPULSE_DATA_DIR: dataDir, NETPULSE_NO_OPEN: '1', NEXT_TELEMETRY_DISABLED: '1' },
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    },
  );
  let log = '';
  const append = (chunk) => {
    log = `${log}${chunk.toString('utf8')}`.slice(-4000);
  };
  child.stdout?.on('data', append);
  child.stderr?.on('data', append);
  try {
    await waitForServer(url);
  } catch (error) {
    child.kill();
    throw new Error(`${error instanceof Error ? error.message : String(error)}\n${log}`);
  }
  const stop = () => {
    if (child.exitCode !== null) return;
    if (isWindows && child.pid) spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
    else child.kill('SIGTERM');
  };
  return { url, stop, cleanup: () => rmSync(dataDir, { recursive: true, force: true }) };
}

async function main() {
  mkdirSync(outDir, { recursive: true });
  const server = externalUrl ? null : await startServer();
  const baseUrl = externalUrl || server.url;
  const executable = resolveExecutable();
  const browser = await chromium.launch({
    headless: true,
    ...(executable ? { executablePath: executable } : {}),
    args: ['--no-first-run', '--no-default-browser-check', '--disable-features=msEdgeFirstRunExperience,msImplicitSignin'],
  });
  try {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 1000 },
      deviceScaleFactor: 1,
      colorScheme: 'dark',
      locale: 'en-US',
    });
    const page = await context.newPage();
    await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('h1', { timeout: 20_000 });
    await page.waitForTimeout(1200);
    await page.screenshot({ path: path.join(outDir, 'landing.png') });
    console.log('captured landing.png');

    await page.goto(`${baseUrl}/app`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('h1', { timeout: 20_000 });

    const demoSwitch = page.getByRole('switch', { name: 'Toggle demo simulation mode' });
    if ((await demoSwitch.getAttribute('aria-checked')) !== 'true') {
      await demoSwitch.click();
    }
    await page.waitForSelector('#panel-5ghz table tbody tr', { timeout: 25_000 });
    await page.waitForTimeout(700);

    const dismissToasts = async () => {
      for (let attempt = 0; attempt < 6; attempt += 1) {
        const buttons = page.locator('button[aria-label="Dismiss notification"]');
        const count = await buttons.count();
        if (count === 0) break;
        await buttons.first().click({ force: true }).catch(() => undefined);
        await page.waitForTimeout(150);
      }
      await page.waitForTimeout(200);
    };

    const shot = async (name) => {
      await dismissToasts();
      const file = path.join(outDir, name);
      await page.screenshot({ path: file });
      console.log(`captured ${name}`);
    };
    const shotEl = async (selector, name) => {
      await dismissToasts();
      const locator = page.locator(selector).first();
      await locator.scrollIntoViewIfNeeded();
      await page.waitForTimeout(250);
      await locator.screenshot({ path: path.join(outDir, name) });
      console.log(`captured ${name}`);
    };

    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(300);

    // Hero: fit cleanly through the tab bar instead of slicing the next card.
    const tabBarBottom = await page.evaluate(() => {
      const tablist = document.querySelector('[role="tablist"]');
      if (!tablist) return 0;
      const rect = tablist.getBoundingClientRect();
      return Math.round(rect.bottom + window.scrollY);
    });
    if (tabBarBottom > 400 && tabBarBottom < 1400) {
      await page.setViewportSize({ width: 1440, height: tabBarBottom + 10 });
      await page.waitForTimeout(250);
    }
    await shot('dashboard.png');
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.waitForTimeout(200);

    await shotEl('#panel-5ghz', 'channel-optimizer.png');

    await page.locator('#tab-diagnostics').click();
    await page.waitForSelector('#panel-diagnostics', { timeout: 15_000 });
    await page.waitForTimeout(1200);
    const quick = page.getByRole('button', { name: /Quick refresh|Run diagnostics/ }).first();
    if (await quick.count()) {
      await Promise.all([
        page.waitForResponse((response) => response.url().includes('/api/speed-diagnostics'), { timeout: 15_000 }).catch(() => null),
        quick.click(),
      ]);
      await page.waitForTimeout(800);
    }
    await shotEl('#panel-diagnostics > div > div.grid', 'diagnostics.png');

    await page.locator('#tab-walktest').click();
    await page.waitForSelector('#panel-walktest', { timeout: 15_000 });
    await page.waitForTimeout(1800);
    await shotEl('#panel-walktest', 'walktest-heatmap.png');

    await page.locator('#tab-lan').click();
    await page.waitForSelector('#panel-lan', { timeout: 15_000 });
    await page.waitForTimeout(2500);
    await shotEl('#panel-lan', 'lan-devices.png');

    console.log(`Screenshots written to ${outDir}`);
  } finally {
    await browser.close().catch(() => undefined);
    server?.stop();
    server?.cleanup();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
