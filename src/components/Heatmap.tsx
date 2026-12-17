'use client';

import { useRef, useState, type PointerEvent as ReactPointerEvent, type ReactElement } from 'react';
import type { WalkRoom } from '@/lib/heatmap';
import { heatTone } from '@/lib/heatmap';
import { Icon } from './icons';
import { Button } from './ui';
import { cn, formatDbm, formatMs, relativeTime } from '@/lib/ui-utils';

interface DraftRect {
  startX: number;
  startY: number;
  currentX: number;
  currentY: number;
}

function normalizeDraft(draft: DraftRect): { x: number; y: number; w: number; h: number } {
  return {
    x: Math.min(draft.startX, draft.currentX),
    y: Math.min(draft.startY, draft.currentY),
    w: Math.abs(draft.currentX - draft.startX),
    h: Math.abs(draft.currentY - draft.startY),
  };
}

export function Heatmap({
  rooms,
  selectedId,
  drawing,
  floorplan,
  onDrawingChange,
  onSelect,
  onAddRoom,
  onUploadFloorplan,
  onClearFloorplan,
}: {
  rooms: WalkRoom[];
  selectedId: string | null;
  drawing: boolean;
  floorplan: string | null;
  onDrawingChange: (next: boolean) => void;
  onSelect: (id: string | null) => void;
  onAddRoom: (rect: { x: number; y: number; w: number; h: number }) => void;
  onUploadFloorplan: (file: File) => void;
  onClearFloorplan: () => void;
}): ReactElement {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [draft, setDraft] = useState<DraftRect | null>(null);

  const toPercent = (event: ReactPointerEvent<HTMLDivElement>): { x: number; y: number } | null => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return null;
    return {
      x: Math.min(100, Math.max(0, ((event.clientX - rect.left) / rect.width) * 100)),
      y: Math.min(100, Math.max(0, ((event.clientY - rect.top) / rect.height) * 100)),
    };
  };

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (!drawing) {
      if (event.target === event.currentTarget) onSelect(null);
      return;
    }
    const point = toPercent(event);
    if (!point) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    setDraft({ startX: point.x, startY: point.y, currentX: point.x, currentY: point.y });
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (!draft) return;
    const point = toPercent(event);
    if (!point) return;
    setDraft({ ...draft, currentX: point.x, currentY: point.y });
  };

  const handlePointerUp = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (!draft) return;
    const point = toPercent(event);
    const finished = point ? { ...draft, currentX: point.x, currentY: point.y } : draft;
    const rect = normalizeDraft(finished);
    setDraft(null);
    if (rect.w >= 5 && rect.h >= 5) {
      onAddRoom(rect);
      onDrawingChange(false);
    }
  };

  const draftRect = draft ? normalizeDraft(draft) : null;

  return (
    <div className="flex flex-col gap-gutter-sm">
      <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
        <div className="flex flex-wrap items-center gap-gutter-sm">
          <Button
            size="sm"
            variant={drawing ? 'primary' : 'secondary'}
            icon="location-add"
            onClick={() => onDrawingChange(!drawing)}
          >
            {drawing ? 'Drawing… drag a box' : 'Draw Room'}
          </Button>
          <Button size="sm" variant="secondary" icon="image" onClick={() => fileInputRef.current?.click()}>
            {floorplan ? 'Replace floorplan' : 'Upload floorplan'}
          </Button>
          {floorplan ? (
            <Button size="sm" variant="ghost" icon="trash" onClick={onClearFloorplan}>
              Remove image
            </Button>
          ) : null}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) onUploadFloorplan(file);
              event.target.value = '';
            }}
          />
        </div>
        <div className="flex flex-wrap items-center gap-gutter-md font-body text-body-sm text-dark-on-surface-variant">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500/60" /> Strong ≥ -60
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-amber-500/60" /> Fair -60…-70
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-rose-500/60" /> Dead zone &lt; -70
          </span>
        </div>
      </div>

      <div
        ref={containerRef}
        className={cn(
          'heatmap-grid relative aspect-[16/9] min-h-[280px] w-full touch-none select-none overflow-hidden rounded border border-dark-outline-variant bg-dark-surface-container-low',
          drawing && 'cursor-crosshair border-dark-secondary/60',
        )}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={() => setDraft(null)}
        role="application"
        aria-label="Interactive signal heatmap. Draw room boxes and record samples."
      >
        {floorplan ? (
          <img src={floorplan} alt="User supplied floorplan" className="pointer-events-none absolute inset-0 h-full w-full object-contain opacity-60" />
        ) : (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <p className="rounded bg-dark-surface-container/80 px-gutter-md py-gutter-xs font-mono text-mono-sm text-dark-on-surface-variant">
              Upload a floorplan or draw rooms directly on this grid
            </p>
          </div>
        )}

        {rooms.map((room) => {
          const tone = heatTone(room.rssi);
          const isSelected = room.id === selectedId;
          return (
            <button
              key={room.id}
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                if (!drawing) onSelect(room.id);
              }}
              className={cn(
                'absolute flex flex-col items-start justify-between gap-1 overflow-hidden rounded border px-2 py-1.5 text-left backdrop-blur-sm transition-all duration-200',
                tone.bg,
                tone.border,
                isSelected && 'ring-2 ring-dark-secondary ring-offset-2 ring-offset-dark-surface-container',
                drawing ? 'pointer-events-none' : 'hover:brightness-125',
              )}
              style={{ left: `${room.x}%`, top: `${room.y}%`, width: `${room.w}%`, height: `${room.h}%` }}
              title={`${room.name} · ${room.rssi ?? '—'} dBm · ${room.ssid ?? '—'} ${room.bssid ?? ''} · ${room.sampledAt ? relativeTime(room.sampledAt) : 'not measured'}`}
            >
              <span className="line-clamp-2 font-title text-[12px] font-semibold leading-tight text-dark-on-surface">{room.name}</span>
              <span className={cn('font-mono text-[12px] font-semibold tabular-nums', tone.text)}>
                {room.rssi !== null ? formatDbm(room.rssi) : 'Not sampled'}
              </span>
              {room.gatewayMs !== null ? (
                <span className="font-mono text-[10px] tabular-nums text-dark-on-surface-variant">
                  {room.band ? `${room.band} GHz · ` : ''}
                  {room.linkSpeedMbps ? `${room.linkSpeedMbps} Mbps` : `GW ${formatMs(room.gatewayMs)}`}
                </span>
              ) : null}
            </button>
          );
        })}

        {draftRect ? (
          <div
            className="pointer-events-none absolute rounded border-2 border-dashed border-dark-secondary bg-dark-secondary/10"
            style={{ left: `${draftRect.x}%`, top: `${draftRect.y}%`, width: `${draftRect.w}%`, height: `${draftRect.h}%` }}
          />
        ) : null}
      </div>

      <p className="flex items-center gap-gutter-xs font-body text-body-sm text-dark-on-surface-variant">
        <Icon name="info" size={14} className="shrink-0" />
        Select a room, walk there, then hit “Record Zone Sample”. Rooms and floorplans stay in this browser (localStorage).
      </p>
    </div>
  );
}

