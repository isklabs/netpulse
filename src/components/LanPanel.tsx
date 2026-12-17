'use client';

import type { ReactElement } from 'react';
import type { LanScanResult } from '@/lib/types';
import { Icon } from './icons';
import { Badge, Button, Card, EmptyState } from './ui';
import { cn, formatMs, pluralize, relativeTime } from '@/lib/ui-utils';

export function LanPanel({
  lan,
  loading,
  onRescan,
  onTrust,
}: {
  lan: LanScanResult | null;
  loading: boolean;
  onRescan: () => void;
  onTrust: (mac: string, label?: string) => void;
}): ReactElement {
  const devices = lan?.devices ?? [];
  const unknown = lan?.unknownDevices ?? [];
  const wired = devices.filter((device) => device.connectionHint === 'wired').length;
  const wireless = devices.filter((device) => device.connectionHint === 'wireless').length;

  return (
    <div className="flex flex-col gap-gutter-md">
      {unknown.length > 0 ? (
        <div className="flex flex-col gap-gutter-sm rounded-md border border-warning/40 bg-warning/10 p-gutter-md sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-gutter-sm">
            <Icon name="alert-circle" size={18} className="mt-0.5 shrink-0 text-warning" />
            <div>
              <p className="font-title text-title-md text-dark-on-surface">
                {pluralize(unknown.length, 'new device')} joined since the last scan
              </p>
              <p className="font-mono text-mono-sm text-dark-on-surface-variant">
                {unknown.map((device) => `${device.ip} · ${device.mac}`).join('  |  ')}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-gutter-sm">
            {unknown.map((device) => (
              <Button
                key={device.mac}
                size="sm"
                variant="secondary"
                icon="check"
                onClick={() => onTrust(device.mac, device.hostname ?? device.vendor)}
              >
                Trust {device.mac.slice(-5)}
              </Button>
            ))}
          </div>
        </div>
      ) : null}

      <Card className="overflow-hidden">
        <div className="flex flex-col gap-gutter-sm border-b border-dark-outline-variant px-gutter-lg py-gutter-md sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="font-title text-title-md text-dark-on-surface">Active LAN Clients</h3>
            <p className="font-mono text-mono-sm tabular-nums text-dark-on-surface-variant">
              {lan ? `${lan.subnet ?? '—'} · ${wired} wired · ${wireless} wireless · scanned ${relativeTime(lan.scannedAt)}` : 'No LAN sweep yet'}
            </p>
          </div>
          <div className="flex items-center gap-gutter-sm">
            <Badge tone="neutral">{devices.length} hosts</Badge>
            {unknown.length > 0 ? <Badge tone="warning">{unknown.length} new</Badge> : null}
            <Button size="sm" variant="secondary" icon="radar" onClick={onRescan} loading={loading}>
              {loading ? 'Sweeping /24…' : 'Rescan LAN'}
            </Button>
          </div>
        </div>

        {devices.length === 0 && !loading ? (
          <div className="p-gutter-lg">
            <EmptyState
              icon="lan"
              title="No LAN devices discovered"
              detail={
                lan?.warnings[0]?.message ??
                'Run a ping sweep to populate the ARP table. Cafe and guest networks often isolate clients, hiding other devices.'
              }
              action={
                <Button size="sm" variant="primary" icon="radar" onClick={onRescan}>
                  Start discovery
                </Button>
              }
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-dark-outline-variant bg-dark-surface-container-low">
                  {['Hostname', 'IP Address', 'MAC Address', 'Vendor / Link', 'First seen', 'Latency', 'Status'].map((label, index) => (
                    <th
                      key={label}
                      scope="col"
                      className={cn(
                        'px-gutter-md py-gutter-sm font-label text-label-sm uppercase text-dark-on-surface-variant',
                        index >= 5 && 'text-right',
                      )}
                    >
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-dark-outline-variant">

                {devices.map((device) => (
                  <tr
                    key={`${device.ip}-${device.mac}`}
                    className="transition-colors duration-state-change hover:bg-dark-surface-container-high"
                  >
                    <td className="px-gutter-md py-gutter-sm">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-body text-body-md font-medium text-dark-on-surface">
                          {device.hostname ?? device.vendor}
                        </span>
                        {device.isGateway ? <Badge tone="info">Gateway</Badge> : null}
                        {device.isSelf ? <Badge tone="optimal">This device</Badge> : null}
                      </div>
                      <span className="font-mono text-mono-sm text-dark-on-surface-variant">{device.vendor}</span>
                    </td>
                    <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm tabular-nums text-dark-on-surface">{device.ip}</td>
                    <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm tabular-nums text-dark-on-surface-variant">
                      {device.mac}
                      {device.isRandomMac ? (
                        <span className="ml-1 text-warning" title="Locally administered / randomised MAC">
                          R
                        </span>
                      ) : null}
                    </td>
                    <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm text-dark-secondary">
                      {device.connectionHint === 'wired'
                        ? 'LAN · wired'
                        : device.connectionHint === 'wireless'
                          ? 'Wi-Fi · inferred'
                          : 'LAN · unknown'}
                    </td>
                    <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm tabular-nums text-dark-on-surface-variant">
                      {relativeTime(device.firstSeen)}
                    </td>
                    <td
                      className={cn(
                        'px-gutter-md py-gutter-sm text-right font-mono text-mono-sm tabular-nums',
                        device.latencyMs !== null && device.latencyMs > 20 ? 'text-warning' : 'text-dark-primary',
                      )}
                    >
                      {formatMs(device.latencyMs)}
                    </td>
                    <td className="px-gutter-md py-gutter-sm text-right">
                      {device.isNew ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => onTrust(device.mac, device.hostname ?? device.vendor)}
                        >
                          Trust
                        </Button>
                      ) : (
                        <span className="font-mono text-mono-sm text-dark-primary">Known</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <div className="grid grid-cols-1 gap-gutter-md lg:grid-cols-2">
        <Card className="flex flex-col gap-gutter-sm p-gutter-lg">
          <h3 className="font-title text-title-md text-dark-on-surface">How discovery works</h3>
          <p className="font-body text-body-sm text-dark-on-surface-variant">
            NetPulse sweeps the local subnet with ICMP (48 concurrent probes, 450 ms timeout) and merges the ARP table with
            OUI vendor lookup. MACs are checked against your local baseline so new devices trigger an alert.
          </p>
          <div className="flex flex-wrap gap-gutter-sm">
            <Badge tone="neutral">arp -a</Badge>
            <Badge tone="neutral">ICMP sweep</Badge>
            <Badge tone="neutral">OUI lookup</Badge>
            <Badge tone="neutral">known-devices.json</Badge>
          </div>
        </Card>
        <Card className="flex flex-col gap-gutter-sm p-gutter-lg">
          <h3 className="font-title text-title-md text-dark-on-surface">Warnings & notes</h3>
          {lan && lan.warnings.length > 0 ? (
            lan.warnings.map((warning) => (
              <div key={warning.code} className="flex items-start gap-gutter-sm">
                <Icon name="alert-circle" size={15} className="mt-0.5 shrink-0 text-warning" />
                <p className="font-body text-body-sm text-dark-on-surface-variant">{warning.message}</p>
              </div>
            ))
          ) : (
            <p className="font-body text-body-sm text-dark-on-surface-variant">
              No warnings. Some devices (IoT, printers) may not answer ICMP even though they are online; check the router DHCP
              lease list for a definitive inventory.
            </p>
          )}
        </Card>
      </div>
    </div>
  );
}

