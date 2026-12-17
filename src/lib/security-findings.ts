import type { SecurityFinding } from './types';
import type { EvilTwinResult } from './security-analysis';

/** Build security findings from scan + OS checks. */
export function securityFindings(input: {
  openNetwork: boolean;
  openSsid: string | null;
  evilTwin: EvilTwinResult;
  gatewayMacChanged: boolean;
  gatewayMacCurrent: string | null;
  gatewayMacBaseline: string | null;
  profileWarning: string | null;
  dnsLeakStatus: 'ok' | 'warning' | 'critical' | 'unknown';
  dnsLeakDetail: string;
  vpnDetected: boolean;
  encryptedDns: 'yes' | 'no' | 'unknown';
}): SecurityFinding[] {
  const findings: SecurityFinding[] = [];
  if (input.openNetwork) {
    findings.push({
      id: 'open-network',
      severity: 'critical',
      title: 'Connected to an unencrypted network',
      detail: `“${input.openSsid ?? 'Unknown'}” has no link-layer encryption. Anyone nearby can capture frames and spoof DNS/ARP traffic.`,
      recommendation: 'Connect a VPN immediately, avoid logging into accounts, and prefer WPA2/WPA3 networks. Use HTTPS strictly.',
    });
  }
  if (input.evilTwin.risk !== 'none' && input.evilTwin.detail) {
    findings.push({
      id: 'evil-twin',
      severity: input.evilTwin.risk === 'high' ? 'critical' : 'warning',
      title: input.evilTwin.risk === 'high' ? 'Possible evil-twin access point' : 'Suspicious duplicate SSID',
      detail: input.evilTwin.detail,
      recommendation: 'Disconnect, delete the stored profile, confirm the correct SSID/BSSID with staff, then reconnect with a VPN ready.',
    });
  }
  if (input.gatewayMacChanged) {
    findings.push({
      id: 'gateway-mac-changed',
      severity: 'critical',
      title: 'Gateway MAC address changed',
      detail: `The default gateway previously presented ${input.gatewayMacBaseline}, now ${input.gatewayMacCurrent}. A sudden change can indicate ARP spoofing, a new router, or a rogue AP.`,
      recommendation: 'If you did not replace the router, disconnect and verify the gateway MAC. Reset the baseline only after confirming the new hardware.',
    });
  }
  if (input.profileWarning) {
    findings.push({
      id: 'network-profile',
      severity: 'warning',
      title: 'OS network profile is Private',
      detail: input.profileWarning,
      recommendation: 'Switch the WiFi profile to Public in Windows network settings on untrusted networks.',
    });
  }
  if (input.dnsLeakStatus === 'critical') {
    findings.push({
      id: 'dns-leak',
      severity: 'critical',
      title: 'DNS leak detected',
      detail: input.dnsLeakDetail,
      recommendation: 'Enable “DNS over VPN” / kill-switch DNS in the VPN client, or set DoH to the VPN provider. Re-run this audit.',
    });
  } else if (input.dnsLeakStatus === 'warning') {
    findings.push({
      id: 'dns-plaintext',
      severity: 'warning',
      title: 'DNS traffic is observable',
      detail: input.dnsLeakDetail,
      recommendation: 'Enable encrypted DNS (DoH) on the OS/router and use a VPN on public networks.',
    });
  }
  if (input.encryptedDns === 'no') {
    findings.push({
      id: 'doh-off',
      severity: 'info',
      title: 'Encrypted DNS is not active',
      detail: 'DNS queries are sent in plaintext and can be logged or spoofed by the local network.',
      recommendation: 'Enable DoH in Chrome/Edge/Firefox or at the OS level (Windows 11 supports DoH natively).',
    });
  }
  if (!input.vpnDetected && input.openNetwork) {
    findings.push({
      id: 'vpn-required',
      severity: 'warning',
      title: 'No VPN detected on an open network',
      detail: 'Public WiFi without a VPN exposes metadata, captive login traffic and unencrypted app protocols.',
      recommendation: 'Start your VPN before signing in to the portal, and enable auto-connect on untrusted networks.',
    });
  }
  return findings;
}
