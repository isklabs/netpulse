import { runCommand } from './exec';

export const WINDOWS_LOCATION_SETTINGS_URI = 'ms-settings:privacy-location';
export const WINDOWS_WIFI_SETTINGS_URI = 'ms-settings:network-wifi';
export const WINDOWS_NETWORK_SETTINGS_URI = 'ms-settings:network-status';

export interface WindowsLocationStatus {
  applicable: boolean;
  enabled: boolean | null;
  consent: 'allow' | 'deny' | 'unknown';
  detail: string;
  settingsUri: string;
}

export type WindowsWlanRadioState = 'connected' | 'disconnected' | 'powered-off' | 'no-interface' | 'disabled' | 'unknown';

export interface WindowsRadioStatus {
  state: WindowsWlanRadioState;
  detail: string;
  settingsUri: string | null;
}

export function classifyWindowsLocationConsent(output: string): WindowsLocationStatus {
  const value = /Value\s+REG_SZ\s+(\w+)/i.exec(output)?.[1]?.toLowerCase() ?? '';
  if (value === 'allow') {
    return {
      applicable: true,
      enabled: true,
      consent: 'allow',
      detail: 'Windows Location Services consent is Allow. netsh can expose SSIDs/BSSIDs to desktop apps.',
      settingsUri: WINDOWS_LOCATION_SETTINGS_URI,
    };
  }
  if (value === 'deny') {
    return {
      applicable: true,
      enabled: false,
      consent: 'deny',
      detail: 'Windows Location Services are disabled. netsh masks BSSID/channel details and may return zero visible SSIDs.',
      settingsUri: WINDOWS_LOCATION_SETTINGS_URI,
    };
  }
  return {
    applicable: true,
    enabled: null,
    consent: 'unknown',
    detail: 'Could not read the Windows Location Services consent value. If BSSIDs are missing, enable Location Services for desktop apps.',
    settingsUri: WINDOWS_LOCATION_SETTINGS_URI,
  };
}

/** Read the global Windows Location Services toggle (privacy-location). */
export async function readWindowsLocationStatus(): Promise<WindowsLocationStatus> {
  if (process.platform !== 'win32') {
    return {
      applicable: false,
      enabled: null,
      consent: 'unknown',
      detail: 'Windows Location Services diagnostics are only applicable on Windows.',
      settingsUri: WINDOWS_LOCATION_SETTINGS_URI,
    };
  }
  const result = await runCommand(
    'reg',
    ['query', 'HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\CapabilityAccessManager\\ConsentStore\\location', '/v', 'Value'],
    { timeoutMs: 4000 },
  );
  if (!result.ok) {
    return {
      applicable: true,
      enabled: null,
      consent: 'unknown',
      detail: 'Could not query the Windows Location Services registry value.',
      settingsUri: WINDOWS_LOCATION_SETTINGS_URI,
    };
  }
  return classifyWindowsLocationConsent(result.stdout);
}

/** Interpret `netsh wlan show interfaces` for radio availability. */
export function classifyWindowsWlanInterfaces(output: string): WindowsRadioStatus {
  const text = output.toLowerCase();
  if (/no wireless interface|no wireless network interface|wireless interface is not present/.test(text)) {
    return {
      state: 'no-interface',
      detail: 'No WiFi adapter is present or the driver is not loaded.',
      settingsUri: WINDOWS_WIFI_SETTINGS_URI,
    };
  }
  if (/powered down|radio is off|wireless.*disabled|hardware.*off|turn on wi-?fi|wlan.*off/.test(text)) {
    return {
      state: 'powered-off',
      detail: 'The WiFi adapter/radio is powered off or disabled in Windows.',
      settingsUri: WINDOWS_WIFI_SETTINGS_URI,
    };
  }
  if (/state\s*:\s*connected/i.test(output)) {
    return { state: 'connected', detail: 'WiFi adapter is connected.', settingsUri: null };
  }
  if (/state\s*:\s*disconnected/i.test(output)) {
    return {
      state: 'disconnected',
      detail: 'The WiFi adapter exists but is not associated with a network.',
      settingsUri: WINDOWS_WIFI_SETTINGS_URI,
    };
  }
  if (/interface.*disabled|media state.*disconnected/i.test(text)) {
    return {
      state: 'disabled',
      detail: 'The WiFi interface is disabled or its media state is disconnected.',
      settingsUri: WINDOWS_WIFI_SETTINGS_URI,
    };
  }
  return { state: 'unknown', detail: 'Could not determine the Windows WiFi radio state.', settingsUri: WINDOWS_WIFI_SETTINGS_URI };
}

export async function readWindowsRadioStatus(): Promise<WindowsRadioStatus> {
  if (process.platform !== 'win32') {
    return { state: 'unknown', detail: 'Windows radio diagnostics are only applicable on Windows.', settingsUri: null };
  }
  const result = await runCommand('netsh', ['wlan', 'show', 'interfaces'], { timeoutMs: 8000 });
  return classifyWindowsWlanInterfaces(result.stdout || result.stderr);
}
