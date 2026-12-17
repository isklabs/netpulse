import type { AccessPoint, SecurityProtocol, WifiBand, WifiStandard } from '../types';
import { isDfsChannel, normalizeMac } from '../wifi-utils';
import { normalizeSecurity, toNumber } from './netsh';

interface IwlistCell {
  bssid: string;
  ssid: string;
  channel: number | null;
  frequency: number | null;
  signalDbm: number | null;
  qualityPercent: number | null;
  encrypted: boolean | null;
  securityText: string;
  standardText: string;
  widthMhz: number | null;
}

function bandFromFrequency(freq: number | null, channel: number | null): WifiBand {
  if (freq !== null) {
    if (freq < 2500) return '2.4';
    if (freq < 5925) return '5';
    return '6';
  }
  return channel !== null && channel <= 14 ? '2.4' : '5';
}

function standardFromText(text: string): WifiStandard {
  const value = text.toLowerCase();
  if (value.includes('be')) return '802.11be';
  if (value.includes('ax')) return '802.11ax';
  if (value.includes('ac') || value.includes('vht')) return '802.11ac';
  if (value.includes('n') || value.includes('ht')) return '802.11n';
  return 'unknown';
}

function securityFromCell(cell: IwlistCell): SecurityProtocol {
  if (cell.encrypted === false) return 'Open';
  if (cell.securityText.length > 0) {
    const normalized = normalizeSecurity(cell.securityText, cell.securityText);
    if (normalized !== 'Unknown') return normalized;
  }
  if (cell.encrypted === true) return 'WPA2';
  return 'Unknown';
}

/**
 * Parse a legacy `iwlist <iface> scan` dump. Useful on embedded Linux / older
 * distros where NetworkManager is not present.
 */
export function parseIwlistOutput(output: string): AccessPoint[] {
  const cells: IwlistCell[] = [];
  let cell: IwlistCell | null = null;

  const flush = (): void => {
    if (!cell) return;
    cells.push(cell);
    cell = null;
  };

  for (const line of output.split(/\r?\n/)) {
    const addressMatch = /^\s*Cell\s+\d+\s*-\s*Address:\s*([0-9A-Fa-f:]{12,17})/.exec(line);
    if (addressMatch) {
      flush();
      cell = {
        bssid: addressMatch[1] ?? '',
        ssid: '',
        channel: null,
        frequency: null,
        signalDbm: null,
        qualityPercent: null,
        encrypted: null,
        securityText: '',
        standardText: '',
        widthMhz: null,
      };
      continue;
    }
    if (!cell) continue;
    const essidMatch = /ESSID:"?(.*?)"?\s*$/.exec(line);
    if (essidMatch) {
      cell.ssid = (essidMatch[1] ?? '').trim();
      continue;
    }
    const channelMatch = /^\s*Channel:\s*(\d+)/.exec(line);
    if (channelMatch) {
      cell.channel = toNumber(channelMatch[1]);
      continue;
    }
    const freqMatch = /Frequency:\s*([\d.]+)\s*GHz/i.exec(line);
    if (freqMatch) {
      cell.frequency = toNumber(freqMatch[1]) === null ? null : Number.parseFloat(freqMatch[1] ?? '0') * 1000;
      continue;
    }
    const signalMatch = /Signal level[=:]\s*(-?\d+)\s*dBm/i.exec(line);
    if (signalMatch) {
      cell.signalDbm = toNumber(signalMatch[1]);
      continue;
    }
    const qualityMatch = /Quality[=:]\s*(\d+)\/(\d+)/i.exec(line);
    if (qualityMatch) {
      const numerator = toNumber(qualityMatch[1]);
      const denominator = toNumber(qualityMatch[2]);
      if (numerator !== null && denominator !== null && denominator > 0) {
        cell.qualityPercent = Math.round((numerator / denominator) * 100);
      }
      continue;
    }
    const encryptedMatch = /Encryption key:\s*(on|off)/i.exec(line);
    if (encryptedMatch) {
      cell.encrypted = (encryptedMatch[1] ?? '').toLowerCase() === 'on';
      continue;
    }
    const widthMatch = /Channel Width:\s*(\d+)/i.exec(line);
    if (widthMatch) {
      cell.widthMhz = toNumber(widthMatch[1]);
      continue;
    }
    if (/\bWEP\b/.test(line)) cell.securityText += ' WEP';
    if (/\bWPA2?\b/.test(line)) cell.securityText += ` ${line.trim()}`;
    if (/\bRSN\b/.test(line)) cell.securityText += ' RSN';
    if (/\bSAE\b|\bWPA3\b/.test(line)) cell.securityText += ' WPA3';
    if (/802\.11(be|ax|ac|n|g|b)\b|VHT|HT\d0|Wi-Fi \d/i.test(line)) cell.standardText += ` ${line.trim()}`;
  }
  flush();

  return cells.map((entry) => {
    const band = bandFromFrequency(entry.frequency, entry.channel);
    const standard = standardFromText(entry.standardText);
    const inferredWidth = standard === '802.11be' || standard === '802.11ax' || standard === '802.11ac' ? 80 : standard === '802.11n' ? 40 : 20;
    const qualityRssi = entry.qualityPercent === null ? null : Math.round((entry.qualityPercent / 2) - 100);
    return {
      ssid: entry.ssid,
      bssid: normalizeMac(entry.bssid),
      channel: entry.channel ?? 1,
      band,
      frequencyMhz: entry.frequency ?? (band === '2.4' ? 2407 + (entry.channel ?? 1) * 5 : 5000 + (entry.channel ?? 1) * 5),
      widthMhz: entry.widthMhz ?? inferredWidth,
      widthInferred: entry.widthMhz === null,
      rssi: entry.signalDbm ?? qualityRssi ?? -100,
      signalPercent: entry.qualityPercent,
      standard,
      security: securityFromCell(entry),
      cipher: /CCMP/i.test(entry.securityText) ? 'CCMP' : /TKIP/i.test(entry.securityText) ? 'TKIP' : null,
      wps: /wps/i.test(entry.securityText) ? true : null,
      hidden: entry.ssid.length === 0,
      connected: false,
      vendor: null,
      stationCount: null,
      channelUtilization: null,
      isDfs: band === '5' && isDfsChannel(entry.channel ?? 0),
      phyRateMbps: null,
    } satisfies AccessPoint;
  });
}
