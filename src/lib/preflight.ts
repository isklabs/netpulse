import { commandExists, isElevated, runCommand } from './exec';
import { getWifiInterface } from './wifi-scanner';
import {
  WINDOWS_LOCATION_SETTINGS_URI,
  WINDOWS_WIFI_SETTINGS_URI,
  readWindowsLocationStatus,
  readWindowsRadioStatus,
} from './windows-permissions';
import type { PreflightResult, ToolAvailability, ToolCheck } from './types';

const PLATFORM_LABEL: Record<string, string> = {
  win32: 'Windows',
  darwin: 'macOS',
  linux: 'Linux',
};

interface ToolSpec {
  name: string;
  purpose: string;
  installHint: string;
}

function toolsForPlatform(): ToolSpec[] {
  if (process.platform === 'win32') {
    return [
      { name: 'netsh', purpose: 'WiFi scan, interface state, saved-profile passwords', installHint: 'Built into Windows' },
      { name: 'arp', purpose: 'LAN device discovery (ARP table)', installHint: 'Built into Windows' },
      { name: 'ping', purpose: 'Gateway/internet latency, jitter, loss', installHint: 'Built into Windows' },
      { name: 'powershell', purpose: 'Network profile category (Public/Private)', installHint: 'Built into Windows' },
    ];
  }
  if (process.platform === 'darwin') {
    return [
      { name: 'system_profiler', purpose: 'Nearby WiFi scan', installHint: 'Built into macOS' },
      { name: 'wdutil', purpose: 'Active WiFi details (RSSI/BSSID)', installHint: 'Built into macOS 12+; some fields require sudo' },
      { name: 'arp', purpose: 'LAN device discovery', installHint: 'Built into macOS' },
      { name: 'ping', purpose: 'Latency and jitter probes', installHint: 'Built into macOS' },
    ];
  }
  return [
    { name: 'nmcli', purpose: 'WiFi scan (NetworkManager)', installHint: 'Install network-manager' },
    { name: 'iwlist', purpose: 'Fallback WiFi scan (wireless-tools)', installHint: 'sudo apt install wireless-tools' },
    { name: 'arp', purpose: 'LAN device discovery', installHint: 'Install net-tools' },
    { name: 'ping', purpose: 'Latency and jitter probes', installHint: 'Install iputils-ping' },
    { name: 'resolvectl', purpose: 'DNS servers + encrypted DNS state', installHint: 'Provided by systemd-resolved' },
  ];
}

async function windowsLocationAllowed(): Promise<ToolCheck> {
  const location = await readWindowsLocationStatus();
  const status: ToolCheck['status'] = location.enabled === true ? 'pass' : location.enabled === false ? 'warn' : 'warn';
  return {
    id: 'location',
    label: 'Location Services',
    status,
    detail: location.detail,
    action:
      location.enabled === true
        ? null
        : 'Open Windows Settings → Privacy & security → Location, enable Location Services and “Let desktop apps access your location”, then rescan.',
    actionUri: WINDOWS_LOCATION_SETTINGS_URI,
  };
}

async function windowsRadioState(): Promise<ToolCheck> {
  const radio = await readWindowsRadioStatus();
  const status: ToolCheck['status'] =
    radio.state === 'connected' ? 'pass' : radio.state === 'unknown' ? 'skip' : radio.state === 'disconnected' ? 'warn' : 'fail';
  return {
    id: 'wifi-radio',
    label: 'WiFi radio state',
    status,
    detail: radio.detail,
    action:
      radio.state === 'connected'
        ? null
        : 'Turn the WiFi radio on and connect to a network; check airplane mode and the hardware switch.',
    actionUri: radio.settingsUri ?? WINDOWS_WIFI_SETTINGS_URI,
  };
}

async function windowsWlanService(): Promise<ToolCheck> {
  const result = await runCommand('sc', ['query', 'WlanSvc'], { timeoutMs: 4000 });
  const running = /STATE\s*:\s*\d+\s+RUNNING/i.test(result.stdout);
  return {
    id: 'wlan-service',
    label: 'WLAN AutoConfig service',
    status: running ? 'pass' : 'warn',
    detail: running ? 'WlanSvc is running.' : 'WlanSvc is not running; netsh scan will fail or return no networks.',
    action: running ? null : 'Run `net start WlanSvc` in an elevated terminal, then rescan.',
  };
}

async function locationSignal(): Promise<ToolCheck> {
  if (process.platform === 'win32') return windowsLocationAllowed();
  if (process.platform === 'darwin') {
    return {
      id: 'location',
      label: 'Location Services',
      status: 'warn',
      detail:
        'macOS requires Location Services permission for the terminal/app to read SSIDs and BSSIDs. system_profiler will hide them otherwise.',
      action: 'System Settings → Privacy & Security → Location Services → enable for Terminal/Node, then rescan. `wdutil info` with sudo can reveal more.',
      actionUri: null,
    };
  }
  return {
    id: 'location',
    label: 'Scan permissions',
    status: 'warn',
    detail: 'Linux WiFi scans may be restricted by the NetworkManager policy or missing CAP_NET_ADMIN.',
    action: 'Run as a user in the netdev group, or grant capability: `sudo setcap cap_net_admin+ep $(which nmcli)`.',
    actionUri: null,
  };
}

/**
 * Zero-config startup check: tool availability, adapter state and OS permission
 * prompts with actionable fixes.
 */
export async function runPreflight(): Promise<PreflightResult> {
  const tools = await Promise.all(
    toolsForPlatform().map(async (spec) => ({ ...spec, available: await commandExists(spec.name) })),
  );
  const availability: ToolAvailability[] = tools.map((tool) => ({
    name: tool.name,
    available: tool.available,
    purpose: tool.purpose,
    installHint: tool.installHint,
  }));

  const [iface, elevated] = await Promise.all([getWifiInterface(), isElevated()]);
  const connected = iface !== null && iface.state.toLowerCase() === 'connected';
  const checks: ToolCheck[] = [];

  const requiredScanners =
    process.platform === 'win32' ? ['netsh'] : process.platform === 'darwin' ? ['system_profiler'] : ['nmcli', 'iwlist'];
  const scannerAvailable = availability.some((tool) => requiredScanners.includes(tool.name) && tool.available);
  checks.push({
    id: 'scanner-tool',
    label: 'WiFi scan tooling',
    status: scannerAvailable ? 'pass' : 'fail',
    detail: scannerAvailable
      ? `${requiredScanners.filter((name) => availability.find((tool) => tool.name === name)?.available).join(', ')} available for native scans.`
      : `None of the required scan commands (${requiredScanners.join(', ')}) were found.`,
    action: scannerAvailable
      ? null
      : toolsForPlatform().find((tool) => requiredScanners.includes(tool.name))?.installHint ?? null,
  });

  checks.push({
    id: 'adapter',
    label: 'WiFi adapter',
    status: connected ? 'pass' : 'fail',
    detail: connected
      ? `${iface?.description ?? iface?.name ?? 'WiFi adapter'} is connected${iface?.ssid ? ` to “${iface.ssid}”` : ''}.`
      : 'No connected WiFi adapter was detected. A physical radio is required for live scans.',
    action: connected ? null : 'Enable WiFi / connect to a network, or switch on Demo Mode to explore every feature.',
    actionUri: connected ? null : process.platform === 'win32' ? WINDOWS_WIFI_SETTINGS_URI : null,
  });

  if (process.platform === 'win32') {
    checks.push(await windowsWlanService());
    checks.push(await windowsRadioState());
  }
  checks.push(await locationSignal());

  const arpAvailable = availability.find((tool) => tool.name === 'arp')?.available ?? false;
  checks.push({
    id: 'lan-tool',
    label: 'LAN discovery tooling',
    status: arpAvailable ? 'pass' : 'warn',
    detail: arpAvailable ? 'ARP table is readable for LAN device discovery.' : '`arp` is unavailable; LAN discovery will be limited.',
    action: arpAvailable ? null : 'Install net-tools (Linux) or use a Windows/macOS host.',
  });

  checks.push({
    id: 'admin',
    label: 'Privilege level',
    status: elevated === true ? 'pass' : 'skip',
    detail:
      elevated === true
        ? 'Running elevated — macOS wdutil fields and some scans will be complete.'
        : 'Running unprivileged. Scans work, but macOS wdutil BSSID fields and Linux iwlist may require sudo.',
    action: elevated === true ? null : 'Only elevate if a scan returns permission errors; NetPulse never requires admin for normal telemetry.',
  });

  const adapterDetected = connected;
  const demoRecommended = !adapterDetected || !scannerAvailable;

  return {
    platform: process.platform,
    platformLabel: PLATFORM_LABEL[process.platform] ?? process.platform,
    isAdmin: elevated,
    tools: availability,
    checks,
    adapterDetected,
    demoRecommended,
    timestamp: new Date().toISOString(),
  };
}

