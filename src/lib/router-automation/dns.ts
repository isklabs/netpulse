import type { Page } from 'playwright-core';
import type { HuaweiApplyPlan } from '../types';
import { readControlState } from './fields';
import { clickSave, findDnsInputs, navigateToPath, pageBodyText } from './selectors';
import { isLockedField, recordStep, type HuaweiRunState } from './steps';

/** Navigate to LAN → DHCP and set primary/secondary DNS (preview does not write). */
export async function runDnsStep(
  state: HuaweiRunState,
  page: Page,
  origin: string,
  plan: HuaweiApplyPlan,
  paths: string[],
): Promise<void> {
  await recordStep(state, page, {
    id: 'dns',
    label: 'DHCP DNS resolvers',
    screenshotName: '05-dns.png',
    screenshotLabel: 'DHCP/DNS settings page',
    action: async () => {
      const path = await navigateToPath(page, origin, paths);
      await page.waitForTimeout(400);
      const body = await pageBodyText(page);
      if (!/dhcp|dns|domain|lan/i.test(`${page.url()} ${body}`)) {
        return {
          status: 'warning',
          detail: `Loaded ${path ?? page.url()} but could not identify a DHCP/DNS form. No changes were made.`,
        };
      }
      const inputs = await findDnsInputs(page);
      state.detected.dnsSelectors = inputs.map((entry) => entry.selector);
      if (inputs.length < 2) {
        return {
          status: 'warning',
          detail: `Found ${inputs.length} DNS-like input(s). Huawei firmware often disables DNS fields when DHCP is off or renames them; use the fallback checklist.`,
        };
      }
      const primary = inputs[0];
      const secondary = inputs[1];
      if (!primary || !secondary) {
        return { status: 'warning', detail: 'Could not resolve primary/secondary DNS inputs.' };
      }
      const primaryState = await readControlState(primary.locator);
      const secondaryState = await readControlState(secondary.locator);
      state.fieldStates.push(
        {
          kind: 'dnsPrimary',
          label: 'Primary DHCP DNS',
          selector: primary.selector,
          value: primaryState.value,
          disabled: primaryState.disabled,
          readOnly: primaryState.readOnly,
        },
        {
          kind: 'dnsSecondary',
          label: 'Secondary DHCP DNS',
          selector: secondary.selector,
          value: secondaryState.value,
          disabled: secondaryState.disabled,
          readOnly: secondaryState.readOnly,
        },
      );
      state.previousConfig.dnsPrimary = primaryState.value;
      state.previousConfig.dnsSecondary = secondaryState.value;

      const locked = [primaryState, secondaryState].filter(isLockedField);
      if (locked.length > 0) {
        const disabled = locked.some((entry) => entry.disabled);
        return {
          status: 'warning',
          detail: `ISP-locked DNS field${locked.length === 1 ? '' : 's'} detected (${disabled ? 'disabled' : 'readonly'}). Enable DHCP/DNS editing or ask the ISP; manual fallback required.`,
        };
      }
      if (state.mode === 'preview') {
        return {
          status: 'success',
          detail: `Preview: ${primary.selector} → ${plan.dnsPrimary}; ${secondary.selector} → ${plan.dnsSecondary}. Not saved.`,
        };
      }
      try {
        await primary.locator.fill(plan.dnsPrimary);
        await secondary.locator.fill(plan.dnsSecondary);
      } catch {
        return { status: 'failed', detail: 'DNS fields matched but could not be filled.' };
      }
      state.saveResults.dns = await clickSave(page);
      return {
        status: state.saveResults.dns ? 'success' : 'warning',
        detail: state.saveResults.dns
          ? `Set DNS ${plan.dnsPrimary} / ${plan.dnsSecondary} and clicked Apply/Save.`
          : 'Set DNS fields, but no Save/Apply button was found; verify in the router UI.',
      };
    },
  });
}
