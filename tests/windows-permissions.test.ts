import { describe, expect, it } from 'vitest';
import {
  WINDOWS_LOCATION_SETTINGS_URI,
  WINDOWS_WIFI_SETTINGS_URI,
  classifyWindowsLocationConsent,
  classifyWindowsWlanInterfaces,
} from '../src/lib/windows-permissions';

describe('Windows permission diagnostics', () => {
  it('classifies Location Services consent values and deep links', () => {
    const allow = classifyWindowsLocationConsent('    Value    REG_SZ    Allow');
    expect(allow.enabled).toBe(true);
    expect(allow.consent).toBe('allow');
    expect(allow.settingsUri).toBe('ms-settings:privacy-location');
    expect(WINDOWS_LOCATION_SETTINGS_URI).toBe('ms-settings:privacy-location');

    const deny = classifyWindowsLocationConsent('    Value    REG_SZ    Deny');
    expect(deny.enabled).toBe(false);
    expect(deny.detail).toContain('disabled');

    const unknown = classifyWindowsLocationConsent('ERROR: not found');
    expect(unknown.enabled).toBeNull();
    expect(unknown.consent).toBe('unknown');
  });

  it('classifies radio powered-off, no-interface, disconnected and connected states', () => {
    expect(classifyWindowsWlanInterfaces('The wireless local area network interface is powered down')).toMatchObject({
      state: 'powered-off',
      settingsUri: WINDOWS_WIFI_SETTINGS_URI,
    });
    expect(classifyWindowsWlanInterfaces('There is no wireless interface on the system.')).toMatchObject({
      state: 'no-interface',
      settingsUri: 'ms-settings:network-wifi',
    });
    expect(
      classifyWindowsWlanInterfaces(`    Name                   : Wi-Fi
    Description            : Intel Wi-Fi
    State                  : disconnected`),
    ).toMatchObject({ state: 'disconnected' });
    expect(
      classifyWindowsWlanInterfaces(`    Name                   : Wi-Fi
    State                  : connected
    SSID                   : test`),
    ).toMatchObject({ state: 'connected', settingsUri: null });
  });
});
