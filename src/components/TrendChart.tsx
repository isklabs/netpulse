'use client';

import type { ReactElement } from 'react';
import type { TrendAnalysis, TrendSample } from '@/lib/types';
import { formatMs } from '@/lib/ui-utils';

const W = 800;
const H = 190;
const PAD_L = 40;
const PAD_R = 12;
const PAD_T = 14;
const PAD_B = 26;

export function TrendChart({ samples, analysis }: { samples: TrendSample[]; analysis: TrendAnalysis }): ReactElement {
  if (samples.length === 0) {
    return (
      <div className="flex h-[190px] items-center justify-center rounded border border-dashed border-dark-outline-variant bg-dark-surface-container-low font-body text-body-sm text-dark-on-surface-variant">
        No trend samples yet — run a check to start the 24-hour baseline.
      </div>
    );
  }

  const withInternet = samples.filter((sample): sample is TrendSample & { internetMs: number } => sample.internetMs !== null);
  const maxInternet = Math.max(20, ...withInternet.map((sample) => sample.internetMs), analysis.peakInternetMs ?? 0);
  const xAt = (index: number): number => PAD_L + (index / Math.max(1, samples.length - 1)) * (W - PAD_L - PAD_R);
  const yAt = (ms: number): number => H - PAD_B - (Math.min(ms, maxInternet) / maxInternet) * (H - PAD_T - PAD_B);
  const path = withInternet
    .map((sample, position) => {
      const index = samples.findIndex((entry) => entry.ts === sample.ts);
      return `${position === 0 ? 'M' : 'L'} ${xAt(index >= 0 ? index : position).toFixed(1)} ${yAt(sample.internetMs).toFixed(1)}`;
    })
    .join(' ');
  const area =
    withInternet.length > 1 ? `${path} L ${xAt(samples.length - 1)} ${H - PAD_B} L ${xAt(0)} ${H - PAD_B} Z` : '';
  const gatewayPath = samples
    .map((sample, index) => ({ value: sample.gatewayMs, index }))
    .filter((entry): entry is { value: number; index: number } => entry.value !== null)
    .map((entry, position) => `${position === 0 ? 'M' : 'L'} ${xAt(entry.index).toFixed(1)} ${yAt(entry.value).toFixed(1)}`)
    .join(' ');
  const peak = withInternet.reduce<TrendSample | null>(
    (best, sample) => (sample.internetMs !== null && (!best || (sample.internetMs ?? 0) > (best.internetMs ?? 0)) ? sample : best),
    null,
  );
  const tickIndexes = [
    ...new Set([0, Math.floor(samples.length * 0.25), Math.floor(samples.length * 0.5), Math.floor(samples.length * 0.75), samples.length - 1]),
  ];

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-[190px] w-full min-w-[520px]" role="img" aria-label="24-hour latency trend">
      <defs>
        <linearGradient id="trend-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#06B6D4" stopOpacity="0.25" />
          <stop offset="100%" stopColor="#06B6D4" stopOpacity="0.01" />
        </linearGradient>
      </defs>
      {[0, maxInternet / 2, maxInternet].map((ms) => {
        const y = yAt(ms);
        return (
          <g key={ms}>
            <line x1={PAD_L} x2={W - PAD_R} y1={y} y2={y} stroke="#1E293B" strokeDasharray="4 4" />
            <text x={PAD_L - 8} y={y + 3} textAnchor="end" fill="#64748B" fontSize="9" fontFamily="JetBrains Mono, monospace">
              {Math.round(ms)}
            </text>
          </g>
        );
      })}
      {analysis.baselineInternetMs !== null ? (
        <line
          x1={PAD_L}
          x2={W - PAD_R}
          y1={yAt(analysis.baselineInternetMs)}
          y2={yAt(analysis.baselineInternetMs)}
          stroke="#94A3B8"
          strokeWidth="1"
          strokeDasharray="6 4"
          opacity="0.5"
        />
      ) : null}
      {samples.map((sample, index) => {
        if (sample.lossPct === null || sample.lossPct <= 0) return null;
        const height = Math.min(14, 3 + sample.lossPct * 3);
        return <rect key={sample.ts} x={xAt(index) - 1.5} y={H - PAD_B - height} width="3" height={height} fill="#F43F5E" opacity="0.7" />;
      })}
      {area ? <path d={area} fill="url(#trend-fill)" /> : null}
      {gatewayPath ? <path d={gatewayPath} fill="none" stroke="#10B981" strokeWidth="1.2" opacity="0.7" /> : null}
      {path ? <path d={path} fill="none" stroke="#06B6D4" strokeWidth="2" /> : null}
      {peak ? (
        <>
          <circle cx={xAt(samples.findIndex((sample) => sample.ts === peak.ts))} cy={yAt(peak.internetMs ?? 0)} r="3" fill="#F59E0B" />
          <text
            x={Math.min(W - PAD_R - 60, xAt(samples.findIndex((sample) => sample.ts === peak.ts)) + 4)}
            y={Math.max(12, yAt(peak.internetMs ?? 0) - 6)}
            fill="#F59E0B"
            fontSize="9"
            fontFamily="JetBrains Mono, monospace"
          >
            {formatMs(peak.internetMs, 0)}
          </text>
        </>
      ) : null}
      <line x1={PAD_L} x2={W - PAD_R} y1={H - PAD_B} y2={H - PAD_B} stroke="#334155" />
      {tickIndexes.map((index) => {
        const sample = samples[index];
        if (!sample) return null;
        return (
          <text key={index} x={xAt(index)} y={H - 8} textAnchor="middle" fill="#64748B" fontSize="9" fontFamily="JetBrains Mono, monospace">
            {new Date(sample.ts).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}
          </text>
        );
      })}
    </svg>
  );
}
