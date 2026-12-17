'use client';

import type { ReactElement } from 'react';
import type { DiagnosticsResponse } from '@/lib/client-api';
import { connectionKindLabel } from '@/lib/connection-context';
import { Icon } from './icons';
import { Badge, Button, Card, EmptyState, MetricRow } from './ui';
import { cn, formatMbps, formatMs, formatPct } from '@/lib/ui-utils';

function gradeTone(grade: string): 'optimal' | 'info' | 'warning' | 'critical' | 'neutral' {
  if (['A+', 'A'].includes(grade)) return 'optimal';
  if (grade === 'B') return 'info';
  if (['C', 'D'].includes(grade)) return 'warning';
  if (grade === 'F') return 'critical';
  return 'neutral';
}

export function PathDiagnosticsCard({
  diagnostics,
  runningQuick,
  runningFull,
  onQuick,
  onFull,
  onCancel,
  offline = false,
  onOpenPortal,
}: {
  diagnostics: DiagnosticsResponse | null;
  runningQuick: boolean;
  runningFull: boolean;
  onQuick: () => void;
  onFull: () => void;
  onCancel: () => void;
  offline?: boolean;
  onOpenPortal: (url: string) => void;
}): ReactElement {
  const data = diagnostics?.diagnostics ?? null;
  const dns = data?.dns ?? [];
  const maxDns = Math.max(1, ...dns.map((entry) => entry.medianMs ?? 0));
  const bestDns = [...dns].filter((entry) => entry.medianMs !== null).sort((a, b) => (a.medianMs ?? 0) - (b.medianMs ?? 0))[0];
  const systemDns = dns.find((entry) => entry.isSystem);

  return (
    <Card className="flex flex-col gap-gutter-md p-gutter-lg">
      <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
        <div>
          <h3 className="flex items-center gap-2 font-title text-title-md text-dark-on-surface">
            <Icon name="activity" size={18} className="text-dark-primary" /> Path & DNS Diagnostics
          </h3>
          <p className="font-body text-body-sm text-dark-on-surface-variant">
            Gateway vs internet latency, jitter, loss, DNS races, bufferbloat and captive-portal state.
          </p>
          {data?.connectionKind ? (
            <p className="mt-1 font-mono text-mono-sm tabular-nums text-dark-on-surface-variant">
              Tagged: {connectionKindLabel(data.connectionKind)} · {data.gatewayIp ?? 'gateway unknown'}
            </p>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-gutter-sm">
          {runningQuick || runningFull ? (
            <Button
              size="sm"
              variant="ghost"
              icon="x"
              onClick={onCancel}
              title="Abort the in-flight speed/latency test and reset the loading state"
            >
              Cancel test
            </Button>
          ) : null}
          <Button
            size="sm"
            variant="secondary"
            icon="refresh"
            onClick={onQuick}
            loading={runningQuick}
            disabled={offline}
            title={offline ? 'Offline — reconnect to run live diagnostics.' : 'Run quick live diagnostics'}
          >
            Quick refresh
          </Button>
          <Button
            size="sm"
            variant="primary"
            icon="zap"
            onClick={onFull}
            loading={runningFull}
            disabled={offline}
            title={offline ? 'Offline — reconnect to run the full load test.' : 'Run full diagnostics with bufferbloat load test'}
          >
            Full load test
          </Button>
        </div>
      </div>

      {offline ? (
        <div
          role="status"
          aria-live="polite"
          className="flex items-start gap-gutter-sm rounded border border-dark-error/40 bg-dark-error-container/20 px-gutter-sm py-1.5"
        >
          <Icon name="alert-circle" size={14} className="mt-0.5 shrink-0 text-dark-error" />
          <p className="font-body text-body-sm text-dark-on-surface">
            Offline — live network probes are disabled until connectivity returns.
          </p>
        </div>
      ) : null}

      {!data ? (
        <EmptyState
          icon="speed"
          title="Diagnostics not run yet"
          detail="Run a quick refresh for pings, DNS and captive-portal detection. Full runs a bandwidth load test for bufferbloat."
          action={
            <Button size="sm" variant="primary" onClick={onQuick} loading={runningQuick} disabled={offline}>
              Run diagnostics
            </Button>
          }
        />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-gutter-sm lg:grid-cols-3">
            {[
              { label: 'Gateway RTT', value: formatMs(data.gateway?.avgMs ?? null) },
              { label: 'Internet RTT', value: formatMs(data.internet?.avgMs ?? null) },
              { label: 'Jitter', value: formatMs(data.internet?.jitterMs ?? null) },
              { label: 'Loss', value: formatPct(data.internet?.lossPct ?? null) },
              { label: 'MTU', value: data.mtu !== null ? `${data.mtu} B` : '—' },
              { label: 'Public IP', value: data.publicIp ?? '—' },
            ].map((item) => (
              <div key={item.label} className="rounded border border-dark-outline-variant bg-dark-surface-container-low px-gutter-sm py-1.5">
                <span className="font-label text-label-sm uppercase text-dark-on-surface-variant">{item.label}</span>
                <p className="font-mono text-mono-md tabular-nums text-dark-on-surface">{item.value}</p>
              </div>
            ))}
          </div>

          <div className="flex flex-col gap-gutter-xs">
            <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
              <span className="font-label text-label-sm uppercase text-dark-on-surface-variant">DNS benchmark</span>
              {bestDns ? (
                <span className="font-mono text-mono-sm text-dark-primary">
                  Fastest: {bestDns.label} · {formatMs(bestDns.medianMs, 0)}
                </span>
              ) : null}
            </div>
            {dns.map((entry) => (
              <div key={entry.id} className="flex items-center gap-gutter-sm">
                <span className="w-32 shrink-0 truncate font-body text-body-sm text-dark-on-surface-variant">
                  {entry.isSystem ? 'System' : entry.label}
                </span>
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-dark-surface-container-high">
                  <div
                    className={cn(
                      'h-full rounded-full',
                      entry.id === bestDns?.id ? 'bg-dark-primary' : entry.isSystem ? 'bg-warning' : 'bg-dark-secondary/70',
                    )}
                    style={{ width: `${Math.max(3, ((entry.medianMs ?? 0) / maxDns) * 100)}%` }}
                  />
                </div>
                <span className="w-16 text-right font-mono text-mono-sm tabular-nums text-dark-on-surface">
                  {formatMs(entry.medianMs, 0)}
                </span>
              </div>
            ))}
            {systemDns && systemDns.medianMs !== null && bestDns && !bestDns.isSystem && bestDns.medianMs !== null && bestDns.medianMs + 8 < systemDns.medianMs ? (
              <p className="font-body text-body-sm text-warning">
                Switching the router to {bestDns.label} ({bestDns.servers.join(' / ')}) would cut lookups by{' '}
                {Math.round(systemDns.medianMs - bestDns.medianMs)} ms.
              </p>
            ) : null}
          </div>

          <div className="rounded border border-dark-outline-variant bg-dark-surface-container-low p-gutter-md">
            <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
              <span className="font-label text-label-sm uppercase text-dark-on-surface-variant">Bufferbloat (loaded latency)</span>
              <Badge tone={gradeTone(data.bufferbloat.grade)}>{data.bufferbloat.grade}</Badge>
            </div>
            <p className="mt-1 font-body text-body-sm text-dark-on-surface-variant">{data.bufferbloat.message}</p>
            <div className="mt-2 flex flex-col font-mono text-mono-sm tabular-nums">
              <MetricRow
                label="Idle / DL / UL latency"
                value={`${formatMs(data.bufferbloat.idleLatencyMs)} / ${formatMs(data.bufferbloat.downloadLatencyMs)} / ${formatMs(data.bufferbloat.uploadLatencyMs)}`}
              />
              <MetricRow
                label="Increase (DL / UL)"
                value={`+${data.bufferbloat.downloadIncreaseMs ?? '—'} / +${data.bufferbloat.uploadIncreaseMs ?? '—'} ms`}
              />
              <MetricRow
                label="Throughput"
                value={`${formatMbps(data.bufferbloat.downloadMbps)} down · ${formatMbps(data.bufferbloat.uploadMbps)} up`}
                border={false}
              />
            </div>
          </div>

          <div
            className={cn(
              'flex flex-wrap items-center justify-between gap-gutter-sm rounded border p-gutter-md',
              data.captivePortal.detected
                ? 'border-dark-error/40 bg-dark-error-container/20'
                : 'border-dark-outline-variant bg-dark-surface-container-low',
            )}
          >
            <div className="flex items-start gap-gutter-sm">
              <Icon
                name={data.captivePortal.detected ? 'alert' : 'globe'}
                size={18}
                className={cn('mt-0.5 shrink-0', data.captivePortal.detected ? 'text-dark-error' : 'text-dark-primary')}
              />
              <div>
                <p className="font-title text-title-md text-dark-on-surface">
                  {data.captivePortal.detected ? 'Captive portal detected' : 'Captive portal: open internet'}
                </p>
                <p className="font-body text-body-sm text-dark-on-surface-variant">{data.captivePortal.detail}</p>
              </div>
            </div>
            {data.captivePortal.detected ? (
              <Button
                size="sm"
                variant="primary"
                icon="external"
                onClick={() =>
                  onOpenPortal(data.captivePortal.portalUrl ?? 'http://connectivitycheck.gstatic.com/generate_204')
                }
              >
                Open Login Portal
              </Button>
            ) : null}
          </div>


          <div className="flex flex-col gap-gutter-sm rounded border border-dark-outline-variant bg-dark-surface-container-low p-gutter-md">
            <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
              <span className="font-label text-label-sm uppercase text-dark-on-surface-variant">Cafe / video-call readiness</span>
              <div className="flex items-center gap-gutter-sm">
                <span className="font-mono text-mono-sm text-dark-on-surface-variant">{data.cafeReadiness.score}/100</span>
                <Badge
                  tone={
                    data.cafeReadiness.verdict === 'ready'
                      ? 'optimal'
                      : data.cafeReadiness.verdict === 'degraded'
                        ? 'warning'
                        : data.cafeReadiness.verdict === 'not-ready'
                          ? 'critical'
                          : 'neutral'
                  }
                >
                  {data.cafeReadiness.verdict}
                </Badge>
              </div>
            </div>
            <div className="grid grid-cols-1 gap-gutter-xs sm:grid-cols-2">
              {[data.cafeReadiness.stun, ...data.cafeReadiness.ports].map((probe) => (
                <div
                  key={probe.id}
                  className="flex items-center justify-between gap-gutter-sm border-b border-dark-outline-variant py-1 last:border-0"
                >
                  <span className="truncate font-mono text-mono-sm text-dark-on-surface-variant" title={probe.detail}>
                    {probe.label}
                  </span>
                  <span
                    className={cn(
                      'shrink-0 font-mono text-mono-sm',
                      probe.status === 'open'
                        ? 'text-dark-primary'
                        : probe.status === 'blocked'
                          ? 'text-dark-error'
                          : 'text-warning',
                    )}
                  >
                    {probe.status}
                    {probe.latencyMs !== null ? ` · ${probe.latencyMs} ms` : ''}
                  </span>
                </div>
              ))}
            </div>
            <p className="font-mono text-mono-sm tabular-nums text-dark-on-surface-variant">
              Upload {formatMbps(data.cafeReadiness.uploadMbps)} · jitter {formatMs(data.cafeReadiness.jitterMs)}
            </p>
            {data.cafeReadiness.notes.length > 0 ? (
              <ul className="flex flex-col gap-1 font-body text-body-sm text-dark-on-surface-variant">
                {data.cafeReadiness.notes.slice(0, 4).map((note) => (
                  <li key={note} className="flex items-start gap-1.5">
                    <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-dark-on-surface-variant" />
                    {note}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>

          {data.warnings.length > 0 ? (
            <div className="flex flex-col gap-gutter-xs">
              {data.warnings.map((warning) => (
                <div key={warning.code} className="flex items-start gap-gutter-sm">
                  <Icon name="alert-circle" size={15} className="mt-0.5 shrink-0 text-warning" />
                  <p className="font-body text-body-sm text-dark-on-surface-variant">
                    {warning.message}
                    {warning.action ? <span className="block text-dark-secondary">{warning.action}</span> : null}
                  </p>
                </div>
              ))}
            </div>
          ) : null}
        </>
      )}
    </Card>
  );
}

