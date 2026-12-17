'use client';

import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactElement } from 'react';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';
import {
  clearDiagnosticsHistory,
  importDiagnosticsHistory,
  loadDiagnosticsHistory,
} from '@/lib/client-api';
import type {
  ConnectionComparison as ConnectionComparisonData,
  ConnectionComparisonsByWindow,
  ConnectionComparisonWindow,
  ConnectionContextSummary,
  DiagnosticsHistoryRecord,
  StorageBackendStatus,
  TrendSample,
} from '@/lib/types';
import { summarizeNetworkHealth } from '@/lib/network-health';
import {
  MAX_IMPORT_FILE_BYTES,
  buildComparisonCsv,
  comparisonFilename,
  parseImportedHistoryJson,
} from '@/lib/comparison-export';
import { broadcastTabSync, getTabId } from '@/lib/tab-sync';
import { CONNECTION_COMPARISON_WINDOWS } from '@/lib/trend';
import { formatMs, formatPct } from '@/lib/ui-utils';
import { Icon } from './icons';
import { Badge, Button, Card } from './ui';

function gradeTone(grade: string | null): 'optimal' | 'info' | 'warning' | 'critical' | 'neutral' {
  if (!grade) return 'neutral';
  if (['A+', 'A'].includes(grade)) return 'optimal';
  if (grade === 'B') return 'info';
  if (['C', 'D'].includes(grade)) return 'warning';
  if (grade === 'F') return 'critical';
  return 'neutral';
}

function metricCells(context: ConnectionContextSummary): Array<{ label: string; value: string }> {
  return [
    { label: 'Avg RTT', value: formatMs(context.avgInternetMs) },
    { label: 'Jitter', value: formatMs(context.avgJitterMs) },
    { label: 'Loss', value: formatPct(context.avgLossPct) },
    { label: 'Bufferbloat', value: context.bufferbloatGrade ?? '—' },
  ];
}

function isUsableComparison(value: ConnectionComparisonData | null | undefined): value is ConnectionComparisonData {
  return Boolean(value && value.contexts.length >= 2);
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  try {
    anchor.click();
  } finally {
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}

export function ConnectionComparison({
  comparison: legacyComparison = null,
  comparisons,
  storageBackend = null,
  diagnosticsHistoryCount = null,
  samples = [],
  hasUnexportedLiveData = false,
  onHistoryCleared,
  onHistoryImported,
  onDataExported,
}: {
  comparison?: ConnectionComparisonData | null;
  comparisons?: ConnectionComparisonsByWindow | null;
  storageBackend?: StorageBackendStatus | null;
  diagnosticsHistoryCount?: number | null;
  samples?: readonly TrendSample[] | null;
  hasUnexportedLiveData?: boolean;
  onHistoryCleared?: () => void;
  onHistoryImported?: () => void;
  onDataExported?: () => void;
}): ReactElement {
  const byWindow: ConnectionComparisonsByWindow =
    comparisons ?? (legacyComparison ? { '24h': legacyComparison } : {});
  const [selectedWindow, setSelectedWindow] = useState<ConnectionComparisonWindow>(() => {
    if (isUsableComparison(byWindow['24h'])) return '24h';
    return CONNECTION_COMPARISON_WINDOWS.find((window) => isUsableComparison(byWindow[window])) ?? '24h';
  });
  const [clearConfirm, setClearConfirm] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [clearMessage, setClearMessage] = useState<string | null>(null);
  const [clearedInSession, setClearedInSession] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importStatus, setImportStatus] = useState<{
    tone: 'success' | 'error';
    message: string;
    note?: string;
  } | null>(null);
  const browserOnline = useOnlineStatus();
  const isOffline = !browserOnline;
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const clearTriggerRef = useRef<HTMLButtonElement | null>(null);
  const confirmClearRef = useRef<HTMLButtonElement | null>(null);
  const cancelClearRef = useRef<HTMLButtonElement | null>(null);
  const clearStatusRef = useRef<HTMLSpanElement | null>(null);
  useEffect(() => {
    if (typeof diagnosticsHistoryCount === 'number' && diagnosticsHistoryCount > 0) {
      setClearedInSession(false);
    }
  }, [diagnosticsHistoryCount]);
  useEffect(() => {
    if (clearConfirm) confirmClearRef.current?.focus();
  }, [clearConfirm]);
  const active = byWindow[selectedWindow] ?? null;
  const usable = isUsableComparison(active) ? active : null;
  const comparisonMode: 'live' | 'demo' =
    usable?.mode ??
    CONNECTION_COMPARISON_WINDOWS.map((window) => byWindow[window]?.mode).find(
      (mode): mode is 'live' | 'demo' => mode === 'live' || mode === 'demo',
    ) ??
    'live';
  const isDemoMode = comparisonMode === 'demo' || storageBackend === 'demo';
  const effectiveStorage: StorageBackendStatus = storageBackend ?? (isDemoMode ? 'demo' : 'local-disk');
  const clearDisabled =
    clearedInSession || (typeof diagnosticsHistoryCount === 'number' && diagnosticsHistoryCount <= 0);
  const healthSummary = useMemo(
    () =>
      summarizeNetworkHealth({
        samples,
        contexts: usable?.contexts ?? null,
        comparison: active,
        mode: comparisonMode,
      }),
    [samples, usable, active, comparisonMode],
  );
  const hasHealthSummary =
    healthSummary.sampleCount > 0 ||
    healthSummary.averageLatencyMs !== null ||
    healthSummary.averageJitterMs !== null;
  const persistenceBadge =
    effectiveStorage === 'memory-fallback'
      ? {
          tone: 'warning' as const,
          icon: 'alert-circle' as const,
          label: 'Memory fallback (ephemeral)',
          hint: 'Disk writes failed (read-only or permission error). History is kept in memory for this process only — export CSV/JSON (or restore a previous backup) before a server restart wipes it.',
        }
      : effectiveStorage === 'demo' || isDemoMode
        ? {
            tone: 'cyan' as const,
            icon: 'info' as const,
            label: 'Ephemeral demo history',
            hint: 'Demo mode — simulated metrics are ephemeral and never written to .data/ history.',
          }
        : {
            tone: 'neutral' as const,
            icon: 'server' as const,
            label: 'Local .data persistence',
            hint: 'Live mode — history persists locally in .data/trend.json and .data/diagnostics.json.',
          };

  const handleDownloadJson = async (): Promise<void> => {
    if (!usable) return;
    const now = new Date();
    const mode = usable.mode ?? comparisonMode;
    let records: DiagnosticsHistoryRecord[] = [];
    if (mode === 'live' && !isDemoMode) {
      try {
        const history = await loadDiagnosticsHistory('live');
        records = history.records;
      } catch {
        records = [];
      }
    }
    const report = {
      schemaVersion: 1,
      generatedAt: now.toISOString(),
      mode,
      window: selectedWindow,
      comparison: usable,
      records,
    };
    const filename = comparisonFilename(mode, selectedWindow, 'json', now);
    triggerBlobDownload(new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }), filename);
    onDataExported?.();
  };

  const handleExportCsv = (): void => {
    if (!usable) return;
    const now = new Date();
    const mode = usable.mode ?? comparisonMode;
    const csv = buildComparisonCsv(usable, selectedWindow, now, mode);
    triggerBlobDownload(new Blob([csv], { type: 'text/csv;charset=utf-8' }), comparisonFilename(mode, selectedWindow, 'csv', now));
    onDataExported?.();
  };

  const handleImportClick = (): void => {
    if (isDemoMode || importing) return;
    setImportStatus(null);
    fileInputRef.current?.click();
  };

  const handleImportFile = async (file: File | null): Promise<void> => {
    if (!file || isDemoMode) return;
    if (file.size > MAX_IMPORT_FILE_BYTES) {
      setImportStatus({ tone: 'error', message: 'Import failed — file is larger than the 2 MiB limit.' });
      return;
    }
    setImporting(true);
    setImportStatus(null);
    try {
      const text = await file.text();
      const parsed = parseImportedHistoryJson(text);
      if (!parsed.ok) {
        setImportStatus({ tone: 'error', message: parsed.error ?? 'Import failed — invalid JSON file.' });
        return;
      }
      const result = await importDiagnosticsHistory(parsed.records);
      const duplicateLabel = `${result.duplicates} duplicate${result.duplicates === 1 ? '' : 's'} skipped`;
      const invalidLabel = `${result.skipped} invalid entr${result.skipped === 1 ? 'y' : 'ies'} skipped`;
      setImportStatus({
        tone: 'success',
        message: `Import complete — ${result.imported} restored, ${duplicateLabel}, ${invalidLabel}.`,
        note:
          result.storageBackend === 'memory-fallback'
            ? 'Memory fallback is still active — export again before a server restart.'
            : undefined,
      });
      setClearedInSession(false);
      broadcastTabSync({ type: 'diagnostics-history-imported', source: getTabId() });
      onHistoryImported?.();
    } catch (error) {
      setImportStatus({ tone: 'error', message: error instanceof Error ? error.message : String(error) });
    } finally {
      setImporting(false);
    }
  };

  const cancelClearConfirmation = (): void => {
    setClearConfirm(false);
    setClearMessage(null);
    if (typeof window !== 'undefined') {
      window.requestAnimationFrame(() => clearTriggerRef.current?.focus());
    }
  };

  const handleConfirmKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.key === 'Escape' && !clearing) {
      event.preventDefault();
      cancelClearConfirmation();
    }
  };

  const handleClearHistory = async (): Promise<void> => {
    setClearing(true);
    setClearMessage(null);
    try {
      const result = await clearDiagnosticsHistory('live');
      setClearConfirm(false);
      setClearedInSession(true);
      setImportStatus(null);
      setClearMessage(`Cleared ${result.cleared} live diagnostics record${result.cleared === 1 ? '' : 's'}.`);
      broadcastTabSync({ type: 'diagnostics-history-cleared', source: getTabId() });
      onHistoryCleared?.();
      if (typeof window !== 'undefined') {
        window.setTimeout(() => clearStatusRef.current?.focus(), 0);
      }
    } catch (error) {
      setClearMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setClearing(false);
    }
  };

  return (
    <Card className="flex flex-col gap-gutter-md p-gutter-lg">
      <div className="flex flex-col gap-gutter-sm sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-gutter-sm">
            <h3 className="flex items-center gap-2 font-title text-title-md text-dark-on-surface">
              <Icon name="devices" size={18} className="text-dark-secondary" /> Connection Comparison
            </h3>
            <span title={persistenceBadge.hint}>
              <Badge tone={persistenceBadge.tone}>
                <Icon name={persistenceBadge.icon} size={12} />
                {persistenceBadge.label}
              </Badge>
            </span>
            {isOffline ? (
              <span
                role="status"
                aria-live="polite"
                title="Browser reports no network connection. Live network probes are disabled until connectivity returns."
              >
                <Badge tone="critical">
                  <Icon name="alert-circle" size={12} /> Offline
                </Badge>
              </span>
            ) : null}
          </div>
          <p className="font-body text-body-sm text-dark-on-surface-variant">
            {usable
              ? `Averages per connection type in the last ${selectedWindow} — lower latency, jitter and loss win. ${usable.sampleCount} tagged samples.`
              : `No tagged samples from 2+ connection types in the last ${selectedWindow}.`}
          </p>
        </div>
        {usable?.bestKind ? (
          <Badge tone="optimal" wrap>
            Best link: {usable.bestLabel}
          </Badge>
        ) : null}
      </div>

      {hasHealthSummary ? (
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm rounded border border-dark-outline-variant bg-dark-surface-container-low px-gutter-sm py-1.5">
          <div className="flex flex-wrap items-center gap-x-gutter-md gap-y-1 font-mono text-mono-sm tabular-nums text-dark-on-surface">
            <span className="font-label text-label-sm uppercase text-dark-on-surface-variant">Network health</span>
            <span>
              Avg latency <span className="text-dark-on-surface">{formatMs(healthSummary.averageLatencyMs)}</span>
            </span>
            <span>
              Jitter <span className="text-dark-on-surface">{formatMs(healthSummary.averageJitterMs)}</span>
            </span>
            <span
              title={`Latency variance ${healthSummary.latencyVarianceMs ?? '—'} ms² · jitter variance ${
                healthSummary.jitterVarianceMs ?? '—'
              } ms²`}
            >
              Stability{' '}
              <span className="text-dark-on-surface">
                {healthSummary.latencyVarianceMs !== null
                  ? `${healthSummary.latencyVarianceMs} ms²`
                  : '—'}{' '}
                · {healthSummary.stabilityLabel}
              </span>
            </span>
          </div>
          {healthSummary.latencySpike ? (
            <span
              role="status"
              aria-live="polite"
              title={`Latest live probe ${formatMs(healthSummary.latestLatencyMs)} ms vs historical baseline ${formatMs(
                healthSummary.baselineLatencyMs,
              )} ms`}
            >
              <Badge tone="warning">
                <Icon name="alert-circle" size={12} /> Latency spike{' '}
                {healthSummary.spikeRatio !== null ? `${healthSummary.spikeRatio.toFixed(1)}×` : ''} baseline
              </Badge>
            </span>
          ) : null}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
        <div
          className="inline-flex items-center rounded border border-dark-outline-variant bg-dark-surface-container-low p-0.5"
          role="group"
          aria-label="Connection comparison time window"
        >
          {CONNECTION_COMPARISON_WINDOWS.map((window) => {
            const selected = selectedWindow === window;
            return (
              <button
                key={window}
                type="button"
                aria-pressed={selected}
                onClick={() => setSelectedWindow(window)}
                className={
                  selected
                    ? 'rounded-sm bg-dark-surface-container-high px-2.5 py-1 font-label text-label-sm text-dark-on-surface'
                    : 'rounded-sm px-2.5 py-1 font-label text-label-sm text-dark-on-surface-variant hover:text-dark-on-surface'
                }
              >
                {window}
              </button>
            );
          })}
        </div>
        <div className="flex flex-wrap items-center gap-gutter-sm">
          <Button size="sm" variant="secondary" icon="download" onClick={() => void handleDownloadJson()} disabled={!usable}>
            Download Report (.json)
          </Button>
          <Button size="sm" variant="ghost" icon="download" onClick={handleExportCsv} disabled={!usable}>
            Export CSV
          </Button>
          {!isDemoMode ? (
            <>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json,.json"
                className="hidden"
                aria-label="Import diagnostics history JSON"
                onChange={(event) => {
                  const file = event.target.files?.[0] ?? null;
                  event.target.value = '';
                  void handleImportFile(file);
                }}
              />
              <Button
                size="sm"
                variant="secondary"
                icon="upload"
                onClick={handleImportClick}
                loading={importing}
                disabled={importing}
                title="Restore live diagnostics history from an exported JSON backup (max 2 MiB)"
              >
                Import JSON
              </Button>
            </>
          ) : null}
        </div>
      </div>

      {importStatus ? (
        <div
          role="status"
          aria-live="polite"
          aria-atomic="true"
          className={`flex items-start gap-gutter-sm rounded border px-gutter-sm py-1.5 ${
            importStatus.tone === 'success'
              ? 'border-dark-primary/40 bg-dark-primary-container/15'
              : 'border-warning/40 bg-warning/10'
          }`}
        >
          <Icon
            name={importStatus.tone === 'success' ? 'check-circle' : 'alert-circle'}
            size={14}
            className={`mt-0.5 shrink-0 ${importStatus.tone === 'success' ? 'text-dark-primary' : 'text-warning'}`}
          />
          <div className="min-w-0">
            <p className="font-body text-body-sm text-dark-on-surface">{importStatus.message}</p>
            {importStatus.note ? (
              <p className="font-body text-body-sm text-warning">{importStatus.note}</p>
            ) : null}
          </div>
        </div>
      ) : null}

      {isOffline ? (
        <div
          role="status"
          aria-live="polite"
          className="flex items-start gap-gutter-sm rounded border border-dark-error/40 bg-dark-error-container/20 px-gutter-sm py-1.5"
        >
          <Icon name="alert-circle" size={14} className="mt-0.5 shrink-0 text-dark-error" />
          <p className="font-body text-body-sm text-dark-on-surface">
            Offline — no network connection detected. Live scans, diagnostics and trend probes are disabled until
            connectivity returns.
          </p>
        </div>
      ) : null}

      {effectiveStorage === 'memory-fallback' ? (
        <div className="flex items-start gap-gutter-sm rounded border border-warning/30 bg-warning/10 px-gutter-sm py-1.5">
          <Icon name="alert-circle" size={14} className="mt-0.5 shrink-0 text-warning" />
          <p className="font-body text-body-sm text-dark-on-surface-variant">
            {hasUnexportedLiveData
              ? 'Unexported live diagnostics are stored only in memory fallback — export CSV/JSON before closing this tab or restarting the server.'
              : 'Ephemeral memory fallback active — export CSV or JSON before a server restart wipes these records, or import a previous backup to restore them.'}
          </p>
        </div>
      ) : null}

      {usable ? (
        <>
          <div className="flex flex-col gap-gutter-sm">
            {usable.contexts.map((context) => (
              <div
                key={context.kind}
                className={`flex min-w-0 flex-col gap-gutter-sm rounded border p-gutter-sm ${
                  context.kind === usable.bestKind
                    ? 'border-dark-primary/50 bg-dark-primary-container/10'
                    : 'border-dark-outline-variant bg-dark-surface-container-low'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                  <div className="flex min-w-0 flex-wrap items-center gap-gutter-sm">
                    <span className="font-body text-body-md text-dark-on-surface">{context.label}</span>
                    {context.kind === usable.bestKind ? <Badge tone="optimal">Best</Badge> : null}
                  </div>
                  <span className="font-mono text-mono-sm tabular-nums text-dark-on-surface-variant">
                    {context.sampleCount} sample{context.sampleCount === 1 ? '' : 's'}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-x-gutter-md gap-y-1 font-mono text-mono-sm tabular-nums sm:grid-cols-4">
                  {metricCells(context).map((metric) => (
                    <div key={metric.label} className="min-w-0">
                      <span className="block font-label text-label-sm uppercase text-dark-on-surface-variant">
                        {metric.label}
                      </span>
                      {metric.label === 'Bufferbloat' && context.bufferbloatGrade ? (
                        <Badge tone={gradeTone(context.bufferbloatGrade)}>{context.bufferbloatGrade}</Badge>
                      ) : (
                        <span className="block truncate text-dark-on-surface">{metric.value}</span>
                      )}
                    </div>
                  ))}
                </div>
                <p
                  className="truncate font-mono text-mono-sm text-dark-on-surface-variant"
                  title={context.gatewayIps.join(', ')}
                >
                  Gateway: {context.gatewayIps.length > 0 ? context.gatewayIps.join(', ') : '—'}
                </p>
              </div>
            ))}
          </div>

          <p className="font-body text-body-sm text-dark-on-surface-variant">{usable.insight}</p>
        </>
      ) : (
        <div className="rounded border border-dashed border-dark-outline-variant bg-dark-surface-container-low p-gutter-md font-body text-body-sm text-dark-on-surface-variant">
          No tagged samples from two or more connection types in the last {selectedWindow}. Try a wider window, run
          diagnostics/trend checks on another link{!isDemoMode ? ', or import a JSON backup' : ''}.
        </div>
      )}

      {!isDemoMode ? (
        <div className="flex flex-wrap items-center gap-gutter-sm border-t border-dark-outline-variant pt-gutter-sm">
          {clearConfirm ? (
            <div
              role="group"
              aria-label="Confirm clearing live diagnostics history"
              onKeyDown={handleConfirmKeyDown}
              className="flex flex-wrap items-center gap-gutter-sm"
            >
              <span id="clear-history-warning" role="status" aria-live="polite" className="font-body text-body-sm text-warning">
                Clear live diagnostics history? This cannot be undone.
              </span>
              <Button
                buttonRef={confirmClearRef}
                size="sm"
                variant="danger"
                icon="trash"
                onClick={() => void handleClearHistory()}
                loading={clearing}
                disabled={clearing}
              >
                Confirm clear
              </Button>
              <Button
                buttonRef={cancelClearRef}
                size="sm"
                variant="ghost"
                onClick={cancelClearConfirmation}
                disabled={clearing}
              >
                Cancel
              </Button>
            </div>
          ) : (
            <>
              <Button
                buttonRef={clearTriggerRef}
                size="sm"
                variant="ghost"
                icon="trash"
                onClick={() => {
                  setClearConfirm(true);
                  setClearMessage(null);
                }}
                disabled={clearDisabled}
                title={clearDisabled ? 'No live diagnostics records to clear' : undefined}
              >
                Clear live history
              </Button>
              <span
                ref={clearStatusRef}
                role="status"
                aria-live="polite"
                tabIndex={-1}
                className="font-body text-body-sm text-dark-on-surface-variant focus:outline-none"
              >
                {clearMessage ??
                  (clearDisabled && !clearedInSession
                    ? 'No live diagnostics records to clear.'
                    : 'Reset the diagnostics baseline; demo data is never touched.')}
              </span>
            </>
          )}
        </div>
      ) : null}
    </Card>
  );
}
