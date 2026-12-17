'use client';

import type { ReactElement } from 'react';
import type { PreflightResult } from '@/lib/types';
import { Icon } from './icons';
import { Badge, Button, Card, Skeleton } from './ui';
import { cn } from '@/lib/ui-utils';

export function SystemSection({
  preflight,
  loading,
  onRefresh,
}: {
  preflight: PreflightResult | null;
  loading: boolean;
  onRefresh: () => void;
}): ReactElement {
  const checks = preflight?.checks ?? [];
  const tools = preflight?.tools ?? [];
  const failures = checks.filter((check) => check.status === 'fail').length;

  return (
    <Card className="flex flex-col gap-gutter-md p-gutter-lg">
      <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
        <div>
          <h3 className="flex items-center gap-2 font-title text-title-md text-dark-on-surface">
            <Icon name="terminal" size={18} className="text-dark-secondary" /> OS Preflight & Tooling
          </h3>
          <p className="font-body text-body-sm text-dark-on-surface-variant">
            Native command availability, adapter state and permission prompts. Fix warnings to unlock complete live scans.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-gutter-sm">
          {preflight ? (
            <>
              <Badge tone={preflight.adapterDetected ? 'optimal' : 'warning'}>
                {preflight.adapterDetected ? 'Adapter ready' : 'No adapter'}
              </Badge>
              <Badge tone={preflight.demoRecommended ? 'warning' : 'neutral'}>
                Demo {preflight.demoRecommended ? 'recommended' : 'optional'}
              </Badge>
            </>
          ) : null}
          <Button size="sm" variant="secondary" icon="refresh" onClick={onRefresh} loading={loading}>
            Re-run preflight
          </Button>
        </div>
      </div>

      {loading && !preflight ? <Skeleton className="h-28 w-full" /> : null}

      {preflight ? (
        <>
          <div className="flex flex-wrap items-center gap-gutter-sm font-mono text-mono-sm text-dark-on-surface-variant">
            <span>{preflight.platformLabel}</span>
            <span>·</span>
            <span>{preflight.isAdmin ? 'elevated' : 'unprivileged'}</span>
            <span>·</span>
            <span>{failures} blocking check(s)</span>
            <span>·</span>
            <span>{preflight.tools.filter((tool) => tool.available).length}/{preflight.tools.length} tools</span>
          </div>

          <div className="grid grid-cols-1 gap-gutter-xs lg:grid-cols-2">
            {checks.map((check) => (
              <div key={check.id} className="flex items-start justify-between gap-gutter-md rounded border border-dark-outline-variant bg-dark-surface-container-low p-gutter-sm">
                <div className="flex items-start gap-gutter-sm">
                  <Icon
                    name={
                      check.status === 'pass'
                        ? 'check-circle'
                        : check.status === 'fail'
                          ? 'alert'
                          : check.status === 'warn'
                            ? 'alert-circle'
                            : 'info'
                    }
                    size={16}
                    className={cn(
                      'mt-0.5 shrink-0',
                      check.status === 'pass'
                        ? 'text-dark-primary'
                        : check.status === 'fail'
                          ? 'text-dark-error'
                          : check.status === 'warn'
                            ? 'text-warning'
                            : 'text-dark-on-surface-variant',
                    )}
                  />
                  <div>
                    <p className="font-body text-body-md text-dark-on-surface">{check.label}</p>
                    <p className="font-body text-body-sm text-dark-on-surface-variant">{check.detail}</p>
                    {check.action ? <p className="mt-0.5 font-body text-body-sm text-dark-secondary">{check.action}</p> : null}
                    {check.actionUri ? (
                      <a
                        href={check.actionUri}
                        className="mt-1 inline-flex items-center gap-1 font-label text-label-sm text-dark-primary hover:text-white"
                      >
                        <Icon name="external" size={12} /> Open Windows Settings
                      </a>
                    ) : null}
                  </div>
                </div>
                <Badge
                  tone={
                    check.status === 'pass'
                      ? 'optimal'
                      : check.status === 'fail'
                        ? 'critical'
                        : check.status === 'warn'
                          ? 'warning'
                          : 'neutral'
                  }
                >
                  {check.status}
                </Badge>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-gutter-xs sm:grid-cols-2 lg:grid-cols-3">
            {tools.map((tool) => (
              <div key={tool.name} className="flex items-center justify-between gap-gutter-sm rounded border border-dark-outline-variant bg-dark-surface-container-low px-gutter-sm py-1.5">
                <div className="min-w-0">
                  <span className="font-mono text-mono-sm text-dark-on-surface">{tool.name}</span>
                  <p className="truncate font-body text-body-sm text-dark-on-surface-variant" title={tool.purpose}>
                    {tool.purpose}
                  </p>
                </div>
                <Badge tone={tool.available ? 'optimal' : 'warning'}>{tool.available ? 'found' : 'missing'}</Badge>
              </div>
            ))}
          </div>

          {preflight.tools.some((tool) => !tool.available) ? (
            <p className="font-body text-body-sm text-warning">
              Missing tools:{' '}
              {preflight.tools
                .filter((tool) => !tool.available)
                .map((tool) => `${tool.name} — ${tool.installHint}`)
                .join(' · ')}
            </p>
          ) : null}
        </>
      ) : null}
    </Card>
  );
}
