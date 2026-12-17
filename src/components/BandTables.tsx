'use client';

import type { ReactElement } from 'react';
import type { DiagnosticsResponse } from '@/lib/client-api';
import type { AccessPoint, ConnectionContext, OptimizationReport, ScanResult } from '@/lib/types';
import { apCenterFrequency, classifyAp } from '@/lib/wifi-utils';
import { FIVEG_PROFILES, getFiveGhzProfile, type FiveGhzProfileId } from '@/lib/regulatory';
import { Icon } from './icons';
import { Badge, Card, MetricRow } from './ui';
import { airtimeFromScore, cn, formatMs, formatPct, uniiLabel } from '@/lib/ui-utils';

type Band = '5' | '2.4';

function neighborCount(aps: AccessPoint[], ap: AccessPoint): number {
  const center = apCenterFrequency(ap);
  return aps.filter(
    (other) => other.bssid !== ap.bssid && Math.abs(apCenterFrequency(other) - center) < (other.widthMhz + ap.widthMhz) / 2,
  ).length;
}

function ApTable({ aps }: { aps: AccessPoint[] }): ReactElement {
  const sorted = [...aps].sort((a, b) => (a.connected !== b.connected ? (a.connected ? -1 : 1) : b.rssi - a.rssi));
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-left">
        <thead>
          <tr className="border-b border-dark-outline-variant bg-dark-surface-container-low">
            {['SSID', 'BSSID', 'Channel / Width', 'Standard', 'Security', 'RSSI', 'Status'].map((label, index) => (
              <th
                key={label}
                scope="col"
                className={cn('px-gutter-md py-gutter-sm font-label text-label-sm uppercase text-dark-on-surface-variant', index >= 5 && 'text-right')}
              >
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-dark-outline-variant">
          {sorted.length === 0 ? (
            <tr>
              <td colSpan={7} className="px-gutter-md py-gutter-lg text-center font-body text-body-sm text-dark-on-surface-variant">
                No BSSIDs detected on this band. Try another room or enable Demo Mode.
              </td>
            </tr>
          ) : null}
          {sorted.map((ap) => {
            const status = classifyAp(ap, neighborCount(aps, ap));
            const statusTone = status === 'optimal' ? 'optimal' : status === 'overlap' ? 'warning' : 'critical';
            return (
              <tr key={`${ap.bssid}-${ap.channel}`} className="transition-colors duration-state-change hover:bg-dark-surface-container-high">
                <td className="px-gutter-md py-gutter-sm">
                  <div className="flex items-center gap-1.5">
                    {ap.connected ? <span className="h-1.5 w-1.5 rounded-full bg-dark-secondary" aria-label="Connected" /> : null}
                    <span className={cn('font-body text-body-md font-medium text-dark-on-surface', ap.hidden && 'italic text-dark-on-surface-variant')}>
                      {ap.ssid || '(hidden)'}
                    </span>
                  </div>
                  {ap.channelUtilization !== null ? (
                    <span className="font-mono text-mono-sm tabular-nums text-dark-on-surface-variant">BSS load {ap.channelUtilization}%</span>
                  ) : null}
                </td>
                <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm tabular-nums text-dark-on-surface-variant">{ap.bssid}</td>
                <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm tabular-nums text-dark-secondary">
                  CH {ap.channel} · {ap.widthMhz} MHz{ap.widthInferred ? '*' : ''}
                  {ap.isDfs ? <span className="ml-1 text-warning">DFS</span> : null}
                </td>
                <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm text-dark-on-surface-variant">
                  {ap.standard === 'unknown' ? '—' : ap.standard.replace('802.11', '')}
                </td>
                <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm">
                  <span
                    className={cn(
                      ['Open', 'WEP', 'WPA'].includes(ap.security)
                        ? 'text-dark-error'
                        : ap.security.includes('WPA3')
                          ? 'text-dark-primary'
                          : 'text-dark-on-surface-variant',
                    )}
                  >
                    {ap.security}
                  </span>
                  {ap.wps ? <span className="ml-1 text-warning">WPS</span> : null}
                </td>
                <td
                  className={cn(
                    'px-gutter-md py-gutter-sm text-right font-mono text-mono-md tabular-nums',
                    ap.rssi >= -60 ? 'text-dark-primary' : ap.rssi >= -70 ? 'text-warning' : 'text-dark-error',
                  )}
                >
                  {ap.rssi} dBm
                </td>
                <td className="px-gutter-md py-gutter-sm text-right">
                  <Badge tone={statusTone}>{status === 'optimal' ? 'Optimal' : status === 'overlap' ? 'Overlap' : 'Congested'}</Badge>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function BandPanel({
  band,
  scan,
  report,
  diagnostics,
  profile,
  onProfileChange,
  connectionContext,
}: {
  band: Band;
  scan: ScanResult;
  report: OptimizationReport;
  diagnostics: DiagnosticsResponse | null;
  profile: FiveGhzProfileId;
  onProfileChange: (profile: FiveGhzProfileId) => void;
  connectionContext: ConnectionContext | null;
}): ReactElement {
  const aps = scan.accessPoints.filter((ap) => ap.band === band);
  const recommendation = band === '5' ? report.best5 : report.best24;
  const connected = scan.accessPoints.find((ap) => ap.connected) ?? null;
  const own = connected?.band === band ? connected : aps[0] ?? null;
  const airtime = airtimeFromScore(recommendation.score);
  const sixGhz = scan.accessPoints.filter((ap) => ap.band === '6').length;
  const issues = report.issues.slice(0, 3);
  const fiveGProfile = getFiveGhzProfile(profile);

  return (
    <div className="grid grid-cols-1 gap-gutter-md lg:grid-cols-12">
      {connectionContext?.channelRecommendationNotice ? (
        <div className="flex items-start gap-gutter-sm rounded border border-dark-secondary/30 bg-dark-secondary-container/15 p-gutter-sm lg:col-span-12">
          <Icon name="info" size={16} className="mt-0.5 shrink-0 text-dark-secondary" />
          <p className="font-body text-body-sm text-dark-on-surface-variant">{connectionContext.channelRecommendationNotice}</p>
        </div>
      ) : null}
      <Card className="overflow-hidden lg:col-span-8">
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm border-b border-dark-outline-variant px-gutter-lg py-gutter-md">
          <h3 className="font-title text-title-md text-dark-on-surface">
            Detected {band === '5' ? '5 GHz' : '2.4 GHz'} Access Points
          </h3>
          <span className={cn('font-mono text-mono-sm tabular-nums', band === '5' ? 'text-dark-secondary' : 'text-warning')}>
            {aps.length} BSSIDs · {band === '5' ? fiveGProfile.shortLabel : '20 MHz plan'}
          </span>
        </div>
        <ApTable aps={aps} />
      </Card>

      <aside className="flex flex-col gap-gutter-md lg:col-span-4">
        <Card className="flex flex-col gap-gutter-md p-gutter-lg">
          <div className="flex items-center justify-between gap-gutter-sm">
            <h3 className="font-title text-title-md text-dark-on-surface">
              {band === '5' ? '5 GHz Channel Strategy' : '2.4 GHz Interference Notes'}
            </h3>
            <Badge tone={recommendation.score >= 80 ? 'optimal' : recommendation.score >= 55 ? 'warning' : 'critical'}>
              {recommendation.score}/100
            </Badge>
          </div>

          <div
            className={cn(
              'flex flex-col gap-gutter-xs rounded border p-gutter-md',
              band === '5'
                ? 'border-dark-secondary/30 bg-dark-secondary-container/20'
                : 'border-dark-primary/30 bg-dark-primary-container/20',
            )}
          >
            <span className={cn('font-label text-label-sm uppercase', band === '5' ? 'text-dark-secondary' : 'text-dark-primary')}>
              Recommended Primary
            </span>
            <span className="font-mono text-mono-lg tabular-nums text-dark-on-surface">
              CH {recommendation.channel} · {recommendation.widthMhz} MHz
            </span>
            <span className="font-body text-body-sm text-dark-on-surface-variant">{recommendation.rationale}</span>
            {recommendation.dfs ? <Badge tone="warning">DFS — radar may move this channel</Badge> : null}
          </div>

          {band === '5' ? (
            <div className="flex flex-col gap-gutter-sm rounded border border-dark-secondary/20 bg-dark-surface-container-low p-gutter-sm">
              <div className="flex flex-col gap-1">
                <label
                  htmlFor="fiveghz-profile"
                  className="font-label text-label-sm uppercase text-dark-secondary"
                >
                  5 GHz regulatory profile
                </label>
                <select
                  id="fiveghz-profile"
                  value={profile}
                  onChange={(event) => {
                    const next = event.target.value;
                    const match = Object.values(FIVEG_PROFILES).find((entry) => entry.id === next);
                    if (match) onProfileChange(match.id);
                  }}
                  className="w-full rounded-sm border border-dark-outline-variant bg-dark-surface-container px-gutter-sm py-1.5 font-mono text-mono-sm text-dark-on-surface focus:border-dark-secondary focus:outline-none"
                >
                  {Object.values(FIVEG_PROFILES).map((entry) => (
                    <option key={entry.id} value={entry.id}>
                      {entry.shortLabel}
                    </option>
                  ))}
                </select>
              </div>
              <p className="font-body text-body-sm text-dark-on-surface-variant">{fiveGProfile.description}</p>
              <div className="flex flex-wrap gap-1">
                {fiveGProfile.notes.map((note) => (
                  <Badge key={note} tone="neutral" wrap className="max-w-full py-1 leading-snug">
                    {note}
                  </Badge>
                ))}
              </div>
            </div>
          ) : null}

          <div className="flex flex-col font-mono text-mono-sm tabular-nums">
            <MetricRow label="Frequency" value={`${recommendation.frequencyMhz} MHz`} valueClassName="text-dark-secondary" />
            <MetricRow
              label={band === '5' ? 'UNII band' : 'Airtime headroom'}
              value={band === '5' ? uniiLabel(recommendation.channel) : `${100 - airtime.percent}%`}
            />
            <MetricRow
              label="Neighbour overlap"
              value={recommendation.neighborCount === 0 ? 'None' : `${recommendation.neighborCount} BSSID(s)`}
              valueClassName={recommendation.neighborCount > 2 ? 'text-warning' : 'text-dark-primary'}
            />
            <MetricRow
              label="Co-channel"
              value={recommendation.coChannelCount === 0 ? '0 APs' : `${recommendation.coChannelCount} APs`}
              valueClassName={recommendation.coChannelCount > 0 ? 'text-warning' : 'text-dark-primary'}
            />
            <MetricRow label="Noise floor" value={`${report.noiseFloorDbm} dBm`} valueClassName="text-dark-primary" />
            {band === '5' ? (
              <MetricRow
                label="PHY rate (TX)"
                value={report.phyRateMbps !== null ? `${report.phyRateMbps} Mbps` : '—'}
                valueClassName="text-dark-secondary"
              />
            ) : (
              <MetricRow label="Current channel" value={own ? `CH ${own.channel}` : '—'} />
            )}
            <MetricRow
              label="Security grade"
              value={report.security.grade}
              valueClassName={report.security.grade === 'A' || report.security.grade === 'B' ? 'text-dark-primary' : 'text-warning'}
              border={false}
            />
          </div>

          {recommendation.alternatives.length > 0 ? (
            <div className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm uppercase text-dark-on-surface-variant">Runner-ups</span>
              {recommendation.alternatives.slice(0, 3).map((alt) => (
                <div
                  key={`${alt.channel}-${alt.widthMhz}`}
                  className="flex items-center justify-between rounded bg-dark-surface-container-low px-gutter-sm py-1 font-mono text-mono-sm tabular-nums"
                >
                  <span className="text-dark-on-surface">
                    CH {alt.channel} · {alt.widthMhz} MHz
                  </span>
                  <span className="flex items-center gap-gutter-sm">
                    {alt.dfs ? <span className="text-warning">DFS</span> : null}
                    <span className="text-dark-on-surface-variant">{alt.score}</span>
                  </span>
                </div>
              ))}
            </div>
          ) : null}

          {sixGhz > 0 ? (
            <div className="flex items-start gap-gutter-sm rounded border border-dark-secondary/20 bg-dark-surface-container-low p-gutter-sm">
              <Icon name="wifi" size={16} className="mt-0.5 shrink-0 text-dark-secondary" />
              <p className="font-body text-body-sm text-dark-on-surface-variant">
                {sixGhz} Wi-Fi 6E/7 BSSID(s) detected on 6 GHz. Reserve 6 GHz for capable clients with WPA3 and 160 MHz.
              </p>
            </div>
          ) : null}
        </Card>

        <Card className="flex flex-col gap-gutter-sm p-gutter-lg">
          <div className="flex items-center justify-between">
            <h3 className="font-title text-title-md text-dark-on-surface">Interference & issues</h3>
            <span className="font-mono text-mono-sm text-dark-on-surface-variant">
              {diagnostics?.diagnostics.gateway ? `GW ${formatMs(diagnostics.diagnostics.gateway.avgMs)}` : 'scan-only'}
            </span>
          </div>
          {issues.length === 0 ? (
            <p className="font-body text-body-sm text-dark-on-surface-variant">
              No actionable issues detected in this scan. Re-run after changing router settings.
            </p>
          ) : (
            issues.map((issue) => (
              <div key={issue.id} className="flex items-start gap-gutter-sm border-b border-dark-outline-variant pb-gutter-sm last:border-0 last:pb-0">
                <Icon
                  name={issue.severity === 'critical' ? 'alert' : issue.severity === 'warning' ? 'alert-circle' : 'info'}
                  size={16}
                  className={cn(
                    'mt-0.5 shrink-0',
                    issue.severity === 'critical'
                      ? 'text-dark-error'
                      : issue.severity === 'warning'
                        ? 'text-warning'
                        : 'text-dark-secondary',
                  )}
                />
                <div>
                  <p className="font-body text-body-md text-dark-on-surface">{issue.title}</p>
                  <p className="font-body text-body-sm text-dark-on-surface-variant">{issue.recommendation}</p>
                </div>
              </div>
            ))
          )}
          <p className="font-mono text-mono-sm tabular-nums text-dark-on-surface-variant">
            Noise {report.noiseFloorDbm} dBm · Packet loss {formatPct(diagnostics?.diagnostics.internet?.lossPct ?? null)}
          </p>
        </Card>
      </aside>
    </div>
  );
}


