import type { AccessPoint, SecurityProtocol } from './types';

export type SecurityClass = 'open' | 'legacy' | 'secure' | 'unknown';

export function securityClass(security: SecurityProtocol | null): SecurityClass {
  if (security === null) return 'unknown';
  if (security === 'Open' || security === 'OWE') return 'open';
  if (security === 'WEP' || security === 'WPA') return 'legacy';
  return 'secure';
}

export interface EvilTwinResult {
  risk: 'none' | 'suspicious' | 'high';
  detail: string | null;
}

function normalizeSsid(ssid: string): string {
  return ssid
    .toLowerCase()
    .replace(/[_\-.]/g, ' ')
    .replace(/\b(5g|6e|6g|24g|2 4g|guest|free|wifi|public|secure|home|mesh)\b/g, ' ')
    .replace(/[^a-z0-9 ]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Evil-twin heuristics:
 *  1. The same SSID is broadcast by BSSIDs with conflicting security classes.
 *  2. A look-alike SSID (suffix/prefix variants) is open while the real one is encrypted.
 *  3. A single SSID has an unusual number of BSSIDs on the same channel with mismatched OUIs.
 */
export function detectEvilTwin(accessPoints: AccessPoint[]): EvilTwinResult {
  const visible = accessPoints.filter((ap) => !ap.hidden && ap.ssid.length > 0);
  const groups = new Map<string, AccessPoint[]>();
  for (const ap of visible) {
    const key = ap.ssid.trim().toLowerCase();
    const group = groups.get(key) ?? [];
    group.push(ap);
    groups.set(key, group);
  }

  for (const [ssid, group] of groups) {
    const classes = new Set(group.map((ap) => securityClass(ap.security)));
    if (classes.has('open') && classes.has('secure')) {
      return {
        risk: 'high',
        detail: `“${ssid}” is broadcast both encrypted and open by ${group.length} BSSIDs. One of them may be an evil twin — verify the BSSID printed on the router.`,
      };
    }
    const vendors = new Set(group.map((ap) => ap.vendor).filter((vendor): vendor is string => Boolean(vendor)));
    if (group.length > 2 && vendors.size > 1 && classes.size > 1) {
      return {
        risk: 'suspicious',
        detail: `“${ssid}” has ${group.length} BSSIDs from ${vendors.size} vendors with mixed security modes. Confirm the router's real MAC before trusting it.`,
      };
    }
  }

  const byBase = new Map<string, AccessPoint[]>();
  for (const ap of visible) {
    const base = normalizeSsid(ap.ssid);
    if (base.length < 3) continue;
    const group = byBase.get(base) ?? [];
    group.push(ap);
    byBase.set(base, group);
  }
  for (const [base, group] of byBase) {
    const hasSecure = group.some((ap) => securityClass(ap.security) === 'secure');
    const openClone = group.find((ap) => securityClass(ap.security) === 'open');
    if (hasSecure && openClone) {
      return {
        risk: 'suspicious',
        detail: `A look-alike SSID “${openClone.ssid}” is open while an encrypted network with the same base name (${base}) exists. Cafes are common targets for this trick.`,
      };
    }
  }

  return { risk: 'none', detail: null };
}

/** Return the connected access point only if it is unencrypted / OWE-only. */
export function detectOpenConnection(accessPoints: AccessPoint[], connectedBssid: string | null): { open: boolean; ssid: string | null } {
  const own =
    accessPoints.find((ap) => connectedBssid !== null && ap.bssid === connectedBssid) ??
    accessPoints.find((ap) => ap.connected) ??
    null;
  if (!own) return { open: false, ssid: null };
  return { open: securityClass(own.security) === 'open', ssid: own.ssid };
}
