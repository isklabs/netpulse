import type { HuaweiApplyPlan, HuaweiPreviousConfig, RouterConfigPlan } from './types';
import { isRfc1918Ipv4 } from './gateway-resolution';
import {
  DEFAULT_FIVEG_PROFILE,
  coerceFiveGhzWidth,
  firstAllowedFiveGhz80,
  getFiveGhzProfile,
  isAllowedFiveGhzChannel,
  isFiveGhzWidthAllowed,
  type FiveGhzProfileId,
} from './regulatory';

export const DEFAULT_HUAWEI_PLAN: HuaweiApplyPlan = {
  channel24: 6,
  width24: 20,
  channel5: firstAllowedFiveGhz80(),
  width5: 80,
  dnsPrimary: '1.1.1.1',
  dnsSecondary: '1.0.0.1',
};

export function isPrivateIpv4(ip: string): boolean {
  return isRfc1918Ipv4(ip) || ip === '127.0.0.1';
}

/**
 * True for RFC1918 router gateways (and loopback, used by the local fixture).
 * TLS verification is disabled only for these hosts because ONTs often
 * redirect http:// to a self-signed https:// admin portal.
 */
export function isPrivateGatewayHost(value: string | null | undefined): boolean {
  if (!value) return false;
  const trimmed = value.trim();
  if (trimmed.startsWith('[')) {
    const end = trimmed.indexOf(']');
    const ipv6Host = end > 0 ? trimmed.slice(1, end).toLowerCase() : '';
    return ipv6Host === '::1';
  }
  const host = trimmed.split(':')[0]?.toLowerCase() ?? '';
  if (host === 'localhost') return true;
  return isPrivateIpv4(host);
}

export function isValidDnsIpv4(value: string): boolean {
  const parts = value.split('.');
  if (parts.length !== 4) return false;
  if (!parts.every((part) => /^\d{1,3}$/.test(part))) return false;
  const numbers = parts.map((part) => Number.parseInt(part, 10));
  if (!numbers.every((part) => part >= 0 && part <= 255)) return false;
  return !['0.0.0.0', '255.255.255.255'].includes(value);
}

export function isLegal5GhzChannel(channel: number, profile: FiveGhzProfileId = DEFAULT_FIVEG_PROFILE): boolean {
  return isAllowedFiveGhzChannel(channel, profile);
}

export function validateHuaweiPlan(
  plan: Omit<HuaweiApplyPlan, never>,
  profile: FiveGhzProfileId = DEFAULT_FIVEG_PROFILE,
): string | null {
  const regulatory = getFiveGhzProfile(profile);
  if (![1, 6, 11].includes(plan.channel24)) return '2.4 GHz channel must be 1, 6 or 11.';
  if (plan.width24 !== 20) return '2.4 GHz width must stay at 20 MHz.';
  if (!isAllowedFiveGhzChannel(plan.channel5, profile)) {
    return `5 GHz channel ${plan.channel5} is not allowed under the ${regulatory.label} profile.`;
  }
  if (plan.width5 !== 20 && plan.width5 !== 40 && plan.width5 !== 80) {
    return '5 GHz width must be 20, 40 or 80 MHz.';
  }
  if (!isFiveGhzWidthAllowed(plan.channel5, plan.width5, profile)) {
    return `CH ${plan.channel5} cannot run ${plan.width5} MHz under the ${regulatory.label} profile.`;
  }
  if (!isValidDnsIpv4(plan.dnsPrimary) || !isValidDnsIpv4(plan.dnsSecondary)) return 'DNS servers must be valid IPv4 addresses.';
  if (plan.dnsPrimary === plan.dnsSecondary) return 'Primary and secondary DNS must differ.';
  return null;
}

/** Validate an untrusted API plan and strip everything except the safe subset. */
export function sanitizeHuaweiPlan(
  input: unknown,
  profile: FiveGhzProfileId = DEFAULT_FIVEG_PROFILE,
): { plan: HuaweiApplyPlan | null; error: string | null } {
  if (!input || typeof input !== 'object') return { plan: null, error: 'Missing automation plan.' };
  const record = input as Record<string, unknown>;
  const channel24 = Number(record.channel24);
  const width24 = Number(record.width24);
  const channel5 = Number(record.channel5);
  const width5 = Number(record.width5);
  const dnsPrimary = typeof record.dnsPrimary === 'string' ? record.dnsPrimary.trim() : '';
  const dnsSecondary = typeof record.dnsSecondary === 'string' ? record.dnsSecondary.trim() : '';
  const plan: HuaweiApplyPlan = {
    channel24,
    width24: width24 === 20 ? 20 : (width24 as 20),
    channel5,
    width5: width5 === 20 || width5 === 40 || width5 === 80 ? width5 : (width5 as 20 | 40 | 80),
    dnsPrimary,
    dnsSecondary,
  };
  const error = validateHuaweiPlan(plan, profile);
  return error ? { plan: null, error } : { plan, error: null };
}

export function toHuaweiPlan(plan: RouterConfigPlan, profile: FiveGhzProfileId = DEFAULT_FIVEG_PROFILE): HuaweiApplyPlan {
  const channel24 = [1, 6, 11].includes(plan.channel24) ? plan.channel24 : 6;
  const channel5 = isAllowedFiveGhzChannel(plan.channel5, profile) ? plan.channel5 : firstAllowedFiveGhz80(profile);
  const candidate: HuaweiApplyPlan = {
    channel24,
    width24: 20,
    channel5,
    width5: coerceFiveGhzWidth(channel5, plan.width5, profile),
    dnsPrimary: '1.1.1.1',
    dnsSecondary: '1.0.0.1',
  };
  if (validateHuaweiPlan(candidate, profile) === null) return candidate;
  return {
    ...DEFAULT_HUAWEI_PLAN,
    channel24,
    channel5,
    width5: coerceFiveGhzWidth(channel5, 80, profile),
  };
}

/**
 * Build a rollback plan from the structured "before" values captured during
 * preview. Returns an error if any captured field is missing or invalid.
 */
export function buildRollbackPlan(
  previous: HuaweiPreviousConfig,
  profile: FiveGhzProfileId = DEFAULT_FIVEG_PROFILE,
): { plan: HuaweiApplyPlan | null; error: string | null } {
  if (
    previous.channel24 === null ||
    previous.width24 === null ||
    previous.channel5 === null ||
    previous.width5 === null ||
    previous.dnsPrimary === null ||
    previous.dnsSecondary === null
  ) {
    return { plan: null, error: 'The preview did not capture all previous channel/width/DNS values, so rollback is unavailable.' };
  }
  const plan: HuaweiApplyPlan = {
    channel24: previous.channel24,
    width24: 20,
    channel5: previous.channel5,
    width5: previous.width5 === 20 ? 20 : previous.width5 === 40 ? 40 : 80,
    dnsPrimary: previous.dnsPrimary,
    dnsSecondary: previous.dnsSecondary,
  };
  const error = validateHuaweiPlan(plan, profile);
  return error ? { plan: null, error } : { plan, error: null };
}

/**
 * Pick the `<option>` that best represents a channel or width.
 * Firmware variations include `6`, `6 (2437 MHz)`, `80MHz`, `80 MHz`.
 */
export function matchOption(
  options: Array<{ value: string; label: string }>,
  target: number,
  kind: 'channel' | 'width',
): { value: string; label: string } | null {
  const normalized = options
    .map((option) => ({
      ...option,
      valueLower: option.value.trim().toLowerCase(),
      labelLower: option.label.trim().toLowerCase(),
      labelCompact: option.label.toLowerCase().replace(/\s+/g, ''),
    }))
    .filter((option) => option.valueLower !== '' && !/auto|none|disabled/.test(option.labelLower + option.valueLower))
    .filter((option) => !(kind === 'width' && /\d+\s*\/\s*\d+/.test(option.labelLower.replace(/\s+/g, ''))));
  const targetText = String(target);
  const patterns =
    kind === 'width'
      ? new RegExp(`(^|[^0-9])${targetText}\\s*mhz`, 'i')
      : new RegExp(`(^|[^0-9])${targetText}([^0-9]|$)`, 'i');

  const exactValue = normalized.find((option) => option.valueLower === targetText);
  if (exactValue) return { value: exactValue.value, label: exactValue.label };
  const exactLabel = normalized.find((option) => option.labelCompact === `${targetText}mhz` || option.labelCompact === targetText);
  if (exactLabel) return { value: exactLabel.value, label: exactLabel.label };
  const prefixed = normalized.find(
    (option) => option.labelLower.startsWith(`${targetText} `) || option.labelLower.startsWith(`${targetText}(`) || option.labelLower.startsWith(`${targetText}mhz`),
  );
  if (prefixed) return { value: prefixed.value, label: prefixed.label };
  const patternMatch = normalized.find((option) => patterns.test(option.label) || patterns.test(option.value));
  return patternMatch ? { value: patternMatch.value, label: patternMatch.label } : null;
}
