'use client';

import type { ReactElement } from 'react';
import type { DiagnosticsResponse } from '@/lib/client-api';
import type { LanScanResult, OptimizationReport } from '@/lib/types';
import { Icon } from './icons';
import { Badge, Card, Skeleton } from './ui';
import { airtimeFromScore, formatMbps, formatMs, formatPct, uniiLabel } from '@/lib/ui-utils';

export function KpiCards({
  report,
  diagnostics,
  lan,
  loading,
  wifiAvailable = true,
}: {
  report: OptimizationReport | null;
  diagnostics: DiagnosticsResponse | null;
  lan: LanScanResult | null;
  loading: boolean;
  wifiAvailable?: boolean;
}): ReactElement {
  const gatewayMs = diagnostics?.diagnostics.gateway?.avgMs ?? null;
  const internetMs = diagnostics?.diagnostics.internet?.avgMs ?? null;
  const loss = diagnostics?.diagnostics.internet?.lossPct ?? null;
  const wired = lan?.devices.filter((device) => device.connectionHint === 'wired').length ?? 0;
  const wireless = lan?.devices.filter((device) => device.connectionHint === 'wireless').length ?? 0;
  const newDevices = lan?.unknownDevices.length ?? 0;
  const airtime = report ? airtimeFromScore(report.best24.score) : null;

  return (
    <section aria-label="Key Network Metrics" className="grid grid-cols-1 items-stretch gap-gutter-md sm:grid-cols-2 lg:grid-cols-4">
      <Card as="article" className="flex h-full flex-col justify-between gap-gutter-sm p-gutter-lg">
        <header className="flex items-center justify-between gap-gutter-sm">
          <h2 className="font-label text-label-sm uppercase text-dark-on-surface-variant">Best 2.4 GHz Channel</h2>
          <span className="rounded-full bg-dark-primary-container px-2 py-0.5 font-mono text-mono-sm text-dark-on-primary-container">
            {wifiAvailable ? '20 MHz' : 'N/A'}
          </span>
        </header>
        {loading || (wifiAvailable && !report) ? (
          <Skeleton className="h-10 w-32" />
        ) : (
          <div className="flex items-baseline justify-between gap-gutter-sm">
            <p className="font-mono text-mono-xl tabular-nums text-dark-on-surface">
              {wifiAvailable && report ? `CH ${report.best24.channel}` : '—'}
            </p>
            <span className="font-mono text-mono-sm tabular-nums text-dark-primary">
              {wifiAvailable && report ? `${report.best24.frequencyMhz} MHz` : 'Wi-Fi scan only'}
            </span>
          </div>
        )}
        <div className="flex items-center justify-between border-t border-dark-outline-variant pt-gutter-xs">
          <span className="font-body text-body-sm text-dark-on-surface-variant">
            {wifiAvailable ? 'Airtime Util' : 'Requires Wi-Fi adapter'}
          </span>
          <span
            className={`font-mono text-mono-sm tabular-nums ${
              !wifiAvailable
                ? 'text-dark-on-surface-variant'
                : !airtime
                  ? 'text-dark-on-surface-variant'
                  : airtime.percent < 35
                    ? 'text-dark-primary'
                    : airtime.percent < 65
                      ? 'text-warning'
                      : 'text-dark-error'
            }`}
          >
            {wifiAvailable && airtime ? `${airtime.percent}% · ${airtime.label}` : '—'}
          </span>
        </div>
      </Card>

      <Card as="article" className="flex h-full flex-col justify-between gap-gutter-sm p-gutter-lg">
        <header className="flex items-center justify-between gap-gutter-sm">
          <h2 className="font-label text-label-sm uppercase text-dark-on-surface-variant">Best 5 GHz Channel</h2>
          <span className="rounded-full bg-dark-secondary-container px-2 py-0.5 font-mono text-mono-sm text-dark-on-secondary-container">
            {wifiAvailable && report ? `${report.best5.widthMhz} MHz` : wifiAvailable ? '80 MHz' : 'N/A'}
          </span>
        </header>
        {loading || (wifiAvailable && !report) ? (
          <Skeleton className="h-10 w-32" />
        ) : (
          <div className="flex items-baseline justify-between gap-gutter-sm">
            <p className="font-mono text-mono-xl tabular-nums text-dark-secondary">
              {wifiAvailable && report ? `CH ${report.best5.channel}` : '—'}
            </p>
            <span className="font-mono text-mono-sm tabular-nums text-dark-secondary">
              {wifiAvailable && report ? `${report.best5.frequencyMhz} MHz` : 'Wi-Fi scan only'}
            </span>
          </div>
        )}
        <div className="flex items-center justify-between border-t border-dark-outline-variant pt-gutter-xs">
          <span className="font-body text-body-sm text-dark-on-surface-variant">
            {wifiAvailable && report ? uniiLabel(report.best5.channel) : wifiAvailable ? 'UNII' : 'Requires Wi-Fi adapter'}
          </span>
          <span className={`font-mono text-mono-sm tabular-nums ${wifiAvailable && report?.best5.dfs ? 'text-warning' : 'text-dark-primary'}`}>
            {wifiAvailable && report ? (report.best5.dfs ? 'DFS flagged' : 'No DFS') : '—'}
          </span>
        </div>
      </Card>

      <Card as="article" className="flex h-full flex-col justify-between gap-gutter-sm p-gutter-lg">
        <header className="flex items-center justify-between gap-gutter-sm">
          <h2 className="font-label text-label-sm uppercase text-dark-on-surface-variant">Gateway vs Internet Ping</h2>
          <Icon name="speed" size={18} className="text-dark-primary" />
        </header>
        <div className="flex items-baseline gap-gutter-sm">
          <p
            className={`font-mono text-mono-xl tabular-nums ${
              gatewayMs !== null && gatewayMs <= 10
                ? 'text-dark-primary'
                : gatewayMs !== null
                  ? 'text-warning'
                  : 'text-dark-on-surface-variant'
            }`}
          >
            {formatMs(gatewayMs)}
          </p>
          <span className="font-mono text-mono-md text-dark-on-surface-variant">/</span>
          <p className="font-mono text-mono-lg tabular-nums text-dark-on-surface">{formatMs(internetMs)}</p>
        </div>
        <div className="flex items-center justify-between border-t border-dark-outline-variant pt-gutter-xs">
          <span className="truncate font-mono text-mono-sm tabular-nums text-dark-on-surface-variant">
            {diagnostics?.gateway.ip ?? 'gateway'} → 1.1.1.1
          </span>
          <span className={`font-mono text-mono-sm tabular-nums ${loss !== null && loss > 2 ? 'text-dark-error' : 'text-dark-primary'}`}>
            {formatPct(loss)} loss
          </span>
        </div>
      </Card>

      <Card as="article" className="flex h-full flex-col justify-between gap-gutter-sm p-gutter-lg">
        <header className="flex items-center justify-between gap-gutter-sm">
          <h2 className="font-label text-label-sm uppercase text-dark-on-surface-variant">Connected LAN Devices</h2>
          <Icon name="lan" size={18} className="text-dark-secondary" />
        </header>
        <div className="flex items-baseline justify-between gap-gutter-sm">
          <p className="font-mono text-mono-xl tabular-nums text-dark-on-surface">{lan ? lan.devices.length : '—'}</p>
          <span className="font-mono text-mono-sm tabular-nums text-dark-primary">
            {formatMbps(diagnostics?.diagnostics.bufferbloat.downloadMbps ?? null)}
          </span>
        </div>
        <div className="flex items-center justify-between border-t border-dark-outline-variant pt-gutter-xs">
          <span className="font-body text-body-sm text-dark-on-surface-variant">
            {lan ? `${wireless} Wireless · ${wired} Wired` : 'Awaiting LAN sweep'}
          </span>
          <span className={`font-mono text-mono-sm tabular-nums ${newDevices > 0 ? 'text-warning' : 'text-dark-on-surface-variant'}`}>
            {lan?.subnet ?? '—'}
          </span>
        </div>
      </Card>

      <div className="flex flex-wrap items-center gap-gutter-sm sm:col-span-2 lg:col-span-4">
        <Badge tone={report?.security.grade === 'A' || report?.security.grade === 'B' ? 'optimal' : 'warning'}>
          <Icon name="shield-check" size={12} /> Security {report?.security.grade ?? '—'}
        </Badge>
        {report ? (
          <Badge tone={report.issues.some((issue) => issue.severity === 'critical') ? 'critical' : 'neutral'}>
            {report.issues.filter((issue) => issue.severity !== 'info').length} actionable issues
          </Badge>
        ) : null}
        {diagnostics?.diagnostics.captivePortal.detected ? <Badge tone="critical">Captive portal detected</Badge> : null}
        {diagnostics ? (
          <Badge tone="neutral">
            MTU {diagnostics.diagnostics.mtu ?? '—'} · Public IP {diagnostics.diagnostics.publicIp ?? '—'}
          </Badge>
        ) : null}
      </div>
    </section>
  );
}

