import type { AccessPoint, WifiBand } from '../types';
import { channelToFrequency, isDfsChannel, normalizeMac } from '../wifi-utils';
import { inferWidth, normalizeSecurity, toNumber } from './netsh';

export const NMCLI_FIELDS = [
  'IN-USE',
  'BSSID',
  'SSID',
  'CHAN',
  'FREQ',
  'SIGNAL',
  'SECURITY',
  'WPA-FLAGS',
  'RSN-FLAGS',
] as const;

/**
 * nmcli terse mode escapes ':' as '\:' and '\' as '\\'. Split only on
 * unescaped separators.
 */
export function splitNmcliLine(line: string, separator = ':'): string[] {
  const parts: string[] = [];
  let current = '';
  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    if (char === '\\' && i + 1 < line.length) {
      const next = line[i + 1];
      if (next === separator || next === '\\') {
        current += next;
        i += 1;
        continue;
      }
      current += char;
      continue;
    }
    if (char === separator) {
      parts.push(current);
      current = '';
      continue;
    }
    current += char;
  }
  parts.push(current);
  return parts;
}

function parseFrequency(raw: string, channel: number | null): number | null {
  const match = /(\d{4,5})/.exec(raw);
  if (match) {
    const value = Number.parseInt(match[1] ?? '', 10);
    if (Number.isFinite(value)) return value;
  }
  if (channel !== null) {
    if (channel <= 14) return 2407 + channel * 5;
    if (channel < 200) return 5000 + channel * 5;
    return 5950 + channel * 5;
  }
  return null;
}

function bandFromFrequency(freq: number | null, channel: number | null): WifiBand {
  if (freq !== null) {
    if (freq < 2500) return '2.4';
    if (freq < 5925) return '5';
    return '6';
  }
  if (channel !== null && channel <= 14) return '2.4';
  return '5';
}

/**
 * Parse `nmcli -t -f IN-USE,BSSID,SSID,CHAN,FREQ,SIGNAL,SECURITY,WPA-FLAGS,RSN-FLAGS
 * device wifi list` output. Width/standard are not exposed by nmcli, so they are
 * conservatively inferred (and flagged via `widthInferred`).
 */
export function parseNmcliWifiList(output: string): AccessPoint[] {
  const accessPoints: AccessPoint[] = [];
  for (const line of output.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const fields = splitNmcliLine(line);
    if (fields.length < 7) continue;
    const inUse = (fields[0] ?? '').trim();
    const bssid = normalizeMac(fields[1] ?? '');
    const ssid = (fields[2] ?? '').trim();
    const channel = toNumber(fields[3]);
    const frequency = parseFrequency(fields[4] ?? '', channel);
    const signal = toNumber(fields[5]);
    const securityRaw = fields[6] ?? '';
    const wpaFlags = fields[7] ?? '';
    const rsnFlags = fields[8] ?? '';
    if (bssid.replace(/[^0-9A-F]/g, '').length !== 12) continue;
    const band = bandFromFrequency(frequency, channel);
    const securityText = [securityRaw, wpaFlags, rsnFlags].filter(Boolean).join(' ');
    const hasSecurity = [securityRaw, wpaFlags, rsnFlags].some((value) => value.trim().length > 0 && value.trim() !== '--');
    const security = hasSecurity ? normalizeSecurity(securityText, securityText) : 'Open';
    const standard = securityText.toLowerCase().includes('wpa3') ? 'unknown' : 'unknown';
    const widthMhz = inferWidth('unknown', band);
    accessPoints.push({
      ssid,
      bssid,
      channel: channel ?? 1,
      band,
      frequencyMhz: frequency ?? channelToFrequency(channel ?? 1, band),
      widthMhz,
      widthInferred: true,
      rssi: signal === null ? -100 : Math.round((signal / 2) - 100),
      signalPercent: signal,
      standard,
      security,
      cipher: rsnFlags.toLowerCase().includes('ccmp') ? 'CCMP' : null,
      wps: wpaFlags.toLowerCase().includes('wps') || rsnFlags.toLowerCase().includes('wps') ? true : null,
      hidden: ssid.length === 0 || ssid === '--',
      connected: inUse === '*',
      vendor: null,
      stationCount: null,
      channelUtilization: null,
      isDfs: band === '5' && isDfsChannel(channel ?? 0),
      phyRateMbps: null,
    });
  }
  return accessPoints;
}
