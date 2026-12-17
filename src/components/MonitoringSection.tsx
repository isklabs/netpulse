'use client';

import { useEffect, useState, type ReactElement } from 'react';
import type { HistoryResponse } from '@/lib/client-api';
import type { CollectorStatus, DataMode, HealthComparison, TrendPayload } from '@/lib/types';
import { ConnectionComparison } from './ConnectionComparison';
import { TrendChart } from './TrendChart';
import { Icon } from './icons';
import { Badge, Button, Card, EmptyState, Skeleton } from './ui';
import { cn, formatBytes, formatMs, formatPct, relativeTime } from '@/lib/ui-utils';

export function MonitoringSection({
  mode,
  trend,
  trendLoading,
  onRunTrend,
  collector,
  history,
  historyLoading,
  comparison,
  onSaveSnapshot,
  saving,
  onCompare,
  comparing,
  onRefreshTrend,
  onLiveDataExported,
  hasUnexportedLiveData = false,
  offline = false,
}: {
  mode: DataMode;
  trend: TrendPayload | null;
  trendLoading: boolean;
  onRunTrend: () => void;
  collector: CollectorStatus | null;
  history: HistoryResponse | null;
  historyLoading: boolean;
  comparison: HealthComparison | null;
  onSaveSnapshot: () => void;
  saving: boolean;
  onCompare: (beforeId: string, afterId: string) => void;
  comparing: boolean;
  onRefreshTrend: () => void;
  onLiveDataExported: () => void;
  hasUnexportedLiveData?: boolean;
  offline?: boolean;
}): ReactElement {
  const snapshots = history?.snapshots ?? [];
  const activeComparison = comparison ?? history?.comparison ?? null;
  const [beforeId, setBeforeId] = useState('');
  const [afterId, setAfterId] = useState('');

  useEffect(() => {
    if (snapshots.length < 2) return;
    if (!beforeId) setBeforeId(snapshots[1]?.id ?? '');
    if (!afterId) setAfterId(snapshots[0]?.id ?? '');
  }, [snapshots, beforeId, afterId]);

  const latestId = snapshots[0]?.id;
  const exportBase = `/api/report?mode=${mode}${latestId ? `&id=${latestId}` : ''}`;
  const connectionComparisons =
    trend?.connectionComparisons ?? (trend?.connectionComparison ? { '24h': trend.connectionComparison } : null);
  const hasConnectionComparison = connectionComparisons
    ? Object.values(connectionComparisons).some((entry) => (entry?.contexts.length ?? 0) >= 2)
    : false;
  const showConnectionComparison = connectionComparisons !== null && (hasConnectionComparison || mode === 'live');

  return (
    <div className="grid grid-cols-1 gap-gutter-md lg:grid-cols-2">
      <Card className="flex flex-col gap-gutter-md p-gutter-lg">
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
          <div>
            <h3 className="flex items-center gap-2 font-title text-title-md text-dark-on-surface">
              <Icon name="activity" size={18} className="text-dark-secondary" /> 24-Hour Automated Trend
            </h3>
            <p className="font-body text-body-sm text-dark-on-surface-variant">
              Lightweight ping + DNS samples every {trend?.intervalMinutes ?? 30} minutes to expose peak-hour throttling.
            </p>
          </div>
          <Button
            size="sm"
            variant="secondary"
            icon="refresh"
            onClick={onRunTrend}
            loading={trendLoading}
            disabled={offline}
            title={offline ? 'Offline — reconnect to run a live trend check.' : 'Run a live 24h trend check now'}
          >
            Run check now
          </Button>
        </div>

        {collector ? (
          <div className="grid grid-cols-2 gap-gutter-sm sm:grid-cols-3">
            <div className="rounded border border-dark-outline-variant bg-dark-surface-container-low px-gutter-sm py-1.5">
              <span className="font-label text-label-sm uppercase text-dark-on-surface-variant">Collector</span>
              <p className="mt-0.5">
                <Badge tone={collector.active ? 'optimal' : 'warning'}>
                  <span className={cn('h-1.5 w-1.5 rounded-full', collector.active ? 'animate-pulse bg-dark-primary' : 'bg-warning')} />
                  {collector.active ? 'Recording' : 'Paused'}
                </Badge>
              </p>
            </div>
            <div className="rounded border border-dark-outline-variant bg-dark-surface-container-low px-gutter-sm py-1.5">
              <span className="font-label text-label-sm uppercase text-dark-on-surface-variant">Last sample</span>
              <p className="font-mono text-mono-sm tabular-nums text-dark-on-surface">
                {collector.lastSampleAt ? relativeTime(collector.lastSampleAt) : 'never'}
              </p>
            </div>
            <div className="rounded border border-dark-outline-variant bg-dark-surface-container-low px-gutter-sm py-1.5">
              <span className="font-label text-label-sm uppercase text-dark-on-surface-variant">Next check</span>
              <p className="font-mono text-mono-sm tabular-nums text-dark-on-surface">
                {collector.nextRunAt ? new Date(collector.nextRunAt).toLocaleTimeString() : '—'}
              </p>
            </div>
            <div className="rounded border border-dark-outline-variant bg-dark-surface-container-low px-gutter-sm py-1.5">
              <span className="font-label text-label-sm uppercase text-dark-on-surface-variant">Interval</span>
              <p className="font-mono text-mono-sm tabular-nums text-dark-on-surface">{collector.intervalMinutes} min</p>
            </div>
            <div className="rounded border border-dark-outline-variant bg-dark-surface-container-low px-gutter-sm py-1.5">
              <span className="font-label text-label-sm uppercase text-dark-on-surface-variant">.data disk</span>
              <p className="font-mono text-mono-sm tabular-nums text-dark-on-surface">
                {formatBytes(collector.dataDirBytes)} · {collector.dataDirFiles} files
              </p>
            </div>
            <div className="rounded border border-dark-outline-variant bg-dark-surface-container-low px-gutter-sm py-1.5">
              <span className="font-label text-label-sm uppercase text-dark-on-surface-variant">Last error</span>
              <p className="truncate font-mono text-mono-sm text-dark-on-surface" title={collector.lastError ?? 'none'}>
                {collector.lastError ?? 'none'}
              </p>
            </div>
          </div>
        ) : null}

        {trendLoading && !trend ? <Skeleton className="h-40 w-full" /> : null}
        {trend ? (
          <>
            <div className="grid grid-cols-2 gap-gutter-sm sm:grid-cols-4">
              {[
                { label: 'Peak window', value: trend.analysis.peakHourLabel ?? '—' },
                { label: 'Peak RTT', value: formatMs(trend.analysis.peakInternetMs) },
                { label: 'Baseline RTT', value: formatMs(trend.analysis.baselineInternetMs) },
                { label: 'Degradation', value: trend.analysis.degradationPct !== null ? `+${trend.analysis.degradationPct}%` : '—' },
              ].map((metric) => (
                <div key={metric.label} className="rounded border border-dark-outline-variant bg-dark-surface-container-low px-gutter-sm py-1.5">
                  <span className="font-label text-label-sm uppercase text-dark-on-surface-variant">{metric.label}</span>
                  <p className="font-mono text-mono-md tabular-nums text-dark-on-surface">{metric.value}</p>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-gutter-md font-body text-body-sm text-dark-on-surface-variant">
              <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-4 bg-cyan-400" /> Internet RTT</span>
              <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-4 bg-emerald-400" /> Gateway RTT</span>
              <span className="inline-flex items-center gap-1.5"><span className="h-2 w-1 bg-rose-400" /> Loss</span>
              <span className="font-mono text-mono-sm">{trend.samples.length} samples</span>
            </div>
      <div className="w-full overflow-x-auto">
        <TrendChart samples={trend.samples} analysis={trend.analysis} />
      </div>
            <p className={cn('font-body text-body-sm', (trend.analysis.degradationPct ?? 0) >= 60 ? 'text-warning' : 'text-dark-on-surface-variant')}>
              {trend.analysis.insight}
            </p>
            <p className="font-mono text-mono-sm text-dark-on-surface-variant">
              Next check {trend.nextRunAt ? new Date(trend.nextRunAt).toLocaleTimeString() : '—'} · samples persist in .data/trend.json
            </p>
          </>
        ) : null}
      </Card>

      <Card className="flex flex-col gap-gutter-md p-gutter-lg">
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
          <div>
            <h3 className="flex items-center gap-2 font-title text-title-md text-dark-on-surface">
              <Icon name="history" size={18} className="text-dark-primary" /> Before / After History
            </h3>
            <p className="font-body text-body-sm text-dark-on-surface-variant">
              Save snapshots around router changes, then quantify the health delta and export an ISP-ready report.
            </p>
          </div>
          <Button size="sm" variant="primary" icon="download" onClick={onSaveSnapshot} loading={saving}>
            Save snapshot
          </Button>
        </div>

        {historyLoading && !history ? <Skeleton className="h-24 w-full" /> : null}

        {history && snapshots.length === 0 ? (
          <EmptyState
            icon="history"
            title="No snapshots yet"
            detail="Save a “before” snapshot, apply the channel/security checklist, then save an “after” snapshot to compare."
            action={
              <Button size="sm" variant="primary" icon="download" onClick={onSaveSnapshot} loading={saving}>
                Save first snapshot
              </Button>
            }
          />
        ) : null}

        {activeComparison?.deltas ? (
          <div className="flex flex-col gap-gutter-sm rounded border border-dark-outline-variant bg-dark-surface-container-low p-gutter-md">
            <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
              <span className="font-label text-label-sm uppercase text-dark-on-surface-variant">Latest comparison</span>
              <Badge
                tone={
                  activeComparison.deltas.healthScore > 0
                    ? 'optimal'
                    : activeComparison.deltas.healthScore < 0
                      ? 'critical'
                      : 'neutral'
                }
              >
                {activeComparison.deltas.healthScore > 0 ? '+' : ''}
                {activeComparison.deltas.healthScore} health
              </Badge>
            </div>
            <p className="font-body text-body-sm text-dark-on-surface">{activeComparison.verdict}</p>
            <div className="grid grid-cols-2 gap-gutter-sm sm:grid-cols-3">
              {[
                { label: 'Health', value: `${activeComparison.deltas.healthScore > 0 ? '+' : ''}${activeComparison.deltas.healthScore}` },
                { label: 'RSSI', value: `${activeComparison.deltas.rssi > 0 ? '+' : ''}${activeComparison.deltas.rssi} dBm` },
                {
                  label: 'Gateway',
                  value:
                    activeComparison.deltas.gatewayMs === null
                      ? '—'
                      : `${activeComparison.deltas.gatewayMs > 0 ? '+' : ''}${activeComparison.deltas.gatewayMs} ms`,
                },
                {
                  label: 'Internet',
                  value:
                    activeComparison.deltas.internetMs === null
                      ? '—'
                      : `${activeComparison.deltas.internetMs > 0 ? '+' : ''}${activeComparison.deltas.internetMs} ms`,
                },
                {
                  label: 'Loss',
                  value:
                    activeComparison.deltas.lossPct === null
                      ? '—'
                      : `${activeComparison.deltas.lossPct > 0 ? '+' : ''}${formatPct(activeComparison.deltas.lossPct)}`,
                },
                { label: 'Issues', value: `${activeComparison.deltas.issueCount > 0 ? '+' : ''}${activeComparison.deltas.issueCount}` },
              ].map((metric) => (
                <div key={metric.label} className="font-mono text-mono-sm tabular-nums text-dark-on-surface-variant">
                  {metric.label} <span className="text-dark-on-surface">{metric.value}</span>
                </div>
              ))}
            </div>
          </div>
        ) : null}


        {snapshots.length >= 2 ? (
          <div className="flex flex-wrap items-end gap-gutter-sm">
            <label className="flex flex-col gap-1 font-label text-label-sm uppercase text-dark-on-surface-variant">
              Before
              <select
                value={beforeId}
                onChange={(event) => setBeforeId(event.target.value)}
                className="rounded-sm border border-dark-outline-variant bg-dark-surface-container-low px-gutter-sm py-1 font-mono text-mono-sm text-dark-on-surface"
              >
                {snapshots.map((snapshot) => (
                  <option key={snapshot.id} value={snapshot.id}>
                    {snapshot.label} · {relativeTime(snapshot.createdAt)}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 font-label text-label-sm uppercase text-dark-on-surface-variant">
              After
              <select
                value={afterId}
                onChange={(event) => setAfterId(event.target.value)}
                className="rounded-sm border border-dark-outline-variant bg-dark-surface-container-low px-gutter-sm py-1 font-mono text-mono-sm text-dark-on-surface"
              >
                {snapshots.map((snapshot) => (
                  <option key={snapshot.id} value={snapshot.id}>
                    {snapshot.label} · {relativeTime(snapshot.createdAt)}
                  </option>
                ))}
              </select>
            </label>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => onCompare(beforeId, afterId)}
              loading={comparing}
              disabled={!beforeId || !afterId || beforeId === afterId}
            >
              Compare
            </Button>
          </div>
        ) : null}

        {snapshots.length > 0 ? (
          <div className="flex flex-col divide-y divide-dark-outline-variant">
            {snapshots.slice(0, 4).map((snapshot) => (
              <div key={snapshot.id} className="flex flex-wrap items-center justify-between gap-gutter-sm py-1.5">
                <div className="min-w-0">
                  <p className="truncate font-body text-body-md text-dark-on-surface">{snapshot.label}</p>
                  <p className="font-mono text-mono-sm tabular-nums text-dark-on-surface-variant">
                    {relativeTime(snapshot.createdAt)} · CH {snapshot.analysis.best24Channel} / {snapshot.analysis.best5Channel} ·{' '}
                    {snapshot.mode}
                  </p>
                </div>
                <Badge
                  tone={
                    snapshot.analysis.healthScore >= 85
                      ? 'optimal'
                      : snapshot.analysis.healthScore >= 70
                        ? 'info'
                        : snapshot.analysis.healthScore >= 50
                          ? 'warning'
                          : 'critical'
                  }
                >
                  {snapshot.analysis.healthScore}/100
                </Badge>
              </div>
            ))}
          </div>
        ) : null}

        <div className="flex flex-wrap items-center gap-gutter-sm border-t border-dark-outline-variant pt-gutter-sm">
          <a
            href={`${exportBase}&format=markdown`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-sm border border-dark-outline-variant bg-dark-surface-container-high px-2.5 py-1 font-label text-label-sm text-dark-on-surface hover:border-dark-secondary/60"
          >
            <Icon name="download" size={14} /> Export Markdown
          </a>
          <a
            href={`${exportBase}&format=json`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-sm border border-dark-outline-variant bg-dark-surface-container-high px-2.5 py-1 font-label text-label-sm text-dark-on-surface hover:border-dark-secondary/60"
          >
            <Icon name="download" size={14} /> Export JSON
          </a>
          <span className="font-mono text-mono-sm text-dark-on-surface-variant">No credentials included</span>
        </div>
      </Card>

      {showConnectionComparison && connectionComparisons ? (
        <div className="min-w-0 lg:col-span-2">
          <ConnectionComparison
            comparisons={connectionComparisons}
            storageBackend={trend?.storageBackend ?? null}
            diagnosticsHistoryCount={trend?.diagnosticsHistoryCount ?? null}
            samples={trend?.samples ?? []}
            hasUnexportedLiveData={hasUnexportedLiveData}
            onDataExported={onLiveDataExported}
            onHistoryCleared={() => {
              onLiveDataExported();
              onRefreshTrend();
            }}
            onHistoryImported={onRefreshTrend}
          />
        </div>
      ) : null}
    </div>
  );
}

