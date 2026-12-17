'use client';

import { useEffect, useMemo, useState, type ReactElement } from 'react';
import { BandPanel } from '@/components/BandTables';
import { DiagnosticsPanel } from '@/components/DiagnosticsPanel';
import { HotspotGuide } from '@/components/HotspotGuide';
import { Header } from '@/components/Header';
import { KpiCards } from '@/components/KpiCards';
import { LanPanel } from '@/components/LanPanel';
import { RouterApplyModal } from '@/components/RouterApplyModal';
import { SpectrumChart } from '@/components/SpectrumChart';
import { ToastStack } from '@/components/ToastStack';
import { WalkTestPanel } from '@/components/WalkTestPanel';
import { EmptyState, Card, Skeleton } from '@/components/ui';
import { Icon, type IconName } from '@/components/icons';
import { useDashboardController, type DashboardTab } from '@/hooks/useDashboardController';
import { trustLanDevice } from '@/lib/client-api';
import { buildRouterPlan } from '@/lib/router-guide';
import type { RouterConfigPlan } from '@/lib/types';

const TABS: Array<{ id: DashboardTab; label: string; icon: IconName }> = [
  { id: '5ghz', label: '5 GHz', icon: 'wifi' },
  { id: '24ghz', label: '2.4 GHz', icon: 'router' },
  { id: 'walktest', label: 'Walk-Test & Heatmap', icon: 'walk' },
  { id: 'lan', label: 'LAN Devices', icon: 'devices' },
  { id: 'diagnostics', label: 'Diagnostics & Cafe/Router Checklist', icon: 'checklist' },
];

function PanelLoading({ label }: { label: string }): ReactElement {
  return (
    <Card className="flex flex-col gap-gutter-md p-gutter-lg">
      <div className="flex items-center gap-2">
        <span className="h-2 w-2 animate-pulse rounded-full bg-dark-primary" />
        <span className="font-mono text-mono-sm text-dark-on-surface-variant">{label}</span>
      </div>
      <Skeleton className="h-8 w-64" />
      <Skeleton className="h-64 w-full" />
    </Card>
  );
}

export function Dashboard({ publicDemo = false }: { publicDemo?: boolean } = {}): ReactElement {
  const ctl = useDashboardController({ initialMode: publicDemo ? 'demo' : 'live' });
  const [dismissedPreflight, setDismissedPreflight] = useState(false);

  useEffect(() => {
    const handleSelectTab = (event: Event): void => {
      const tab = (event as CustomEvent<string>).detail;
      if (tab === '5ghz' || tab === '24ghz' || tab === 'walktest' || tab === 'lan' || tab === 'diagnostics') {
        ctl.setActiveTab(tab);
      }
    };
    window.addEventListener('netpulse:select-tab', handleSelectTab);
    return () => window.removeEventListener('netpulse:select-tab', handleSelectTab);
  }, [ctl]);

  useEffect(() => {
    window.dispatchEvent(new CustomEvent('netpulse:tab-changed', { detail: ctl.activeTab }));
  }, [ctl.activeTab]);
  const [dismissedScanIssue, setDismissedScanIssue] = useState(false);
  const [autoApplyOpen, setAutoApplyOpen] = useState(false);
  const accessPoints = ctl.scanData?.scan.accessPoints ?? [];
  const connectedBssid = ctl.scanData?.scan.interface?.bssid ?? accessPoints.find((ap) => ap.connected)?.bssid ?? null;
  const connectionContext = ctl.connectionContext;
  const wiredMode = connectionContext?.kind === 'wired-or-usb';
  const hotspotMode = connectionContext?.mobileHotspot === true;
  const wifiToolsAvailable = !wiredMode;
  const routerPlan = useMemo<RouterConfigPlan | null>(() => {
    if (ctl.report && ctl.scanData) {
      return buildRouterPlan(ctl.report, ctl.scanData.gateway, ctl.scanData.scan);
    }
    return ctl.routerContext?.plan ?? null;
  }, [ctl.report, ctl.scanData, ctl.routerContext?.plan]);

  const preflightIssue =
    ctl.preflight?.checks.find((check) => check.status === 'fail') ??
    ctl.preflight?.checks.find(
      (check) => check.status === 'warn' && ['location', 'scanner-tool', 'wlan-service', 'wifi-radio'].includes(check.id),
    ) ??
    null;
  const scanIssue =
    ctl.scanData?.scan.warnings.find((warning) =>
      ['location-services-disabled', 'bssid-hidden', 'wifi-radio-off', 'wifi-disconnected', 'adapter-missing'].includes(warning.code),
    ) ?? null;

  const openPortal = (url: string): void => {
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-[1440px] flex-col gap-gutter-md px-gutter-md py-gutter-lg sm:px-gutter-lg">
      <Header
        demoMode={ctl.mode === 'demo'}
        offline={ctl.isOffline}
        onDemoModeChange={(next) => ctl.setMode(next ? 'demo' : 'live')}
        onScan={ctl.actions.scan}
        scanning={ctl.busy.scan}
        scan={ctl.scanData?.scan ?? null}
        gateway={ctl.scanData?.gateway ?? null}
        report={ctl.report}
        connectionContext={connectionContext}
        notificationPermission={ctl.notificationPermission}
        onRequestNotifications={ctl.requestNotifications}
        collector={ctl.collector}
        demoModeLocked={publicDemo}
      />

      {ctl.mode === 'demo' ? (
        <div className="flex items-center gap-gutter-sm rounded border border-dark-secondary/30 bg-dark-secondary-container/15 px-gutter-md py-1.5">
          <Icon name="info" size={14} className="shrink-0 text-dark-secondary" />
          <p className="font-body text-body-sm text-dark-on-surface-variant">
            Demo simulation active — every scan, ping and packet-loss figure is synthetic. Toggle Demo Mode off to query
            netsh / nmcli / wdutil on this machine.
          </p>
        </div>
      ) : null}

      {ctl.isOffline ? (
        <div
          role="status"
          aria-live="polite"
          className="flex items-start gap-gutter-sm rounded border border-dark-error/40 bg-dark-error-container/20 px-gutter-md py-1.5"
        >
          <Icon name="alert-circle" size={16} className="mt-0.5 shrink-0 text-dark-error" />
          <p className="font-body text-body-sm text-dark-on-surface">
            Offline — no network connection detected. Live scans, diagnostics and trend probes are disabled until
            connectivity returns. Demo Mode remains available.
          </p>
        </div>
      ) : null}

      {ctl.rateLimitNotice ? (
        <div
          role="status"
          aria-live="polite"
          className="flex items-start gap-gutter-sm rounded border border-warning/40 bg-warning/10 px-gutter-md py-1.5"
        >
          <Icon name="alert-circle" size={16} className="mt-0.5 shrink-0 text-warning" />
          <p className="font-body text-body-sm text-dark-on-surface">
            Diagnostics rate limit reached — {ctl.rateLimitNotice} Live probes resume automatically on the next allowed
            request window.
          </p>
        </div>
      ) : null}

      {connectionContext && (hotspotMode || wiredMode) ? (
        <HotspotGuide context={connectionContext} onOpenDiagnostics={() => ctl.setActiveTab('diagnostics')} />
      ) : null}

      {preflightIssue && !dismissedPreflight && ctl.mode === 'live' && !wiredMode ? (
        <div className="flex flex-col gap-gutter-sm rounded border border-warning/40 bg-warning/10 px-gutter-md py-gutter-sm sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-gutter-sm">
            <Icon name="alert-circle" size={16} className="mt-0.5 shrink-0 text-warning" />
            <div>
              <p className="font-body text-body-md text-dark-on-surface">
                {preflightIssue.label}: {preflightIssue.detail}
              </p>
              {preflightIssue.action ? (
                <p className="font-body text-body-sm text-dark-on-surface-variant">{preflightIssue.action}</p>
              ) : null}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-gutter-sm">
            {preflightIssue.actionUri ? (
              <a
                href={preflightIssue.actionUri}
                className="rounded-sm bg-dark-primary px-2.5 py-1 font-label text-label-sm font-semibold text-dark-on-primary"
              >
                Open Windows Settings
              </a>
            ) : null}
            <button
              type="button"
              onClick={() => ctl.setActiveTab('diagnostics')}
              className="rounded-sm border border-dark-outline-variant bg-dark-surface-container-high px-2.5 py-1 font-label text-label-sm text-dark-on-surface hover:border-dark-secondary/60"
            >
              Review preflight
            </button>
            {ctl.preflight?.demoRecommended ? (
              <button
                type="button"
                onClick={() => ctl.setMode('demo')}
                className="rounded-sm bg-dark-primary px-2.5 py-1 font-label text-label-sm font-semibold text-dark-on-primary"
              >
                Use Demo Mode
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => setDismissedPreflight(true)}
              aria-label="Dismiss preflight warning"
              className="rounded p-1 text-dark-on-surface-variant hover:text-dark-on-surface"
            >
              <Icon name="x" size={14} />
            </button>
          </div>
        </div>
      ) : null}

      {scanIssue && !dismissedScanIssue && ctl.mode === 'live' && !wiredMode ? (
        <div className="flex flex-col gap-gutter-sm rounded border border-warning/40 bg-warning/10 px-gutter-md py-gutter-sm sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-gutter-sm">
            <Icon name="alert-circle" size={16} className="mt-0.5 shrink-0 text-warning" />
            <div>
              <p className="font-body text-body-md text-dark-on-surface">WiFi scan diagnostics</p>
              <p className="font-body text-body-sm text-dark-on-surface-variant">{scanIssue.message}</p>
              {scanIssue.action ? (
                <p className="font-body text-body-sm text-dark-on-surface-variant">{scanIssue.action}</p>
              ) : null}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-gutter-sm">
            {scanIssue.actionUri ? (
              <a
                href={scanIssue.actionUri}
                className="rounded-sm bg-dark-primary px-2.5 py-1 font-label text-label-sm font-semibold text-dark-on-primary"
              >
                Open Windows Settings
              </a>
            ) : null}
            <button
              type="button"
              onClick={() => ctl.setActiveTab('diagnostics')}
              className="rounded-sm border border-dark-outline-variant bg-dark-surface-container-high px-2.5 py-1 font-label text-label-sm text-dark-on-surface hover:border-dark-secondary/60"
            >
              Review preflight
            </button>
            <button
              type="button"
              onClick={() => setDismissedScanIssue(true)}
              aria-label="Dismiss WiFi scan diagnostics"
              className="rounded p-1 text-dark-on-surface-variant hover:text-dark-on-surface"
            >
              <Icon name="x" size={14} />
            </button>
          </div>
        </div>
      ) : null}


      {ctl.diagnostics?.diagnostics.captivePortal.detected ? (
        <div className="flex flex-col gap-gutter-sm rounded border border-dark-error/40 bg-dark-error-container/20 px-gutter-md py-gutter-sm sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-gutter-sm">
            <Icon name="globe" size={16} className="mt-0.5 shrink-0 text-dark-error" />
            <div>
              <p className="font-body text-body-md text-dark-on-surface">Captive portal detected</p>
              <p className="font-body text-body-sm text-dark-on-surface-variant">
                {ctl.diagnostics.diagnostics.captivePortal.detail}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() =>
              openPortal(
                ctl.diagnostics?.diagnostics.captivePortal.portalUrl ?? 'http://connectivitycheck.gstatic.com/generate_204',
              )
            }
            className="inline-flex items-center gap-1.5 rounded-sm bg-dark-primary px-3 py-1 font-label text-label-sm font-semibold text-dark-on-primary"
          >
            <Icon name="external" size={14} /> Open Login Portal
          </button>
        </div>
      ) : null}

      <KpiCards
        report={ctl.report}
        diagnostics={ctl.diagnostics}
        lan={ctl.lan}
        loading={ctl.busy.scan && !ctl.report}
        wifiAvailable={wifiToolsAvailable}
      />

      {wifiToolsAvailable ? (
        <SpectrumChart
          accessPoints={accessPoints}
          connectedBssid={connectedBssid}
          recommended5={ctl.report?.best5 ?? null}
          profile={ctl.fiveGhzProfile}
        />
      ) : (
        <Card className="p-gutter-lg">
          <EmptyState
            icon="lan"
            title="Wi-Fi channel scan unavailable"
            detail="USB tethering / wired mode does not expose an RF scan interface. Channel spectrum, walk-test and heatmap are disabled; ping, jitter, DNS, bufferbloat and 24h trend remain available in Diagnostics."
            action={
              <button
                type="button"
                onClick={() => ctl.setActiveTab('diagnostics')}
                className="rounded bg-dark-primary px-3 py-1.5 font-label text-label-sm font-semibold text-dark-on-primary"
              >
                Open Diagnostics
              </button>
            }
          />
        </Card>
      )}

      <section className="flex flex-col gap-gutter-md">
        <div
          role="tablist"
          aria-label="Telemetry detail views"
          className="inline-flex flex-wrap items-center gap-gutter-xs self-start rounded border border-dark-outline-variant bg-dark-surface-container p-gutter-xs"
        >
          {TABS.map((tab) => {
            const active = ctl.activeTab === tab.id;
            const disabled = !wifiToolsAvailable && (tab.id === '5ghz' || tab.id === '24ghz' || tab.id === 'walktest');
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                id={`tab-${tab.id}`}
                aria-selected={active}
                aria-controls={`panel-${tab.id}`}
                aria-disabled={disabled}
                tabIndex={active ? 0 : -1}
                disabled={disabled}
                title={disabled ? 'Requires an active Wi-Fi scan interface. Unavailable in USB tethering/wired mode.' : undefined}
                onClick={() => {
                  if (!disabled) ctl.setActiveTab(tab.id);
                }}
                className={
                  active
                    ? 'inline-flex items-center gap-gutter-xs rounded-sm bg-dark-surface-container-high px-gutter-md py-gutter-xs font-label text-label-lg text-dark-on-surface transition-colors duration-state-change'
                    : disabled
                      ? 'inline-flex cursor-not-allowed items-center gap-gutter-xs rounded-sm px-gutter-md py-gutter-xs font-label text-label-lg text-dark-on-surface-variant/40'
                      : 'inline-flex items-center gap-gutter-xs rounded-sm px-gutter-md py-gutter-xs font-label text-label-lg text-dark-on-surface-variant transition-colors duration-state-change hover:text-dark-on-surface'
                }
              >
                <Icon name={tab.icon} size={16} className={active ? 'text-dark-secondary' : ''} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <div role="tabpanel" id={`panel-${ctl.activeTab}`} aria-labelledby={`tab-${ctl.activeTab}`} tabIndex={0}>


          {wifiToolsAvailable && (ctl.activeTab === '5ghz' || ctl.activeTab === '24ghz') ? (
            ctl.scanData && ctl.report ? (
              <BandPanel
                band={ctl.activeTab === '5ghz' ? '5' : '2.4'}
                scan={ctl.scanData.scan}
                report={ctl.report}
                diagnostics={ctl.diagnostics}
                profile={ctl.fiveGhzProfile}
                onProfileChange={ctl.setFiveGhzProfile}
                connectionContext={connectionContext}
              />
            ) : ctl.busy.scan ? (
              <PanelLoading label={`Scanning ${ctl.activeTab === '5ghz' ? '5 GHz' : '2.4 GHz'} band…`} />
            ) : (
              <Card className="p-gutter-lg">
                <EmptyState
                  icon="wifi"
                  title="No scan data yet"
                  detail="Run a native WiFi scan to populate the channel tables. Demo Mode works without hardware."
                  action={
                    <button
                      type="button"
                      onClick={ctl.actions.scan}
                      className="rounded bg-dark-primary px-3 py-1.5 font-label text-label-sm font-semibold text-dark-on-primary"
                    >
                      Scan Network
                    </button>
                  }
                />
              </Card>
            )
          ) : null}

          {wifiToolsAvailable && ctl.activeTab === 'walktest' ? (
            <WalkTestPanel
              mode={ctl.mode}
              telemetry={ctl.telemetry}
              streaming={ctl.streaming}
              onStreamingChange={ctl.setStreaming}
              scanRssi={ctl.scanRssi}
              pushToast={ctl.pushToast}
            />
          ) : null}


          {ctl.activeTab === 'lan' ? (
            <LanPanel
              lan={ctl.lan}
              loading={ctl.busy.lan}
              onRescan={ctl.actions.rescanLan}
              onTrust={(mac, label) => {
                void trustLanDevice(mac, label)
                  .then(() => {
                    ctl.pushToast({
                      severity: 'success',
                      title: 'Device trusted',
                      detail: `${mac} is now part of the known-device baseline.`,
                    });
                    ctl.actions.rescanLan();
                  })
                  .catch((error: unknown) =>
                    ctl.pushToast({
                      severity: 'critical',
                      title: 'Could not trust device',
                      detail: error instanceof Error ? error.message : String(error),
                    }),
                  );
              }}
            />
          ) : null}


          {ctl.activeTab === 'diagnostics' ? (
            <DiagnosticsPanel
              mode={ctl.mode}
              report={ctl.report}
              preflight={ctl.preflight}
              preflightLoading={ctl.busy.preflight}
              onRefreshPreflight={ctl.actions.refreshPreflight}
              diagnostics={ctl.diagnostics}
              runningQuick={ctl.busy.quick}
              runningFull={ctl.busy.full}
              onRunQuick={ctl.actions.runQuickDiagnostics}
              onRunFull={ctl.actions.runFullDiagnostics}
              onOpenPortal={openPortal}
              routerContext={ctl.routerContext}
              routerLoading={ctl.busy.router}
              onReloadRouter={ctl.actions.reloadRouter}
              onDryRun={ctl.actions.runDryRun}
              dryRunning={ctl.busy.dryRun}
              adapterId={ctl.adapterId}
              onAdapterChange={ctl.setAdapterId}
              dryResult={ctl.routerResult}
              checklistOverrides={ctl.checklistOverrides}
              onToggleCheck={ctl.toggleCheck}
              security={ctl.security}
              securityLoading={ctl.busy.security}
              onRunSecurity={ctl.actions.runSecurity}
              onResetMac={ctl.actions.resetMac}
              resettingMac={ctl.busy.resetMac}
              onOpenAutoApply={() => setAutoApplyOpen(true)}
              passwords={ctl.passwords}
              passwordsLoading={ctl.busy.passwords}
              revealingName={ctl.revealingName}
              revealedPasswords={ctl.revealedPasswords}
              onLoadPasswords={ctl.actions.loadPasswords}
              onRevealPassword={ctl.actions.revealSavedPassword}
              onForgetPassword={ctl.actions.forgetSavedPassword}
              trend={ctl.trend}
              trendLoading={ctl.busy.trend}
              onRunTrend={ctl.actions.runTrend}
              collector={ctl.collector}
              history={ctl.history}
              historyLoading={false}
              comparison={ctl.comparison}
              onSaveSnapshot={ctl.actions.saveSnapshot}
              savingSnapshot={ctl.busy.snapshot}
              onCompareSnapshots={ctl.actions.compareSnapshots}
              comparing={ctl.busy.compare}
              onRefreshTrend={ctl.actions.refreshTrend}
              onLiveDataExported={ctl.actions.markLiveDataExported}
              hasUnexportedLiveData={ctl.hasUnexportedLiveData}
              onCancelDiagnostics={ctl.actions.cancelDiagnostics}
              offline={ctl.isOffline && ctl.mode === 'live'}
              publicDemo={publicDemo}
            />
          ) : null}
        </div>
      </section>

      <footer className="flex flex-col gap-gutter-xs rounded border border-dark-outline-variant bg-dark-surface-container-low px-gutter-md py-gutter-sm font-body text-body-sm text-dark-on-surface-variant sm:flex-row sm:items-center sm:justify-between">
        <span>
          Local-first telemetry — snapshots, trend samples and known devices stay in{' '}
          <span className="font-mono text-mono-sm">.data/</span>. No WiFi passwords are sent anywhere.
        </span>
        <span className="font-mono text-mono-sm tabular-nums text-dark-on-surface-variant">
          Next.js · Node child_process · SSE · custom SVG charts
        </span>
      </footer>

      <RouterApplyModal
        open={autoApplyOpen}
        onClose={() => setAutoApplyOpen(false)}
        mode={ctl.mode}
        gateway={ctl.routerContext?.gateway ?? ctl.scanData?.gateway ?? null}
        detectedGatewayIp={
          connectionContext?.gatewayIp ?? ctl.routerContext?.detectedGatewayIp ?? ctl.scanData?.gateway.ip ?? null
        }
        gatewaySource={ctl.routerContext?.gatewaySource ?? null}
        connectionContext={connectionContext}
        plan={routerPlan}
        profile={ctl.fiveGhzProfile}
        pushToast={ctl.pushToast}
      />

      <ToastStack toasts={ctl.toasts} onDismiss={ctl.dismissToast} />
    </div>
  );
}

