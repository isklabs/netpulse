import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createServer, type Server } from 'node:http';
import { mkdir, mkdtemp, readdir, rm, utimes, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { encryptRouterCredentials } from '../src/lib/router-crypto';
import { decryptRouterCredentials, getRouterEncryptionPublicKey } from '../src/lib/router-credentials';
import { DEFAULT_HUAWEI_PLAN, buildRollbackPlan, isPrivateGatewayHost, matchOption, sanitizeHuaweiPlan } from '../src/lib/router-automation-plan';
import { consumePreviewSession, createPreviewSession, plansMatch } from '../src/lib/router-preview-store';
import { runHuaweiOntAutomation } from '../src/lib/router-automation/huawei';
import { launchRouterBrowser } from '../src/lib/router-automation/browser';
import { cleanupRouterArtifacts } from '../src/lib/router-automation/artifacts';
import { isLockedField } from '../src/lib/router-automation/steps';
import { parseNumericChoice } from '../src/lib/router-automation/fields';
import { classifyHuaweiLoginBody } from '../src/lib/router-automation/login-errors';
import { evaluateApplyVerification, pollForAssociation } from '../src/lib/router-post-apply';
import type { WifiInterfaceInfo } from '../src/lib/types';

describe('router credential encryption and plan helpers', () => {
  it('round-trips hybrid encrypted credentials without plaintext transport', async () => {
    const { publicKey } = getRouterEncryptionPublicKey();
    const encrypted = await encryptRouterCredentials(publicKey, { username: 'admin', password: 's3cret-value' });
    expect(encrypted.encryptedKey).not.toContain('admin');
    expect(encrypted.ciphertext).not.toContain('s3cret');
    const decrypted = decryptRouterCredentials(encrypted);
    expect(decrypted).toEqual({ username: 'admin', password: 's3cret-value' });
  });

  it('rejects tampered ciphertext and invalid plans', async () => {
    const { publicKey } = getRouterEncryptionPublicKey();
    const encrypted = await encryptRouterCredentials(publicKey, { username: 'user', password: 'pw' });
    const tampered = { ...encrypted, ciphertext: `${encrypted.ciphertext.slice(0, -4)}AAAA` };
    expect(() => decryptRouterCredentials(tampered)).toThrow();
    expect(sanitizeHuaweiPlan({ ...DEFAULT_HUAWEI_PLAN, channel24: 2 }).plan).toBeNull();
    expect(sanitizeHuaweiPlan({ ...DEFAULT_HUAWEI_PLAN, width24: 40 }).plan).toBeNull();
    expect(sanitizeHuaweiPlan({ ...DEFAULT_HUAWEI_PLAN, channel5: 37 }).plan).toBeNull();
    expect(sanitizeHuaweiPlan({ ...DEFAULT_HUAWEI_PLAN, channel5: 36 }).plan).toBeNull();
    expect(sanitizeHuaweiPlan({ ...DEFAULT_HUAWEI_PLAN, dnsPrimary: 'not-an-ip' }).plan).toBeNull();
    expect(sanitizeHuaweiPlan(DEFAULT_HUAWEI_PLAN).plan).toEqual(DEFAULT_HUAWEI_PLAN);
  });

  it('matches Huawei option labels and enforces single-use preview tokens', () => {
    expect(matchOption([{ value: '6', label: '6 (2437MHz)' }], 6, 'channel')).toEqual({ value: '6', label: '6 (2437MHz)' });
    expect(matchOption([{ value: '80', label: '80MHz' }], 80, 'width')).toEqual({ value: '80', label: '80MHz' });
    expect(matchOption([{ value: 'auto', label: 'Auto' }], 36, 'channel')).toBeNull();
    expect(matchOption([{ value: '0', label: '20/40/80 MHz' }], 80, 'width')).toBeNull();
    expect(plansMatch(DEFAULT_HUAWEI_PLAN, { ...DEFAULT_HUAWEI_PLAN })).toBe(true);
    const session = createPreviewSession('192.168.1.1', DEFAULT_HUAWEI_PLAN);
    expect(consumePreviewSession(session.token)?.token).toBe(session.token);
    expect(consumePreviewSession(session.token)).toBeNull();
  });
});


const SAVE_LOG: string[] = [];
let LOCK_FIELDS = false;

function loginPage(): string {
  return `<!doctype html><html><head><title>EG8145V5</title></head><body>
  <h1>Huawei EG8145V5</h1>
  <form method="post" action="/login">
    <label>Account <input id="txt_Username" name="txt_Username" type="text"></label>
    <label>Password <input id="txt_Password" name="txt_Password" type="password"></label>
    <input id="button" type="submit" value="Login">
  </form></body></html>`;
}

function optionList(values: number[], selected: number): string {
  return values.map((value) => `<option value="${value}"${value === selected ? ' selected' : ''}>${value} (${value}MHz)</option>`).join('');
}

function wlanPage(band: '2.4' | '5'): string {
  const channels = band === '2.4' ? [1, 6, 11] : [36, 40, 44, 48, 149, 153, 157, 161];
  const widths = band === '2.4' ? [20, 40] : [20, 40, 80];
  const suffix = band === '2.4' ? '24' : '5';
  const disabled = LOCK_FIELDS ? ' disabled' : '';
  return `<!doctype html><html><head><title>${band}G WLAN</title></head><body>
  <h1>${band} GHz WLAN Basic Configuration</h1>
  <label>Channel <select name="wl_channel_${suffix}"${disabled}>
    ${optionList(channels, band === '2.4' ? 1 : 149)}
  </select></label>
  <label>Channel Width <select name="chan_width_${suffix}"${disabled}>
    ${optionList(widths, band === '2.4' ? 20 : 40)}
  </select></label>
  <input id="btnApply" type="button" value="Apply" onclick="fetch('/save?form=${suffix}&channel=' + encodeURIComponent(document.querySelector('[name=wl_channel_${suffix}]').value) + '&width=' + encodeURIComponent(document.querySelector('[name=chan_width_${suffix}]').value))">
  </body></html>`;
}

function dnsPage(): string {
  const readOnly = LOCK_FIELDS ? ' readonly' : '';
  return `<!doctype html><html><head><title>DHCP Configuration</title></head><body>
  <h1>DHCP DNS Settings</h1>
  <label>Primary DNS <input name="primaryDns" value="192.168.1.1" type="text"${readOnly}></label>
  <label>Secondary DNS <input name="secondaryDns" value="8.8.8.8" type="text"${readOnly}></label>
  <button id="btnApply" onclick="fetch('/save?form=dns&dns1=' + encodeURIComponent(document.querySelector('[name=primaryDns]').value) + '&dns2=' + encodeURIComponent(document.querySelector('[name=secondaryDns]').value))">Apply</button>
  </body></html>`;
}

let server: Server | null = null;
let origin = '';
let browserAvailable = false;
const runIds: string[] = [];

beforeAll(async () => {
  server = createServer((request, response) => {
    const url = request.url ?? '/';
    if (url.startsWith('/save')) {
      SAVE_LOG.push(url);
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end('{"ok":true}');
      return;
    }
    let html = '';
    if (request.method === 'POST' && url === '/login') html = wlanPage('2.4');
    else if (url === '/' || url.startsWith('/login')) html = loginPage();
    else if (url.startsWith('/html/logout.asp')) html = loginPage();
    else if (url.startsWith('/html/ssmp/wlan/wlanbasic.asp')) html = wlanPage('2.4');
    else if (url.startsWith('/html/ssmp/wlan/wlanbasic5g.asp')) html = wlanPage('5');
    else if (url.startsWith('/html/ssmp/dhcp/dhcpbasic.asp')) html = dnsPage();
    if (!html) {
      response.writeHead(404, { 'content-type': 'text/plain' });
      response.end('not found');
      return;
    }
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    response.end(html);
  });
  await new Promise<void>((resolve) => server?.listen(0, '127.0.0.1', () => resolve()));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('No fixture server address');
  origin = `127.0.0.1:${address.port}`;
  try {
    const launched = await launchRouterBrowser();
    await launched.browser.close();
    browserAvailable = true;
  } catch {
    browserAvailable = false;
  }
}, 60_000);

afterAll(async () => {
  for (const runId of runIds) {
    await rm(path.join(process.cwd(), '.data', 'router-runs', runId), { recursive: true, force: true }).catch(() => undefined);
  }
  await new Promise<void>((resolve) => {
    if (!server) return resolve();
    server.close(() => resolve());
  });
});

describe('Huawei ONT Playwright automation (local fixture)', () => {
  it(
    'previews and applies channel/width/DNS without leaking credentials',
    async (context) => {
      if (!browserAvailable) {
        context.skip();
        return;
      }
      const credentials = { username: 'admin', password: 'fixture-password' };
      SAVE_LOG.length = 0;

      const preview = await runHuaweiOntAutomation({
        mode: 'preview',
        gatewayIp: origin,
        plan: DEFAULT_HUAWEI_PLAN,
        credentials,
      });
      runIds.push(preview.runId);
      expect(preview.steps.find((step) => step.id === 'login')?.status).toBe('success');
      expect(preview.steps.find((step) => step.id === 'wlan-2.4')?.status).toBe('success');
      expect(preview.steps.find((step) => step.id === 'wlan-5')?.status).toBe('success');
      expect(preview.steps.find((step) => step.id === 'dns')?.status).toBe('success');
      expect(preview.detected.loginUserSelector).toBe('#txt_Username');
      expect(preview.detected.channel24Selector).toContain('channel');
      expect(preview.detected.channel5Selector).toContain('channel');
      expect(preview.detected.dnsSelectors.length).toBeGreaterThanOrEqual(2);
      expect(preview.saved).toBe(false);
      expect(SAVE_LOG).toHaveLength(0);
      expect(preview.screenshots.length).toBeGreaterThanOrEqual(6);
      expect(preview.previousConfig).toMatchObject({
        channel24: 1,
        width24: 20,
        channel5: 149,
        width5: 40,
        dnsPrimary: '192.168.1.1',
        dnsSecondary: '8.8.8.8',
      });
      expect(preview.fieldStates).toHaveLength(6);
      expect(preview.fieldStates.every((field) => !field.disabled && !field.readOnly)).toBe(true);
      expect(preview.steps.find((step) => step.id === 'logout')?.status).toBe('success');
      expect(preview.steps.some((step) => step.detail.includes('fixture-password'))).toBe(false);

      const rollback = buildRollbackPlan(preview.previousConfig);
      expect(rollback.plan).toMatchObject({ channel24: 1, width24: 20, channel5: 149, width5: 40 });

      const apply = await runHuaweiOntAutomation({
        mode: 'apply',
        gatewayIp: origin,
        plan: DEFAULT_HUAWEI_PLAN,
        credentials,
      });
      runIds.push(apply.runId);
      expect(apply.saved).toBe(true);
      expect(apply.steps.find((step) => step.id === 'verify')?.status).toBe('success');
      expect(apply.steps.find((step) => step.id === 'logout')?.status).toBe('success');
      expect(SAVE_LOG).toHaveLength(3);
      expect(SAVE_LOG.some((entry) => entry.includes('form=24') && entry.includes('channel=6') && entry.includes('width=20'))).toBe(true);
      expect(SAVE_LOG.some((entry) => entry.includes('form=5') && entry.includes('channel=149') && entry.includes('width=80'))).toBe(
        true,
      );
      expect(SAVE_LOG.some((entry) => entry.includes('form=dns') && entry.includes('dns1=1.1.1.1') && entry.includes('dns2=1.0.0.1'))).toBe(
        true,
      );
      expect(apply.steps.some((step) => step.detail.includes('fixture-password'))).toBe(false);

      LOCK_FIELDS = true;
      const locked = await runHuaweiOntAutomation({
        mode: 'preview',
        gatewayIp: origin,
        plan: DEFAULT_HUAWEI_PLAN,
        credentials,
      });
      runIds.push(locked.runId);
      expect(locked.fieldStates.length).toBeGreaterThanOrEqual(6);
      expect(locked.fieldStates.some((field) => field.disabled || field.readOnly)).toBe(true);
      expect(locked.steps.find((step) => step.id === 'wlan-2.4')?.status).toBe('warning');
      expect(locked.steps.find((step) => step.id === 'dns')?.status).toBe('warning');
      expect(locked.saved).toBe(false);
      LOCK_FIELDS = false;

    },
    120_000,
  );
});


describe('Huawei hardening helpers', () => {
  it('classifies already-logged-in, invalid and locked login banners', () => {
    expect(classifyHuaweiLoginBody('Someone else is already logged in.')?.issue).toBe('already-logged-in');
    expect(classifyHuaweiLoginBody('Incorrect password. Please try again.')?.issue).toBe('invalid-credentials');
    expect(classifyHuaweiLoginBody('Too many attempts; account temporarily locked. Try again later.')?.issue).toBe('locked');
    expect(classifyHuaweiLoginBody('Welcome to the admin dashboard')?.issue).toBe('none');
  });

  it('detects locked controls and parses channel/width values', () => {
    expect(isLockedField({ disabled: true, readOnly: false })).toBe(true);
    expect(isLockedField({ disabled: false, readOnly: true })).toBe(true);
    expect(isLockedField({ disabled: false, readOnly: false })).toBe(false);
    expect(parseNumericChoice('149', '149 (5745MHz)')).toBe(149);
    expect(parseNumericChoice('80', '80MHz')).toBe(80);
    expect(parseNumericChoice('auto', 'Auto')).toBeNull();
  });

  it('builds a rollback plan from captured previous values and rejects incomplete captures', () => {
    const plan = buildRollbackPlan({
      channel24: 11,
      width24: 20,
      channel5: 149,
      width5: 40,
      dnsPrimary: '8.8.8.8',
      dnsSecondary: '8.8.4.4',
    });
    expect(plan.error).toBeNull();
    expect(plan.plan).toMatchObject({ channel24: 11, width24: 20, channel5: 149, width5: 40, dnsPrimary: '8.8.8.8' });
    expect(buildRollbackPlan({ ...DEFAULT_HUAWEI_PLAN, channel24: null, width24: 20 }).plan).toBeNull();
  });

  it('rejects CH 165 and invalid widths under the strict Indonesian profile', () => {
    const base = { ...DEFAULT_HUAWEI_PLAN, channel5: 149, width5: 80 as const };
    expect(sanitizeHuaweiPlan(base, 'ID_58_STRICT').plan).not.toBeNull();
    expect(sanitizeHuaweiPlan({ ...base, channel5: 157, width5: 40 }, 'ID_58_STRICT').plan).not.toBeNull();
    expect(sanitizeHuaweiPlan({ ...base, channel5: 157, width5: 80 }, 'ID_58_STRICT').plan).toBeNull();
    expect(sanitizeHuaweiPlan({ ...base, channel5: 165, width5: 20 }, 'ID_58_STRICT').plan).toBeNull();
    expect(sanitizeHuaweiPlan({ ...base, channel5: 165, width5: 20 }, 'ID_CONSUMER_58').plan).not.toBeNull();
    expect(sanitizeHuaweiPlan({ ...base, channel5: 36, width5: 20 }, 'ID_58_STRICT').plan).toBeNull();

    const rollback = buildRollbackPlan(
      {
        channel24: 6,
        width24: 20,
        channel5: 165,
        width5: 20,
        dnsPrimary: '8.8.8.8',
        dnsSecondary: '8.8.4.4',
      },
      'ID_58_STRICT',
    );
    expect(rollback.plan).toBeNull();
    expect(rollback.error).toContain('not allowed');
  });

  it('scopes insecure TLS to validated private gateways only', () => {
    expect(isPrivateGatewayHost('192.168.1.1')).toBe(true);
    expect(isPrivateGatewayHost('10.20.30.1:8080')).toBe(true);
    expect(isPrivateGatewayHost('172.20.0.1')).toBe(true);
    expect(isPrivateGatewayHost('127.0.0.1:3000')).toBe(true);
    expect(isPrivateGatewayHost('localhost:3000')).toBe(true);
    expect(isPrivateGatewayHost('[::1]:3000')).toBe(true);
    expect(isPrivateGatewayHost('8.8.8.8')).toBe(false);
    expect(isPrivateGatewayHost('172.32.0.1')).toBe(false);
    expect(isPrivateGatewayHost('[2001:db8::1]')).toBe(false);
    expect(isPrivateGatewayHost('')).toBe(false);
  });

  it('polls through transient WiFi disconnects until the adapter reassociates', async () => {
    let clock = 0;
    const disconnected: WifiInterfaceInfo = {
      name: 'Wi-Fi',
      description: 'test',
      mac: null,
      state: 'disconnected',
      ssid: 'Studio_5G_Core',
      bssid: null,
      band: '5',
      channel: 149,
      widthMhz: 80,
      rssi: null,
      standard: '802.11ax',
      security: 'WPA3',
      cipher: 'CCMP',
      rxRateMbps: null,
      txRateMbps: null,
      ipv4: null,
    };
    const connected: WifiInterfaceInfo = {
      ...disconnected,
      state: 'connected',
      bssid: '74:83:C2:9A:14:02',
      rssi: -48,
      txRateMbps: 1201,
    };
    const sequence: Array<WifiInterfaceInfo | null> = [null, disconnected, disconnected, connected];
    const result = await pollForAssociation({
      probe: async () => sequence.shift() ?? null,
      settleMs: 0,
      intervalMs: 2,
      timeoutMs: 20,
      sleep: async (ms) => {
        clock += ms;
      },
      now: () => clock,
    });
    expect(result.associated).toBe(true);
    expect(result.attempts).toBe(4);
    expect(result.iface?.bssid).toBe('74:83:C2:9A:14:02');
    expect(result.waitedMs).toBeGreaterThan(0);
  });

  it('evaluates post-apply channel/band and DNS verification', () => {
    const iface = {
      name: 'Wi-Fi',
      description: 'test',
      mac: null,
      state: 'connected',
      ssid: 'Studio_5G_Core',
      bssid: '74:83:C2:9A:14:02',
      band: '5' as const,
      channel: 149,
      widthMhz: 80,
      rssi: -48,
      standard: '802.11ax' as const,
      security: 'WPA3' as const,
      cipher: 'CCMP',
      rxRateMbps: 1201,
      txRateMbps: 1201,
      ipv4: '192.168.1.196',
    };
    const passed = evaluateApplyVerification({
      plan: DEFAULT_HUAWEI_PLAN,
      iface,
      accessPoints: [],
      dnsOk: true,
      dnsLatencyMs: 7,
      systemDnsServers: ['1.1.1.1', '1.0.0.1'],
      waitMs: 6000,
      now: new Date('2026-01-01T00:00:00Z'),
    });
    expect(passed.passed).toBe(true);
    expect(passed.checkedAt).toBe('2026-01-01T00:00:00.000Z');
    expect(passed.band).toBe('5');
    expect(passed.channel).toBe(149);
    expect(passed.dnsOk).toBe(true);

    const failed = evaluateApplyVerification({
      plan: DEFAULT_HUAWEI_PLAN,
      iface: { ...iface, band: '5', channel: 36, widthMhz: 40 },
      accessPoints: [],
      dnsOk: false,
      dnsLatencyMs: null,
      systemDnsServers: ['192.168.1.1'],
      waitMs: 6000,
    });
    expect(failed.passed).toBe(false);
    expect(failed.notes.some((note) => note.includes('does not yet match'))).toBe(true);
    expect(failed.notes.some((note) => note.includes('did not answer'))).toBe(true);
  });

  it('expires router screenshot runs older than one hour', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'netpulse-runs-'));
    const oldId = randomUUID();
    const newId = randomUUID();
    const now = Date.now();
    await mkdir(path.join(root, oldId), { recursive: true });
    await mkdir(path.join(root, newId), { recursive: true });
    await writeFile(path.join(root, oldId, 'shot.png'), Buffer.alloc(64, 1));
    await writeFile(path.join(root, newId, 'shot.png'), Buffer.alloc(8, 1));
    const oldDate = new Date(now - 2 * 60 * 60 * 1000);
    await utimes(path.join(root, oldId), oldDate, oldDate);
    const result = await cleanupRouterArtifacts({ rootDir: root, maxAgeMs: 60 * 60 * 1000, now });
    expect(result.deletedRuns).toBe(1);
    expect(result.keptRuns).toBe(1);
    expect(result.freedBytes).toBeGreaterThanOrEqual(64);
    expect(await readdir(root)).toEqual([newId]);
    await rm(root, { recursive: true, force: true });
  });
});

