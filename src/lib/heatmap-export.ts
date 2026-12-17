import { heatTone, type WalkRoom } from './heatmap';
import { formatDbm, formatMs } from './ui-utils';

export interface HeatmapPngOptions {
  rooms: WalkRoom[];
  floorplan: string | null;
  fileName?: string;
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = src;
  });
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  if (ctx.measureText(text).width <= maxWidth) return [text];
  const words = text.split(' ');
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (ctx.measureText(next).width > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = next;
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, 2);
}

/** Render the floorplan + room heatmap + legend into a downloadable PNG. */
export async function exportHeatmapPng(options: HeatmapPngOptions): Promise<void> {
  const width = 1600;
  const height = 1000;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D is unavailable in this browser.');

  ctx.fillStyle = '#0B0F17';
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = '#F1F5F9';
  ctx.font = '700 34px Inter, sans-serif';
  ctx.fillText('NetPulse Telemetry · WiFi Signal Heatmap', 60, 64);
  ctx.fillStyle = '#94A3B8';
  ctx.font = '500 17px "JetBrains Mono", monospace';
  ctx.fillText(new Date().toLocaleString(), 60, 92);

  if (options.floorplan) {
    const image = await loadImage(options.floorplan);
    if (image) {
      ctx.globalAlpha = 0.35;
      const scale = Math.min((width - 120) / image.width, (height - 220) / image.height);
      const drawWidth = image.width * scale;
      const drawHeight = image.height * scale;
      ctx.drawImage(image, (width - drawWidth) / 2, 130, drawWidth, drawHeight - 40);
      ctx.globalAlpha = 1;
    }
  }

  const plotX = 60;
  const plotY = 130;
  const plotW = width - 120;
  const plotH = height - 270;

  ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
  ctx.lineWidth = 1;
  for (let x = plotX; x <= plotX + plotW; x += 50) {
    ctx.beginPath();
    ctx.moveTo(x, plotY);
    ctx.lineTo(x, plotY + plotH);
    ctx.stroke();
  }
  for (let y = plotY; y <= plotY + plotH; y += 50) {
    ctx.beginPath();
    ctx.moveTo(plotX, y);
    ctx.lineTo(plotX + plotW, y);
    ctx.stroke();
  }

  for (const room of options.rooms) {
    const x = plotX + (room.x / 100) * plotW;
    const y = plotY + (room.y / 100) * plotH;
    const w = (room.w / 100) * plotW;
    const h = (room.h / 100) * plotH;
    const tone = heatTone(room.rssi);
    ctx.fillStyle = `${tone.hex}33`;
    ctx.strokeStyle = tone.hex;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 10);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#F1F5F9';
    ctx.font = '600 16px Inter, sans-serif';
    const lines = wrapText(ctx, room.name, w - 24);
    lines.forEach((line, index) => ctx.fillText(line, x + 12, y + 26 + index * 20));

    ctx.fillStyle = tone.hex;
    ctx.font = '700 20px "JetBrains Mono", monospace';
    ctx.fillText(room.rssi !== null ? formatDbm(room.rssi) : 'not sampled', x + 12, y + 66);
    ctx.fillStyle = '#94A3B8';
    ctx.font = '500 13px "JetBrains Mono", monospace';
    const roam = [room.band ? `${room.band} GHz` : null, room.linkSpeedMbps ? `${room.linkSpeedMbps} Mbps` : null, room.bssid ? room.bssid.slice(-8) : null]
      .filter(Boolean)
      .join(' · ');
    if (roam) ctx.fillText(roam, x + 12, y + 88);
    if (room.gatewayMs !== null) ctx.fillText(`GW ${formatMs(room.gatewayMs)}`, x + 12, y + 106);
  }

  const legendY = height - 92;
  const items = [
    { label: 'Strong ≥ -60 dBm', color: '#10B981' },
    { label: 'Fair -60…-70 dBm', color: '#F59E0B' },
    { label: 'Dead zone < -70 dBm', color: '#F43F5E' },
    { label: 'Unmeasured', color: '#64748B' },
  ];
  let legendX = 60;
  ctx.font = '500 15px "JetBrains Mono", monospace';
  for (const item of items) {
    ctx.fillStyle = item.color;
    ctx.fillRect(legendX, legendY - 12, 14, 14);
    ctx.fillStyle = '#94A3B8';
    ctx.fillText(item.label, legendX + 22, legendY);
    legendX += 250;
  }
  ctx.fillStyle = '#64748B';
  ctx.font = '500 13px "JetBrains Mono", monospace';
  ctx.fillText(`${options.rooms.length} zones · generated locally · no credentials or WAN secrets included`, 60, height - 36);

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('Could not render the heatmap PNG.');
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = options.fileName ?? `netpulse-heatmap-${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 16)}.png`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
