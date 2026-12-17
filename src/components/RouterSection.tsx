'use client';

import type { ReactElement } from 'react';
import type { RouterActionResult, RouterContextResponse } from '@/lib/client-api';
import { Icon } from './icons';
import { Badge, Button, Card, EmptyState, Skeleton } from './ui';
import { cn } from '@/lib/ui-utils';

export function RouterSection({
  router,
  loading,
  onReload,
  onDryRun,
  dryRunning,
  adapterId,
  onAdapterChange,
  dryResult,
  checklistOverrides,
  onToggleCheck,
  onOpenAutoApply,
}: {
  router: RouterContextResponse | null;
  loading: boolean;
  onReload: () => void;
  onDryRun: () => void;
  dryRunning: boolean;
  adapterId: string;
  onAdapterChange: (id: string) => void;
  dryResult: RouterActionResult | null;
  checklistOverrides: Record<string, boolean>;
  onToggleCheck: (id: string, checked: boolean) => void;
  onOpenAutoApply: () => void;
}): ReactElement {
  const steps = router?.guide.steps ?? [];
  const verifiedCount = steps.filter((step) => checklistOverrides[step.id] ?? step.verified).length;

  return (
    <Card className="flex flex-col gap-gutter-md p-gutter-lg">
      <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
        <div>
          <h3 className="flex items-center gap-2 font-title text-title-md text-dark-on-surface">
            <Icon name="router" size={18} className="text-dark-secondary" /> Router Configuration Guide
          </h3>
          <p className="font-body text-body-sm text-dark-on-surface-variant">
            Auto-detected gateway, brand-specific menus and a tailored optimization checklist.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-gutter-sm">
          {router ? (
            <>
              <Badge tone="cyan">{router.gateway.brand}</Badge>
              <Button size="sm" variant="secondary" icon="refresh" onClick={onReload} loading={loading}>
                Rediscover
              </Button>
              <Button size="sm" variant="primary" icon="terminal" onClick={onOpenAutoApply}>
                Huawei Auto-Apply
              </Button>
              {router.guide.adminUrl ? (
                <a
                  href={router.guide.adminUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-sm border border-dark-outline-variant bg-dark-surface-container-high px-2.5 py-1 font-label text-label-sm text-dark-on-surface transition-colors hover:border-dark-secondary/60"
                >
                  <Icon name="external" size={14} /> Open Router Admin
                </a>
              ) : null}
            </>
          ) : (
            <Button size="sm" variant="secondary" icon="radar" onClick={onReload} loading={loading}>
              Discover router
            </Button>
          )}
        </div>
      </div>

      {loading && !router ? <Skeleton className="h-24 w-full" /> : null}
      {!loading && !router ? (
        <EmptyState
          icon="router"
          title="Gateway not detected"
          detail="NetPulse reads the default gateway from the OS, then fingerprints the router brand from its MAC OUI and admin page."
          action={
            <Button size="sm" variant="primary" onClick={onReload}>
              Detect gateway
            </Button>
          }
        />
      ) : null}

      {router ? (
        <>
          <div className="grid grid-cols-1 gap-gutter-sm rounded border border-dark-outline-variant bg-dark-surface-container-low p-gutter-md sm:grid-cols-2">
            <div>
              <span className="font-label text-label-sm uppercase text-dark-on-surface-variant">Default gateway</span>
              <p className="font-mono text-mono-md tabular-nums text-dark-on-surface">{router.gateway.ip ?? '—'}</p>
              <p className="font-mono text-mono-sm text-dark-on-surface-variant">
                {router.gateway.mac ?? 'no MAC'} · {router.gateway.vendor ?? 'unknown vendor'}
              </p>
            </div>
            <div>
              <span className="font-label text-label-sm uppercase text-dark-on-surface-variant">Plan snapshot</span>
              <p className="font-mono text-mono-sm tabular-nums text-dark-on-surface">
                2.4G CH {router.plan.channel24} @ {router.plan.width24} MHz · 5G CH {router.plan.channel5} @ {router.plan.width5} MHz
              </p>
              <p className="font-mono text-mono-sm text-dark-on-surface-variant">
                DNS {router.plan.dnsPrimary} / {router.plan.dnsSecondary} · {router.plan.mode}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-gutter-sm">
            {router.guide.menuHints.slice(0, 4).map((hint) => (
              <Badge key={hint} tone="neutral" wrap className="max-w-full py-1 leading-snug">
                {hint}
              </Badge>
            ))}
            {router.brandTitle ? <Badge tone="info">Admin page: {router.brandTitle}</Badge> : null}
          </div>

          <div className="flex flex-col gap-gutter-sm">
            <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
              <span className="font-label text-label-sm uppercase text-dark-on-surface-variant">
                Checklist · {verifiedCount} / {steps.length} verified
              </span>
              <span className="font-mono text-mono-sm text-dark-primary">
                {steps.length > 0 ? Math.round((verifiedCount / steps.length) * 100) : 0}% complete
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-dark-surface-container-high">
              <div
                className="h-full rounded-full bg-dark-primary transition-all duration-500"
                style={{ width: `${steps.length > 0 ? (verifiedCount / steps.length) * 100 : 0}%` }}
              />
            </div>
            <div className="flex flex-col gap-gutter-sm">
              {steps.map((step) => {
                const verified = checklistOverrides[step.id] ?? step.verified;
                return (
                  <label
                    key={step.id}
                    className="flex cursor-pointer items-start justify-between gap-gutter-md rounded border border-dark-outline-variant bg-dark-surface-container-low p-gutter-sm transition-colors hover:bg-dark-surface-container-high"
                  >
                    <span className="flex items-start gap-gutter-sm">
                      <input
                        type="checkbox"
                        checked={verified}
                        onChange={(event) => onToggleCheck(step.id, event.target.checked)}
                        className="mt-0.5 h-4 w-4 shrink-0 rounded border-dark-outline bg-dark-surface accent-dark-primary"
                      />
                      <span>
                        <span className="font-body text-body-md text-dark-on-surface">{step.title}</span>
                        <span className="mt-0.5 block font-body text-body-sm text-dark-on-surface-variant">{step.detail}</span>
                        {step.brandPath ? (
                          <span className="mt-1 inline-flex items-center gap-1 font-mono text-mono-sm text-dark-secondary">
                            <Icon name="chevron-down" size={12} /> {step.brandPath}
                          </span>
                        ) : null}
                      </span>
                    </span>
                    <span
                      className={cn(
                        'shrink-0 font-mono text-mono-sm',
                        verified
                          ? 'text-dark-primary'
                          : step.priority === 'critical'
                            ? 'text-warning'
                            : 'text-dark-on-surface-variant',
                      )}
                    >
                      {verified ? 'PASS' : step.priority === 'critical' ? 'ACTION' : 'PENDING'}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col gap-gutter-sm rounded border border-dark-secondary/20 bg-dark-secondary-container/10 p-gutter-md">
            <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
              <div>
                <p className="font-title text-title-md text-dark-on-surface">Optional auto-apply adapter</p>
                <p className="font-body text-body-sm text-dark-on-surface-variant">
                  Dry-run a vendor adapter. Live writes are intentionally disabled until you implement your ONT endpoints.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-gutter-sm">
                <select
                  value={adapterId}
                  onChange={(event) => onAdapterChange(event.target.value)}
                  className="rounded-sm border border-dark-outline-variant bg-dark-surface-container-low px-gutter-sm py-1 font-mono text-mono-sm text-dark-on-surface focus:border-dark-secondary focus:outline-none"
                  aria-label="Router adapter"
                >
                  {router.adapters.map((adapter) => (
                    <option key={adapter.id} value={adapter.id}>
                      {adapter.label}
                    </option>
                  ))}
                </select>
                <Button size="sm" variant="primary" icon="zap" onClick={onDryRun} loading={dryRunning}>
                  Test adapter (dry run)
                </Button>
              </div>
            </div>
            {dryResult ? (
              <div className="flex flex-col gap-gutter-xs">
                <p className="font-body text-body-sm text-dark-on-surface">{dryResult.result.message}</p>
                {dryResult.result.steps.map((step) => (
                  <div
                    key={step.label}
                    className="flex items-start justify-between gap-gutter-md border-t border-dark-outline-variant py-1"
                  >
                    <span className="font-mono text-mono-sm text-dark-on-surface-variant">
                      {step.label}: <span className="text-dark-on-surface">{step.detail}</span>
                    </span>
                    <Badge
                      tone={
                        step.status === 'success' || step.status === 'simulated'
                          ? step.status === 'success'
                            ? 'optimal'
                            : 'info'
                          : step.status === 'failed'
                            ? 'critical'
                            : 'neutral'
                      }
                    >
                      {step.status}
                    </Badge>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        </>
      ) : null}
    </Card>
  );
}

