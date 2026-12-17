export function cn(...values: Array<string | false | null | undefined>): string {
  return values.filter(Boolean).join(' ');
}

export type SemanticTone = 'optimal' | 'warning' | 'critical' | 'info' | 'neutral' | 'cyan';

export const TONE_BADGE: Record<SemanticTone, string> = {
  optimal: 'bg-dark-primary-container text-dark-on-primary-container',
  warning: 'bg-dark-surface-container-high text-warning border border-warning/30',
  critical: 'bg-dark-error-container text-dark-on-error-container',
  info: 'bg-dark-surface-container-high text-dark-secondary border border-dark-secondary/30',
  neutral: 'bg-dark-surface-container-high text-dark-on-surface-variant border border-dark-outline-variant',
  cyan: 'bg-dark-secondary-container text-dark-on-secondary-container',
};

export const TONE_DOT: Record<SemanticTone, string> = {
  optimal: 'bg-dark-primary',
  warning: 'bg-warning',
  critical: 'bg-dark-error',
  info: 'bg-dark-secondary',
  neutral: 'bg-dark-on-surface-variant',
  cyan: 'bg-dark-secondary',
};

export const TONE_TEXT: Record<SemanticTone, string> = {
  optimal: 'text-dark-primary',
  warning: 'text-warning',
  critical: 'text-dark-error',
  info: 'text-dark-secondary',
  neutral: 'text-dark-on-surface-variant',
  cyan: 'text-dark-secondary',
};

export function severityTone(severity: 'critical' | 'warning' | 'info'): SemanticTone {
  return severity;
}

export function rssiTone(rssi: number | null): SemanticTone {
  if (rssi === null) return 'neutral';
  if (rssi >= -60) return 'optimal';
  if (rssi >= -70) return 'warning';
  return 'critical';
}

export function rssiLabel(rssi: number | null): string {
  if (rssi === null) return 'Unknown';
  if (rssi >= -50) return 'Excellent';
  if (rssi >= -60) return 'Strong';
  if (rssi >= -67) return 'Good';
  if (rssi >= -70) return 'Fair';
  if (rssi >= -78) return 'Weak';
  return 'Dead zone';
}

export function rssiHex(rssi: number | null): string {
  if (rssi === null) return '#94A3B8';
  if (rssi >= -60) return '#10B981';
  if (rssi >= -70) return '#F59E0B';
  return '#F43F5E';
}

export function healthTone(score: number): SemanticTone {
  if (score >= 85) return 'optimal';
  if (score >= 70) return 'info';
  if (score >= 50) return 'warning';
  return 'critical';
}

export function healthHex(score: number): string {
  if (score >= 85) return '#10B981';
  if (score >= 70) return '#06B6D4';
  if (score >= 50) return '#F59E0B';
  return '#F43F5E';
}

export function formatMs(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined) return '—';
  return `${value.toFixed(digits)} ms`;
}

export function formatDbm(value: number | null | undefined): string {
  if (value === null || value === undefined) return '—';
  return `${value} dBm`;
}

export function formatMbps(value: number | null | undefined): string {
  if (value === null || value === undefined) return '—';
  return value >= 1000 ? `${(value / 1000).toFixed(2)} Gbps` : `${value} Mbps`;
}

export function formatBytes(value: number | null | undefined): string {
  if (value === null || value === undefined) return '—';
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  if (value < 1024 * 1024 * 1024) return `${(value / (1024 * 1024)).toFixed(1)} MB`;
  return `${(value / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function formatPct(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined) return '—';
  return `${value.toFixed(digits)}%`;
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function relativeTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const diff = Date.now() - Date.parse(iso);
  if (!Number.isFinite(diff)) return '—';
  if (diff < 60_000) return 'just now';
  if (diff < 3600_000) return `${Math.floor(diff / 60_000)}m ago`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3600_000)}h ago`;
  return `${Math.floor(diff / 86_400_000)}d ago`;
}

export function uniiLabel(channel: number): string {
  if (channel >= 36 && channel <= 48) return 'UNII-1';
  if (channel >= 52 && channel <= 64) return 'UNII-2A';
  if (channel >= 100 && channel <= 144) return 'UNII-2C';
  if (channel >= 149 && channel <= 165) return 'UNII-3';
  if (channel <= 14) return 'ISM 2.4 GHz';
  return 'UNII';
}

export function airtimeFromScore(score: number): { percent: number; label: string } {
  const percent = Math.min(95, Math.max(2, Math.round(100 - score)));
  const label = percent < 20 ? 'Clear' : percent < 45 ? 'Moderate' : percent < 70 ? 'Busy' : 'Congested';
  return { percent, label };
}

export function interfaceBandLabel(band: '2.4' | '5' | '6' | null | undefined): string {
  if (band === '2.4') return '2.4 GHz';
  if (band === '5') return '5 GHz';
  if (band === '6') return '6 GHz';
  return '—';
}

export function truncate(value: string, max = 28): string {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}

export function pluralize(count: number, singular: string, plural = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : plural}`;
}
