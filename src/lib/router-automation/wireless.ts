import type { Page } from 'playwright-core';
import type { HuaweiApplyPlan } from '../types';
import { matchOption } from '../router-automation-plan';
import { readControlState, parseNumericChoice } from './fields';
import {
  CHANNEL_SELECTORS,
  WIDTH_SELECTORS,
  clickSave,
  firstVisible,
  navigateToPath,
  pageBodyText,
  readSelectOptions,
  selectValue,
  type Located,
} from './selectors';
import { isLockedField, recordStep, type HuaweiRunState } from './steps';

interface WlanControls {
  channel: Located | null;
  width: Located | null;
  channelMatch: { value: string; label: string } | null;
  widthMatch: { value: string; label: string } | null;
}

async function findWlanControls(page: Page, channel: number, width: number): Promise<WlanControls> {
  const channelSelect = await firstVisible(page, CHANNEL_SELECTORS);
  const widthSelect = await firstVisible(page, WIDTH_SELECTORS);
  const channelOptions = channelSelect ? await readSelectOptions(channelSelect.locator) : [];
  const widthOptions = widthSelect ? await readSelectOptions(widthSelect.locator) : [];
  return {
    channel: channelSelect,
    width: widthSelect,
    channelMatch: matchOption(channelOptions, channel, 'channel'),
    widthMatch: matchOption(widthOptions, width, 'width'),
  };
}

function bandEvidence(band: '2.4' | '5', url: string, body: string): boolean {
  const haystack = `${url} ${body}`.toLowerCase();
  return band === '2.4'
    ? /(2\.4\s*ghz|2\.4g|2g\b|wlanbasic)/i.test(haystack)
    : /(5\s*ghz|5\.?8\s*ghz|5g\b|wlanbasic5g|wlan5g)/i.test(haystack);
}

/**
 * Navigate to a band page, reveal the channel/width controls, and only mutate
 * the form after verifying that the page belongs to the requested band.
 */
export async function runWirelessStep(
  state: HuaweiRunState,
  page: Page,
  origin: string,
  band: '2.4' | '5',
  safeChannel: number,
  width: number,
  paths: string[],
): Promise<void> {
  const saveKey = band === '2.4' ? 'wlan24' : 'wlan5';
  const screenshotName = band === '2.4' ? '03-wlan-24.png' : '04-wlan-5.png';
  let controls: WlanControls | null = null;

  await recordStep(state, page, {
    id: `wlan-${band}`,
    label: band === '2.4' ? '2.4 GHz channel & width' : '5 GHz channel & width',
    screenshotName,
    screenshotLabel: `${band} GHz WLAN page`,
    action: async () => {
      const path = await navigateToPath(page, origin, paths);
      await page.waitForTimeout(400);
      const body = await pageBodyText(page);
      controls = await findWlanControls(page, safeChannel, width);
      if (band === '2.4') {
        state.detected.channel24Selector = controls.channel?.selector ?? null;
      } else {
        state.detected.channel5Selector = controls.channel?.selector ?? null;
      }

      if (!controls.channel || !controls.width) {
        return {
          status: 'warning',
          detail: `Could not find both channel and width selects${path ? ` on ${path}` : ''}. The firmware may use iframes or different labels; use the fallback checklist.`,
        };
      }
      const evidence = bandEvidence(band, page.url(), body);
      if (!evidence) {
        return {
          status: 'warning',
          detail: `The page loaded but does not clearly identify the ${band} GHz band. No changes were made.`,
        };
      }

      const channelState = await readControlState(controls.channel.locator);
      const widthState = await readControlState(controls.width.locator);
      const channelKind = band === '2.4' ? 'channel24' : 'channel5';
      const widthKind = band === '2.4' ? 'width24' : 'width5';
      state.fieldStates.push(
        {
          kind: channelKind,
          label: `Channel (${band} GHz)`,
          selector: controls.channel.selector,
          value: channelState.label ?? channelState.value,
          disabled: channelState.disabled,
          readOnly: channelState.readOnly,
        },
        {
          kind: widthKind,
          label: `Channel width (${band} GHz)`,
          selector: controls.width.selector,
          value: widthState.label ?? widthState.value,
          disabled: widthState.disabled,
          readOnly: widthState.readOnly,
        },
      );
      if (band === '2.4') {
        state.previousConfig.channel24 = parseNumericChoice(channelState.value, channelState.label);
        state.previousConfig.width24 = parseNumericChoice(widthState.value, widthState.label);
      } else {
        state.previousConfig.channel5 = parseNumericChoice(channelState.value, channelState.label);
        state.previousConfig.width5 = parseNumericChoice(widthState.value, widthState.label);
      }

      const locked = [channelState, widthState].filter(isLockedField);
      if (locked.length > 0) {
        const names = locked.map((entry) => `${entry.disabled ? 'disabled' : 'readonly'}: ${entry.value ?? 'unknown'}`).join('; ');
        return {
          status: 'warning',
          detail: `ISP-locked ${band} GHz field${locked.length === 1 ? '' : 's'} detected (${names}). Preview cannot authorize Apply; use the manual checklist or ask the ISP to unlock the fields.`,
        };
      }

      if (!controls.channelMatch || !controls.widthMatch) {
        return {
          status: 'warning',
          detail: `Found ${controls.channel.selector} / ${controls.width.selector}, but option values do not contain channel ${safeChannel} or width ${width} MHz. No changes were made.`,
        };
      }

      if (state.mode === 'preview') {
        return {
          status: 'success',
          detail: `Preview: ${controls.channel.selector} → ${controls.channelMatch.label || controls.channelMatch.value}; ${controls.width.selector} → ${controls.widthMatch.label || controls.widthMatch.value}. Not saved.`,
        };
      }

      if (state.mode === 'apply') {
        const channelOk = await selectValue(controls.channel.locator, controls.channelMatch.value);
        const widthOk = await selectValue(controls.width.locator, controls.widthMatch.value);
        if (!channelOk || !widthOk) {
          return { status: 'failed', detail: 'Matched the options but could not set them in the firmware form.' };
        }
        state.saveResults[saveKey] = await clickSave(page);
        return {
          status: state.saveResults[saveKey] ? 'success' : 'warning',
          detail: state.saveResults[saveKey]
            ? `Set channel ${controls.channelMatch.label || controls.channelMatch.value} and width ${controls.widthMatch.label || controls.widthMatch.value} and clicked Apply/Save.`
            : 'Set the fields, but could not find a Save/Apply button. Values may be unsaved; verify in the router UI.',
        };
      }

      return {
        status: 'success',
        detail: `Preview: channel ${controls.channelMatch.label || controls.channelMatch.value}, width ${controls.widthMatch.label || controls.widthMatch.value}.`,
      };
    },
  });
}
