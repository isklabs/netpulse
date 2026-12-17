'use client';

import type { ReactElement } from 'react';
import type {
  DiagnosticsResponse,
  HistoryResponse,
  RouterActionResult,
  RouterContextResponse,
  SecurityResponse,
} from '@/lib/client-api';
import type {
  CollectorStatus,
  DataMode,
  HealthComparison,
  OptimizationReport,
  PreflightResult,
  SavedNetworksResult,
  TrendPayload,
} from '@/lib/types';
import { MonitoringSection } from './MonitoringSection';
import { PathDiagnosticsCard } from './PathDiagnosticsCard';
import { RouterSection } from './RouterSection';
import { SavedNetworksCard } from './SavedNetworksCard';
import { SecuritySection } from './SecuritySection';
import { SystemSection } from './SystemSection';
import { WifiAuditCard } from './WifiAuditCard';
import { Card } from './ui';
import { Icon } from './icons';

export interface DiagnosticsPanelProps {
  mode: DataMode;
  report: OptimizationReport | null;
  preflight: PreflightResult | null;
  preflightLoading: boolean;
  onRefreshPreflight: () => void;
  diagnostics: DiagnosticsResponse | null;
  runningQuick: boolean;
  runningFull: boolean;
  onRunQuick: () => void;
  onRunFull: () => void;
  onOpenPortal: (url: string) => void;
  routerContext: RouterContextResponse | null;
  routerLoading: boolean;
  onReloadRouter: () => void;
  onDryRun: () => void;
  dryRunning: boolean;
  adapterId: string;
  onAdapterChange: (id: string) => void;
  dryResult: RouterActionResult | null;
  checklistOverrides: Record<string, boolean>;
  onToggleCheck: (id: string, checked: boolean) => void;
  security: SecurityResponse | null;
  securityLoading: boolean;
  onRunSecurity: () => void;
  onResetMac: () => void;
  resettingMac: boolean;
  onOpenAutoApply: () => void;
  passwords: SavedNetworksResult | null;
  passwordsLoading: boolean;
  revealingName: string | null;
  revealedPasswords: Record<string, string | null>;
  onLoadPasswords: () => void;
  onRevealPassword: (name: string) => void;
  onForgetPassword: (name: string) => void;
  trend: TrendPayload | null;
  trendLoading: boolean;
  onRunTrend: () => void;
  collector: CollectorStatus | null;
  history: HistoryResponse | null;
  historyLoading: boolean;
  comparison: HealthComparison | null;
  onSaveSnapshot: () => void;
  savingSnapshot: boolean;
  onCompareSnapshots: (beforeId: string, afterId: string) => void;
  comparing: boolean;
  onRefreshTrend: () => void;
  onLiveDataExported: () => void;
  hasUnexportedLiveData?: boolean;
  onCancelDiagnostics: () => void;
  offline?: boolean;
  publicDemo?: boolean;
}

const HARDENING_STEPS = [
  'Confirm the exact cafe SSID and BSSID with staff; attackers clone common names like “Free WiFi”.',
  'Connect the VPN before signing in to the captive portal, then confirm DNS leak status is OK.',
  'Enable DoH in the browser or OS so the portal/router cannot see or spoof DNS queries.',
  'Keep the OS network profile Public and turn off file sharing, discovery and printer sharing.',
  'Disable auto-join for open SSIDs; a saved EVIL_TWIN name will otherwise reconnect silently.',
];

export function DiagnosticsPanel(props: DiagnosticsPanelProps): ReactElement {
  const security = props.security?.security ?? null;
  const diagnostics = props.diagnostics?.diagnostics ?? null;
  const urgent =
    security?.openNetwork || security?.gatewayMacChanged || diagnostics?.captivePortal.detected
      ? [
          security?.openNetwork ? `Open network: ${security.openSsid ?? 'unknown SSID'}` : null,
          security?.gatewayMacChanged ? 'Gateway MAC changed — possible ARP spoofing' : null,
          diagnostics?.captivePortal.detected ? 'Captive portal intercepting traffic' : null,
        ].filter((value): value is string => value !== null)
      : [];

  return (
    <div className="flex flex-col gap-gutter-md">
      {urgent.length > 0 ? (
        <div className="flex items-start gap-gutter-sm rounded-md border border-dark-error/40 bg-dark-error-container/20 p-gutter-md">
          <Icon name="alert" size={18} className="mt-0.5 shrink-0 text-dark-error" />
          <div>
            <p className="font-title text-title-md text-dark-on-surface">Active security warning</p>
            <p className="font-body text-body-sm text-dark-on-surface-variant">{urgent.join(' · ')}</p>
          </div>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-gutter-md lg:grid-cols-12">
        <div className="lg:col-span-7">
          <RouterSection
            router={props.routerContext}
            loading={props.routerLoading}
            onReload={props.onReloadRouter}
            onDryRun={props.onDryRun}
            dryRunning={props.dryRunning}
            adapterId={props.adapterId}
            onAdapterChange={props.onAdapterChange}
            dryResult={props.dryResult}
            checklistOverrides={props.checklistOverrides}
            onToggleCheck={props.onToggleCheck}
            onOpenAutoApply={props.onOpenAutoApply}
          />
        </div>
        <div className="lg:col-span-5">
          <PathDiagnosticsCard
            diagnostics={props.diagnostics}
            runningQuick={props.runningQuick}
            runningFull={props.runningFull}
            onQuick={props.onRunQuick}
            onFull={props.onRunFull}
            onCancel={props.onCancelDiagnostics}
            offline={props.offline ?? false}
            onOpenPortal={props.onOpenPortal}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 items-start gap-gutter-md lg:grid-cols-12">
        <div className="lg:col-span-7">
          <SecuritySection
            security={props.security}
            loading={props.securityLoading}
            onRun={props.onRunSecurity}
            onResetMac={props.onResetMac}
            resetting={props.resettingMac}
          />
        </div>
        <div className="lg:col-span-5">
          {props.publicDemo ? (
            <Card className="flex h-full flex-col gap-gutter-sm p-gutter-lg">
              <h3 className="flex items-center gap-2 font-title text-title-md text-dark-on-surface">
                <Icon name="lock" size={16} className="text-dark-secondary" /> Saved Wi-Fi credentials
              </h3>
              <p className="font-body text-body-sm text-dark-on-surface-variant">
                Disabled in the public demo. Saved-network lookup and password reveal require the local
                loopback-only app on your own machine.
              </p>
            </Card>
          ) : (
            <SavedNetworksCard
              passwords={props.passwords}
              loading={props.passwordsLoading}
              revealing={props.revealingName}
              revealed={props.revealedPasswords}
              onLoad={props.onLoadPasswords}
              onReveal={props.onRevealPassword}
              onHidePassword={props.onForgetPassword}
            />
          )}
        </div>
      </div>

      <SystemSection preflight={props.preflight} loading={props.preflightLoading} onRefresh={props.onRefreshPreflight} />

      <WifiAuditCard report={props.report} />



      <MonitoringSection
        mode={props.mode}
        trend={props.trend}
        trendLoading={props.trendLoading}
        onRunTrend={props.onRunTrend}
        collector={props.collector}
        history={props.history}
        historyLoading={props.historyLoading}
        comparison={props.comparison}
        onSaveSnapshot={props.onSaveSnapshot}
        saving={props.savingSnapshot}
        onCompare={props.onCompareSnapshots}
        comparing={props.comparing}
        onRefreshTrend={props.onRefreshTrend}
        onLiveDataExported={props.onLiveDataExported}
        hasUnexportedLiveData={props.hasUnexportedLiveData}
        offline={props.offline ?? false}
      />

      <Card className="flex flex-col gap-gutter-sm p-gutter-lg">
        <div className="flex items-center gap-2">
          <Icon name="shield" size={18} className="text-dark-secondary" />
          <h3 className="font-title text-title-md text-dark-on-surface">Public WiFi hardening playbook</h3>
        </div>
        <div className="grid grid-cols-1 gap-gutter-sm sm:grid-cols-2 lg:grid-cols-3">
          {HARDENING_STEPS.map((step, index) => (
            <div key={step} className="flex items-start gap-gutter-sm rounded border border-dark-outline-variant bg-dark-surface-container-low p-gutter-sm">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-dark-secondary-container font-mono text-mono-sm text-dark-on-secondary-container">
                {index + 1}
              </span>
              <p className="font-body text-body-sm text-dark-on-surface-variant">{step}</p>
            </div>
          ))}
          <div className="flex items-start gap-gutter-sm rounded border border-dark-secondary/30 bg-dark-secondary-container/20 p-gutter-sm">
            <Icon name="lock" size={16} className="mt-0.5 shrink-0 text-dark-secondary" />
            <p className="font-body text-body-sm text-dark-on-surface-variant">
              Use WireGuard or OpenVPN over TCP 443 when a cafe blocks UDP. Verify the port probe results above before trusting
              the tunnel for work.
            </p>
          </div>
        </div>
      </Card>
    </div>
  );
}

