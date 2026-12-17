'use client';

import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { useLocalStorageState } from '@/hooks/useLocalStorageState';
import type { TelemetryStreamState } from '@/hooks/useTelemetryStream';
import type { ToastItem } from '@/hooks/useToasts';
import type { DataMode } from '@/lib/types';
import { DEMO_ROOMS, FLOORPLAN_STORAGE_KEY, ROOMS_STORAGE_KEY, heatTone, makeRoom, type WalkRoom } from '@/lib/heatmap';
import { exportHeatmapPng } from '@/lib/heatmap-export';
import { summarizeRoaming } from '@/lib/roaming';
import { cn, formatDbm, formatMs, formatPct, relativeTime } from '@/lib/ui-utils';
import { Heatmap } from './Heatmap';
import { Icon } from './icons';
import { TimeSeriesChart } from './TimeSeriesChart';
import { Badge, Button, Card, EmptyState, SectionHeading } from './ui';

export function WalkTestPanel({
  mode,
  telemetry,
  streaming,
  onStreamingChange,
  scanRssi,
  pushToast,
}: {
  mode: DataMode;
  telemetry: TelemetryStreamState;
  streaming: boolean;
  onStreamingChange: (next: boolean) => void;
  scanRssi: number | null;
  pushToast: (toast: Omit<ToastItem, 'id' | 'ts'>) => void;
}): ReactElement {
  const [rooms, setRooms, roomsHydrated] = useLocalStorageState<WalkRoom[]>(ROOMS_STORAGE_KEY, []);
  const [floorplan, setFloorplan] = useLocalStorageState<string | null>(FLOORPLAN_STORAGE_KEY, null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [drawing, setDrawing] = useState(false);
  const seeded = useRef(false);

  useEffect(() => {
    if (!roomsHydrated || seeded.current) return;
    seeded.current = true;
    if (rooms.length === 0 && mode === 'demo') setRooms(DEMO_ROOMS);
  }, [roomsHydrated, mode, rooms.length, setRooms]);

  const latest = telemetry.latest;
  const selected = rooms.find((room) => room.id === selectedId) ?? null;
  const currentRssi = latest?.rssi ?? scanRssi;
  const measured = rooms.filter((room) => room.rssi !== null);
  const deadZones = rooms.filter((room) => room.rssi !== null && room.rssi < -70);
  const weakest = [...measured].sort((a, b) => (a.rssi ?? 0) - (b.rssi ?? 0))[0] ?? null;
  const averageRssi =
    measured.length > 0 ? Math.round(measured.reduce((sum, room) => sum + (room.rssi ?? 0), 0) / measured.length) : null;
  const roamSummary = useMemo(() => summarizeRoaming(telemetry.samples), [telemetry.samples]);
  const roams = roamSummary.roams;

  const handleAddRoom = (rect: { x: number; y: number; w: number; h: number }): void => {
    const sample = latest
      ? {
          rssi: latest.rssi,
          gatewayMs: latest.gatewayMs,
          jitterMs: latest.jitterMs,
          lossPct: latest.lossPct,
          bssid: latest.bssid,
          ssid: latest.ssid,
          band: latest.band,
          linkSpeedMbps: latest.linkSpeedMbps,
        }
      : currentRssi !== null
        ? {
            rssi: currentRssi,
            gatewayMs: null,
            jitterMs: null,
            lossPct: null,
            bssid: null,
            ssid: null,
            band: null,
            linkSpeedMbps: null,
          }
        : undefined;
    const room = makeRoom(`Room ${rooms.length + 1}`, rect.x, rect.y, rect.w, rect.h, sample);
    setRooms((previous) => [...previous, room]);
    setSelectedId(room.id);
    pushToast({ severity: 'info', title: 'Room added', detail: `${room.name} drawn. Walk there and record a sample.` });
  };

  const handleRecord = (): void => {
    if (!selected) {
      pushToast({
        severity: 'warning',
        title: 'Select a room first',
        detail: 'Click a room box (or draw one) before recording a zone sample.',
      });
      return;
    }
    if (!latest && currentRssi === null) {
      pushToast({
        severity: 'warning',
        title: 'No live sample yet',
        detail: 'Wait for the SSE stream to deliver a sample, or resume the stream.',
      });
      return;
    }
    const rssi = latest?.rssi ?? currentRssi;
    setRooms((previous) =>
      previous.map((room) =>
        room.id === selected.id
          ? {
              ...room,
              rssi,
              gatewayMs: latest?.gatewayMs ?? null,
              jitterMs: latest?.jitterMs ?? null,
              lossPct: latest?.lossPct ?? null,
              sampledAt: new Date().toISOString(),
              bssid: latest?.bssid ?? null,
              ssid: latest?.ssid ?? null,
              band: latest?.band ?? null,
              linkSpeedMbps: latest?.linkSpeedMbps ?? null,
            }
          : room,
      ),
    );
    pushToast({
      severity: rssi !== null && rssi < -70 ? 'warning' : 'success',
      title: `${selected.name}: ${formatDbm(rssi)}`,
      detail:
        rssi !== null && rssi < -70
          ? `Dead zone recorded · ${latest?.band ?? '—'} GHz · ${latest?.linkSpeedMbps ?? '—'} Mbps. Consider a mesh node or repositioning.`
          : `${latest?.bssid ?? 'BSSID —'} · ${latest?.band ?? '—'} GHz · ${latest?.linkSpeedMbps ?? '—'} Mbps · GW ${formatMs(latest?.gatewayMs ?? null)}.`,
    });
  };

  const handleExportPng = async (): Promise<void> => {
    try {
      await exportHeatmapPng({ rooms, floorplan });
      pushToast({
        severity: 'success',
        title: 'Heatmap PNG exported',
        detail: `${rooms.length} zones rendered with floorplan overlay and signal legend.`,
      });
    } catch (error) {
      pushToast({
        severity: 'critical',
        title: 'Heatmap export failed',
        detail: error instanceof Error ? error.message : String(error),
      });
    }
  };

  const handleDelete = (): void => {
    if (!selected) return;
    setRooms((previous) => previous.filter((room) => room.id !== selected.id));
    setSelectedId(null);
    pushToast({ severity: 'info', title: 'Room removed', detail: `${selected.name} was removed from the heatmap.` });
  };

  const handleRename = (name: string): void => {
    if (!selected) return;
    setRooms((previous) => previous.map((room) => (room.id === selected.id ? { ...room, name } : room)));
  };

  const handleUpload = (file: File): void => {
    if (!file.type.startsWith('image/')) {
      pushToast({ severity: 'warning', title: 'Unsupported file', detail: 'Choose a PNG, JPEG, WebP or GIF floorplan image.' });
      return;
    }
    if (file.size > 1_500_000) {
      pushToast({ severity: 'warning', title: 'Floorplan too large', detail: 'Keep the image under 1.5 MB so it fits in localStorage.' });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setFloorplan(reader.result);
        pushToast({ severity: 'success', title: 'Floorplan loaded', detail: 'The image stays in this browser and is never uploaded.' });
      }
    };
    reader.onerror = () => pushToast({ severity: 'critical', title: 'Could not read image', detail: 'Try a different file.' });
    reader.readAsDataURL(file);
  };

  const clearRooms = (): void => {
    setRooms([]);
    setSelectedId(null);
    pushToast({ severity: 'info', title: 'Heatmap cleared', detail: 'All room boxes were removed from localStorage.' });
  };

  const zones = useMemo(() => [...rooms].sort((a, b) => (a.rssi ?? 99) - (b.rssi ?? 99)), [rooms]);

  return (
    <div className="flex flex-col gap-gutter-md">
      <Card className="flex flex-col gap-gutter-md p-gutter-lg">
        <SectionHeading
          title="Zone RSSI Walk-Test & Signal Heatmap"
          description={
            mode === 'demo'
              ? 'Simulated 5 GHz walk across studio zones. Record samples as you move to repaint the heatmap.'
              : 'Live RSSI / gateway telemetry over SSE. Walk the space, record each room, and expose dead zones.'
          }
          icon="walk"
          badge={
            <Badge tone={telemetry.connected ? 'optimal' : streaming ? 'warning' : 'neutral'}>
              <span className={cn('h-1.5 w-1.5 rounded-full', telemetry.connected ? 'animate-pulse bg-dark-primary' : 'bg-warning')} />
              {telemetry.connected ? 'SSE Live' : streaming ? 'Connecting…' : 'Paused'}
            </Badge>
          }
          actions={
            <>
              <Badge tone="neutral">{telemetry.samples.length} samples</Badge>
              <Button
                size="sm"
                variant="secondary"
                icon={streaming ? 'pause' : 'play'}
                onClick={() => onStreamingChange(!streaming)}
              >
                {streaming ? 'Pause stream' : 'Resume stream'}
              </Button>
              <Button size="sm" variant="primary" icon="location-add" onClick={handleRecord} disabled={!selected}>
                Record Zone Sample
              </Button>
            </>
          }
        />

        <div className="grid grid-cols-2 gap-gutter-md sm:grid-cols-3 lg:grid-cols-6">
          {[
            {
              label: 'Live RSSI',
              value: formatDbm(currentRssi),
              tone: currentRssi !== null && currentRssi < -70 ? 'text-dark-error' : 'text-dark-primary',
            },
            { label: 'Gateway Ping', value: formatMs(latest?.gatewayMs ?? null), tone: 'text-dark-secondary' },
            { label: 'Internet Ping', value: formatMs(latest?.internetMs ?? null), tone: 'text-dark-on-surface' },
            {
              label: 'Jitter',
              value: formatMs(latest?.jitterMs ?? null),
              tone: latest?.jitterMs != null && latest.jitterMs > 10 ? 'text-warning' : 'text-dark-on-surface',
            },
            {
              label: 'Packet Loss',
              value: formatPct(latest?.lossPct ?? null),
              tone: latest?.lossPct != null && latest.lossPct > 2 ? 'text-dark-error' : 'text-dark-primary',
            },
            {
              label: 'Dead Zones',
              value: `${deadZones.length} / ${rooms.length}`,
              tone: deadZones.length > 0 ? 'text-warning' : 'text-dark-primary',
            },
          ].map((metric) => (
            <div
              key={metric.label}
              className="flex flex-col gap-1 rounded border border-dark-outline-variant bg-dark-surface-container-low px-gutter-md py-gutter-sm"
            >
              <span className="font-label text-label-sm uppercase text-dark-on-surface-variant">{metric.label}</span>
              <span className={cn('font-mono text-mono-md tabular-nums', metric.tone)}>{metric.value}</span>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-gutter-sm rounded border border-dark-outline-variant bg-dark-surface-container-low px-gutter-md py-gutter-sm">
          <div className="flex flex-wrap items-center gap-gutter-md font-mono text-mono-sm tabular-nums text-dark-on-surface-variant">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-dark-secondary" />
              Active BSSID <span className="text-dark-on-surface">{latest?.bssid ?? '—'}</span>
            </span>
            <span>{latest?.ssid ?? '—'}</span>
            <span>{latest?.band ? `${latest.band} GHz` : '—'}</span>
            <span>{latest?.linkSpeedMbps ? `${latest.linkSpeedMbps} Mbps` : '—'}</span>
          </div>
          <Badge tone={roams > 0 ? 'info' : 'neutral'}>{roams} roam{roams === 1 ? '' : 's'} observed</Badge>
        </div>

        <TimeSeriesChart samples={telemetry.samples} />
        {telemetry.error ? <p className="font-mono text-mono-sm text-warning">{telemetry.error}</p> : null}
      </Card>


      <Card className="flex flex-col gap-gutter-md p-gutter-lg">
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
          <div>
            <h3 className="font-title text-title-md text-dark-on-surface">Interactive 2D Signal Heatmap</h3>
            <p className="font-body text-body-sm text-dark-on-surface-variant">
              Average {formatDbm(averageRssi)} · Weakest {weakest ? `${weakest.name} (${formatDbm(weakest.rssi)})` : '—'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-gutter-sm">
            {selected ? (
              <input
                value={selected.name}
                onChange={(event) => handleRename(event.target.value)}
                className="w-44 rounded border border-dark-outline-variant bg-dark-surface-container-low px-gutter-sm py-1 font-body text-body-sm text-dark-on-surface focus:border-dark-secondary focus:outline-none"
                aria-label="Selected room name"
              />
            ) : null}
            <Button size="sm" variant="secondary" icon="trash" onClick={handleDelete} disabled={!selected}>
              Delete room
            </Button>
            <Button size="sm" variant="secondary" icon="download" onClick={() => void handleExportPng()}>
              Export Heatmap PNG
            </Button>
            <Button size="sm" variant="ghost" onClick={clearRooms} disabled={rooms.length === 0}>
              Clear all
            </Button>
          </div>
        </div>

        <Heatmap
          rooms={rooms}
          selectedId={selectedId}
          drawing={drawing}
          floorplan={floorplan}
          onDrawingChange={setDrawing}
          onSelect={setSelectedId}
          onAddRoom={handleAddRoom}
          onUploadFloorplan={handleUpload}
          onClearFloorplan={() => setFloorplan(null)}
        />
      </Card>

      <Card className="overflow-hidden">
        <div className="flex items-center justify-between border-b border-dark-outline-variant px-gutter-lg py-gutter-md">
          <h3 className="font-title text-title-md text-dark-on-surface">Recorded Zone Samples</h3>
          <span className="font-mono text-mono-sm text-dark-on-surface-variant">
            {roomsHydrated ? `${measured.length} measured of ${rooms.length}` : 'loading…'}
          </span>
        </div>
        {zones.length === 0 ? (
          <div className="p-gutter-lg">
            <EmptyState
              icon="map"
              title="No zones yet"
              detail="Draw a room box on the heatmap, walk into it, then press “Record Zone Sample” to capture the live RSSI."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-dark-outline-variant bg-dark-surface-container-low">
                  {['Room', 'RSSI', 'BSSID / Band', 'Link', 'Gateway', 'Jitter', 'Loss', 'Verdict', 'Sampled'].map((label, index) => (
                    <th
                      key={label}
                      scope="col"
                      className={cn(
                        'px-gutter-md py-gutter-sm font-label text-label-sm uppercase text-dark-on-surface-variant',
                        index >= 6 && 'text-right',
                      )}
                    >
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-dark-outline-variant">
                {zones.map((room) => {
                  const tone = heatTone(room.rssi);
                  return (
                    <tr
                      key={room.id}
                      onClick={() => setSelectedId(room.id)}
                      className={cn(
                        'cursor-pointer transition-colors hover:bg-dark-surface-container-high',
                        room.id === selectedId && 'bg-dark-surface-container-high',
                      )}
                    >
                      <td className="px-gutter-md py-gutter-sm font-body text-body-md text-dark-on-surface">{room.name}</td>
                      <td className={cn('px-gutter-md py-gutter-sm font-mono text-mono-md tabular-nums', tone.text)}>{formatDbm(room.rssi)}</td>
                      <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm tabular-nums text-dark-on-surface-variant">
                        <span className="block text-dark-on-surface">{room.bssid ?? '—'}</span>
                        <span>{room.band ? `${room.band} GHz` : '—'}</span>
                      </td>
                      <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm tabular-nums text-dark-secondary">
                        {room.linkSpeedMbps ? `${room.linkSpeedMbps} Mbps` : '—'}
                      </td>
                      <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm tabular-nums text-dark-secondary">{formatMs(room.gatewayMs)}</td>
                      <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm tabular-nums text-dark-on-surface-variant">{formatMs(room.jitterMs)}</td>
                      <td className="px-gutter-md py-gutter-sm text-right font-mono text-mono-sm tabular-nums text-dark-on-surface-variant">{formatPct(room.lossPct)}</td>
                      <td className="px-gutter-md py-gutter-sm text-right">
                        <Badge tone={tone.label === 'Strong' ? 'optimal' : tone.label === 'Fair' ? 'warning' : 'critical'}>{tone.label}</Badge>
                      </td>
                      <td className="px-gutter-md py-gutter-sm text-right font-mono text-mono-sm tabular-nums text-dark-on-surface-variant">
                        {room.sampledAt ? relativeTime(room.sampledAt) : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <div className="flex items-start gap-gutter-sm rounded border border-dark-secondary/20 bg-dark-secondary-container/10 p-gutter-md">
        <Icon name="info" size={16} className="mt-0.5 shrink-0 text-dark-secondary" />
        <p className="font-body text-body-sm text-dark-on-surface-variant">
          The walk-test uses the SSE stream (`/api/stream`) for one short ping burst per tick, so it will not disturb throughput tests.
          For meaningful dead-zone detection, pause downloads and keep the laptop at seated height while walking.
        </p>
      </div>
    </div>
  );
}

