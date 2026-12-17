export interface WalkRoom {
  id: string;
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  rssi: number | null;
  gatewayMs: number | null;
  jitterMs: number | null;
  lossPct: number | null;
  sampledAt: string | null;
  bssid: string | null;
  ssid: string | null;
  band: '2.4' | '5' | '6' | null;
  linkSpeedMbps: number | null;
}

export const ROOMS_STORAGE_KEY = 'netpulse.rooms.v1';
export const FLOORPLAN_STORAGE_KEY = 'netpulse.floorplan.v1';

export interface HeatTone {
  label: 'Strong' | 'Fair' | 'Dead zone';
  bg: string;
  border: string;
  text: string;
  hex: string;
}

export function heatTone(rssi: number | null): HeatTone {
  if (rssi !== null && rssi >= -60) {
    return {
      label: 'Strong',
      bg: 'bg-emerald-500/20',
      border: 'border-emerald-500/50',
      text: 'text-emerald-400',
      hex: '#10B981',
    };
  }
  if (rssi !== null && rssi >= -70) {
    return {
      label: 'Fair',
      bg: 'bg-amber-500/20',
      border: 'border-amber-500/50',
      text: 'text-amber-400',
      hex: '#F59E0B',
    };
  }
  if (rssi !== null) {
    return {
      label: 'Dead zone',
      bg: 'bg-rose-500/20',
      border: 'border-rose-500/50',
      text: 'text-rose-400',
      hex: '#F43F5E',
    };
  }
  return {
    label: 'Fair',
    bg: 'bg-dark-surface-container-high',
    border: 'border-dark-outline',
    text: 'text-dark-on-surface-variant',
    hex: '#64748B',
  };
}

export function makeRoom(
  name: string,
  x: number,
  y: number,
  w: number,
  h: number,
  sample?: {
    rssi: number | null;
    gatewayMs: number | null;
    jitterMs: number | null;
    lossPct: number | null;
    bssid?: string | null;
    ssid?: string | null;
    band?: '2.4' | '5' | '6' | null;
    linkSpeedMbps?: number | null;
  },
): WalkRoom {
  return {
    id: `room-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name,
    x: Math.max(0, Math.min(92, x)),
    y: Math.max(0, Math.min(88, y)),
    w: Math.max(6, Math.min(100 - x, w)),
    h: Math.max(6, Math.min(100 - y, h)),
    rssi: sample?.rssi ?? null,
    gatewayMs: sample?.gatewayMs ?? null,
    jitterMs: sample?.jitterMs ?? null,
    lossPct: sample?.lossPct ?? null,
    sampledAt: sample ? new Date().toISOString() : null,
    bssid: sample?.bssid ?? null,
    ssid: sample?.ssid ?? null,
    band: sample?.band ?? null,
    linkSpeedMbps: sample?.linkSpeedMbps ?? null,
  };
}

/** Demo zones showing a realistic roam from 5 GHz core to 2.4 GHz at the patio. */
export const DEMO_ROOMS: WalkRoom[] = [
  {
    id: 'demo-desk',
    name: 'Studio Desk (AP Core)',
    x: 4,
    y: 6,
    w: 28,
    h: 38,
    rssi: -42,
    gatewayMs: 1.8,
    jitterMs: 0.6,
    lossPct: 0,
    sampledAt: new Date().toISOString(),
    bssid: '98:F0:83:9A:14:02',
    ssid: 'Studio_5G_Core',
    band: '5',
    linkSpeedMbps: 1201,
  },
  {
    id: 'demo-lounge',
    name: 'Main Lounge',
    x: 36,
    y: 6,
    w: 28,
    h: 38,
    rssi: -53,
    gatewayMs: 2.4,
    jitterMs: 0.8,
    lossPct: 0,
    sampledAt: new Date().toISOString(),
    bssid: '98:F0:83:9A:14:02',
    ssid: 'Studio_5G_Core',
    band: '5',
    linkSpeedMbps: 1043,
  },
  {
    id: 'demo-pod',
    name: 'Conference Pod',
    x: 68,
    y: 6,
    w: 28,
    h: 38,
    rssi: -59,
    gatewayMs: 3.1,
    jitterMs: 1.1,
    lossPct: 0.2,
    sampledAt: new Date().toISOString(),
    bssid: '98:F0:83:9A:14:02',
    ssid: 'Studio_5G_Core',
    band: '5',
    linkSpeedMbps: 780,
  },
  {
    id: 'demo-kitchen',
    name: 'Kitchenette',
    x: 4,
    y: 54,
    w: 28,
    h: 38,
    rssi: -68,
    gatewayMs: 5.6,
    jitterMs: 2.2,
    lossPct: 0.8,
    sampledAt: new Date().toISOString(),
    bssid: '98:F0:83:9A:14:01',
    ssid: 'Studio_IoT_24',
    band: '2.4',
    linkSpeedMbps: 144,
  },
  {
    id: 'demo-patio',
    name: 'Patio Corner',
    x: 36,
    y: 54,
    w: 28,
    h: 38,
    rssi: -78,
    gatewayMs: 14.2,
    jitterMs: 8.4,
    lossPct: 3.6,
    sampledAt: new Date().toISOString(),
    bssid: '98:F0:83:9A:14:01',
    ssid: 'Studio_IoT_24',
    band: '2.4',
    linkSpeedMbps: 72,
  },
  {
    id: 'demo-closet',
    name: 'Server Closet',
    x: 68,
    y: 54,
    w: 28,
    h: 38,
    rssi: -46,
    gatewayMs: 1.5,
    jitterMs: 0.4,
    lossPct: 0,
    sampledAt: new Date().toISOString(),
    bssid: '98:F0:83:9A:14:10',
    ssid: 'Studio_6E_Mesh',
    band: '6',
    linkSpeedMbps: 2402,
  },
];

export function roomVerdict(room: WalkRoom): string {
  if (room.rssi === null) return 'Unmeasured';
  if (room.rssi >= -60) return 'Strong';
  if (room.rssi >= -70) return 'Fair';
  return 'Dead zone';
}
