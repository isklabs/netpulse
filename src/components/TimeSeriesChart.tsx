'use client';

import { useMemo, useState, type ReactElement } from 'react';
import type { TelemetrySample } from '@/lib/types';
import { cn, formatMs, formatPct } from '@/lib/ui-utils';

const W = 800;
const H = 220;
const PAD_L = 44;
const PAD_R = 44;
const PAD_T = 16;
const PAD_B = 28;

function xAt(index: number, count: number): number {
  if (count <= 1) return PAD_L + (W - PAD_L - PAD_R) / 2;
  return PAD_L + (index / (count - 1)) * (W - PAD_L - PAD_R);
}

function rssiY(rssi: number): number {
  const clamped = Math.min(-30, Math.max(-100, rssi));
  return PAD_T + ((-30 - clamped) / 70) * (H - PAD_T - PAD_B);
}

function latencyY(ms: number, maxMs: number): number {
  return H - PAD_B - (Math.min(ms, maxMs) / maxMs) * (H - PAD_T - PAD_B);
}

function timeLabel(ts: number | undefined): string {
  if (!ts) return '—';
  return new Date(ts).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function linePath(points: TelemetrySample[], pick: (sample: TelemetrySample) => number | null, toY: (value: number) => number): string {
  return points
    .map((sample, index) => ({ value: pick(sample), index }))
    .filter((entry): entry is { value: number; index: number } => entry.value !== null)
    .map((entry, position) => `${position === 0 ? 'M' : 'L'} ${xAt(entry.index, points.length).toFixed(1)} ${toY(entry.value).toFixed(1)}`)
    .join(' ');
}

export function TimeSeriesChart({ samples }: { samples: TelemetrySample[] }): ReactElement {
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const points = samples.slice(-120);
  const maxLatency = useMemo(() => {
    const values = points
      .flatMap((sample) => [sample.gatewayMs, sample.internetMs, sample.jitterMs])
      .filter((value): value is number => value !== null);
    return Math.max(20, Math.ceil(Math.max(20, ...values) * 1.15));
  }, [points]);

  const rssiPath = useMemo(() => linePath(points, (sample) => sample.rssi, rssiY), [points]);
  const latencyPath = useMemo(
    () => linePath(points, (sample) => sample.gatewayMs, (value) => latencyY(value, maxLatency)),
    [points, maxLatency],
  );
  const jitterPath = useMemo(
    () => linePath(points, (sample) => sample.jitterMs, (value) => latencyY(value, maxLatency)),
    [points, maxLatency],
  );
  const areaPath = useMemo(() => {
    const valid = points.map((sample, index) => ({ rssi: sample.rssi, index })).filter((entry) => entry.rssi !== null);
    if (valid.length < 2) return '';
    const first = valid[0];
    const last = valid[valid.length - 1];
    if (!first || !last) return '';
    return `${rssiPath} L ${xAt(last.index, points.length)} ${H - PAD_B} L ${xAt(first.index, points.length)} ${H - PAD_B} Z`;
  }, [points, rssiPath]);

  const latest = points[points.length - 1] ?? null;
  const hovered = hoverIndex !== null ? points[hoverIndex] ?? null : null;
  const display = hovered ?? latest;

  if (points.length === 0) {
    return (
      <div className="flex h-[220px] flex-col items-center justify-center gap-gutter-sm rounded border border-dashed border-dark-outline-variant bg-dark-surface-container-low text-center">
        <span className="flex items-center gap-2 font-mono text-mono-sm text-dark-on-surface-variant">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-dark-secondary" /> Waiting for telemetry…
        </span>
        <p className="max-w-sm font-body text-body-sm text-dark-on-surface-variant">
          Live RSSI, gateway ping, jitter and loss will appear here while the SSE stream is connected.
        </p>
      </div>
    );
  }

  return (
    <div className="relative">
      <div className="mb-gutter-sm flex flex-wrap items-center justify-between gap-gutter-sm">
        <div className="flex flex-wrap items-center gap-gutter-md font-body text-body-sm text-dark-on-surface-variant">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-0.5 w-4 bg-emerald-400" /> RSSI
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-0.5 w-4 bg-cyan-400" /> Gateway ping
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-0.5 w-4 border-t border-dashed border-amber-400" /> Jitter
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-1 bg-rose-400" /> Loss
          </span>
        </div>
        {display ? (
          <div className="flex flex-wrap items-center gap-gutter-sm font-mono text-mono-sm tabular-nums">
            <span className={cn(display.rssi !== null && display.rssi < -70 ? 'text-dark-error' : 'text-dark-primary')}>
              {display.rssi ?? '—'} dBm
            </span>
            <span className="text-dark-secondary">{formatMs(display.gatewayMs)}</span>
            <span className={cn(display.jitterMs !== null && display.jitterMs > 10 ? 'text-warning' : 'text-dark-on-surface-variant')}>
              jitter {formatMs(display.jitterMs)}
            </span>
            <span className={cn(display.lossPct !== null && display.lossPct > 2 ? 'text-dark-error' : 'text-dark-on-surface-variant')}>
              loss {formatPct(display.lossPct)}
            </span>
            <span className="text-dark-on-surface-variant">{timeLabel(display.ts)}</span>
          </div>
        ) : null}
      </div>

      <div className="w-full overflow-x-auto">

      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="h-[220px] w-full min-w-[520px]"
        role="img"
        aria-label="Live walk-test RSSI and latency time series"
        onMouseMove={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
          setHoverIndex(Math.round(ratio * (points.length - 1)));
        }}
        onMouseLeave={() => setHoverIndex(null)}
      >
        <defs>
          <linearGradient id="walk-rssi-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#10B981" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#10B981" stopOpacity="0.01" />
          </linearGradient>
        </defs>

        {[-30, -50, -70, -90].map((dbm) => {
          const y = rssiY(dbm);
          return (
            <g key={dbm}>
              <line x1={PAD_L} x2={W - PAD_R} y1={y} y2={y} stroke="#1E293B" strokeDasharray="4 4" />
              <text x={PAD_L - 8} y={y + 3} textAnchor="end" fill="#64748B" fontSize="9" fontFamily="JetBrains Mono, monospace">
                {dbm}
              </text>
            </g>
          );
        })}
        {[0, maxLatency / 2, maxLatency].map((ms) => {
          const y = latencyY(ms, maxLatency);
          return (
            <text key={ms} x={W - PAD_R + 8} y={y + 3} fill="#06B6D4" fontSize="9" fontFamily="JetBrains Mono, monospace">
              {Math.round(ms)}
            </text>
          );
        })}

        {points.map((sample, index) => {
          if (sample.lossPct === null || sample.lossPct <= 0) return null;
          const x = xAt(index, points.length);
          const height = Math.min(12, 3 + sample.lossPct * 2);
          return <rect key={sample.ts} x={x - 1.5} y={H - PAD_B - height} width="3" height={height} fill="#F43F5E" opacity="0.7" />;
        })}

        {areaPath ? <path d={areaPath} fill="url(#walk-rssi-fill)" /> : null}
        {jitterPath ? <path d={jitterPath} fill="none" stroke="#F59E0B" strokeWidth="1.2" strokeDasharray="4 4" opacity="0.8" /> : null}
        {latencyPath ? <path d={latencyPath} fill="none" stroke="#06B6D4" strokeWidth="1.6" opacity="0.9" /> : null}
        {rssiPath ? <path d={rssiPath} fill="none" stroke="#10B981" strokeWidth="2" /> : null}

        {latest ? (
          <>
            <circle cx={xAt(points.length - 1, points.length)} cy={rssiY(latest.rssi ?? -90)} r="3" fill="#10B981" />
            <circle cx={xAt(points.length - 1, points.length)} cy={rssiY(latest.rssi ?? -90)} r="6" fill="none" stroke="#10B981" opacity="0.4" />
          </>
        ) : null}

        {hovered ? (
          <>
            <line
              x1={xAt(hoverIndex ?? 0, points.length)}
              x2={xAt(hoverIndex ?? 0, points.length)}
              y1={PAD_T}
              y2={H - PAD_B}
              stroke="#64748B"
              strokeDasharray="3 3"
            />
            {hovered.rssi !== null ? (
              <circle cx={xAt(hoverIndex ?? 0, points.length)} cy={rssiY(hovered.rssi)} r="3" fill="#10B981" />
            ) : null}
          </>
        ) : null}

        <line x1={PAD_L} x2={W - PAD_R} y1={H - PAD_B} y2={H - PAD_B} stroke="#334155" />
        <text x={PAD_L} y={H - 8} fill="#64748B" fontSize="9" fontFamily="JetBrains Mono, monospace">
          {timeLabel(points[0]?.ts)}
        </text>
        <text x={W - PAD_R} y={H - 8} textAnchor="end" fill="#64748B" fontSize="9" fontFamily="JetBrains Mono, monospace">
          {timeLabel(latest?.ts)}
        </text>
      </svg>
      </div>

    </div>
  );
}

