import type { AccessPoint, ChannelCandidate, ChannelRecommendation } from './types';
import { DEFAULT_FIVEG_PROFILE, getFiveGhzProfile, type FiveGhzProfileId } from './regulatory';
import { apCenterFrequency, clamp, isDfsChannel, rssiWeight, round1 } from './wifi-utils';

export interface ScoreOptions {
  band: '2.4' | '5';
  channel: number;
  widthMhz: number;
  /** BSSIDs belonging to the network being optimised (excluded from interference). */
  excludeBssids?: string[];
}

export const NON_OVERLAPPING_24 = [1, 6, 11] as const;

/** Preferred ranges for a regulatory profile. */
export function isPreferred5Channel(channel: number, profile: FiveGhzProfileId = DEFAULT_FIVEG_PROFILE): boolean {
  return getFiveGhzProfile(profile).preferredRanges.some(([start, end]) => channel >= start && channel <= end);
}

export function bandCenterMhz(channel: number, widthMhz: number): number {
  const primary = channel <= 14 ? 2407 + channel * 5 : 5000 + channel * 5;
  return primary + Math.max(0, widthMhz - 20) / 2;
}

/**
 * Count neighbours at or above the strong-signal threshold that overlap a
 * candidate channel/width. Used to decide when 80 MHz should step down.
 */
export function strongNeighborCount(
  accessPoints: AccessPoint[],
  options: ScoreOptions,
  thresholdDbm = -68,
): number {
  const exclude = new Set((options.excludeBssids ?? []).map((bssid) => bssid.toUpperCase()));
  const center = bandCenterMhz(options.channel, options.widthMhz);
  let count = 0;
  for (const ap of accessPoints) {
    if (ap.band !== options.band) continue;
    if (exclude.has(ap.bssid.toUpperCase())) continue;
    if (ap.rssi < thresholdDbm) continue;
    const separation = (ap.widthMhz + options.widthMhz) / 2;
    const delta = Math.abs(apCenterFrequency(ap) - center);
    if (clamp(1 - delta / Math.max(separation, 1), 0, 1) > 0.05) count += 1;
  }
  return count;
}

/**
 * Score a candidate channel by estimating spectral overlap with every nearby
 * AP. Overlap linearly rolls off based on the combined occupied bandwidth,
 * weighted by the neighbour's relative signal power and BSS airtime load.
 *
 * Returns 0-100 where 100 is a perfectly clean channel.
 */
export function scoreChannel(accessPoints: AccessPoint[], options: ScoreOptions): ChannelCandidate {
  const exclude = new Set((options.excludeBssids ?? []).map((bssid) => bssid.toUpperCase()));
  const center = bandCenterMhz(options.channel, options.widthMhz);
  const primary = options.channel <= 14 ? 2407 + options.channel * 5 : 5000 + options.channel * 5;
  let interference = 0;
  let neighborCount = 0;
  let coChannelCount = 0;

  for (const ap of accessPoints) {
    if (ap.band !== options.band) continue;
    if (exclude.has(ap.bssid.toUpperCase())) continue;
    const apCenter = apCenterFrequency(ap);
    const separation = (ap.widthMhz + options.widthMhz) / 2;
    const delta = Math.abs(apCenter - center);
    const overlap = clamp(1 - delta / Math.max(separation, 1), 0, 1);
    if (overlap <= 0.01) continue;
    const utilizationFactor = ap.channelUtilization === null ? 1 : 0.55 + (ap.channelUtilization / 100) * 0.9;
    const confidence = ap.widthInferred ? 0.8 : 1;
    interference += overlap * rssiWeight(ap.rssi) * utilizationFactor * confidence;
    neighborCount += 1;
    if (Math.abs(ap.frequencyMhz - primary) < 5) coChannelCount += 1;
  }

  const dfs = options.band === '5' && isDfsChannel(options.channel);
  const widthPenalty = options.band === '2.4' && options.widthMhz > 20 ? 10 : 0;
  const dfsPenalty = dfs ? 7 : 0;
  const score = Math.round(clamp(100 - interference * 44 - widthPenalty - dfsPenalty, 0, 100));

  return {
    channel: options.channel,
    frequencyMhz: primary,
    widthMhz: options.widthMhz,
    score,
    interference: round1(interference * 100) / 100,
    neighborCount,
    coChannelCount,
    dfs,
  };
}

function buildRecommendation(
  band: '2.4' | '5',
  winner: ChannelCandidate,
  pool: ChannelCandidate[],
  rationale: string,
): ChannelRecommendation {
  const alternatives = pool
    .filter((candidate) => !(candidate.channel === winner.channel && candidate.widthMhz === winner.widthMhz))
    .sort((a, b) => b.score - a.score)
    .slice(0, 4);
  return {
    ...winner,
    band,
    bandLabel: band === '2.4' ? '2.4 GHz' : '5 GHz',
    rationale,
    alternatives,
  };
}

/** Recommend the least congested non-overlapping 2.4 GHz channel (20 MHz). */
export function recommend24(accessPoints: AccessPoint[], excludeBssids: string[] = []): ChannelRecommendation {
  const pool = NON_OVERLAPPING_24.map((channel) =>
    scoreChannel(accessPoints, { band: '2.4', channel, widthMhz: 20, excludeBssids }),
  ).sort((a, b) => b.score - a.score);
  const winner = pool[0] ?? {
    channel: 1,
    frequencyMhz: 2412,
    widthMhz: 20,
    score: 100,
    interference: 0,
    neighborCount: 0,
    coChannelCount: 0,
    dfs: false,
  };
  const rationale =
    winner.score >= 80
      ? `CH ${winner.channel} is clear at 20 MHz — only ${winner.neighborCount} partially overlapping neighbour${winner.neighborCount === 1 ? '' : 's'}.`
      : winner.score >= 55
        ? `CH ${winner.channel} is the best compromise at 20 MHz; ${winner.neighborCount} neighbours contribute light overlap.`
        : `All of 1/6/11 are congested. CH ${winner.channel} is least bad; keep 20 MHz and reduce IoT polling.`;
  return buildRecommendation('2.4', winner, pool, rationale);
}

/**
 * Recommend the cleanest 5 GHz configuration. Scores 80, 40 and 20 MHz
 * candidates. A wide channel is preferred only when it is clean; strong
 * neighbours (≥ -68 dBm) inside the 80 MHz block trigger a step-down to the
 * cleanest 40 MHz pair or a 20 MHz channel. DFS channels are scored with a
 * penalty and explicitly flagged.
 */
export function recommend5(
  accessPoints: AccessPoint[],
  excludeBssids: string[] = [],
  profile: FiveGhzProfileId = DEFAULT_FIVEG_PROFILE,
): ChannelRecommendation {
  const regulatory = getFiveGhzProfile(profile);
  const pool80 = regulatory.blocks80.map((channel) =>
    scoreChannel(accessPoints, { band: '5', channel, widthMhz: 80, excludeBssids }),
  );
  const pool40 = regulatory.blocks40.map((channel) =>
    scoreChannel(accessPoints, { band: '5', channel, widthMhz: 40, excludeBssids }),
  );
  const pool20 = regulatory.blocks20.map((channel) =>
    scoreChannel(accessPoints, { band: '5', channel, widthMhz: 20, excludeBssids }),
  );
  const pool = [...pool80, ...pool40, ...pool20].sort((a, b) => b.score - a.score);
  const best80 = [...pool80].sort((a, b) => b.score - a.score)[0];
  const best40 = [...pool40].sort((a, b) => b.score - a.score)[0];
  const best20 = [...pool20].sort((a, b) => b.score - a.score)[0];

  if (!best80 || !best40 || !best20) {
    const fallback = scoreChannel(accessPoints, {
      band: '5',
      channel: regulatory.blocks80[0] ?? 149,
      widthMhz: 80,
      excludeBssids,
    });
    return buildRecommendation(
      '5',
      fallback,
      [fallback],
      `No 5 GHz neighbours detected — CH ${fallback.channel} at 80 MHz is a safe ${regulatory.shortLabel} default.`,
    );
  }

  // Own/connected BSSIDs are excluded here too, so the user's router never
  // triggers a false 80 → 40/20 MHz downgrade.
  const strong80 = strongNeighborCount(accessPoints, {
    band: '5',
    channel: best80.channel,
    widthMhz: 80,
    excludeBssids,
  });
  const strong40 = strongNeighborCount(accessPoints, {
    band: '5',
    channel: best40.channel,
    widthMhz: 40,
    excludeBssids,
  });
  const strong20 = strongNeighborCount(accessPoints, {
    band: '5',
    channel: best20.channel,
    widthMhz: 20,
    excludeBssids,
  });

  let winner = best80;
  const clean80 = best80.score >= 75 && strong80 === 0 && best40.score <= best80.score + 3;
  const clean20 = best20.score >= 75 && strong20 === 0;
  if (clean80) {
    winner = best80;
  } else if (clean20 && (best40.score < 70 || strong40 > 0)) {
    winner = best20;
  } else if (strong80 > 0 && strong40 < strong80 && best40.score >= 55) {
    winner = best40;
  } else if (best40.score < 55 && best20.score >= best40.score + 4) {
    winner = best20;
  } else if (best40.score >= best80.score + 4) {
    winner = best40;
  } else if (strong40 > 0 && strong20 < strong40 && best20.score >= 55) {
    winner = best20;
  } else if (best40.score < 50) {
    winner = best20;
  } else {
    winner = best40.score >= best80.score ? best40 : best80;
  }

  const dfsNote = winner.dfs
    ? ' This is a DFS channel — expect radar-triggered channel moves; it is clean today but less predictable.'
    : ' Non-DFS, so no weather-radar vacating events.';
  const widthNote =
    winner.widthMhz === 80
      ? ' 80 MHz maximises PHY rate with no strong neighbour inside the block.'
      : winner.widthMhz === 40
        ? strong80 > 0
          ? ` 80 MHz at CH ${best80.channel} overlaps ${strong80} strong neighbour${strong80 === 1 ? '' : 's'} at ≥ -68 dBm; CH ${winner.channel} at 40 MHz keeps a clean 2×20 MHz pair (149–153 / 157–161).`
          : ` 40 MHz scores higher than 80 MHz here because the wider block absorbs more co/adjacent-channel energy.`
        : strong40 > 0 || strong80 > 0
          ? ` 80 MHz (${strong80} strong neighbour${strong80 === 1 ? '' : 's'}) and 40 MHz (${strong40}) are congested; CH ${winner.channel} at 20 MHz is the cleanest narrow channel.`
          : ` 20 MHz is the only legal width for CH ${winner.channel} under this profile.`;
  const extensionNote =
    winner.widthMhz === 20 && winner.channel === 165 && profile === 'ID_CONSUMER_58'
      ? ' CH 165 is the 20 MHz-only extension at the top of the Indonesian 5.8 GHz band.'
      : '';
  const preferred = isPreferred5Channel(winner.channel, profile)
    ? ` Falls inside the preferred ${regulatory.shortLabel} ranges.`
    : '';
  const profileNote =
    profile === 'ID_CONSUMER_58'
      ? ' Indonesian consumer profile: 5.8 GHz CH 149–165 only; CH 100–144 excluded.'
      : profile === 'ID_58_STRICT'
        ? ' Strict Indonesian profile: CH 149–161 only; CH 165 and CH 100–144 excluded.'
        : profile === 'ID_INDOOR'
          ? ' Indonesian legal-indoor profile: CH 36–64 allowed at ≤200 mW; CH 100–144 excluded.'
          : '';
  const loadNote =
    winner.neighborCount === 0
      ? ' Zero overlapping neighbours detected.'
      : ` ${winner.neighborCount} overlapping neighbour${winner.neighborCount === 1 ? '' : 's'} at ${winner.interference * 100 > 80 ? 'high' : 'moderate'} aggregate weight.`;
  return buildRecommendation(
    '5',
    winner,
    pool,
    `CH ${winner.channel} at ${winner.widthMhz} MHz scores ${winner.score}/100.${widthNote}${extensionNote}${loadNote}${preferred}${dfsNote}${profileNote}`,
  );
}

