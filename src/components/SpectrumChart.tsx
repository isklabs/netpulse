'use client';

import { useMemo, useRef, useState, type ReactElement } from 'react';
import type { AccessPoint, ChannelRecommendation } from '@/lib/types';
import { apCenterFrequency, classifyAp } from '@/lib/wifi-utils';
import { bandCenterMhz } from '@/lib/channel-scoring';
import { getFiveGhzProfile, type FiveGhzProfileId } from '@/lib/regulatory';
import { Badge, Button } from './ui';
import { cn, formatDbm, rssiTone, TONE_TEXT } from '@/lib/ui-utils';

type ChartBand = '5' | '2.4';

const VIEW_W = 1120;
const VIEW_H = 280;
const PAD_LEFT = 56;
const PAD_RIGHT = 24;
const BASE_Y = 235;
const TOP_Y = 24;

const CH_5 = [36, 40, 44, 48, 52, 56, 60, 64, 100, 120, 144, 149, 153, 157, 161, 165];
const CH_24 = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13];

function freqFor(channel: number, band: ChartBand): number {
  return band === '2.4' ? 2407 + channel * 5 : 5000 + channel * 5;
}

function rssiToY(rssi: number): number {
  const clamped = Math.min(-30, Math.max(-100, rssi));
  return TOP_Y + ((-30 - clamped) / 70) * (BASE_Y - TOP_Y);
}

function xFor(freq: number, band: ChartBand): number {
  const start = band === '2.4' ? 2402 : 5150;
  const end = band === '2.4' ? 2484 : 5850;
  return PAD_LEFT + ((freq - start) / (end - start)) * (VIEW_W - PAD_LEFT - PAD_RIGHT);
}

type ApStatus = 'optimal' | 'overlap' | 'congested';

interface HoverState {
  ap: AccessPoint;
  status: ApStatus;
  x: number;
  y: number;
}

function statusTone(status: ApStatus): 'optimal' | 'warning' | 'critical' {
  if (status === 'optimal') return 'optimal';
  if (status === 'overlap') return 'warning';
  return 'critical';
}

export function SpectrumChart({
  accessPoints,
  connectedBssid,
  recommended5,
  profile,
}: {
  accessPoints: AccessPoint[];
  connectedBssid: string | null;
  recommended5: ChannelRecommendation | null;
  profile: FiveGhzProfileId;
}): ReactElement {
  const [band, setBand] = useState<ChartBand>('5');
  const [hover, setHover] = useState<HoverState | null>(null);
  const wrapperRef = useRef<HTMLDivElement | null>(null);

  const visible = useMemo(() => {
    const filtered = accessPoints.filter((ap) => ap.band === band);
    return filtered
      .map((ap) => {
        const center = apCenterFrequency(ap);
        const neighbors = filtered.filter((other) => {
          if (other.bssid === ap.bssid) return false;
          const separation = (other.widthMhz + ap.widthMhz) / 2;
          return Math.abs(apCenterFrequency(other) - center) < separation;
        }).length;
        return { ap, center, status: classifyAp(ap, neighbors) };
      })
      .sort((a, b) => a.ap.rssi - b.ap.rssi);
  }, [accessPoints, band]);

  const channelTicks = band === '5' ? CH_5 : CH_24;
  const fiveGProfile = getFiveGhzProfile(profile);
  const bandBadge = band === '5' ? '5 GHz · measured BSSIDs' : '2.4 GHz · 2412–2472 MHz';
  const recommended = band === '5' ? recommended5 : null;
  const recommendedCenter = recommended ? bandCenterMhz(recommended.channel, recommended.widthMhz) : null;
  const recommendedX1 =
    recommended && recommendedCenter
      ? Math.max(PAD_LEFT, xFor(recommendedCenter - recommended.widthMhz / 2, band))
      : null;
  const recommendedX2 =
    recommended && recommendedCenter
      ? Math.min(VIEW_W - PAD_RIGHT, xFor(recommendedCenter + recommended.widthMhz / 2, band))
      : null;

  const showTooltip = (ap: AccessPoint, status: ApStatus, clientX: number, clientY: number): void => {
    const rect = wrapperRef.current?.getBoundingClientRect();
    if (!rect) return;
    const width = 250;
    const x = Math.min(rect.width - width - 8, Math.max(8, clientX - rect.left + 14));
    const y = Math.max(8, Math.min(400, clientY - rect.top - 80));
    setHover({ ap, status, x, y });
  };

  return (
    <section className="relative flex flex-col gap-gutter-md rounded-md border border-dark-outline-variant bg-dark-surface-container p-gutter-lg">
      <div className="flex flex-col gap-gutter-sm sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-gutter-xs">
          <div className="flex flex-wrap items-center gap-gutter-sm">
            <h2 className="font-headline text-headline-md text-dark-on-surface">RF Channel Spectrum Analyzer</h2>
            <span className="rounded-full bg-dark-secondary-container px-2 py-0.5 font-mono text-mono-sm text-dark-on-secondary-container">
              {bandBadge}
            </span>
          </div>
          <p className="font-body text-body-sm text-dark-on-surface-variant">
            Hover any signal lobe to inspect SSID, BSSID, RSSI (dBm), and channel width (MHz).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-gutter-sm">
          <div className="inline-flex items-center rounded border border-dark-outline-variant bg-dark-surface-container-low p-gutter-xs">
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setBand('5');
                setHover(null);
              }}
              className={cn(
                'rounded-sm font-mono text-mono-sm',
                band === '5' ? 'bg-dark-surface-container-high text-dark-secondary' : 'text-dark-on-surface-variant hover:text-dark-on-surface',
              )}
            >
              5 GHz
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setBand('2.4');
                setHover(null);
              }}
              className={cn(
                'rounded-sm font-mono text-mono-sm',
                band === '2.4' ? 'bg-dark-surface-container-high text-dark-primary' : 'text-dark-on-surface-variant hover:text-dark-on-surface',
              )}
            >
              2.4 GHz
            </Button>
          </div>
          <div className="hidden items-center gap-gutter-md border-l border-dark-outline-variant pl-gutter-sm md:flex">
            <span className="inline-flex items-center gap-1.5 font-body text-body-sm text-dark-on-surface-variant">
              <span className="h-2 w-2 rounded-full bg-dark-primary" /> Optimal
            </span>
            <span className="inline-flex items-center gap-1.5 font-body text-body-sm text-dark-on-surface-variant">
              <span className="h-2 w-2 rounded-full bg-warning" /> Overlap
            </span>
            <span className="inline-flex items-center gap-1.5 font-body text-body-sm text-dark-on-surface-variant">
              <span className="h-2 w-2 rounded-full bg-dark-error" /> Congested
            </span>
          </div>
        </div>
      </div>

      <div ref={wrapperRef} className="relative w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
          className="h-[280px] w-full min-w-[720px] select-none"
          role="img"
          aria-label={`Interactive ${bandBadge} WiFi channel spectrum chart with ${visible.length} access points`}
        >
          <g>
            {[-30, -50, -70, -90].map((dbm) => {
              const y = rssiToY(dbm);
              return (
                <g key={dbm}>
                  <line x1={PAD_LEFT} x2={VIEW_W - PAD_RIGHT} y1={y} y2={y} stroke="#1E293B" strokeDasharray="4 4" />
                  <text
                    x={PAD_LEFT - 10}
                    y={y + 4}
                    textAnchor="end"
                    fill="#94A3B8"
                    fontSize="11"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {dbm} dBm
                  </text>
                </g>
              );
            })}
            <line x1={PAD_LEFT} x2={VIEW_W - PAD_RIGHT} y1={BASE_Y} y2={BASE_Y} stroke="#334155" />
          </g>

          <g>
            {channelTicks.map((channel) => {
              const x = xFor(freqFor(channel, band), band);
              if (x < PAD_LEFT || x > VIEW_W - PAD_RIGHT) return null;
              const label = band === '2.4' && channel % 2 === 0 ? '' : `CH ${channel}`;
              return (
                <g key={channel}>
                  <line x1={x} x2={x} y1={BASE_Y} y2={BASE_Y + 4} stroke="#334155" />
                  <text
                    x={x}
                    y={260}
                    textAnchor="middle"
                    fill="#94A3B8"
                    fontSize="11"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {label}
                  </text>
                </g>
              );
            })}
          </g>

          {recommended && recommendedX1 !== null && recommendedX2 !== null && recommendedX2 > recommendedX1 ? (
            <g pointerEvents="none">
              <rect
                x={recommendedX1}
                y={TOP_Y}
                width={recommendedX2 - recommendedX1}
                height={BASE_Y - TOP_Y}
                fill="#06B6D4"
                fillOpacity="0.07"
                stroke="#06B6D4"
                strokeOpacity="0.55"
                strokeDasharray="5 4"
                strokeWidth="1.2"
              />
              <text
                x={(recommendedX1 + recommendedX2) / 2}
                y={TOP_Y + 14}
                textAnchor="middle"
                fill="#22D3EE"
                fontSize="10"
                fontFamily="JetBrains Mono, monospace"
              >
                {`REC CH ${recommended.channel} · ${recommended.widthMhz} MHz`}
              </text>
            </g>
          ) : null}

          <g>
            {visible.length === 0 ? (
              <text x={VIEW_W / 2} y={VIEW_H / 2} textAnchor="middle" fill="#94A3B8" fontSize="13" fontFamily="Inter, sans-serif">
                No {bandBadge} access points detected.
              </text>
            ) : null}
            {visible.map(({ ap, center, status }) => {
              const cx = xFor(center, band);
              const halfW = Math.max(
                12,
                (ap.widthMhz * 0.9 * (VIEW_W - PAD_LEFT - PAD_RIGHT)) / (band === '2.4' ? 82 : 700) / 2,
              );
              const topY = rssiToY(ap.rssi);
              const x1 = Math.max(PAD_LEFT, cx - halfW);
              const x2 = Math.min(VIEW_W - PAD_RIGHT, cx + halfW);
              const color = status === 'optimal' ? '#10B981' : status === 'overlap' ? '#F59E0B' : '#F43F5E';
              const isConnected = ap.connected || (connectedBssid !== null && ap.bssid === connectedBssid);
              const d = `M ${x1} ${BASE_Y} C ${x1 + halfW * 0.35} ${BASE_Y}, ${cx - halfW * 0.45} ${topY}, ${cx} ${topY} C ${cx + halfW * 0.45} ${topY}, ${x2 - halfW * 0.35} ${BASE_Y}, ${x2} ${BASE_Y} Z`;
              return (
                <g key={`${ap.bssid}-${ap.channel}`}>
                  {isConnected ? (
                    <line
                      x1={cx}
                      x2={cx}
                      y1={TOP_Y - 4}
                      y2={BASE_Y}
                      stroke="#06B6D4"
                      strokeWidth="1"
                      strokeDasharray="3 4"
                      opacity="0.55"
                    />
                  ) : null}
                  <path
                    d={d}
                    fill={color}
                    fillOpacity="0.16"
                    stroke={color}
                    strokeWidth={isConnected ? 2.4 : 2}
                    className="spectrum-lobe cursor-pointer"
                    onMouseEnter={(event) => showTooltip(ap, status, event.clientX, event.clientY)}
                    onMouseMove={(event) => showTooltip(ap, status, event.clientX, event.clientY)}
                    onMouseLeave={() => setHover(null)}
                  >
                    <title>{`${ap.ssid || '(hidden)'} · ${ap.bssid} · ${ap.rssi} dBm · CH ${ap.channel} (${ap.widthMhz} MHz)`}</title>
                  </path>
                  <circle
                    cx={cx}
                    cy={topY}
                    r={isConnected ? 4.5 : 3.5}
                    fill={color}
                    stroke={isConnected ? '#06B6D4' : 'none'}
                    strokeWidth="1.5"
                    pointerEvents="none"
                  />
                  {isConnected ? (
                    <text
                      x={cx}
                      y={Math.max(14, topY - 9)}
                      textAnchor="middle"
                      fill="#06B6D4"
                      fontSize="9"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      YOU
                    </text>
                  ) : null}
                </g>
              );
            })}
          </g>
        </svg>


        {hover ? (
          <div
            className="pointer-events-none absolute z-30 min-w-[230px] rounded border border-dark-outline bg-dark-surface-container-high px-gutter-md py-gutter-sm shadow-lg"
            style={{ left: hover.x, top: hover.y }}
          >
            <div className="mb-gutter-xs flex items-center justify-between gap-gutter-md border-b border-dark-outline-variant pb-gutter-xs">
              <span className="max-w-[150px] truncate font-title text-title-md font-semibold text-dark-on-surface">
                {hover.ap.ssid || '(hidden SSID)'}
              </span>
              <Badge tone={statusTone(hover.status)}>
                {hover.status === 'optimal' ? 'Optimal' : hover.status === 'overlap' ? 'Overlap' : 'Congested'}
              </Badge>
            </div>
            <div className="grid grid-cols-2 gap-x-gutter-md gap-y-1 font-mono text-mono-sm tabular-nums">
              <span className="text-dark-on-surface-variant">BSSID</span>
              <span className="text-right text-dark-on-surface">{hover.ap.bssid}</span>
              <span className="text-dark-on-surface-variant">RSSI</span>
              <span className={cn('text-right', TONE_TEXT[rssiTone(hover.ap.rssi)])}>{formatDbm(hover.ap.rssi)}</span>
              <span className="text-dark-on-surface-variant">Channel</span>
              <span className="text-right text-dark-secondary">
                CH {hover.ap.channel} ({hover.ap.widthMhz} MHz{hover.ap.widthInferred ? '*' : ''})
              </span>
              <span className="text-dark-on-surface-variant">Standard</span>
              <span className="text-right text-dark-on-surface">{hover.ap.standard}</span>
              <span className="text-dark-on-surface-variant">Security</span>
              <span className="text-right text-dark-on-surface">{hover.ap.security}</span>
            </div>
          </div>
        ) : null}
      </div>
      <p className="font-body text-body-sm text-dark-on-surface-variant">
        {visible.length} BSSIDs on {bandBadge}. `*` marks channel widths inferred by the OS parser.
        Recommendation engine profile: <span className="font-mono text-mono-sm text-dark-on-surface">{fiveGProfile.shortLabel}</span> — the chart plots all measured neighbours, including SSIDs on channels excluded from recommendations.
        {accessPoints.some((ap) => ap.band === '6')
          ? ' A 6 GHz / Wi-Fi 6E-7 radio was detected and is excluded from this chart.'
          : ''}
      </p>
    </section>
  );
}
