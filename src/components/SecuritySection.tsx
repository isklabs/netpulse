'use client';

import type { ReactElement } from 'react';
import type { SecurityResponse } from '@/lib/client-api';
import { Icon } from './icons';
import { Badge, Button, Card, EmptyState, Skeleton } from './ui';
import { cn } from '@/lib/ui-utils';

export function SecuritySection({
  security,
  loading,
  onRun,
  onResetMac,
  resetting,
}: {
  security: SecurityResponse | null;
  loading: boolean;
  onRun: () => void;
  onResetMac: () => void;
  resetting: boolean;
}): ReactElement {
  const snapshot = security?.security ?? null;
  const findings = snapshot?.findings ?? [];

  const metric = (label: string, value: ReactElement, detail?: string): ReactElement => (
    <div key={label} className="flex flex-col gap-1 rounded border border-dark-outline-variant bg-dark-surface-container-low p-gutter-sm">
      <span className="font-label text-label-sm uppercase text-dark-on-surface-variant">{label}</span>
      <span className="font-mono text-mono-sm text-dark-on-surface">{value}</span>
      {detail ? <span className="font-body text-body-sm text-dark-on-surface-variant">{detail}</span> : null}
    </div>
  );

  return (
    <Card className="flex flex-col gap-gutter-md p-gutter-lg">
      <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
        <div>
          <h3 className="flex items-center gap-2 font-title text-title-md text-dark-on-surface">
            <Icon name="shield-check" size={18} className="text-dark-primary" /> Public WiFi Security & Leak Audit
          </h3>
          <p className="font-body text-body-sm text-dark-on-surface-variant">
            Open-link detection, evil-twin heuristics, gateway MAC baseline, OS profile, VPN/DoH state and DNS leaks.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-gutter-sm">
          <Button size="sm" variant="secondary" icon="refresh" onClick={onRun} loading={loading}>
            Run security audit
          </Button>
          <Button size="sm" variant="ghost" icon="history" onClick={onResetMac} loading={resetting}>
            Reset MAC baseline
          </Button>
        </div>
      </div>

      {loading && !snapshot ? <Skeleton className="h-24 w-full" /> : null}
      {!loading && !snapshot ? (
        <EmptyState
          icon="shield"
          title="Security audit not run"
          detail="NetPulse checks the connected link, duplicate SSIDs, gateway MAC drift, the OS network category, VPN presence, encrypted DNS and DNS leak risk."
          action={
            <Button size="sm" variant="primary" onClick={onRun}>
              Run audit
            </Button>
          }
        />
      ) : null}

      {snapshot ? (
        <>
          <div className="grid grid-cols-1 gap-gutter-sm sm:grid-cols-2 lg:grid-cols-3">
            {metric(
              'Link encryption',
              snapshot.openNetwork ? (
                <Badge tone="critical">Open · {snapshot.openSsid ?? 'unknown'}</Badge>
              ) : (
                <Badge tone="optimal">Encrypted</Badge>
              ),
              snapshot.openNetwork ? 'Traffic is readable by nearby clients.' : 'WPA2/WPA3 link detected.',
            )}
            {metric(
              'Evil-twin risk',
              <Badge tone={snapshot.evilTwinRisk === 'none' ? 'optimal' : snapshot.evilTwinRisk === 'high' ? 'critical' : 'warning'}>
                {snapshot.evilTwinRisk}
              </Badge>,
              snapshot.evilTwinDetail ?? 'No duplicate SSID with conflicting security observed.',
            )}
            {metric(
              'Gateway MAC',
              <span className={snapshot.gatewayMacChanged ? 'text-dark-error' : 'text-dark-primary'}>
                {snapshot.gatewayMacCurrent ?? '—'}
              </span>,
              snapshot.gatewayMacChanged
                ? `Changed from ${snapshot.gatewayMacBaseline ?? 'unknown'} — possible ARP spoofing.`
                : `Baseline ${snapshot.gatewayMacBaseline ?? '—'}`,
            )}
            {metric(
              'OS network profile',
              <Badge
                tone={
                  snapshot.networkProfile.profile === 'Private'
                    ? 'warning'
                    : snapshot.networkProfile.profile === 'Public'
                      ? 'optimal'
                      : 'neutral'
                }
              >
                {snapshot.networkProfile.profile}
              </Badge>,
              snapshot.networkProfile.warning ?? snapshot.networkProfile.detail,
            )}
            {metric(
              'VPN / encrypted DNS',
              <span className="flex flex-wrap gap-1">
                <Badge tone={snapshot.vpnDetected ? 'optimal' : 'neutral'}>{snapshot.vpnDetected ? 'VPN active' : 'No VPN'}</Badge>
                <Badge tone={snapshot.encryptedDns === 'yes' ? 'optimal' : snapshot.encryptedDns === 'no' ? 'warning' : 'neutral'}>
                  DoH {snapshot.encryptedDns}
                </Badge>
              </span>,
              snapshot.vpnInterfaces.length > 0 ? snapshot.vpnInterfaces.join(', ') : 'No tunnel adapters detected.',
            )}
            {metric(
              'DNS leak check',
              <Badge
                tone={
                  snapshot.dnsLeak.status === 'ok'
                    ? 'optimal'
                    : snapshot.dnsLeak.status === 'critical'
                      ? 'critical'
                      : snapshot.dnsLeak.status === 'warning'
                        ? 'warning'
                        : 'neutral'
                }
              >
                {snapshot.dnsLeak.status}
              </Badge>,
              snapshot.dnsLeak.detail,
            )}
          </div>

          {findings.length > 0 ? (
            <div className="flex flex-col gap-gutter-sm">
              <span className="font-label text-label-sm uppercase text-dark-on-surface-variant">Findings · {findings.length}</span>
              {findings.map((finding) => (
                <div
                  key={finding.id}
                  className={cn(
                    'flex items-start gap-gutter-sm rounded border p-gutter-sm',
                    finding.severity === 'critical'
                      ? 'border-dark-error/40 bg-dark-error-container/15'
                      : finding.severity === 'warning'
                        ? 'border-warning/30 bg-warning/5'
                        : 'border-dark-outline-variant bg-dark-surface-container-low',
                  )}
                >
                  <Icon
                    name={finding.severity === 'critical' ? 'alert' : finding.severity === 'warning' ? 'alert-circle' : 'info'}
                    size={16}
                    className={cn(
                      'mt-0.5 shrink-0',
                      finding.severity === 'critical'
                        ? 'text-dark-error'
                        : finding.severity === 'warning'
                          ? 'text-warning'
                          : 'text-dark-secondary',
                    )}
                  />
                  <div>
                    <p className="font-body text-body-md text-dark-on-surface">{finding.title}</p>
                    <p className="font-body text-body-sm text-dark-on-surface-variant">{finding.detail}</p>
                    <p className="mt-1 font-body text-body-sm text-dark-secondary">{finding.recommendation}</p>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="font-body text-body-sm text-dark-primary">No security findings in this audit.</p>
          )}

          {security?.warnings.length ? (
            <div className="flex flex-col gap-1">
              {security.warnings.map((warning) => (
                <p key={warning.code} className="font-body text-body-sm text-dark-on-surface-variant">
                  {warning.message}
                </p>
              ))}
            </div>
          ) : null}
        </>
      ) : null}
    </Card>
  );
}

