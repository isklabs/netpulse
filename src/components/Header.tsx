'use client';

import type { ReactElement } from 'react';
import { Icon } from './icons';
import { Badge, Button, HealthGauge, StatusDot, Toggle } from './ui';
import type { CollectorStatus, ConnectionContext, GatewayInfo, OptimizationReport, ScanResult } from '@/lib/types';
import { connectionKindLabel } from '@/lib/connection-context';
import { formatBytes, healthTone, relativeTime } from '@/lib/ui-utils';

export function Header({
  demoMode,
  offline = false,
  onDemoModeChange,
  onScan,
  scanning,
  scan,
  gateway,
  report,
  connectionContext,
  notificationPermission,
  onRequestNotifications,
  collector,
  demoModeLocked = false,
}: {
  demoMode: boolean;
  demoModeLocked?: boolean;
  offline?: boolean;
  onDemoModeChange: (next: boolean) => void;
  onScan: () => void;
  scanning: boolean;
  scan: ScanResult | null;
  gateway: GatewayInfo | null;
  report: OptimizationReport | null;
  connectionContext: ConnectionContext | null;
  notificationPermission: NotificationPermission | 'unsupported';
  onRequestNotifications: () => void;
  collector: CollectorStatus | null;
}): ReactElement {
  const iface = scan?.interface ?? null;
  const score = report?.healthScore ?? 0;
  const tone = healthTone(score);
  const toneText = tone === 'optimal' ? 'text-dark-primary' : tone === 'info' ? 'text-dark-secondary' : tone === 'warning' ? 'text-warning' : 'text-dark-error';
  const connected = iface?.state === 'connected';
  const wiredMode = connectionContext?.kind === 'wired-or-usb';
  const mobileHotspot = connectionContext?.mobileHotspot === true;
  const statusLabel = offline
    ? 'Offline'
    : demoMode
      ? 'Demo Simulation'
      : connectionContext && connectionContext.kind !== 'router'
        ? connectionKindLabel(connectionContext.kind)
        : connected
          ? 'AP Connected'
          : 'Snapshot Only';
  const statusClass = offline
    ? 'bg-dark-error-container text-dark-on-error-container border border-dark-error/40'
    : demoMode
      ? 'bg-dark-secondary-container text-dark-on-secondary-container'
      : mobileHotspot || wiredMode
        ? 'bg-dark-secondary-container text-dark-on-secondary-container'
        : connected
          ? 'bg-dark-primary-container text-dark-on-primary-container'
          : 'bg-dark-surface-container-high text-warning border border-warning/30';
  const statusTone = offline
    ? 'critical'
    : demoMode
      ? 'cyan'
      : mobileHotspot || wiredMode
        ? 'info'
        : connected
          ? 'optimal'
          : 'warning';
  const statusPulse = !offline && !demoMode && connected && !wiredMode;
  const meta = [
    iface?.name ?? gateway?.interfaceName ?? '—',
    mobileHotspot ? (iface?.ssid ?? gateway?.ssid ?? 'Hotspot') : (iface?.ssid ?? gateway?.ssid ?? 'No SSID'),
    wiredMode ? (gateway?.ip ?? 'no gateway') : (iface?.bssid ?? gateway?.mac ?? 'no BSSID'),
    iface?.ipv4 ?? gateway?.localIp ?? 'no IPv4',
  ].join(' · ');

  return (
    <header className="flex flex-col gap-gutter-md rounded-md border border-dark-outline-variant bg-dark-surface-container px-gutter-lg py-gutter-md lg:flex-row lg:items-center lg:justify-between">
      <div className="flex items-center gap-gutter-md">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded border border-dark-outline-variant bg-dark-surface-container-high">
          <Icon name="tower" size={22} className="text-dark-secondary" />
        </div>
        <div className="flex min-w-0 flex-col">
          <div className="flex flex-wrap items-center gap-gutter-sm">
            <h1 className="font-headline text-headline-md text-dark-on-surface">NetPulse Telemetry</h1>
            <span
              role="status"
              aria-live="polite"
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-label text-label-sm ${statusClass}`}
            >
              <StatusDot tone={statusTone} pulse={statusPulse} />
              {statusLabel}
            </span>
          </div>
          <p className="truncate font-mono text-mono-sm tabular-nums text-dark-on-surface-variant" title={meta}>
            {meta}
          </p>
          {collector ? (
            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[10px] tabular-nums ${
                  collector.active ? 'bg-dark-primary-container text-dark-on-primary-container' : 'bg-dark-surface-container-high text-warning border border-warning/30'
                }`}
                title={`24h collector ${collector.active ? 'recording' : 'paused'} · interval ${collector.intervalMinutes}m · last ${collector.lastRunAt ? relativeTime(collector.lastRunAt) : 'never'}`}
              >
                <StatusDot tone={collector.active ? 'optimal' : 'warning'} pulse={collector.active} />
                Collector {collector.active ? 'REC' : 'PAUSED'} · {collector.sampleCount} samples
              </span>
              <span className="rounded-full bg-dark-surface-container-high px-2 py-0.5 font-mono text-[10px] tabular-nums text-dark-on-surface-variant">
                .data {formatBytes(collector.dataDirBytes)}
              </span>
            </div>
          ) : null}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-gutter-md lg:justify-end lg:gap-gutter-lg">
        <div className="flex items-center gap-gutter-sm rounded border border-dark-outline-variant bg-dark-surface-container-low px-gutter-md py-gutter-xs">
          <HealthGauge score={score} />
          <div className="flex flex-col">
            <span className="font-label text-label-sm uppercase text-dark-on-surface-variant">WiFi Health</span>
            <span className={`font-body text-body-sm font-medium ${toneText}`}>
              {report ? `${report.healthLabel} (${score}/100)` : 'Awaiting scan'}
            </span>
          </div>
        </div>

        {demoModeLocked ? (
          <div className="flex items-center gap-gutter-sm rounded border border-dark-outline-variant bg-dark-surface-container-low px-gutter-md py-gutter-sm">
            <Icon name="lock" size={15} className="text-dark-secondary" />
            <span className="font-label text-label-lg text-dark-on-surface-variant">Public Demo · read-only</span>
          </div>
        ) : (
          <div className="flex items-center gap-gutter-sm rounded border border-dark-outline-variant bg-dark-surface-container-low px-gutter-md py-gutter-sm">
            <span className="font-label text-label-lg text-dark-on-surface-variant">Demo Mode</span>
            <Toggle checked={demoMode} onChange={onDemoModeChange} label="Toggle demo simulation mode" />
          </div>
        )}

        <button
          type="button"
          onClick={onRequestNotifications}
          className="inline-flex h-9 w-9 items-center justify-center rounded border border-dark-outline-variant bg-dark-surface-container-low text-dark-on-surface-variant transition-colors hover:text-dark-on-surface"
          title={
            notificationPermission === 'granted'
              ? 'Web notifications enabled'
              : notificationPermission === 'unsupported'
                ? 'Notifications unavailable in this browser'
                : 'Enable threshold notifications'
          }
          aria-label="Enable threshold notifications"
        >
          <Icon name={notificationPermission === 'granted' ? 'bell' : 'bell-off'} size={17} />
        </button>

        <Button
          variant="primary"
          onClick={onScan}
          loading={scanning}
          disabled={wiredMode || (offline && !demoMode)}
          title={
            offline && !demoMode
              ? 'Offline — reconnect to run live network scans.'
              : wiredMode
                ? 'Wi-Fi channel scanning is unavailable in USB tethering/wired mode.'
                : 'Scan nearby Wi-Fi networks'
          }
          className="relative"
        >
          {!scanning ? (
            <span className="relative flex h-2.5 w-2.5 items-center justify-center" aria-hidden="true">
              <span className="scan-pulse-ring absolute inline-flex h-full w-full rounded-full bg-dark-on-primary" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-dark-on-primary" />
            </span>
          ) : null}
          <Icon name="radar" size={18} />
          {wiredMode ? 'Wi-Fi Scan N/A' : scanning ? 'Scanning RF…' : 'Scan Network'}
        </Button>

        <Badge tone={demoMode ? 'cyan' : 'neutral'} className="hidden xl:inline-flex">
          {wiredMode ? 'No RF scan' : `${scan?.accessPoints.length ?? 0} BSSIDs`}
        </Badge>
      </div>
    </header>
  );
}
