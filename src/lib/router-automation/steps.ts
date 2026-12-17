import type { Page } from 'playwright-core';
import type {
  GuideStep,
  HuaweiApplyPlan,
  HuaweiPreviousConfig,
  RouterAutomationDetected,
  RouterAutomationFieldState,
  RouterAutomationScreenshot,
  RouterAutomationStep,
  RouterAutomationStepStatus,
} from '../types';
import { captureScreenshot } from './artifacts';

export type HuaweiAutomationMode = 'probe' | 'preview' | 'apply';
export type SaveKey = 'wlan24' | 'wlan5' | 'dns';

export interface HuaweiRunState {
  runId: string;
  mode: HuaweiAutomationMode;
  steps: RouterAutomationStep[];
  screenshots: RouterAutomationScreenshot[];
  detected: RouterAutomationDetected;
  fieldStates: RouterAutomationFieldState[];
  previousConfig: HuaweiPreviousConfig;
  saveResults: Record<SaveKey, boolean>;
  loggedIn: boolean;
  fatal: boolean;
}

export function emptyPreviousConfig(): HuaweiPreviousConfig {
  return { channel24: null, width24: null, channel5: null, width5: null, dnsPrimary: null, dnsSecondary: null };
}

export function isLockedField(field: Pick<RouterAutomationFieldState, 'disabled' | 'readOnly'>): boolean {
  return field.disabled || field.readOnly;
}

export function createRunState(runId: string, mode: HuaweiAutomationMode, gatewayIp: string): HuaweiRunState {
  return {
    runId,
    mode,
    steps: [],
    screenshots: [],
    saveResults: { wlan24: false, wlan5: false, dns: false },
    loggedIn: false,
    fatal: false,
    fieldStates: [],
    previousConfig: emptyPreviousConfig(),
    detected: {
      url: `http://${gatewayIp}`,
      title: '',
      executable: null,
      loginUserSelector: null,
      loginPasswordSelector: null,
      channel24Selector: null,
      channel5Selector: null,
      dnsSelectors: [],
      frames: 0,
    },
  };
}

export function safeAutomationError(message: string): string {
  return message
    .replace(/password\s*[:=].*/gi, 'password: [redacted]')
    .replace(/username\s*[:=].*/gi, 'username: [redacted]')
    .slice(0, 400);
}

export async function recordStep(
  state: HuaweiRunState,
  page: Page | null,
  input: {
    id: string;
    label: string;
    screenshotName?: string;
    screenshotLabel?: string;
    action: () => Promise<{ status: RouterAutomationStepStatus; detail: string }>;
  },
): Promise<RouterAutomationStep> {
  const started = Date.now();
  let status: RouterAutomationStepStatus = 'failed';
  let detail = 'Step failed.';
  try {
    const outcome = await input.action();
    status = outcome.status;
    detail = outcome.detail;
  } catch (error) {
    detail = safeAutomationError(error instanceof Error ? error.message : String(error));
  }

  let screenshotUrl: string | null = null;
  if (page && input.screenshotName) {
    try {
      const shot = await captureScreenshot(page, state.runId, input.screenshotName, input.screenshotLabel ?? input.label);
      state.screenshots.push(shot);
      screenshotUrl = shot.url;
    } catch {
      // A screenshot failure must not hide the step outcome.
    }
  }

  const step: RouterAutomationStep = {
    id: input.id,
    label: input.label,
    status,
    detail,
    at: new Date().toISOString(),
    durationMs: Date.now() - started,
    screenshotUrl,
  };
  state.steps.push(step);
  return step;
}

export function buildHuaweiFallbackChecklist(plan: HuaweiApplyPlan, gatewayIp: string): GuideStep[] {
  return [
    {
      id: 'hw-login',
      title: 'Sign in to the Huawei ONT admin page',
      detail: `Open http://${gatewayIp} and log in with the credentials printed on the router label. NetPulse never stores them.`,
      brandPath: 'Login page',
      priority: 'critical',
      verified: false,
    },
    {
      id: 'hw-wlan-24',
      title: `Set 2.4 GHz to channel ${plan.channel24}, width 20 MHz`,
      detail: 'Open WLAN → 2.4G Basic Configuration. Set Channel and Channel Width, then click Apply / Save.',
      brandPath: 'WLAN → 2.4G Basic Configuration',
      priority: 'critical',
      verified: false,
    },
    {
      id: 'hw-wlan-5',
      title: `Set 5 GHz to channel ${plan.channel5}, width ${plan.width5} MHz`,
      detail: 'Open WLAN → 5G Basic Configuration. Set Channel and Channel Width, then click Apply / Save.',
      brandPath: 'WLAN → 5G Basic Configuration',
      priority: 'critical',
      verified: false,
    },
    {
      id: 'hw-dns',
      title: `Set DHCP DNS to ${plan.dnsPrimary} / ${plan.dnsSecondary}`,
      detail: 'Open LAN → DHCP Server (or LAN → DHCP Configuration). Fill Primary / Secondary DNS, then click Apply.',
      brandPath: 'LAN → DHCP Server → DNS',
      priority: 'recommended',
      verified: false,
    },
    {
      id: 'hw-fallback',
      title: 'If the firmware menu differs, use the screenshots + manual steps',
      detail:
        'Huawei ONT firmware revisions rename fields and use iframes. Do not guess hidden fields; use the captured screenshots and apply the same values manually.',
      brandPath: 'Manual verification',
      priority: 'optional',
      verified: false,
    },
  ];
}
