import { describe, expect, it } from 'vitest';
import { parseIwlistOutput } from '../src/lib/parsers/iwlist';
import { findGatewayMac, parseArpTable, vendorFromMac } from '../src/lib/parsers/arp';
import { parsePingOutput } from '../src/lib/ping';

const IWLIST = `wlan0     Scan completed :
          Cell 01 - Address: 74:83:C2:9A:14:02
                    Channel:36
                    Frequency:5.18 GHz (Channel 36)
                    Quality=70/70  Signal level=-39 dBm  
                    Encryption key:on
                    ESSID:"Studio_5G_Core"
                    Bit Rates:6 Mb/s; 9 Mb/s; 12 Mb/s; 24 Mb/s
                    IE: IEEE 802.11i/WPA2 Version 1
                        Group Cipher : CCMP
                        Pairwise Ciphers (1) : CCMP
                        Authentication Suites (1) : PSK
                    IE: IEEE 802.11ax/Wi-Fi 6
`;

describe('iwlist parser', () => {
  it('parses cells, WPA2/ax IE fields and infers 80 MHz', () => {
    const aps = parseIwlistOutput(IWLIST);
    expect(aps).toHaveLength(1);
    const ap = aps[0];
    expect(ap?.ssid).toBe('Studio_5G_Core');
    expect(ap?.bssid).toBe('74:83:C2:9A:14:02');
    expect(ap?.channel).toBe(36);
    expect(ap?.frequencyMhz).toBe(5180);
    expect(ap?.rssi).toBe(-39);
    expect(ap?.standard).toBe('802.11ax');
    expect(ap?.security).toBe('WPA2');
    expect(ap?.widthMhz).toBe(80);
    expect(ap?.isDfs).toBe(false);
  });
});

describe('arp and ping parsers', () => {
  it('parses Windows and Unix ARP rows', () => {
    const windows = `Interface: 192.168.1.42 --- 0x8
  Internet Address      Physical Address      Type
  192.168.1.1           98-f0-83-22-6b-d8     dynamic
  192.168.1.10          00-11-32-9c-55-1a     static
  192.168.1.255         ff-ff-ff-ff-ff-ff     static`;
    const entries = parseArpTable(windows);
    expect(entries).toHaveLength(2);
    expect(entries[0]?.ip).toBe('192.168.1.1');
    expect(entries[0]?.mac).toBe('98:F0:83:22:6B:D8');
    expect(entries[1]?.isStatic).toBe(true);
    expect(findGatewayMac(entries, '192.168.1.1')).toBe('98:F0:83:22:6B:D8');
    expect(vendorFromMac('5C:AA:FD:31:02:E4')).toBe('Sonos');

    const unix = `? (192.168.1.1) at 98:f0:83:22:6b:d8 [ether] on wlan0
? (192.168.1.114) at 5c:aa:fd:31:02:e4 [ether] on wlan0`;
    const unixEntries = parseArpTable(unix);
    expect(unixEntries).toHaveLength(2);
    expect(unixEntries[1]?.ip).toBe('192.168.1.114');
    expect(unixEntries[1]?.mac).toBe('5C:AA:FD:31:02:E4');
  });

  it('parses Windows ping times and loss', () => {
    const output = `Pinging 1.1.1.1 with 32 bytes of data:
Reply from 1.1.1.1: bytes=32 time=14ms TTL=57
Reply from 1.1.1.1: bytes=32 time<1ms TTL=57
Request timed out.
Reply from 1.1.1.1: bytes=32 time=22ms TTL=57`;
    const summary = parsePingOutput(output, 4);
    expect(summary.received).toBe(3);
    expect(summary.sent).toBe(4);
    expect(summary.lossPct).toBe(25);
    expect(summary.samples).toEqual([14, 1, 22]);
    expect(summary.avgMs).toBeCloseTo(12.3, 1);
    expect(summary.jitterMs).not.toBeNull();
  });

  it('parses Unix ping times with decimal milliseconds', () => {
    const output = `PING 1.1.1.1 (1.1.1.1) 56(84) bytes of data.
64 bytes from 1.1.1.1: icmp_seq=1 ttl=57 time=10.1 ms
64 bytes from 1.1.1.1: icmp_seq=2 ttl=57 time=10.4 ms
64 bytes from 1.1.1.1: icmp_seq=3 ttl=57 time=11.0 ms`;
    const summary = parsePingOutput(output, 3);
    expect(summary.lossPct).toBe(0);
    expect(summary.samples).toEqual([10.1, 10.4, 11]);
    expect(summary.minMs).toBe(10.1);
    expect(summary.maxMs).toBe(11);
  });
});
