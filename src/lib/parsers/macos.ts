import type { AccessPoint, SecurityProtocol, WifiBand, WifiInterfaceInfo, WifiStandard } from '../types';
import { isDfsChannel, normalizeMac } from '../wifi-utils';
import { inferWidth, normalizeSecurity, normalizeStandard, toNumber } from './netsh';

interface MacNetworkDraft {
  ssid: string;
  bssid: string;
  channel: number | null;
  band: WifiBand | null;
  widthMhz: number | null;
  phyMode: string;
  security: string;
  rssi: number | null;
  noise: number | null;
}

function cleanValue(raw: string | undefined): string {
  if (!raw) return '';
  let value = raw.trim();
  if (value.startsWith('"') && value.endsWith('"') && value.length > 1) value = value.slice(1, -1);
  return value.trim();
}

export function parseMacChannel(raw: string | undefined): { channel: number | null; band: WifiBand | null; widthMhz: number | null } {
  const value = cleanValue(raw);
  const channel = toNumber(/^(\d+)/.exec(value)?.[1]);
  const bandMatch = /(\d(?:\.\d)?)\s*GHz/i.exec(value);
  let band: WifiBand | null = null;
  if (bandMatch) {
    const number = bandMatch[1] ?? '';
    band = number.startsWith('2') ? '2.4' : number.startsWith('6') ? '6' : '5';
  }
  const width = toNumber(/(\d+)\s*MHz/i.exec(value)?.[1]);
  return { channel, band, widthMhz: width };
}

function parseMacSecurity(raw: string): SecurityProtocol {
  const value = raw.toLowerCase();
  if (!value || value.includes('none') || value.includes('open')) return 'Open';
  const normalized = normalizeSecurity(raw, raw);
  return normalized === 'Unknown' ? 'Unknown' : normalized;
}

function newDraft(): MacNetworkDraft {
  return { ssid: '', bssid: '', channel: null, band: null, widthMhz: null, phyMode: '', security: '', rssi: null, noise: null };
}

function draftToAp(draft: MacNetworkDraft, connectedBssid: string | null): AccessPoint {
  const channel = draft.channel ?? 1;
  const band = draft.band ?? (channel <= 14 ? '2.4' : '5');
  const standard: WifiStandard = normalizeStandard(draft.phyMode);
  const bssid = normalizeMac(draft.bssid);
  return {
    ssid: draft.ssid,
    bssid,
    channel,
    band,
    frequencyMhz: band === '2.4' ? 2407 + channel * 5 : band === '5' ? 5000 + channel * 5 : 5950 + channel * 5,
    widthMhz: draft.widthMhz ?? inferWidth(standard, band),
    widthInferred: draft.widthMhz === null,
    rssi: draft.rssi ?? (draft.noise !== null ? draft.noise + 25 : -80),
    signalPercent: null,
    standard,
    security: parseMacSecurity(draft.security),
    cipher: /ccmp/i.test(draft.security) ? 'CCMP' : null,
    wps: null,
    hidden: draft.ssid.length === 0,
    connected: connectedBssid !== null && bssid === normalizeMac(connectedBssid),
    vendor: null,
    stationCount: null,
    channelUtilization: null,
    isDfs: band === '5' && isDfsChannel(channel),
    phyRateMbps: null,
  };
}

function applyMacKey(draft: MacNetworkDraft, key: string, value: string): void {
  switch (key) {
    case 'spairport_network_ssid':
      draft.ssid = value;
      break;
    case 'spairport_network_bssid':
      draft.bssid = value;
      break;
    case 'spairport_network_channel': {
      const parsed = parseMacChannel(value);
      draft.channel = parsed.channel;
      draft.band = parsed.band;
      draft.widthMhz = parsed.widthMhz;
      break;
    }
    case 'spairport_network_phy_mode':
      draft.phyMode = value;
      break;
    case 'spairport_network_security':
      draft.security = value;
      break;
    case 'spairport_network_signal':
      draft.rssi = toNumber(value);
      break;
    case 'spairport_network_noise':
      draft.noise = toNumber(value);
      break;
    case 'spairport_signal_noise': {
      const parts = value.split('/');
      draft.rssi = toNumber(parts[0]);
      draft.noise = toNumber(parts[1]);
      break;
    }
    default:
      break;
  }
}

const MAC_KEYS = new Set([
  'spairport_network_ssid',
  'spairport_network_bssid',
  'spairport_network_channel',
  'spairport_network_phy_mode',
  'spairport_network_security',
  'spairport_network_signal',
  'spairport_network_noise',
  'spairport_signal_noise',
]);

/**
 * Parse `system_profiler SPAirPortDataType` output (the portable macOS path).
 * Returns the nearby-network list plus the currently associated network.
 */
export function parseSystemProfilerOutput(output: string): {
  accessPoints: AccessPoint[];
  current: WifiInterfaceInfo | null;
} {
  const drafts: MacNetworkDraft[] = [];
  let currentNetwork: MacNetworkDraft | null = null;
  let currentDraft: MacNetworkDraft | null = null;
  let currentBssid: string | null = null;
  let section: 'none' | 'current' | 'networks' = 'none';

  const flush = (): void => {
    if (currentDraft && (currentDraft.ssid || currentDraft.bssid)) drafts.push(currentDraft);
    currentDraft = null;
  };

  for (const rawLine of output.split(/\r?\n/)) {
    if (/spairport_current_network_information\s*:/i.test(rawLine)) {
      flush();
      section = 'current';
      currentNetwork = newDraft();
      continue;
    }
    if (/spairport_(?:airport_other_local_wireless_networks|wireless_networks)\s*:/i.test(rawLine)) {
      flush();
      section = 'networks';
      continue;
    }
    const keyMatch = /^\s*-?\s*([a-z0-9_]+)\s*:\s*(.*)$/i.exec(rawLine);
    if (!keyMatch) continue;
    const key = (keyMatch[1] ?? '').toLowerCase();
    if (!MAC_KEYS.has(key)) continue;
    const value = cleanValue(keyMatch[2]);

    if (section === 'current') {
      if (!currentNetwork) currentNetwork = newDraft();
      applyMacKey(currentNetwork, key, value);
      if (key === 'spairport_network_bssid') currentBssid = value;
      continue;
    }
    if (section === 'networks') {
      const startsNew =
        (key === 'spairport_network_ssid' && (currentDraft?.ssid.length ?? 0) > 0) ||
        (key === 'spairport_network_bssid' && (currentDraft?.bssid.length ?? 0) > 0) ||
        currentDraft === null;
      if (startsNew) {
        flush();
        currentDraft = newDraft();
      }
      if (currentDraft) applyMacKey(currentDraft, key, value);
    }
  }
  flush();

  const accessPoints: AccessPoint[] = [];
  const seen = new Set<string>();
  for (const draft of drafts) {
    const ap = draftToAp(draft, currentBssid);
    if (ap.bssid) {
      if (seen.has(ap.bssid)) continue;
      seen.add(ap.bssid);
    }
    accessPoints.push(ap);
  }

  let current: WifiInterfaceInfo | null = null;
  if (currentNetwork && (currentNetwork.ssid || currentNetwork.bssid)) {
    const ap = draftToAp(currentNetwork, currentNetwork.bssid || currentBssid);
    ap.connected = true;
    current = {
      name: 'en0',
      description: null,
      mac: null,
      state: 'connected',
      ssid: ap.ssid || null,
      bssid: ap.bssid || null,
      band: ap.band,
      channel: ap.channel,
      widthMhz: ap.widthMhz,
      rssi: ap.rssi,
      standard: ap.standard,
      security: ap.security,
      cipher: ap.cipher,
      rxRateMbps: null,
      txRateMbps: null,
      ipv4: null,
    };
  }
  return { accessPoints, current };
}

/** Parse `wdutil info` (macOS 12+) into the active interface record. */
export function parseWdutilInfo(output: string): WifiInterfaceInfo | null {
  const kv = new Map<string, string>();
  let inWifi = false;
  for (const line of output.split(/\r?\n/)) {
    if (/^\s*(wifi|wi-fi)\s*:/i.test(line)) {
      inWifi = true;
      continue;
    }
    if (inWifi && /^\s*(bluetooth|awdl|power|state)\s*:/i.test(line) && /^\s*[a-z][a-z ]+\s*:\s*$/i.test(line)) break;
    const match = /^\s*([A-Za-z][A-Za-z0-9 /()_-]*?)\s*:\s*(.*)$/.exec(line);
    if (inWifi && match) kv.set((match[1] ?? '').trim().toLowerCase(), cleanValue(match[2]));
  }
  if (kv.size === 0) return null;
  const parsedChannel = parseMacChannel(kv.get('channel'));
  const signalNoise = (kv.get('rssi') ?? kv.get('signal / noise') ?? kv.get('signal/noise') ?? '').split('/');
  const rssi = toNumber(signalNoise[0]);
  const standard = normalizeStandard(kv.get('phy mode') ?? kv.get('radio type'));
  const security = parseMacSecurity(kv.get('security') ?? '');
  return {
    name: 'en0',
    description: null,
    mac: null,
    state: kv.get('power')?.toLowerCase().includes('on') ? 'connected' : 'unknown',
    ssid: kv.get('ssid') ?? null,
    bssid: kv.get('bssid') ? normalizeMac(kv.get('bssid') ?? '') : null,
    band: parsedChannel.band,
    channel: parsedChannel.channel,
    widthMhz: parsedChannel.widthMhz,
    rssi,
    standard,
    security: security === 'Unknown' ? null : security,
    cipher: null,
    rxRateMbps: toNumber(kv.get('current rate') ?? kv.get('rx rate')),
    txRateMbps: toNumber(kv.get('tx rate')),
    ipv4: null,
  };
}

