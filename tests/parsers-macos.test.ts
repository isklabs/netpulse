import { describe, expect, it } from 'vitest';
import { parseSystemProfilerOutput, parseWdutilInfo } from '../src/lib/parsers/macos';

const SYSTEM_PROFILER = `Wi-Fi:
      Interfaces:
        en0:
          spairport_current_network_information: Current Network Information:
            spairport_network_ssid: "Studio_5G_Core"
            spairport_network_bssid: "74:83:c2:9a:14:02"
            spairport_network_channel: "36 (5GHz, 80MHz)"
            spairport_network_phy_mode: "802.11ax"
            spairport_network_security: "WPA3 Personal"
            spairport_signal_noise: "-44 dBm / -92 dBm"
          spairport_airport_other_local_wireless_networks:
          - spairport_network_ssid: "Studio_5G_Core"
            spairport_network_bssid: "74:83:c2:9a:14:02"
            spairport_network_channel: "36 (5GHz, 80MHz)"
            spairport_network_phy_mode: "802.11ax"
            spairport_network_security: "WPA3 Personal"
            spairport_network_signal: -44
          - spairport_network_ssid: "Cafe_Roastery_5G"
            spairport_network_bssid: "D8:07:B6:22:9F:C4"
            spairport_network_channel: "157 (5GHz, 40MHz)"
            spairport_network_phy_mode: "802.11ax"
            spairport_network_security: "WPA2 Personal"
            spairport_network_signal: -74
`;

const WDUTIL = `WiFi:
    SSID: Studio_5G_Core
    BSSID: 74:83:c2:9a:14:02
    Channel: 36 (5GHz, 80MHz)
    RSSI: -45 dBm
    Noise: -92 dBm
    Security: WPA3 Personal
    Power: On
    Current Rate: 1201
Bluetooth:
    State: Off
`;

describe('macOS parsers', () => {
  it('parses system_profiler current network and nearby networks', () => {
    const parsed = parseSystemProfilerOutput(SYSTEM_PROFILER);
    expect(parsed.current).not.toBeNull();
    expect(parsed.current?.ssid).toBe('Studio_5G_Core');
    expect(parsed.current?.bssid).toBe('74:83:C2:9A:14:02');
    expect(parsed.current?.band).toBe('5');
    expect(parsed.current?.channel).toBe(36);
    expect(parsed.current?.widthMhz).toBe(80);
    expect(parsed.current?.rssi).toBe(-44);
    expect(parsed.current?.standard).toBe('802.11ax');
    expect(parsed.accessPoints).toHaveLength(2);
    const cafe = parsed.accessPoints.find((ap) => ap.ssid === 'Cafe_Roastery_5G');
    expect(cafe?.channel).toBe(157);
    expect(cafe?.widthMhz).toBe(40);
    expect(cafe?.rssi).toBe(-74);
    expect(cafe?.security).toBe('WPA2');
  });

  it('parses wdutil info', () => {
    const iface = parseWdutilInfo(WDUTIL);
    expect(iface).not.toBeNull();
    expect(iface?.ssid).toBe('Studio_5G_Core');
    expect(iface?.channel).toBe(36);
    expect(iface?.band).toBe('5');
    expect(iface?.widthMhz).toBe(80);
    expect(iface?.rssi).toBe(-45);
    expect(iface?.security).toBe('WPA3');
    expect(iface?.rxRateMbps).toBe(1201);
  });
});
