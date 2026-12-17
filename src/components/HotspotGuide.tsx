'use client';

import type { ReactElement } from 'react';
import type { ConnectionContext } from '@/lib/types';
import { Icon } from './icons';
import { Badge, Button, Card } from './ui';

const IPHONE_STEPS: Array<{ title: string; detail: string }> = [
  {
    title: 'Turn OFF “Maximize Compatibility”',
    detail:
      'Settings → Personal Hotspot → Maximize Compatibility. With it off, the iPhone can expose a 5 GHz hotspot where supported; reconnect the laptop after changing it.',
  },
  {
    title: 'Disable Low Power Mode and keep it ventilated',
    detail:
      'Low Power Mode and a hot iPhone can throttle hotspot/cellular throughput. Charge it in open air, avoid sunlight, and rerun the latency tests.',
  },
  {
    title: 'Measure DNS vs. cellular congestion',
    detail:
      'Run DNS Benchmark and the Full bufferbloat test. If DNS is slow, use 1.1.1.1 / DoH on iOS; if latency spikes only under load, the carrier or hotspot is congested.',
  },
];

const ANDROID_STEPS: Array<{ title: string; detail: string }> = [
  {
    title: 'Set AP Band to 5 GHz',
    detail:
      'Hotspot settings → AP Band (or Wi-Fi hotspot band): choose 5 GHz / 5 GHz preferred instead of 2.4 GHz, then reconnect the laptop to the 5 GHz hotspot SSID.',
  },
  {
    title: 'Disable “Turn off hotspot automatically” and battery throttling',
    detail:
      'Turn off the hotspot timeout / “Turn off hotspot automatically” option and allow the hotspot to keep running under Battery Saver or adaptive battery restrictions. Charge the phone and keep it ventilated.',
  },
  {
    title: 'Run DNS benchmark and DNS / DoH check',
    detail:
      'Run DNS Benchmark and the Full bufferbloat test. If system DNS is slow, set Private DNS / DoH or 1.1.1.1 on the phone; if latency spikes under load, the carrier link is congested.',
  },
];

const WIRED_TIPS: Array<{ title: string; detail: string }> = [
  {
    title: 'Why Wi-Fi spectrum and walk-test tabs are disabled',
    detail:
      'USB / wired tethering exposes no Wi-Fi scan interface, so channel tables, spectrum, walk-test and the heatmap cannot measure RF on this link. They stay disabled until you reconnect to a Wi-Fi network.',
  },
  {
    title: 'Lower-jitter wired latency advantage',
    detail:
      'Wired and USB links bypass 2.4/5 GHz airtime contention and interference. Gateway RTT and jitter are usually flatter during calls — run diagnostics to compare this link against your router and hotspot.',
  },
  {
    title: 'Keep the tether stable',
    detail:
      'USB 2.0 tethering can cap throughput, but latency stability is usually better than congested Wi-Fi. Use a data-capable cable, avoid sleeping USB hubs, and keep the phone charged.',
  },
];

export function HotspotGuide({
  context,
  onOpenDiagnostics,
}: {
  context: ConnectionContext;
  onOpenDiagnostics: () => void;
}): ReactElement {
  const isIos = context.kind === 'ios-hotspot';
  const isAndroid = context.kind === 'android-hotspot';
  const isWired = context.kind === 'wired-or-usb';
  const steps = isIos ? IPHONE_STEPS : isAndroid ? ANDROID_STEPS : WIRED_TIPS;
  const title = isIos
    ? 'iPhone 12 Pro / iOS Hotspot Optimization Guide'
    : isAndroid
      ? 'Android Hotspot Optimization Guide'
      : 'USB / Wired Tethering Tips';
  const badgeLabel = isWired ? 'Wi-Fi RF tabs disabled' : 'Channel managed by phone';
  const iconName = isWired ? 'lan' : 'devices';
  const buttonLabel = isWired ? 'Open ping / DNS / bufferbloat diagnostics' : 'Open DNS / Bufferbloat diagnostics';
  const footerNote = isWired
    ? 'Ping, jitter, DNS, bufferbloat and 24h trend stay available. Router auto-apply remains available on your home router.'
    : 'Router Auto-Apply is blocked on this hotspot.';

  return (
    <Card className="overflow-hidden">
      <details open className="group">
        <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-gutter-sm px-gutter-lg py-gutter-md [&::-webkit-details-marker]:hidden">
          <div className="flex items-start gap-gutter-sm">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded border border-dark-secondary/30 bg-dark-secondary-container/20 text-dark-secondary">
              <Icon name={iconName} size={18} />
            </span>
            <div className="min-w-0">
              <h2 className="font-title text-title-md text-dark-on-surface">{title}</h2>
              <p className="font-body text-body-sm text-dark-on-surface-variant">{context.label} · {context.gatewayIp ?? 'unknown gateway'}</p>
            </div>
          </div>
          <div className="flex items-center gap-gutter-sm">
            <Badge tone="cyan">{badgeLabel}</Badge>
            <Icon name="chevron-down" size={16} className="text-dark-on-surface-variant transition-transform group-open:rotate-180" />
          </div>
        </summary>

        <div className="flex flex-col gap-gutter-md border-t border-dark-outline-variant px-gutter-lg py-gutter-md">
          <p className="font-body text-body-sm text-dark-on-surface-variant">{context.detail}</p>
          {isWired ? (
            <ul className="flex flex-col gap-gutter-sm">
              {steps.map((step) => (
                <li key={step.title} className="flex items-start gap-gutter-sm rounded border border-dark-outline-variant bg-dark-surface-container-low p-gutter-sm">
                  <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-dark-secondary" />
                  <div className="min-w-0">
                    <p className="font-body text-body-md text-dark-on-surface">{step.title}</p>
                    <p className="font-body text-body-sm text-dark-on-surface-variant">{step.detail}</p>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <ol className="flex flex-col gap-gutter-sm">
              {steps.map((step, index) => (
                <li key={step.title} className="flex items-start gap-gutter-sm rounded border border-dark-outline-variant bg-dark-surface-container-low p-gutter-sm">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-dark-secondary-container font-mono text-mono-sm text-dark-on-secondary-container">
                    {index + 1}
                  </span>
                  <div className="min-w-0">
                    <p className="font-body text-body-md text-dark-on-surface">{step.title}</p>
                    <p className="font-body text-body-sm text-dark-on-surface-variant">{step.detail}</p>
                  </div>
                </li>
              ))}
            </ol>
          )}
          <div className="flex flex-wrap items-center gap-gutter-sm">
            <Button size="sm" variant="primary" icon="activity" onClick={onOpenDiagnostics}>
              {buttonLabel}
            </Button>
            <span className="font-mono text-mono-sm text-dark-on-surface-variant">
              {footerNote}
            </span>
          </div>
        </div>
      </details>
    </Card>
  );
}
