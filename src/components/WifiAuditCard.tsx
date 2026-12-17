'use client';

import type { ReactElement } from 'react';
import type { OptimizationReport } from '@/lib/types';
import { Icon } from './icons';
import { Badge, Card } from './ui';
import { cn } from '@/lib/ui-utils';

export function WifiAuditCard({ report }: { report: OptimizationReport | null }): ReactElement {
  const security = report?.security ?? null;
  const standards = security?.standards ?? [];
  const findings = (security?.findings ?? []).slice(0, 6);

  return (
    <Card className="flex flex-col gap-gutter-md p-gutter-lg">
      <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
        <div>
          <h3 className="flex items-center gap-2 font-title text-title-md text-dark-on-surface">
            <Icon name="shield-check" size={18} className="text-dark-primary" /> Wi-Fi Standards & Encryption Audit
          </h3>
          <p className="font-body text-body-sm text-dark-on-surface-variant">
            PHY adoption (802.11n/ac/ax/be) and encryption posture across every BSSID in the latest scan.
          </p>
        </div>
        {security ? (
          <div className="flex flex-wrap items-center gap-gutter-sm">
            <Badge tone={security.grade === 'A' || security.grade === 'B' ? 'optimal' : security.grade === 'C' ? 'warning' : 'critical'}>
              Grade {security.grade} · {security.score}/100
            </Badge>
            <Badge tone="neutral">{report?.recommendedStandard ?? '—'} recommended</Badge>
          </div>
        ) : null}
      </div>

      {!security ? (
        <p className="font-body text-body-sm text-dark-on-surface-variant">Run a scan to audit neighbouring Wi-Fi standards and encryption.</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-gutter-sm sm:grid-cols-3 lg:grid-cols-6">
            {[
              { label: 'WPA3 BSSIDs', value: security.wpa3Count, tone: 'text-dark-primary' },
              { label: 'WPA2 BSSIDs', value: security.wpa2Count, tone: 'text-dark-secondary' },
              { label: 'WEP / WPA1', value: security.legacyCount, tone: security.legacyCount > 0 ? 'text-dark-error' : 'text-dark-primary' },
              { label: 'Open / OWE', value: security.openCount, tone: security.openCount > 0 ? 'text-warning' : 'text-dark-primary' },
              { label: 'WPS enabled', value: security.wpsEnabledCount, tone: security.wpsEnabledCount > 0 ? 'text-warning' : 'text-dark-primary' },
              { label: '6E/7 radios', value: standards.find((entry) => entry.standard === '802.11ax' || entry.standard === '802.11be')?.count ?? 0, tone: 'text-dark-secondary' },
            ].map((metric) => (
              <div key={metric.label} className="rounded border border-dark-outline-variant bg-dark-surface-container-low px-gutter-sm py-1.5">
                <span className="font-label text-label-sm uppercase text-dark-on-surface-variant">{metric.label}</span>
                <p className={cn('font-mono text-mono-lg tabular-nums', metric.tone)}>{metric.value}</p>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-gutter-sm">
            <span className="font-label text-label-sm uppercase text-dark-on-surface-variant">PHY mix</span>
            {standards.map((entry) => (
              <Badge key={entry.standard} tone={entry.standard === '802.11be' || entry.standard === '802.11ax' ? 'cyan' : entry.standard === '802.11n' || entry.standard === 'unknown' ? 'neutral' : 'info'}>
                {entry.standard} · {entry.count}
              </Badge>
            ))}
            <span className="font-mono text-mono-sm text-dark-on-surface-variant">Hardening: {report?.recommendedSecurity}</span>
          </div>

          {findings.length > 0 ? (
            <div className="grid grid-cols-1 gap-gutter-sm lg:grid-cols-2">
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
                    size={15}
                    className={cn(
                      'mt-0.5 shrink-0',
                      finding.severity === 'critical' ? 'text-dark-error' : finding.severity === 'warning' ? 'text-warning' : 'text-dark-secondary',
                    )}
                  />
                  <div>
                    <p className="font-body text-body-md text-dark-on-surface">{finding.title}</p>
                    <p className="font-body text-body-sm text-dark-on-surface-variant">{finding.detail}</p>
                    <p className="mt-0.5 font-body text-body-sm text-dark-secondary">{finding.recommendation}</p>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="font-body text-body-sm text-dark-primary">No encryption weaknesses detected among nearby networks.</p>
          )}
        </>
      )}
    </Card>
  );
}
