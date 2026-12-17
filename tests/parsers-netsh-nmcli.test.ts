import { describe, expect, it } from 'vitest';
import { parseNetshInterfaces, parseNetshNetworks } from '../src/lib/parsers/netsh';
import { parseNmcliWifiList } from '../src/lib/parsers/nmcli';

const NETSH_NETWORKS = `Interface name : Wi-Fi 
There are 2 networks currently visible. 

SSID 1 : Studio_5G_Core
    Network type            : Infrastructure
    Authentication          : WPA3-Personal
    Encryption              : CCMP 
    BSSID 1                 : 74:83:c2:9a:14:02
         Signal             : 88%  
         Radio type         : 802.11ax
         Band               : 5 GHz
         Channel            : 36 
         Bss Load:
             Connected Stations:         7
             Channel Utilization:        54 (6 %)

SSID 2 : Studio_IoT_24
    Network type            : Infrastructure
    Authentication          : WPA2-Personal
    Encryption              : CCMP 
    BSSID 1                 : 74:83:c2:9a:14:01
         Signal             : 72%  
         Radio type         : 802.11n
         Band               : 2.4 GHz
         Channel            : 11 
`;

const NETSH_INTERFACES = `There is 1 interface on the system: 

    Name                   : Wi-Fi
    Description            : Intel(R) Wi-Fi 6 AX201 160MHz
    GUID                   : 29b970be-6b78-4121-9b5e-4dd215d634de
    Physical address       : CC:15:31:C3:49:A7
    Interface type         : Primary
    State                  : connected
    SSID                   : ^_^
    AP BSSID               : 98:f0:83:22:6b:d8
    Band                   : 2.4 GHz
    Channel                : 11
    Receive rate (Mbps)    : 300
    Transmit rate (Mbps)   : 144
    Signal                 : 85% 
    Rssi                   : -53
    Radio type             : 802.11n
    Authentication         : WPA2-Personal
    Cipher                 : CCMP
`;

describe('netsh parser', () => {
  it('parses BSSID blocks, bands, RSSI, BSS load and security', () => {
    const aps = parseNetshNetworks(NETSH_NETWORKS, '74:83:c2:9a:14:02');
    expect(aps).toHaveLength(2);
    const five = aps.find((ap) => ap.band === '5');
    expect(five).toBeDefined();
    expect(five?.ssid).toBe('Studio_5G_Core');
    expect(five?.bssid).toBe('74:83:C2:9A:14:02');
    expect(five?.channel).toBe(36);
    expect(five?.frequencyMhz).toBe(5180);
    expect(five?.rssi).toBe(-56);
    expect(five?.security).toBe('WPA3');
    expect(five?.standard).toBe('802.11ax');
    expect(five?.widthMhz).toBe(80);
    expect(five?.widthInferred).toBe(true);
    expect(five?.channelUtilization).toBe(6);
    expect(five?.stationCount).toBe(7);
    expect(five?.connected).toBe(true);
    expect(five?.isDfs).toBe(false);

    const iot = aps.find((ap) => ap.band === '2.4');
    expect(iot?.channel).toBe(11);
    expect(iot?.security).toBe('WPA2');
    expect(iot?.widthMhz).toBe(20);
    expect(iot?.connected).toBe(false);
  });

  it('parses the connected interface including rates and RSSI', () => {
    const iface = parseNetshInterfaces(NETSH_INTERFACES);
    expect(iface).not.toBeNull();
    expect(iface?.name).toBe('Wi-Fi');
    expect(iface?.ssid).toBe('^_^');
    expect(iface?.bssid).toBe('98:F0:83:22:6B:D8');
    expect(iface?.band).toBe('2.4');
    expect(iface?.channel).toBe(11);
    expect(iface?.rssi).toBe(-53);
    expect(iface?.standard).toBe('802.11n');
    expect(iface?.security).toBe('WPA2');
    expect(iface?.rxRateMbps).toBe(300);
    expect(iface?.txRateMbps).toBe(144);
  });
});

const NMCLI = String.raw`*:74\:83\:C2\:9A\:14\:02:Studio_5G_Core:36:5180 MHz:88:WPA3 WPA2:WPA3:CCMP
 :E4\:5F\:01\:7B\:33\:A8:xfinitywifi:6:2437 MHz:62:--::`;

describe('nmcli parser', () => {
  it('unescapes colons and maps signal percentage to dBm', () => {
    const aps = parseNmcliWifiList(NMCLI);
    expect(aps).toHaveLength(2);
    const studio = aps[0];
    expect(studio?.bssid).toBe('74:83:C2:9A:14:02');
    expect(studio?.ssid).toBe('Studio_5G_Core');
    expect(studio?.band).toBe('5');
    expect(studio?.channel).toBe(36);
    expect(studio?.rssi).toBe(-56);
    expect(studio?.connected).toBe(true);
    expect(studio?.security).toBe('WPA2/WPA3');
    expect(studio?.widthInferred).toBe(true);

    const open = aps[1];
    expect(open?.ssid).toBe('xfinitywifi');
    expect(open?.security).toBe('Open');
    expect(open?.band).toBe('2.4');
    expect(open?.connected).toBe(false);
  });
});
