import type { Page } from 'playwright-core';
import {
  LOGIN_PASSWORD_SELECTORS,
  LOGOUT_PATHS,
  LOGOUT_SELECTORS,
  firstVisible,
  pageBodyText,
  type LogoutResult,
} from './selectors';

async function looksLoggedOut(page: Page): Promise<boolean> {
  const password = await firstVisible(page, LOGIN_PASSWORD_SELECTORS);
  if (password) return true;
  const url = page.url().toLowerCase();
  return /login|logout/.test(url);
}

/**
 * Explicitly close the Huawei admin session before the browser closes.
 * EG8145V5 firmware limits concurrent admin sessions, so this is best-effort but
 * always logged. Never leaves the context open without trying both the visible
 * Logout control and known logout endpoints.
 */
export async function logoutHuaweiSession(page: Page, origin: string): Promise<LogoutResult> {
  const clickTarget = await firstVisible(page, LOGOUT_SELECTORS);
  if (clickTarget) {
    try {
      await clickTarget.locator.click();
      await page.waitForTimeout(1500);
      if (await looksLoggedOut(page)) {
        return { ok: true, detail: 'Clicked the Huawei Logout control; the login page is visible again.' };
      }
    } catch {
      // Try logout endpoints below.
    }
  }

  for (const path of LOGOUT_PATHS) {
    try {
      const response = await page.goto(`${origin}${path}`, { waitUntil: 'domcontentloaded', timeout: 7000 });
      await page.waitForTimeout(500);
      const status = response?.status() ?? 0;
      if (status >= 400) continue;
      const body = (await pageBodyText(page)).toLowerCase();
      if ((await looksLoggedOut(page)) || /login|username|password/.test(body)) {
        return { ok: true, detail: `Logout endpoint ${path} returned the login page.` };
      }
    } catch {
      // Try the next known logout path.
    }
  }

  return {
    ok: false,
    detail: 'Could not confirm Huawei logout. The ONT limits concurrent admin sessions; wait 2–5 minutes before logging in again.',
  };
}
