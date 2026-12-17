'use client';

import type { ReactElement } from 'react';
import type { RouterAutomationResult, RouterAutomationStepStatus } from '@/lib/types';
import { Icon } from './icons';
import { Badge, Button, Card } from './ui';
import { cn } from '@/lib/ui-utils';

const STATUS_STYLES: Record<
  RouterAutomationStepStatus,
  { icon: 'check-circle' | 'alert-circle' | 'alert' | 'info'; tone: 'optimal' | 'warning' | 'critical' | 'neutral'; label: string; color: string }
> = {
  success: { icon: 'check-circle', tone: 'optimal', label: 'Success', color: 'text-dark-primary' },
  warning: { icon: 'alert-circle', tone: 'warning', label: 'Warning', color: 'text-warning' },
  failed: { icon: 'alert', tone: 'critical', label: 'Failed', color: 'text-dark-error' },
  skipped: { icon: 'info', tone: 'neutral', label: 'Skipped', color: 'text-dark-secondary' },
};

export function RouterAutomationLog({
  result,
  onPurge,
}: {
  result: RouterAutomationResult | null;
  onPurge?: () => void;
}): ReactElement | null {
  if (!result) return null;
  return (
    <div className="flex flex-col gap-gutter-md">
      <Card className="flex flex-col gap-gutter-sm p-gutter-md">
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
          <div>
            <h4 className="font-title text-title-md text-dark-on-surface">Execution log</h4>
            <p className="font-body text-body-sm text-dark-on-surface-variant">{result.message}</p>
          </div>
          <Badge tone={result.saved ? 'optimal' : result.mode === 'preview' ? 'info' : 'warning'}>
            {result.mode === 'probe' ? 'Probe' : result.mode === 'preview' ? 'Preview only' : result.saved ? 'Saved' : 'Not confirmed'}
          </Badge>
        </div>

        <div className="flex flex-col divide-y divide-dark-outline-variant">
          {result.steps.map((step) => {
            const style = STATUS_STYLES[step.status];
            return (
              <div key={`${step.id}-${step.at}`} className="flex items-start justify-between gap-gutter-md py-gutter-sm">
                <div className="flex min-w-0 items-start gap-gutter-sm">
                  <Icon name={style.icon} size={16} className={cn('mt-0.5 shrink-0', style.color)} />
                  <div className="min-w-0">
                    <p className="font-body text-body-md text-dark-on-surface">{step.label}</p>
                    <p className="font-body text-body-sm text-dark-on-surface-variant">{step.detail}</p>
                    {step.screenshotUrl ? (
                      <a
                        href={step.screenshotUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-1 inline-flex items-center gap-1 font-mono text-mono-sm text-dark-secondary hover:text-white"
                      >
                        <Icon name="image" size={12} /> Open screenshot
                      </a>
                    ) : null}
                  </div>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <Badge tone={style.tone}>{style.label}</Badge>
                  <span className="font-mono text-mono-sm tabular-nums text-dark-on-surface-variant">{step.durationMs} ms</span>
                </div>
              </div>
            );
          })}
        </div>

        <div className="grid grid-cols-1 gap-gutter-sm border-t border-dark-outline-variant pt-gutter-sm sm:grid-cols-2">
          <div className="font-mono text-mono-sm text-dark-on-surface-variant">
            <p>
              Browser: <span className="text-dark-on-surface">{result.detected.executable ?? 'not launched'}</span>
            </p>
            <p>
              Final URL: <span className="text-dark-on-surface">{result.detected.url}</span>
            </p>
          </div>
          <div className="font-mono text-mono-sm text-dark-on-surface-variant">
            <p>
              Frames: <span className="text-dark-on-surface">{result.detected.frames}</span>
            </p>
            <p>
              Channel selectors:{' '}
              <span className="text-dark-on-surface">
                2.4G {result.detected.channel24Selector ?? '—'} · 5G {result.detected.channel5Selector ?? '—'}
              </span>
            </p>
            <p>
              DNS inputs: <span className="text-dark-on-surface">{result.detected.dnsSelectors.length}</span>
            </p>
          </div>
        </div>
      </Card>

      {result.verification ? (
        <Card className="flex flex-col gap-gutter-sm p-gutter-md">
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <div className="flex items-center gap-2">
              <Icon name={result.verification.passed ? 'check-circle' : 'alert-circle'} size={16} className={result.verification.passed ? 'text-dark-primary' : 'text-warning'} />
              <h4 className="font-title text-title-md text-dark-on-surface">Post-apply connectivity verification</h4>
            </div>
            <Badge tone={result.verification.passed ? 'optimal' : 'warning'}>
              {result.verification.passed ? 'Passed' : 'Needs attention'}
            </Badge>
          </div>
          <div className="grid grid-cols-2 gap-gutter-sm sm:grid-cols-4">
            {[
              { label: 'SSID / BSSID', value: `${result.verification.connectedSsid ?? '—'} / ${result.verification.connectedBssid ?? '—'}` },
              { label: 'Band / channel', value: `${result.verification.band ?? '—'} GHz · CH ${result.verification.channel ?? '—'}` },
              { label: 'Width / link', value: `${result.verification.widthMhz ?? '—'} MHz · ${result.verification.linkSpeedMbps ?? '—'} Mbps` },
              { label: `DNS ${result.verification.dnsTarget}`, value: result.verification.dnsOk ? `${result.verification.dnsLatencyMs ?? '—'} ms` : 'no answer' },
            ].map((metric) => (
              <div key={metric.label} className="rounded border border-dark-outline-variant bg-dark-surface-container-low px-gutter-sm py-1.5">
                <span className="font-label text-label-sm uppercase text-dark-on-surface-variant">{metric.label}</span>
                <p className="truncate font-mono text-mono-sm tabular-nums text-dark-on-surface" title={metric.value}>
                  {metric.value}
                </p>
              </div>
            ))}
          </div>
          <ul className="flex flex-col gap-1 font-body text-body-sm text-dark-on-surface-variant">
            {result.verification.notes.map((note) => (
              <li key={note} className="flex items-start gap-1.5">
                <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-dark-on-surface-variant" />
                {note}
              </li>
            ))}
          </ul>
          <p className="font-mono text-mono-sm text-dark-on-surface-variant">
            Waited {result.verification.waitMs} ms · system DNS {result.verification.systemDnsServers.join(', ') || '—'}
          </p>
        </Card>
      ) : null}

      {result.mode !== 'probe' ? (
        <Card className="flex flex-col gap-gutter-sm p-gutter-md">
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <div className="flex items-center gap-2">
              <Icon name="history" size={16} className="text-dark-secondary" />
              <h4 className="font-title text-title-md text-dark-on-surface">Captured previous configuration</h4>
            </div>
            {result.mode === 'apply' ? (
              <Badge tone={result.saved ? 'optimal' : 'warning'}>
                {result.saved ? 'Rollback available in the actions bar' : 'Apply not confirmed'}
              </Badge>
            ) : null}
          </div>
          <div className="grid grid-cols-2 gap-gutter-sm sm:grid-cols-3">
            {[
              { label: '2.4G channel', value: result.previousConfig.channel24 ?? '—' },
              { label: '2.4G width', value: result.previousConfig.width24 ? `${result.previousConfig.width24} MHz` : '—' },
              { label: '5G channel', value: result.previousConfig.channel5 ?? '—' },
              { label: '5G width', value: result.previousConfig.width5 ? `${result.previousConfig.width5} MHz` : '—' },
              { label: 'Primary DNS', value: result.previousConfig.dnsPrimary ?? '—' },
              { label: 'Secondary DNS', value: result.previousConfig.dnsSecondary ?? '—' },
            ].map((metric) => (
              <div key={metric.label} className="rounded border border-dark-outline-variant bg-dark-surface-container-low px-gutter-sm py-1.5">
                <span className="font-label text-label-sm uppercase text-dark-on-surface-variant">{metric.label}</span>
                <p className="font-mono text-mono-sm tabular-nums text-dark-on-surface">{metric.value}</p>
              </div>
            ))}
          </div>
          {result.fieldStates.some((field) => field.disabled || field.readOnly) ? (
            <div className="flex flex-wrap gap-gutter-sm">
              {result.fieldStates
                .filter((field) => field.disabled || field.readOnly)
                .map((field) => (
                  <Badge key={`${field.kind}-${field.selector}`} tone="critical">
                    {field.label}: {field.disabled ? 'disabled' : 'readonly'}
                  </Badge>
                ))}
            </div>
          ) : null}
        </Card>
      ) : null}

      {result.screenshots.length > 0 ? (
        <Card className="flex flex-col gap-gutter-sm p-gutter-md">
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <div className="flex items-center gap-2">
              <Icon name="image" size={16} className="text-dark-secondary" />
              <h4 className="font-title text-title-md text-dark-on-surface">Verification screenshots</h4>
              <Badge tone="neutral">{result.screenshots.length}</Badge>
            </div>
            {onPurge ? (
              <Button size="sm" variant="danger" icon="trash" onClick={onPurge}>
                Delete Screenshots Now
              </Button>
            ) : null}
          </div>
          <div className="grid grid-cols-2 gap-gutter-sm sm:grid-cols-3">
            {result.screenshots.map((shot) => (
              <a
                key={shot.url}
                href={shot.url}
                target="_blank"
                rel="noreferrer"
                className="group flex flex-col gap-1 overflow-hidden rounded border border-dark-outline-variant bg-dark-surface-container-low hover:border-dark-secondary/60"
              >
                <img src={shot.url} alt={shot.label} className="h-24 w-full object-cover object-top" loading="lazy" />
                <span className="truncate px-2 py-1 font-mono text-mono-sm text-dark-on-surface-variant group-hover:text-dark-on-surface">
                  {shot.label}
                </span>
              </a>
            ))}
          </div>
          <p className="font-body text-body-sm text-dark-on-surface-variant">
            Screenshots are stored locally under <span className="font-mono">.data/router-runs/</span> and served only to loopback clients.
          </p>
        </Card>
      ) : null}

      <details className="rounded-md border border-dark-outline-variant bg-dark-surface-container p-gutter-md">
        <summary className="cursor-pointer font-title text-title-md text-dark-on-surface">
          Manual fallback checklist (use if selectors differ)
        </summary>
        <div className="mt-gutter-sm flex flex-col gap-gutter-sm">
          {result.fallbackChecklist.map((step) => (
            <div key={step.id} className="rounded border border-dark-outline-variant bg-dark-surface-container-low p-gutter-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-body text-body-md text-dark-on-surface">{step.title}</p>
                <Badge tone={step.priority === 'critical' ? 'warning' : 'neutral'}>{step.priority}</Badge>
              </div>
              <p className="font-body text-body-sm text-dark-on-surface-variant">{step.detail}</p>
              {step.brandPath ? <p className="mt-1 font-mono text-mono-sm text-dark-secondary">{step.brandPath}</p> : null}
            </div>
          ))}
        </div>
      </details>
    </div>
  );
}

