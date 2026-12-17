import type { Locator } from 'playwright-core';

export interface ControlState {
  value: string | null;
  label: string | null;
  disabled: boolean;
  readOnly: boolean;
}

/** Read selected option/value plus ISP-lock attributes from a form control. */
export async function readControlState(locator: Locator): Promise<ControlState> {
  return locator.evaluate((element) => {
    if (element instanceof HTMLSelectElement) {
      const selected = element.selectedOptions[0] ?? null;
      return {
        value: selected?.value ?? element.value ?? null,
        label: selected?.textContent?.trim() ?? null,
        disabled: element.disabled,
        readOnly: false,
      };
    }
    if (element instanceof HTMLInputElement) {
      return {
        value: element.value || null,
        label: null,
        disabled: element.disabled,
        readOnly: element.readOnly,
      };
    }
    return { value: null, label: null, disabled: false, readOnly: false };
  });
}

/** Parse a channel/width number from a select value or option label. */
export function parseNumericChoice(value: string | null, label: string | null): number | null {
  const candidates = [value, label].filter((candidate): candidate is string => Boolean(candidate));
  for (const candidate of candidates) {
    const match = /^\s*(\d{1,4})/.exec(candidate);
    if (!match) continue;
    const parsed = Number.parseInt(match[1] ?? '', 10);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}
