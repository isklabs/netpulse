export type FiveGhzProfileId = 'ID_CONSUMER_58' | 'ID_58_STRICT' | 'ID_INDOOR' | 'GLOBAL';

export interface FiveGhzProfile {
  id: FiveGhzProfileId;
  label: string;
  shortLabel: string;
  description: string;
  /** Legal 20 MHz primary channels. */
  blocks20: number[];
  /** Legal 40 MHz primary channels (the pair starts at this channel). */
  blocks40: number[];
  /** Legal 80 MHz block primary channels. */
  blocks80: number[];
  /** Preferred non-DFS ranges. */
  preferredRanges: Array<[number, number]>;
  maxWidthMhz: 80 | 160;
  notes: string[];
}

export interface FiveGhzChannelGuardrail {
  isDfs: boolean;
  allowed: boolean;
  requiresCac: boolean;
  reason: string | null;
}

export interface FiveGhzFallback {
  channel: number;
  widthMhz: 20 | 40 | 80;
  label: string;
}

const GLOBAL_20 = [
  36, 40, 44, 48, 52, 56, 60, 64, 100, 104, 108, 112, 116, 120, 124, 128, 132, 136, 140, 144, 149, 153, 157, 161, 165,
];
const GLOBAL_40 = GLOBAL_20.filter((channel) => channel !== 165);
const GLOBAL_80 = [36, 52, 100, 116, 132, 149];
const ID_INDOOR_20 = [36, 40, 44, 48, 52, 56, 60, 64, 149, 153, 157, 161, 165];
const ID_INDOOR_40 = [36, 40, 44, 48, 52, 56, 60, 64, 149, 153, 157, 161];
const ID_INDOOR_80 = [36, 52, 149];
const ID_58_20 = [149, 153, 157, 161, 165];
const ID_58_40 = [149, 157];
const ID_58_80 = [149];
const ID_58_STRICT_20 = [149, 153, 157, 161];
const ID_58_STRICT_40 = [149, 157];
const ID_58_STRICT_80 = [149];

export const FIVEG_PROFILES: Record<FiveGhzProfileId, FiveGhzProfile> = {
  ID_CONSUMER_58: {
    id: 'ID_CONSUMER_58',
    label: 'Indonesia · 5.8 GHz consumer (149–165)',
    shortLabel: 'ID 5.8 GHz · CH 149–165',
    description:
      'Default for Indonesian consumer/ISP CPE profiles that expose only 5.8 GHz. Optimizer never selects 5470–5725 MHz (CH 100–144) and avoids low-band channels that ISP/Huawei consumer firmware may hide.',
    blocks20: ID_58_20,
    blocks40: ID_58_40,
    blocks80: ID_58_80,
    preferredRanges: [[149, 165]],
    maxWidthMhz: 80,
    notes: [
      '80 MHz is only valid on the CH 149 block (149–161).',
      'CH 157 can run 40 MHz; CH 153/161 and CH 165 are 20 MHz-only.',
      'CH 100–144 is not permitted for Indonesian Wi-Fi and is excluded entirely.',
    ],
  },
  ID_58_STRICT: {
    id: 'ID_58_STRICT',
    label: 'Indonesia · 5.8 GHz strict (149–161)',
    shortLabel: 'ID 5.8 GHz strict · CH 149–161',
    description:
      'Strict Indonesian 5.8 GHz profile for ISP ONTs that hide or disallow CH 165. Only 149, 153, 157 and 161 are legal; 80 MHz is allowed on the 149–161 block.',
    blocks20: ID_58_STRICT_20,
    blocks40: ID_58_STRICT_40,
    blocks80: ID_58_STRICT_80,
    preferredRanges: [[149, 161]],
    maxWidthMhz: 80,
    notes: [
      'CH 165 is intentionally excluded because ISP ONT firmware (e.g. Huawei EG8145V5) may hide or reject it.',
      'CH 100–144 is not permitted for Indonesian Wi-Fi and is excluded entirely.',
    ],
  },
  ID_INDOOR: {
    id: 'ID_INDOOR',
    label: 'Indonesia · legal indoor (36–64 + 149–165)',
    shortLabel: 'ID indoor · CH 36–64 & 149–165',
    description:
      'Permenkominfo 2/2023 allows 5150–5350 MHz indoors at max 200 mW EIRP / 160 MHz and 5725–5825 MHz indoors at 200 mW / 80 MHz. Use this only if your router actually exposes CH 36–64 and operates indoors at compliant power.',
    blocks20: ID_INDOOR_20,
    blocks40: ID_INDOOR_40,
    blocks80: ID_INDOOR_80,
    preferredRanges: [
      [36, 48],
      [149, 161],
    ],
    maxWidthMhz: 160,
    notes: [
      'CH 36–64 are legal indoors at ≤200 mW EIRP in Indonesia.',
      'CH 52–64 are DFS: a radar event can hide the SSID for 1–5 minutes.',
      'CH 100–144 (5470–5725 MHz) is not permitted and is excluded.',
    ],
  },
  GLOBAL: {
    id: 'GLOBAL',
    label: 'Global / non-Indonesia (UNII-1/2/3)',
    shortLabel: 'Global UNII-1/2/3',
    description: 'Generic Wi-Fi Alliance-style UNII plan with DFS channels 52–144 allowed and flagged.',
    blocks20: GLOBAL_20,
    blocks40: GLOBAL_40,
    blocks80: GLOBAL_80,
    preferredRanges: [
      [36, 48],
      [149, 161],
    ],
    maxWidthMhz: 160,
    notes: ['DFS channels are allowed with a score penalty and a CAC warning.'],
  },
};

export const FIVEG_PROFILE_IDS: FiveGhzProfileId[] = ['ID_CONSUMER_58', 'ID_58_STRICT', 'ID_INDOOR', 'GLOBAL'];

export function isFiveGhzProfileId(value: unknown): value is FiveGhzProfileId {
  return typeof value === 'string' && (FIVEG_PROFILE_IDS as string[]).includes(value);
}

/** Parse an untrusted profile string (API/localStorage). Returns null when invalid. */
export function parseFiveGhzProfile(value: unknown): FiveGhzProfileId | null {
  if (typeof value !== 'string') return null;
  const normalized = value.trim().toUpperCase();
  return isFiveGhzProfileId(normalized) ? normalized : null;
}

/** Runtime override wins over the build-time env default; invalid values fall back. */
export function resolveFiveGhzProfile(
  value: unknown,
  fallback: FiveGhzProfileId = DEFAULT_FIVEG_PROFILE,
): FiveGhzProfileId {
  return parseFiveGhzProfile(value) ?? fallback;
}

function readProfileEnv(): FiveGhzProfileId {
  if (typeof process === 'undefined') return 'ID_CONSUMER_58';
  return parseFiveGhzProfile(process.env.NEXT_PUBLIC_FIVEG_PROFILE) ?? 'ID_CONSUMER_58';
}

/** Build-time default. Override with NEXT_PUBLIC_FIVEG_PROFILE=ID_CONSUMER_58|ID_58_STRICT|ID_INDOOR|GLOBAL. */
export const DEFAULT_FIVEG_PROFILE: FiveGhzProfileId = readProfileEnv();

export function getFiveGhzProfile(profile: FiveGhzProfileId = DEFAULT_FIVEG_PROFILE): FiveGhzProfile {
  return FIVEG_PROFILES[profile] ?? FIVEG_PROFILES.ID_CONSUMER_58;
}

export function allowedFiveGhzChannels(profile: FiveGhzProfileId = DEFAULT_FIVEG_PROFILE): number[] {
  const regulatory = getFiveGhzProfile(profile);
  return [...new Set([...regulatory.blocks20, ...regulatory.blocks40, ...regulatory.blocks80])].sort((a, b) => a - b);
}

export function isAllowedFiveGhzChannel(channel: number, profile: FiveGhzProfileId = DEFAULT_FIVEG_PROFILE): boolean {
  return allowedFiveGhzChannels(profile).includes(channel);
}

/** Strictly validate that a channel is legal AND that the requested width fits its block. */
export function isFiveGhzWidthAllowed(
  channel: number,
  widthMhz: number,
  profile: FiveGhzProfileId = DEFAULT_FIVEG_PROFILE,
): boolean {
  if (widthMhz !== 20 && widthMhz !== 40 && widthMhz !== 80) return false;
  if (!isAllowedFiveGhzChannel(channel, profile)) return false;
  const regulatory = getFiveGhzProfile(profile);
  if (widthMhz === 80) return regulatory.blocks80.includes(channel);
  if (widthMhz === 40) return regulatory.blocks40.includes(channel);
  return true;
}

/** Pick the widest legal width for a channel, starting from the requested width. */
export function coerceFiveGhzWidth(
  channel: number,
  desiredWidth: number,
  profile: FiveGhzProfileId = DEFAULT_FIVEG_PROFILE,
): 20 | 40 | 80 {
  const start: 20 | 40 | 80 = desiredWidth === 20 ? 20 : desiredWidth === 40 ? 40 : 80;
  const order: Array<20 | 40 | 80> = start === 80 ? [80, 40, 20] : start === 40 ? [40, 80, 20] : [20, 40, 80];
  for (const width of order) {
    if (isFiveGhzWidthAllowed(channel, width, profile)) return width;
  }
  return 20;
}

export function firstAllowedFiveGhz80(profile: FiveGhzProfileId = DEFAULT_FIVEG_PROFILE): number {
  return getFiveGhzProfile(profile).blocks80[0] ?? 149;
}

function isDfsChannelNumber(channel: number): boolean {
  return channel >= 52 && channel <= 144;
}

/**
 * Explain what the active profile allows for a 5 GHz channel. Consumer/strict
 * profiles block DFS outright; ID_INDOOR allows CH 52–64 with a CAC warning;
 * GLOBAL allows the full DFS band with a CAC warning.
 */
export function classifyFiveGhzChannel(
  channel: number,
  profile: FiveGhzProfileId = DEFAULT_FIVEG_PROFILE,
): FiveGhzChannelGuardrail {
  const regulatory = getFiveGhzProfile(profile);
  const allowed = isAllowedFiveGhzChannel(channel, profile);
  if (!isDfsChannelNumber(channel)) {
    return {
      isDfs: false,
      allowed,
      requiresCac: false,
      reason: allowed ? null : `CH ${channel} is not allowed under the ${regulatory.shortLabel} profile.`,
    };
  }
  if (!allowed) {
    return {
      isDfs: true,
      allowed: false,
      requiresCac: false,
      reason: `CH ${channel} is inside 5470–5725 MHz (DFS 52–144), which is not permitted under the ${regulatory.shortLabel} profile. Choose a non-DFS channel.`,
    };
  }
  return {
    isDfs: true,
    allowed: true,
    requiresCac: true,
    reason: `CH ${channel} is a DFS channel. The ONT may hide the 5 GHz SSID for 1–5 minutes while radar CAC completes.`,
  };
}

/**
 * One-click fallbacks for a DFS/non-permitted selection. Consumer profiles only
 * ever offer CH 149 (80 MHz) or CH 157 (40 MHz); CH 36 is never suggested.
 */
export function dfsFallbackChannels(profile: FiveGhzProfileId = DEFAULT_FIVEG_PROFILE): FiveGhzFallback[] {
  if (profile === 'ID_CONSUMER_58' || profile === 'ID_58_STRICT') {
    return [
      { channel: 149, widthMhz: 80, label: 'CH 149 · 80 MHz' },
      { channel: 157, widthMhz: 40, label: 'CH 157 · 40 MHz' },
    ];
  }
  return [
    { channel: 36, widthMhz: 80, label: 'CH 36 · 80 MHz' },
    { channel: 149, widthMhz: 80, label: 'CH 149 · 80 MHz' },
  ];
}
