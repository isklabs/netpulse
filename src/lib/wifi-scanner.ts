import { runCommand } from './exec';
import { vendorFromMac } from './parsers/arp';
import { parseIwlistOutput } from './parsers/iwlist';
import { parseSystemProfilerOutput, parseWdutilInfo } from './parsers/macos';
import { NMCLI_FIELDS, parseNmcliWifiList, splitNmcliLine } from './parsers/nmcli';
import { parseNetshInterfaces, parseNetshNetworks } from './parsers/netsh';
import type { AccessPoint, ScanResult, ScanWarning, WifiInterfaceInfo } from './types';
import { normalizeMac } from './wifi-utils';
import {
  WINDOWS_LOCATION_SETTINGS_URI,
  WINDOWS_WIFI_SETTINGS_URI,
  readWindowsLocationStatus,
  readWindowsRadioStatus,
} from './windows-permissions';

const SCAN_TIMEOUT_MS = 25_000;

function warning(code: string, message: string, action: string | null = null, actionUri: string | null = null): ScanWarning {
  return { code, message, action, actionUri };
}

function dedupe(accessPoints: AccessPoint[]): AccessPoint[] {
  const seen = new Set<string>();
  const result: AccessPoint[] = [];
  for (const ap of accessPoints) {
    const key = `${ap.bssid || ap.ssid}:${ap.channel}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(ap);
  }
  return result;
}

function enrich(accessPoints: AccessPoint[], connectedBssid: string | null): AccessPoint[] {
  return accessPoints.map((ap) => ({
    ...ap,
    vendor: ap.vendor ?? vendorFromMac(ap.bssid),
    bssid: normalizeMac(ap.bssid),
    connected: ap.connected || (connectedBssid !== null && normalizeMac(ap.bssid) === normalizeMac(connectedBssid)),
  }));
}

/** Read the currently associated interface (fast, no scan triggered). */
export async function getWifiInterface(): Promise<WifiInterfaceInfo | null> {
  if (process.platform === 'win32') {
    const result = await runCommand('netsh', ['wlan', 'show', 'interfaces'], { timeoutMs: 8000 });
    if (!result.ok && !result.stdout.trim()) return null;
    return parseNetshInterfaces(result.stdout);
  }

  if (process.platform === 'darwin') {
    const wdutil = await runCommand('wdutil', ['info'], { timeoutMs: 8000 });
    if (wdutil.ok && wdutil.stdout.trim()) {
      const parsed = parseWdutilInfo(wdutil.stdout);
      if (parsed) return parsed;
    }
    const profiler = await runCommand('system_profiler', ['SPAirPortDataType'], { timeoutMs: 15_000 });
    if (!profiler.ok && !profiler.stdout.trim()) return null;
    return parseSystemProfilerOutput(profiler.stdout).current;
  }

  // Linux
  const status = await runCommand('nmcli', ['-t', '-f', 'DEVICE,TYPE,STATE', 'device', 'status'], { timeoutMs: 5000 });
  let interfaceName = 'wlan0';
  if (status.ok) {
    for (const line of status.stdout.split(/\r?\n/)) {
      const fields = splitNmcliLine(line);
      if ((fields[1] ?? '').toLowerCase() === 'wifi' && (fields[2] ?? '').toLowerCase() === 'connected') {
        interfaceName = fields[0] ?? interfaceName;
        break;
      }
    }
  }
  const wifiList = await runCommand(
    'nmcli',
    ['-t', '-f', NMCLI_FIELDS.join(','), 'device', 'wifi', 'list'],
    { timeoutMs: 7000 },
  );
  if (!wifiList.ok) return null;
  const online = parseNmcliWifiList(wifiList.stdout).find((ap) => ap.connected);
  if (!online) return null;
  return {
    name: interfaceName,
    description: 'NetworkManager Wi-Fi',
    mac: null,
    state: 'connected',
    ssid: online.ssid,
    bssid: online.bssid,
    band: online.band,
    channel: online.channel,
    widthMhz: null,
    rssi: online.rssi,
    standard: online.standard,
    security: online.security,
    cipher: online.cipher,
    rxRateMbps: null,
    txRateMbps: null,
    ipv4: null,
  };
}

async function scanWindows(warnings: ScanWarning[]): Promise<{ accessPoints: AccessPoint[]; iface: WifiInterfaceInfo | null }> {
  const iface = await getWifiInterface();
  if (!iface) {
    const radio = await readWindowsRadioStatus();
    if (radio.state === 'powered-off' || radio.state === 'disabled') {
      warnings.push(
        warning(
          'wifi-radio-off',
          'Windows reports the WiFi radio as powered off/disabled, so no BSSIDs can be scanned.',
          'Open Windows Wi-Fi settings, turn the radio on, and disable Airplane Mode.',
          WINDOWS_WIFI_SETTINGS_URI,
        ),
      );
    } else if (radio.state === 'no-interface') {
      warnings.push(
        warning(
          'adapter-missing',
          'No WiFi adapter/driver is present in Windows.',
          'Check Device Manager, enable the adapter, or use Demo Mode.',
          WINDOWS_WIFI_SETTINGS_URI,
        ),
      );
    }
  } else if (iface.state.toLowerCase() !== 'connected') {
    warnings.push(
      warning(
        'wifi-disconnected',
        `The WiFi adapter is ${iface.state || 'not connected'} — nearby networks can be scanned but the optimizer needs an associated AP.`,
        'Connect to a WiFi network for RSSI, channel-width and gateway diagnostics.',
        WINDOWS_WIFI_SETTINGS_URI,
      ),
    );
  }

  const result = await runCommand('netsh', ['wlan', 'show', 'networks', 'mode=bssid'], { timeoutMs: SCAN_TIMEOUT_MS });
  if (!result.ok && result.stdout.trim().length === 0) {
    warnings.push(
      warning(
        'netsh-failed',
        `\`netsh wlan show networks\` failed (${result.stderr.trim() || 'unknown error'}). The WLAN AutoConfig service may be stopped.`,
        'Run `net start WlanSvc` in an elevated terminal, then rescan. Or use Demo Mode.',
      ),
    );
    return { accessPoints: [], iface };
  }
  const accessPoints = parseNetshNetworks(result.stdout, iface?.bssid ?? null);
  if (accessPoints.length === 0) {
    const location = await readWindowsLocationStatus();
    if (iface?.state.toLowerCase() === 'connected' || location.enabled === false) {
      warnings.push(
        warning(
          'location-services-disabled',
          location.enabled === false
            ? 'Windows Location Services are disabled, so netsh returned no SSIDs/BSSIDs despite an active interface.'
            : 'Windows returned no SSIDs/BSSIDs. Location Services consent for desktop apps is likely blocking scan results.',
          'Open Windows Settings → Privacy & security → Location, enable Location Services and “Let desktop apps access your location”, then rescan.',
          WINDOWS_LOCATION_SETTINGS_URI,
        ),
      );
    } else {
      warnings.push(
        warning(
          'no-wifi-networks',
          'Windows did not return any visible SSIDs.',
          'Move closer to an access point, ensure the WiFi radio is on, or rescan.',
          WINDOWS_WIFI_SETTINGS_URI,
        ),
      );
    }
  } else if (accessPoints.every((ap) => ap.bssid.length < 12)) {
    warnings.push(
      warning(
        'bssid-hidden',
        'SSIDs were returned but BSSID data is masked by Windows location privacy.',
        'Enable Location Services for desktop apps to see BSSIDs, channels and use the optimizer.',
        WINDOWS_LOCATION_SETTINGS_URI,
      ),
    );
  }
  return { accessPoints, iface };
}

async function scanLinux(warnings: ScanWarning[]): Promise<{ accessPoints: AccessPoint[]; iface: WifiInterfaceInfo | null }> {
  const iface = await getWifiInterface();
  const nmcli = await runCommand(
    'nmcli',
    ['-t', '-f', NMCLI_FIELDS.join(','), 'device', 'wifi', 'list', '--rescan', 'yes'],
    { timeoutMs: SCAN_TIMEOUT_MS },
  );
  if (nmcli.ok) {
    const accessPoints = parseNmcliWifiList(nmcli.stdout);
    if (accessPoints.length > 0) return { accessPoints, iface };
  }

  const name = iface?.name ?? 'wlan0';
  const iwlist = await runCommand('iwlist', [name, 'scanning'], { timeoutMs: SCAN_TIMEOUT_MS });
  if (iwlist.ok && iwlist.stdout.trim().length > 0) {
    const accessPoints = parseIwlistOutput(iwlist.stdout);
    if (accessPoints.length > 0) return { accessPoints, iface };
  }

  warnings.push(
    warning(
      'linux-scan-failed',
      'Neither `nmcli --rescan` nor `iwlist scan` returned access points.',
      'Ensure NetworkManager is running (`systemctl status NetworkManager`) or grant scan capability (`sudo setcap cap_net_admin+ep $(which nmcli)`). Use Demo Mode to explore the UI meanwhile.',
    ),
  );
  return { accessPoints: [], iface };
}

async function scanMac(warnings: ScanWarning[]): Promise<{ accessPoints: AccessPoint[]; iface: WifiInterfaceInfo | null }> {
  const profiler = await runCommand('system_profiler', ['SPAirPortDataType'], { timeoutMs: SCAN_TIMEOUT_MS });
  let accessPoints: AccessPoint[] = [];
  let current: WifiInterfaceInfo | null = null;
  if (profiler.ok || profiler.stdout.trim().length > 0) {
    const parsed = parseSystemProfilerOutput(profiler.stdout);
    accessPoints = parsed.accessPoints;
    current = parsed.current;
  }
  const wdutil = await runCommand('wdutil', ['info'], { timeoutMs: 8000 });
  const iface = wdutil.ok ? parseWdutilInfo(wdutil.stdout) ?? current : current;

  if (accessPoints.length === 0) {
    warnings.push(
      warning(
        'macos-scan-empty',
        'macOS returned no nearby networks. Wi-Fi scanning is restricted without Location Services access.',
        'Open System Settings → Privacy & Security → Location Services, enable it for Terminal/Node, then rescan. `wdutil scan` (via sudo) is an alternative.',
      ),
    );
  }
  if (accessPoints.some((ap) => ap.ssid === '')) {
    warnings.push(
      warning(
        'macos-ssid-masked',
        'Some SSIDs are hidden. macOS masks SSID/BSSID unless Location Services is granted to the scanning app.',
        'Grant Location Services to your terminal, or run the server from a signed app bundle. Demo Mode remains fully functional.',
      ),
    );
  }
  return { accessPoints, iface };
}

/**
 * Trigger a native OS WiFi scan and normalise the result.
 *
 * - Windows: `netsh wlan show interfaces` + `netsh wlan show networks mode=bssid`
 * - Linux:   `nmcli device wifi list --rescan yes`, falling back to `iwlist`
 * - macOS:   `system_profiler SPAirPortDataType` + `wdutil info`
 */
export async function scanWifi(): Promise<ScanResult> {
  const started = Date.now();
  const warnings: ScanWarning[] = [];
  let accessPoints: AccessPoint[] = [];
  let iface: WifiInterfaceInfo | null = null;

  try {
    if (process.platform === 'win32') {
      ({ accessPoints, iface } = await scanWindows(warnings));
    } else if (process.platform === 'darwin') {
      ({ accessPoints, iface } = await scanMac(warnings));
    } else if (process.platform === 'linux') {
      ({ accessPoints, iface } = await scanLinux(warnings));
    } else {
      warnings.push(
        warning('unsupported-platform', `Native WiFi scanning is not implemented for ${process.platform}.`, 'Use Demo Mode or extend src/lib/wifi-scanner.ts.'),
      );
    }
  } catch (error) {
    warnings.push(
      warning(
        'scan-exception',
        `WiFi scan threw an unexpected error: ${error instanceof Error ? error.message : String(error)}`,
        'Check OS permissions, then retry or switch to Demo Mode.',
      ),
    );
  }

  const connectedBssid = iface?.bssid ?? null;
  const enriched = dedupe(enrich(accessPoints, connectedBssid));
  const connectedAp = enriched.find((ap) => ap.connected);
  if (iface && connectedAp) {
    iface.widthMhz = iface.widthMhz ?? connectedAp.widthMhz;
    iface.rssi = iface.rssi ?? connectedAp.rssi;
    iface.band = iface.band ?? connectedAp.band;
    iface.channel = iface.channel ?? connectedAp.channel;
  }
  if (!iface) {
    const hasAdapterWarning = warnings.some((entry) =>
      ['adapter-missing', 'wifi-radio-off', 'wifi-disconnected'].includes(entry.code),
    );
    if (!hasAdapterWarning) {
      warnings.push(
        warning(
          'adapter-missing',
          'No connected WiFi interface was detected.',
          'Connect to a WiFi network, ensure the adapter is enabled, or use Demo Mode for a simulated environment.',
          process.platform === 'win32' ? WINDOWS_WIFI_SETTINGS_URI : null,
        ),
      );
    }
  }

  return {
    scannedAt: new Date().toISOString(),
    durationMs: Date.now() - started,
    source: 'live',
    platform: process.platform,
    interface: iface,
    accessPoints: enriched,
    warnings,
  };
}

