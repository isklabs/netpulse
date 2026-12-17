import type { Frame, Locator, Page } from 'playwright-core';

export const LOGIN_USER_SELECTORS = [
  '#txt_Username',
  'input[name="UserName"]',
  'input[name="username"]',
  'input[name="user"]',
  'input[id*="user" i]',
  'input[name*="user" i]',
  'input[type="text"]',
];
export const LOGIN_PASSWORD_SELECTORS = ['#txt_Password', 'input[type="password"]', 'input[name*="pass" i]', 'input[id*="pass" i]'];
export const LOGIN_SUBMIT_SELECTORS = [
  '#loginbutton',
  '#loginbtn',
  '#button',
  'button[type="submit"]',
  'input[type="submit"]',
  'input[value*="Login" i]',
  'button:has-text("Login")',
  'button:has-text("Log In")',
  'a:has-text("Login")',
  'input[value*="登录"]',
  'button:has-text("登录")',
];
export const WLAN_24_PATHS = [
  '/html/ssmp/wlan/wlanbasic.asp',
  '/html/ssmp/wlan/wlan_basic.asp',
  '/html/ssmp/wlan/wlan.asp',
  '/html/network/wlan.asp',
];
export const WLAN_5_PATHS = [
  '/html/ssmp/wlan/wlanbasic5g.asp',
  '/html/ssmp/wlan/wlan_basic5g.asp',
  '/html/ssmp/wlan/wlan5g.asp',
  '/html/ssmp/wlan/wlanbasic.asp?band=5g',
  '/html/network/wlan5g.asp',
];
export const DNS_PATHS = [
  '/html/ssmp/dhcp/dhcpbasic.asp',
  '/html/ssmp/dhcp/dhcp_basic.asp',
  '/html/ssmp/dhcp/dhcpserver.asp',
  '/html/ssmp/lan/lanbasic.asp',
  '/html/ssmp/network/lan.asp',
];
export const CHANNEL_SELECTORS = [
  'select[name*="channel" i]',
  'select[id*="channel" i]',
  'select[name*="chan" i]',
  'select[id*="chan" i]',
];
export const WIDTH_SELECTORS = [
  'select[name*="bandwidth" i]',
  'select[id*="bandwidth" i]',
  'select[name*="width" i]',
  'select[id*="width" i]',
];
export const SAVE_SELECTORS = [
  '#btnApply',
  '#button_apply',
  'input[value*="Apply" i]',
  'input[value*="Save" i]',
  'input[value*="确定"]',
  'button:has-text("Apply")',
  'button:has-text("Save")',
  'button:has-text("确定")',
  'button:has-text("应用")',
  'a:has-text("Apply")',
];
export const LOGOUT_SELECTORS = [
  '#logout',
  '#logoutbtn',
  '#btnLogout',
  'a[href*="logout" i]',
  'button[id*="logout" i]',
  'button:has-text("Logout")',
  'button:has-text("Log Out")',
  'a:has-text("Logout")',
  'a:has-text("Log Out")',
  'input[value*="Logout" i]',
  'a:has-text("退出")',
  'button:has-text("退出")',
];
export const LOGOUT_PATHS = ['/html/logout.asp', '/logout.asp', '/logout.cgi', '/html/ssmp/common/logout.asp', '/cgi-bin/logout.cgi'];

export interface LogoutResult {
  ok: boolean;
  detail: string;
}

export const DNS_INPUT_SELECTORS = [
  'input[name*="dns" i]',
  'input[id*="dns" i]',
  'input[name*="domainnameserver" i]',
  'input[name*="preferred" i]',
  'input[name*="primarydns" i]',
  'input[name*="secondarydns" i]',
];

export interface Located {
  frame: Frame;
  selector: string;
  locator: Locator;
}

export async function firstVisible(page: Page, selectors: string[]): Promise<Located | null> {
  for (const frame of page.frames()) {
    for (const selector of selectors) {
      try {
        const locator = frame.locator(selector).first();
        if ((await locator.count()) > 0 && (await locator.isVisible())) return { frame, selector, locator };
      } catch {
        // try next
      }
    }
  }
  return null;
}

export async function firstVisibleInFrame(frame: Frame, selectors: string[]): Promise<Located | null> {
  for (const selector of selectors) {
    try {
      const locator = frame.locator(selector).first();
      if ((await locator.count()) > 0 && (await locator.isVisible())) return { frame, selector, locator };
    } catch {
      // continue
    }
  }
  return null;
}

export async function readSelectOptions(locator: Locator): Promise<Array<{ value: string; label: string }>> {
  return locator.evaluate((element) => {
    if (!(element instanceof HTMLSelectElement)) return [];
    return Array.from(element.options).map((option) => ({ value: option.value, label: option.textContent?.trim() ?? '' }));
  });
}

export async function selectValue(locator: Locator, value: string): Promise<boolean> {
  try {
    await locator.selectOption(value);
    return true;
  } catch {
    try {
      await locator.evaluate((element, target) => {
        if (!(element instanceof HTMLSelectElement)) return;
        element.value = String(target);
        element.dispatchEvent(new Event('change', { bubbles: true }));
      }, value);
      return true;
    } catch {
      return false;
    }
  }
}

export async function clickSave(page: Page): Promise<boolean> {
  const located = await firstVisible(page, SAVE_SELECTORS);
  if (!located) return false;
  try {
    await located.locator.click();
    await page.waitForTimeout(1600);
    return true;
  } catch {
    return false;
  }
}

export async function navigateToPath(page: Page, origin: string, paths: string[]): Promise<string | null> {
  for (const candidate of paths) {
    try {
      const response = await page.goto(`${origin}${candidate}`, { waitUntil: 'domcontentloaded', timeout: 10_000 });
      await page.waitForTimeout(500);
      const status = response?.status() ?? 0;
      if (status >= 400) continue;
      const title = (await page.title()).toLowerCase();
      const bodyText = (await page.locator('body').innerText().catch(() => '')).toLowerCase();
      if (/404|not found|error|no page/.test(title) || /404|not found/.test(bodyText.slice(0, 400))) continue;
      return candidate;
    } catch {
      // Try the next Huawei path.
    }
  }
  return null;
}

export async function pageBodyText(page: Page): Promise<string> {
  return page.locator('body').innerText({ timeout: 2000 }).catch(() => '');
}

/** Collect password-like DNS inputs from every visible frame. */
export async function findDnsInputs(page: Page): Promise<Located[]> {
  const inputs: Located[] = [];
  for (const frame of page.frames()) {
    for (const selector of DNS_INPUT_SELECTORS) {
      try {
        const locator = frame.locator(selector);
        const count = Math.min(await locator.count(), 4);
        for (let index = 0; index < count; index += 1) {
          const candidate = locator.nth(index);
          if (await candidate.isVisible()) {
            inputs.push({ frame, selector: `${selector} >> nth=${index}`, locator: candidate });
          }
        }
      } catch {
        // continue
      }
    }
  }
  const seen = new Set<string>();
  return inputs.filter((entry) => {
    const key = entry.selector;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
