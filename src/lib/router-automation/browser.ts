import { existsSync } from 'node:fs';
import type { Browser, BrowserContext, Page } from 'playwright-core';
import { isPrivateGatewayHost } from '../router-automation-plan';

export interface LaunchedRouterBrowser {
  browser: Browser;
  context: BrowserContext;
  page: Page;
  executable: string;
}

const LAUNCH_ARGS = [
  '--no-first-run',
  '--no-default-browser-check',
  '--disable-features=msEdgeFirstRunExperience,msImplicitSignin',
  '--disable-background-networking',
  '--disable-sync',
];

function resolveExecutable(): string | null {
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

/**
 * Launch a Playwright-controlled Chromium using the system browser. We use
 * playwright-core so users do not have to download a separate 150 MB Chromium.
 */
export async function launchRouterBrowser(options: { gatewayIp?: string | null } = {}): Promise<LaunchedRouterBrowser> {
  const playwright = await import('playwright-core');
  const headless = process.env.ROUTER_AUTOMATION_HEADLESS !== '0';
  const executable = resolveExecutable();
  const errors: string[] = [];
  let browser: Browser | null = null;
  let resolvedExecutable = executable;

  if (executable) {
    try {
      browser = await playwright.chromium.launch({ headless, executablePath: executable, args: LAUNCH_ARGS });
    } catch (error) {
      errors.push(error instanceof Error ? error.message : String(error));
    }
  }

  if (!browser) {
    const channels = process.platform === 'win32' ? ['msedge', 'chrome'] : ['chrome', 'msedge'];
    for (const channel of channels) {
      try {
        browser = await playwright.chromium.launch({ headless, channel: channel as 'chrome', args: LAUNCH_ARGS });
        resolvedExecutable = channel;
        break;
      } catch (error) {
        errors.push(error instanceof Error ? error.message : String(error));
      }
    }
  }

  if (!browser) {
    try {
      browser = await playwright.chromium.launch({ headless, args: LAUNCH_ARGS });
      resolvedExecutable = 'bundled chromium';
    } catch (error) {
      errors.push(error instanceof Error ? error.message : String(error));
    }
  }

  if (!browser) {
    throw new Error(
      `Could not launch a Playwright browser. Install Edge/Chrome or run "npx playwright install chromium". ${errors.slice(-1)[0] ?? ''}`.trim(),
    );
  }

  const context = await browser.newContext({
    // Scoped strictly to validated private RFC1918/loopback ONT gateways so a
    // self-signed https:// admin redirect works without weakening TLS globally.
    ignoreHTTPSErrors: isPrivateGatewayHost(options.gatewayIp),
    viewport: { width: 1365, height: 900 },
    locale: 'en-US',
    deviceScaleFactor: 1,
  });
  context.setDefaultTimeout(12_000);
  const page = await context.newPage();
  page.on('dialog', (dialog) => {
    void dialog.accept().catch(() => undefined);
  });
  return { browser, context, page, executable: resolvedExecutable ?? 'unknown' };
}
