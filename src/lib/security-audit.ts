import type { AccessPoint, SecurityAudit, SecurityFinding, WifiStandard } from './types';

const STANDARD_ORDER: WifiStandard[] = ['802.11be', '802.11ax', '802.11ac', '802.11n', '802.11g', '802.11b', '802.11a', 'unknown'];

export function standardLabel(standard: WifiStandard): string {
  const labels: Record<WifiStandard, string> = {
    '802.11a': 'Wi-Fi 2 (802.11a)',
    '802.11b': 'Wi-Fi 1 (802.11b)',
    '802.11g': 'Wi-Fi 3 (802.11g)',
    '802.11n': 'Wi-Fi 4 (802.11n)',
    '802.11ac': 'Wi-Fi 5 (802.11ac)',
    '802.11ax': 'Wi-Fi 6/6E (802.11ax)',
    '802.11be': 'Wi-Fi 7 (802.11be)',
    unknown: 'Unidentified PHY',
  };
  return labels[standard];
}

/**
 * Audit nearby networks for standards adoption and encryption weaknesses.
 * Flags WEP / WPA1 / WPS / open networks and recommends WPA2-AES or WPA3.
 */
export function auditSecurity(accessPoints: AccessPoint[]): SecurityAudit {
  const findings: SecurityFinding[] = [];
  let wpa3Count = 0;
  let wpa2Count = 0;
  let legacyCount = 0;
  let openCount = 0;
  let wpsEnabledCount = 0;
  let wepCount = 0;
  let wpa1Count = 0;

  const standardCounts = new Map<WifiStandard, number>();

  for (const ap of accessPoints) {
    standardCounts.set(ap.standard, (standardCounts.get(ap.standard) ?? 0) + 1);
    switch (ap.security) {
      case 'WPA3':
      case 'WPA3-Enterprise':
        wpa3Count += 1;
        break;
      case 'WPA2/WPA3':
        wpa3Count += 1;
        wpa2Count += 1;
        break;
      case 'WPA2':
      case 'WPA2-Enterprise':
        wpa2Count += 1;
        break;
      case 'WPA':
        legacyCount += 1;
        wpa1Count += 1;
        break;
      case 'WEP':
        legacyCount += 1;
        wepCount += 1;
        break;
      case 'Open':
      case 'OWE':
        openCount += 1;
        break;
      default:
        break;
    }
    if (ap.wps === true) wpsEnabledCount += 1;
  }

  if (wepCount > 0) {
    findings.push({
      id: 'wep-detected',
      severity: 'critical',
      title: 'WEP encryption detected',
      detail: `${wepCount} nearby BSSID${wepCount === 1 ? '' : 's'} still advertise WEP, which is broken and can be cracked in minutes.`,
      recommendation: 'Disable WEP immediately on any network you own. Use WPA2-AES (CCMP) at minimum, WPA3-SAE where supported.',
    });
  }
  if (wpa1Count > 0) {
    findings.push({
      id: 'wpa1-detected',
      severity: 'warning',
      title: 'Legacy WPA1 / TKIP detected',
      detail: `${wpa1Count} BSSID${wpa1Count === 1 ? '' : 's'} negotiate WPA1 or TKIP, which limits throughput to 54 Mbps and is deprecated.`,
      recommendation: 'Set the router security mode to WPA2-AES or WPA2/WPA3 mixed. Avoid TKIP entirely.',
    });
  }
  if (wpsEnabledCount > 0) {
    findings.push({
      id: 'wps-enabled',
      severity: 'warning',
      title: 'WPS is enabled',
      detail: `${wpsEnabledCount} BSSID${wpsEnabledCount === 1 ? '' : 's'} advertise Wi-Fi Protected Setup. The 8-digit PIN flow is brute-forceable.`,
      recommendation: 'Disable WPS / QSS in the router wireless settings. Use WPA3 or a long random WPA2 passphrase instead.',
    });
  }
  if (openCount > 0) {
    findings.push({
      id: 'open-networks',
      severity: 'warning',
      title: `${openCount} open network${openCount === 1 ? '' : 's'} in range`,
      detail: 'Unencrypted or OWE-only SSIDs expose traffic to passive capture. Captive portals do not encrypt the air link.',
      recommendation: 'Treat open SSIDs as untrusted: use HTTPS everywhere, a VPN, and encrypted DNS. Never join an open clone of a known SSID.',
    });
  }
  if (wpa3Count === 0 && accessPoints.length > 0) {
    findings.push({
      id: 'no-wpa3',
      severity: 'info',
      title: 'No WPA3 networks detected',
      detail: 'Nearby routers still run WPA2-only security. WPA3 adds SAE (dictionary-attack resistance) and protected management frames.',
      recommendation: 'If your router supports WPA2/WPA3 mixed mode, enable it now; move fully to WPA3-SAE once all clients are compatible.',
    });
  }

  const beCount = standardCounts.get('802.11be') ?? 0;
  const axCount = standardCounts.get('802.11ax') ?? 0;
  const acCount = standardCounts.get('802.11ac') ?? 0;
  if (beCount > 0) {
    findings.push({
      id: 'wifi7-present',
      severity: 'info',
      title: 'Wi-Fi 7 (802.11be) detected',
      detail: `${beCount} BSSID${beCount === 1 ? '' : 's'} advertise 802.11be. Multi-Link Operation and 320 MHz channels are available if your client supports them.`,
      recommendation: 'Match the router mode to 802.11be and reserve a 6 GHz SSID for capable clients. Keep 2.4 GHz on 20 MHz for IoT.',
    });
  } else if (axCount > 0) {
    findings.push({
      id: 'wifi6-present',
      severity: 'info',
      title: 'Wi-Fi 6 / 6E (802.11ax) detected',
      detail: `${axCount} BSSID${axCount === 1 ? '' : 's'} are Wi-Fi 6/6E capable. Enable OFDMA + BSS coloring when clients support it.`,
      recommendation: 'Set 5 GHz to 802.11ax mode and 80 MHz. Use WPA3 for 6 GHz (required) and consider a separate 6 GHz SSID.',
    });
  } else if (acCount === 0 && accessPoints.length > 0) {
    findings.push({
      id: 'legacy-only',
      severity: 'warning',
      title: 'Only legacy 802.11 PHYs detected',
      detail: 'No 802.11ac/ax/be BSSIDs were seen. This may be a power-save / band-steering artefact, or genuinely old hardware.',
      recommendation: 'If you own the router, upgrade to a Wi-Fi 6 (802.11ax) access point to gain OFDMA, MU-MIMO and WPA3.',
    });
  }

  let score = 100;
  score -= Math.min(50, legacyCount * 22);
  score -= Math.min(45, openCount * 14);
  score -= Math.min(24, wpsEnabledCount * 8);
  if (wpa3Count === 0 && accessPoints.length > 0) score -= 8;
  if (accessPoints.length > 0 && wpa2Count === accessPoints.length) score -= 4;
  score = Math.max(0, Math.min(100, score));
  const grade: SecurityAudit['grade'] = score >= 90 ? 'A' : score >= 80 ? 'B' : score >= 65 ? 'C' : score >= 50 ? 'D' : 'F';

  const standards = STANDARD_ORDER.map((standard) => ({ standard, count: standardCounts.get(standard) ?? 0 }))
    .filter((entry) => entry.count > 0)
    .sort((a, b) => b.count - a.count);

  return { grade, score, wpa3Count, wpa2Count, legacyCount, openCount, wpsEnabledCount, standards, findings };
}

