import { randomUUID } from 'node:crypto';
import type { Page } from 'playwright-core';
import type { HuaweiApplyPlan, RouterAutomationResult } from '../types';
import { captureScreenshot } from './artifacts';
import { launchRouterBrowser } from './browser';
import { runDnsStep } from './dns';
import { classifyHuaweiLoginBody } from './login-errors';
import { logoutHuaweiSession } from './logout';
import {
  DNS_PATHS,
  LOGIN_PASSWORD_SELECTORS,
  LOGIN_SUBMIT_SELECTORS,
  LOGIN_USER_SELECTORS,
  WLAN_24_PATHS,
  WLAN_5_PATHS,
  firstVisible,
  pageBodyText,
} from './selectors';
import {
  buildHuaweiFallbackChecklist,
  createRunState,
  recordStep,
  safeAutomationError,
  type HuaweiAutomationMode,
} from './steps';
import { runWirelessStep } from './wireless';

export interface HuaweiAutomationOptions {
  mode: HuaweiAutomationMode;
  gatewayIp: string;
  plan: HuaweiApplyPlan;
  credentials?: { username: string; password: string };
}

interface LoginFields {
  username: string;
  password: string;
}

async function detectLoginFields(page: Page): Promise<LoginFields | null> {
  const user = await firstVisible(page!, LOGIN_USER_SELECTORS);
  const password = await firstVisible(page!, LOGIN_PASSWORD_SELECTORS);
  if (!user || !password) return null;
  return { username: user.selector, password: password.selector };
}

/**
 * Playwright-powered Huawei ONT (ISP firmware) automation.
 *
 * Probe: opens the login page without credentials and detects selectors.
 * Preview: logs in, navigates WLAN 2.4/5 and DHCP/DNS, captures screenshots,
 * but never writes. Apply: sets channel/width/DNS, clicks Save/Apply and logs
 * verification. Credentials are decrypted by the API, used only for login, and
 * never logged or included in the result.
 */
export async function runHuaweiOntAutomation(options: HuaweiAutomationOptions): Promise<RouterAutomationResult> {
  const runId = randomUUID();
  const state = createRunState(runId, options.mode, options.gatewayIp);
  const origin = `http://${options.gatewayIp}`;
  let browser: Awaited<ReturnType<typeof launchRouterBrowser>>['browser'] | null = null;
  let page: Page | null = null;

  try {
    const launched = await launchRouterBrowser({ gatewayIp: options.gatewayIp });
    browser = launched.browser;
    page = launched.page;
    state.detected.executable = launched.executable;

    const landing = await recordStep(state, page!, {
      id: 'open-admin',
      label: 'Open Huawei ONT admin page',
      screenshotName: '01-login-page.png',
      screenshotLabel: 'Admin login page',
      action: async () => {
        await page?.goto(origin, { waitUntil: 'domcontentloaded', timeout: 20_000 });
        await page?.waitForTimeout(900);
        const title = (await page?.title()) ?? '';
        state.detected.title = title;
        state.detected.frames = page?.frames().length ?? 0;
        return {
          status: 'success',
          detail: `Loaded ${origin}${title ? ` — “${title}”` : ''} (${state.detected.frames} frame(s)).`,
        };
      },
    });
    if (landing.status === 'failed') throw new Error('Could not open the Huawei ONT admin page.');

    const loginFields = await detectLoginFields(page);
    state.detected.loginUserSelector = loginFields?.username ?? null;
    state.detected.loginPasswordSelector = loginFields?.password ?? null;

    await recordStep(state, page!, {
      id: 'detect-login',
      label: 'Detect login form and firmware selectors',
      action: async () => {
        if (!loginFields) {
          state.fatal = true;
          return {
            status: 'warning',
            detail: 'No username/password inputs found. The login page may use a different iframe; use the fallback checklist.',
          };
        }
        return {
          status: 'success',
          detail: `Login form detected (user: ${loginFields.username}, password: ${loginFields.password}).`,
        };
      },
    });

    if (options.mode === 'probe') {
      await recordStep(state, page!, {
        id: 'probe',
        label: 'Probe complete (no credentials used)',
        action: async () => ({
          status: 'success',
          detail: 'Login page and selectors captured. Use Preview with credentials to inspect WLAN/DNS forms and capture settings screenshots.',
        }),
      });
    }

    else if (state.fatal || !loginFields) {
      // The detect-login warning above is enough; return with the fallback checklist.
    } else if (!options.credentials) {
      state.fatal = true;
      await recordStep(state, page!, {
        id: 'login',
        label: 'Authenticate to the ONT',
        action: async () => ({
          status: 'failed',
          detail: 'No decrypted credentials were provided. The encrypted payload may be invalid.',
        }),
      });
    } else {
      await recordStep(state, page!, {
        id: 'login',
        label: 'Authenticate to the ONT',
        screenshotName: '02-after-login.png',
        screenshotLabel: 'After login',
        action: async () => {
          const password = await firstVisible(page!, LOGIN_PASSWORD_SELECTORS);
          const user = await firstVisible(page!, LOGIN_USER_SELECTORS);
          if (!password || !user) return { status: 'failed', detail: 'Login fields disappeared before authentication.' };
          try {
            await user.locator.fill(options.credentials?.username ?? '');
            await password.locator.fill(options.credentials?.password ?? '');
            const submit = await firstVisible(page!, LOGIN_SUBMIT_SELECTORS);
            if (submit) await submit.locator.click();
            else await password.locator.press('Enter');
            await page!.waitForTimeout(2600);
            state.detected.frames = page!.frames().length;
            state.detected.url = page!.url();
            state.detected.title = await page!.title().catch(() => '');
            const stillPassword = await password.locator.isVisible().catch(() => false);
            if (stillPassword) {
              const body = await pageBodyText(page!);
              const classification = classifyHuaweiLoginBody(body);
              state.fatal = true;
              return {
                status: 'failed',
                detail:
                  classification.issue === 'none'
                    ? 'Login did not establish a session. Credentials were not logged or stored.'
                    : classification.message,
              };
            }
            state.loggedIn = true;
            return { status: 'success', detail: 'Login accepted; admin session established.' };
          } catch (error) {
            state.fatal = true;
            return {
              status: 'failed',
              detail: `Login automation failed: ${safeAutomationError(error instanceof Error ? error.message : String(error))}`,
            };
          }
        },
      });

      if (!state.fatal) {
        await runWirelessStep(state, page!, origin, '2.4', options.plan.channel24, 20, WLAN_24_PATHS);
        await runWirelessStep(state, page!, origin, '5', options.plan.channel5, options.plan.width5, WLAN_5_PATHS);
        await runDnsStep(state, page!, origin, options.plan, DNS_PATHS);

        await recordStep(state, page!, {
          id: 'verify',
          label: options.mode === 'apply' ? 'Post-save verification' : 'Preview verification',
          screenshotName: options.mode === 'apply' ? '06-final.png' : '06-preview.png',
          screenshotLabel: options.mode === 'apply' ? 'After applying changes' : 'Final preview',
          action: async () => {
            if (options.mode === 'preview') {
              return {
                status: 'success',
                detail: `Preview only — no values were written. Planned 2.4G CH ${options.plan.channel24}/20 MHz, 5G CH ${options.plan.channel5}/${options.plan.width5} MHz, DNS ${options.plan.dnsPrimary}/${options.plan.dnsSecondary}.`,
              };
            }
            await page!.waitForTimeout(900);
            const saved = state.saveResults.wlan24 && state.saveResults.wlan5 && state.saveResults.dns;
            return {
              status: saved ? 'success' : 'warning',
              detail: saved
                ? 'All three Apply/Save targets were clicked. Reload the router UI and re-scan WiFi to verify the changes.'
                : `Save results — 2.4G: ${state.saveResults.wlan24 ? 'saved' : 'not confirmed'}, 5G: ${state.saveResults.wlan5 ? 'saved' : 'not confirmed'}, DNS: ${state.saveResults.dns ? 'saved' : 'not confirmed'}. Verify manually.`,
            };
          },
        });
      }
    }


  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const navigationError = /net::ERR_|ERR_[A-Z]|navigation|navigat|goto|Target page|Timeout/i.test(message);
    if (navigationError) {
      await recordStep(state, page, {
        id: 'navigation-diagnostic',
        label: 'Navigation diagnostic',
        action: async () => ({
          status: 'warning',
          detail: `A navigation error interrupted the ${options.mode} run: ${safeAutomationError(message)}. The guaranteed logout step still runs and the fallback checklist remains valid.`,
        }),
      });
    }
    await recordStep(state, page, {
      id: 'fatal',
      label: 'Automation failed',
      action: async () => ({
        status: 'failed',
        detail: safeAutomationError(message),
      }),
    });
    state.fatal = true;
    if (page) {
      try {
        const shot = await captureScreenshot(page, runId, '99-failure.png', 'Failure screenshot');
        state.screenshots.push(shot);
      } catch {
        // no screenshot available
      }
    }
  } finally {
    if (page && (state.loggedIn || state.steps.some((step) => step.id === 'login' && step.status === 'success'))) {
      await recordStep(state, page, {
        id: 'logout',
        label: 'Close Huawei admin session',
        screenshotName: '07-logout.png',
        screenshotLabel: 'After logout',
        action: async () => {
          const result = await logoutHuaweiSession(page!, origin);
          state.loggedIn = false;
          return { status: result.ok ? 'success' : 'warning', detail: result.detail };
        },
      });
    }
    try {
      await browser?.close();
    } catch {
      // ignore
    }
  }

  const failed = state.steps.some((step) => step.status === 'failed');
  const savedAll = state.saveResults.wlan24 && state.saveResults.wlan5 && state.saveResults.dns;
  const loginFailure = state.steps.find((step) => step.id === 'login' && step.status === 'failed')?.detail ?? null;
  const lockedFields = state.fieldStates.filter((field) => field.disabled || field.readOnly);
  const message =
    options.mode === 'probe'
      ? 'Router UI probe complete. No credentials were used and no settings were changed.'
      : options.mode === 'preview'
        ? failed
          ? `${loginFailure ?? 'Preview completed with failures.'} Do not apply automatically; use the manual fallback checklist.`
          : lockedFields.length > 0
            ? `Preview completed, but ${lockedFields.length} field(s) are ISP-locked. Apply cannot be authorized; use the manual fallback checklist.`
            : 'Preview complete. Review the screenshots and step log before saving. No router settings were changed.'
        : savedAll && !failed
          ? 'Automation finished and all Apply/Save targets were clicked. Verify in the router UI and re-scan the WiFi.'
          : `${loginFailure ?? 'Automation finished with warnings or failures.'} Verify manually before relying on the changes.`;

  return {
    runId,
    adapterId: 'huawei-ont-playwright',
    brand: 'Huawei',
    gatewayIp: options.gatewayIp,
    mode: options.mode,
    plan: options.plan,
    previewToken: null,
    previewExpiresAt: null,
    saved: options.mode === 'apply' && savedAll,
    steps: state.steps,
    screenshots: state.screenshots,
    fallbackChecklist: buildHuaweiFallbackChecklist(options.plan, options.gatewayIp),
    detected: state.detected,
    fieldStates: state.fieldStates,
    previousConfig: state.previousConfig,
    verification: null,
    message,
  };
}

