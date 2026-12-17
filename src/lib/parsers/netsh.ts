import type { AccessPoint, SecurityProtocol, WifiBand, WifiInterfaceInfo, WifiStandard } from '../types';
import { channelToFrequency, isDfsChannel, normalizeMac } from '../wifi-utils';

interface NetshBssDraft {
  ssid: string;
  auth: string;
  encryption: string;
  bssid: string;
  signalPercent: number | null;
  radioType: string;
  band: string | null;
  channel: number | null;
  widthMhz: number | null;
  stations: number | null;
  utilization: number | null;
}

export function normalizeStandard(raw: string | null | undefined): WifiStandard {
  if (!raw) return 'unknown';
  const value = raw.toLowerCase();
  if (value.includes('be')) return '802.11be';
  if (value.includes('ax')) return '802.11ax';
  if (value.includes('ac')) return '802.11ac';
  if (value.includes('n')) return '802.11n';
  if (value.includes('a')) return '802.11a';
  if (value.includes('b')) return '802.11b';
  if (value.includes('g')) return '802.11g';
  return 'unknown';
}

export function normalizeSecurity(auth: string, encryption: string): SecurityProtocol {
  const combined = `${auth} ${encryption}`.toLowerCase();
  if (!auth && !encryption) return 'Unknown';
  if (combined.includes('owe')) return 'OWE';
  if (combined.includes('open') || encryption.trim().toLowerCase() === 'none') return 'Open';
  if (combined.includes('wep')) return 'WEP';
  const hasWpa3 = combined.includes('wpa3') || combined.includes('sae');
  const hasWpa2 = combined.includes('wpa2') || combined.includes('rsn');
  const hasWpa1 = /\bwpa\b|wpa-personal|wpa-enterprise/.test(combined);
  const enterprise = combined.includes('enterprise') || combined.includes('802.1x');
  if (hasWpa3 && hasWpa2) return enterprise ? 'WPA3-Enterprise' : 'WPA2/WPA3';
  if (hasWpa3) return enterprise ? 'WPA3-Enterprise' : 'WPA3';
  if (hasWpa2) return enterprise ? 'WPA2-Enterprise' : 'WPA2';
  if (hasWpa1) return 'WPA';
  return 'Unknown';
}

export function bandFromChannel(channel: number): WifiBand {
  if (channel <= 14) return '2.4';
  if (channel >= 32) return '5';
  return '2.4';
}

export function bandFromText(raw: string | null, channel: number): WifiBand {
  if (raw) {
    const normalized = raw.toLowerCase().replace(/\s/g, '');
    if (normalized.includes('6')) return '6';
    if (normalized.includes('5')) return '5';
    if (normalized.includes('2.4')) return '2.4';
  }
  return bandFromChannel(channel);
}

export function inferWidth(standard: WifiStandard, band: WifiBand): number {
  if (band === '2.4') return 20;
  if (standard === '802.11ac' || standard === '802.11ax' || standard === '802.11be') return 80;
  if (standard === '802.11n') return 40;
  return 20;
}

export function toNumber(raw: string | undefined): number | null {
  if (!raw) return null;
  const match = /-?\d+(?:\.\d+)?/.exec(raw);
  if (!match) return null;
  const value = Number.parseFloat(match[0]);
  return Number.isFinite(value) ? value : null;
}

function draftToAp(draft: NetshBssDraft, connectedBssid: string | null): AccessPoint {
  const channel = draft.channel ?? 1;
  const band = bandFromText(draft.band, channel);
  const standard = normalizeStandard(draft.radioType);
  const widthMhz = draft.widthMhz ?? inferWidth(standard, band);
  const signalPercent = draft.signalPercent;
  const rssi = signalPercent === null ? -80 : Math.round(signalPercent / 2 - 100);
  const bssid = normalizeMac(draft.bssid);
  return {
    ssid: draft.ssid,
    bssid,
    channel,
    band,
    frequencyMhz: channelToFrequency(channel, band),
    widthMhz,
    widthInferred: draft.widthMhz === null,
    rssi,
    signalPercent,
    standard,
    security: normalizeSecurity(draft.auth, draft.encryption),
    cipher: draft.encryption.trim() || null,
    wps: null,
    hidden: draft.ssid.length === 0,
    connected: connectedBssid !== null && normalizeMac(connectedBssid) === bssid,
    vendor: null,
    stationCount: draft.stations,
    channelUtilization: draft.utilization,
    isDfs: band === '5' && isDfsChannel(channel),
    phyRateMbps: null,
  };
}

/**
 * Parse `netsh wlan show networks mode=bssid` output (English locale).
 * SSID/BSSID anchors are language agnostic; field labels are English.
 */
export function parseNetshNetworks(output: string, connectedBssid: string | null = null): AccessPoint[] {
  const accessPoints: AccessPoint[] = [];
  let currentSsid = '';
  let auth = '';
  let encryption = '';
  let draft: NetshBssDraft | null = null;

  const flush = (): void => {
    if (!draft) return;
    accessPoints.push(draftToAp(draft, connectedBssid));
    draft = null;
  };

  for (const rawLine of output.split(/\r?\n/)) {
    const ssidMatch = /^\s*SSID\s+\d+\s*:\s?(.*)$/i.exec(rawLine);
    if (ssidMatch) {
      flush();
      currentSsid = (ssidMatch[1] ?? '').trim();
      auth = '';
      encryption = '';
      continue;
    }

    const authMatch = /^\s*Authentication\s*:\s*(.*)$/i.exec(rawLine);
    if (authMatch) {
      const value = (authMatch[1] ?? '').trim();
      if (draft) draft.auth = value;
      else auth = value;
      continue;
    }

    const encMatch = /^\s*Encryption\s*:\s*(.*)$/i.exec(rawLine);
    if (encMatch) {
      const value = (encMatch[1] ?? '').trim();
      if (draft) draft.encryption = value;
      else encryption = value;
      continue;
    }

    const bssidMatch = /^\s*BSSID\s+\d+\s*:\s*([0-9a-f:-]{12,20})\s*$/i.exec(rawLine);
    if (bssidMatch) {
      flush();
      draft = {
        ssid: currentSsid,
        auth,
        encryption,
        bssid: bssidMatch[1] ?? '',
        signalPercent: null,
        radioType: '',
        band: null,
        channel: null,
        widthMhz: null,
        stations: null,
        utilization: null,
      };
      continue;
    }

    if (!draft) continue;
    const signalMatch = /^\s*Signal\s*:\s*(\d+)\s*%/i.exec(rawLine);
    if (signalMatch) {
      draft.signalPercent = toNumber(signalMatch[1]);
      continue;
    }
    const radioMatch = /^\s*Radio type\s*:\s*(.*)$/i.exec(rawLine);
    if (radioMatch) {
      draft.radioType = (radioMatch[1] ?? '').trim();
      continue;
    }
    const bandMatch = /^\s*Band\s*:\s*(.*)$/i.exec(rawLine);
    if (bandMatch) {
      draft.band = (bandMatch[1] ?? '').trim();
      continue;
    }
    const channelMatch = /^\s*Channel\s*:\s*(\d+)\s*$/i.exec(rawLine);
    if (channelMatch) {
      draft.channel = toNumber(channelMatch[1]);
      continue;
    }
    const widthMatch = /^\s*Channel Width\s*:\s*(\d+)\s*MHz/i.exec(rawLine);
    if (widthMatch) {
      draft.widthMhz = toNumber(widthMatch[1]);
      continue;
    }
    const stationsMatch = /Connected Stations\s*:\s*(\d+)/i.exec(rawLine);
    if (stationsMatch) {
      draft.stations = toNumber(stationsMatch[1]);
      continue;
    }
    const utilMatch = /Channel Utilization\s*:\s*\d+\s*\(\s*(\d+)\s*%\s*\)/i.exec(rawLine);
    if (utilMatch) {
      draft.utilization = toNumber(utilMatch[1]);
    }
  }
  flush();
  return accessPoints;
}

/** Parse `netsh wlan show interfaces` into a connected-interface record. */
export function parseNetshInterfaces(output: string): WifiInterfaceInfo | null {
  const blocks = output.split(/\r?\n\s*\r?\n/).filter((block) => /Name\s*:/i.test(block));
  if (blocks.length === 0) return null;
  const kv = new Map<string, string>();
  for (const block of blocks) {
    const candidate = new Map<string, string>();
    for (const line of block.split(/\r?\n/)) {
      const match = /^\s*([A-Za-z][A-Za-z0-9 .()/-]*?)\s*:\s*(.*)$/.exec(line);
      if (match) candidate.set((match[1] ?? '').trim().toLowerCase(), (match[2] ?? '').trim());
    }
    candidate.forEach((value, key) => {
      if (!kv.has(key) || (candidate.get('state') ?? '').toLowerCase() === 'connected') kv.set(key, value);
    });
    if ((candidate.get('state') ?? '').toLowerCase() === 'connected') break;
  }
  const channel = toNumber(kv.get('channel'));
  const band = channel === null ? null : bandFromText(kv.get('band') ?? null, channel);
  const signal = toNumber(kv.get('signal'));
  const rssi = toNumber(kv.get('rssi')) ?? (signal === null ? null : Math.round(signal / 2 - 100));
  const standard = normalizeStandard(kv.get('radio type'));
  const security = normalizeSecurity(kv.get('authentication') ?? '', kv.get('cipher') ?? '');
  return {
    name: kv.get('name') ?? 'Wi-Fi',
    description: kv.get('description') ?? null,
    mac: kv.get('physical address') ? normalizeMac(kv.get('physical address') ?? '') : null,
    state: kv.get('state') ?? 'unknown',
    ssid: kv.get('ssid') ?? null,
    bssid: kv.get('ap bssid') ? normalizeMac(kv.get('ap bssid') ?? '') : null,
    band,
    channel,
    widthMhz: null,
    rssi,
    standard,
    security: security === 'Unknown' ? null : security,
    cipher: kv.get('cipher') ?? null,
    rxRateMbps: toNumber(kv.get('receive rate (mbps)')),
    txRateMbps: toNumber(kv.get('transmit rate (mbps)')),
    ipv4: null,
  };
}

