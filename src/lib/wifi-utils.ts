import type { AccessPoint, WifiBand } from './types';

export const SPEED_OF_LIGHT = 299_792_458;

/** IEEE channel → center frequency (MHz) for 2.4 / 5 / 6 GHz bands. */
export function channelToFrequency(channel: number, band: WifiBand): number {
  if (band === '2.4') return 2407 + channel * 5;
  if (band === '5') return 5000 + channel * 5;
  return 5950 + channel * 5;
}

/** Center frequency of an AP's occupied block (not just the control channel). */
export function apCenterFrequency(ap: Pick<AccessPoint, 'channel' | 'band' | 'widthMhz'>): number {
  const primary = channelToFrequency(ap.channel, ap.band);
  const extraWidth = Math.max(0, ap.widthMhz - 20);
  return primary + (extraWidth / 2);
}

export function frequencyToChannel(freq: number, band: WifiBand): number {
  if (band === '2.4') return Math.round((freq - 2407) / 5);
  if (band === '5') return Math.round((freq - 5000) / 5);
  return Math.round((freq - 5950) / 5);
}

export function isDfsChannel(channel: number): boolean {
  return channel >= 52 && channel <= 144;
}

export interface ParsedBssid {
  bssid: string;
  vendor: string;
  isRandomMac: boolean;
}

/** Locally-administered bit indicates a randomised / virtual MAC. */
export function isLocallyAdministeredMac(mac: string): boolean {
  const first = mac.replace(/[^0-9a-f]/gi, '').slice(0, 2);
  if (first.length !== 2) return false;
  const value = Number.parseInt(first, 16);
  return Number.isFinite(value) && (value & 0x02) !== 0;
}

export function normalizeMac(mac: string): string {
  const cleaned = mac.replace(/[^0-9a-f]/gi, '').toUpperCase();
  if (cleaned.length !== 12) return mac.trim().toUpperCase();
  return cleaned.match(/.{2}/g)?.join(':') ?? mac.trim().toUpperCase();
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) {
    const a = sorted[mid - 1];
    const b = sorted[mid];
    if (a === undefined || b === undefined) return null;
    return (a + b) / 2;
  }
  return sorted[mid] ?? null;
}

export function average(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

/**
 * RFC 3550 inter-arrival jitter approximation: mean absolute difference of
 * consecutive RTT samples.
 */
export function jitterFromSamples(samples: number[]): number | null {
  if (samples.length < 2) return null;
  let total = 0;
  for (let i = 1; i < samples.length; i += 1) {
    const previous = samples[i - 1];
    const current = samples[i];
    if (previous === undefined || current === undefined) continue;
    total += Math.abs(current - previous);
  }
  return total / (samples.length - 1);
}

/** Convert RSSI (dBm) to a 0-1 relative linear power weight. */
export function rssiWeight(rssi: number): number {
  return clamp((rssi + 100) / 60, 0.02, 1);
}

/** Simple IPv4 helpers used by the gateway + LAN scanners. */
export function ipToInt(ip: string): number | null {
  const parts = ip.split('.').map((part) => Number.parseInt(part, 10));
  if (parts.length !== 4) return null;
  if (parts.some((part) => !Number.isFinite(part) || part < 0 || part > 255)) return null;
  const [a, b, c, d] = parts as [number, number, number, number];
  return ((a << 24) | (b << 16) | (c << 8) | d) >>> 0;
}

export function intToIp(value: number): string {
  return [24, 16, 8, 0].map((shift) => (value >>> shift) & 255).join('.');
}

export function prefixToMask(cidr: number): number {
  if (cidr <= 0) return 0;
  if (cidr >= 32) return 0xffffffff;
  return (0xffffffff << (32 - cidr)) >>> 0;
}

export function parseCidr(cidr: string): { network: string; prefix: number } | null {
  const match = /^(\d{1,3}(?:\.\d{1,3}){3})\/(\d{1,2})$/.exec(cidr.trim());
  if (!match) return null;
  const ip = match[1] ?? '';
  const prefix = Number.parseInt(match[2] ?? '', 10);
  const int = ipToInt(ip);
  if (int === null || !Number.isFinite(prefix) || prefix < 8 || prefix > 30) return null;
  const mask = prefixToMask(prefix);
  return { network: intToIp(int & mask), prefix };
}

/** Human-readable label for a channel-width value. */
export function widthLabel(widthMhz: number | null): string {
  if (widthMhz === null) return 'auto';
  return `${widthMhz} MHz`;
}

/** Band label used across the UI. */
export function bandLabel(band: WifiBand): string {
  if (band === '2.4') return '2.4 GHz';
  if (band === '5') return '5 GHz';
  return '6 GHz';
}

/** Convenience severity classifier for AP rows / spectrum lobes. */
export function classifyAp(
  ap: Pick<AccessPoint, 'rssi' | 'band' | 'widthMhz' | 'channelUtilization'>,
  neighborCount: number,
): 'optimal' | 'overlap' | 'congested' {
  const utilization = ap.channelUtilization ?? 0;
  if (ap.rssi <= -72 || utilization > 60 || (ap.band === '2.4' && ap.widthMhz >= 40 && neighborCount >= 2)) {
    return 'congested';
  }
  if (ap.rssi <= -62 || utilization > 35 || neighborCount >= 3) return 'overlap';
  return 'optimal';
}

export function includesBand(value: string | null | undefined): WifiBand | null {
  if (!value) return null;
  const normalized = value.toLowerCase().replace(/\s/g, '');
  if (normalized.includes('2.4')) return '2.4';
  if (normalized.includes('5')) return '5';
  if (normalized.includes('6') && normalized.includes('ghz')) return '6';
  return null;
}
