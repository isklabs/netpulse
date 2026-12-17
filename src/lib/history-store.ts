import { randomUUID } from 'node:crypto';
import { mutateStore, readStore } from './store';
import type {
  HealthComparison,
  OptimizationReport,
  ScanResult,
  Snapshot,
  SnapshotDiagnostics,
  SpeedDiagnostics,
} from './types';

interface HistoryStore {
  snapshots: Snapshot[];
}

const STORE_FILE = 'history.json';
const MAX_SNAPSHOTS = 50;

export function buildSnapshot(
  scan: ScanResult,
  report: OptimizationReport,
  diagnostics: SpeedDiagnostics | null,
  label: string,
  gatewayIp: string | null = null,
): Snapshot {
  const own = scan.accessPoints.find((ap) => ap.connected);
  const summary: SnapshotDiagnostics | null = diagnostics
    ? {
        gatewayMs: diagnostics.gateway?.avgMs ?? null,
        internetMs: diagnostics.internet?.avgMs ?? null,
        lossPct: diagnostics.internet?.lossPct ?? null,
        jitterMs: diagnostics.internet?.jitterMs ?? null,
        dnsMs: diagnostics.dns.find((entry) => entry.isSystem)?.medianMs ?? null,
        bufferbloatGrade: diagnostics.bufferbloat.grade,
        mtu: diagnostics.mtu,
        captivePortalDetected: diagnostics.captivePortal.detected,
        connectionKind: diagnostics.connectionKind,
        gatewayIp: diagnostics.gatewayIp,
      }
    : null;

  return {
    id: randomUUID(),
    createdAt: new Date().toISOString(),
    label: label.slice(0, 80) || `${report.healthLabel} snapshot`,
    mode: scan.source,
    gatewayIp,
    analysis: {
      healthScore: report.healthScore,
      best24Channel: report.best24.channel,
      best5Channel: report.best5.channel,
      best5Width: report.best5.widthMhz,
      securityGrade: report.security.grade,
      issueCount: report.issues.length,
      gatewayMs: summary?.gatewayMs ?? null,
      internetMs: summary?.internetMs ?? null,
      lossPct: summary?.lossPct ?? null,
      ssid: scan.interface?.ssid ?? own?.ssid ?? null,
      bssid: scan.interface?.bssid ?? own?.bssid ?? null,
      rssi: report.currentRssi,
      accessPointCount: scan.accessPoints.length,
    },
    accessPoints: scan.accessPoints,
    diagnosticsSummary: summary,
  };
}

export async function listSnapshots(): Promise<Snapshot[]> {
  const store = await readStore<HistoryStore>(STORE_FILE, { snapshots: [] });
  return store.snapshots.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

export async function saveSnapshot(snapshot: Snapshot): Promise<Snapshot[]> {
  const store = await mutateStore<HistoryStore>(STORE_FILE, { snapshots: [] }, (current) => {
    const snapshots = [snapshot, ...current.snapshots]
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .slice(0, MAX_SNAPSHOTS);
    return { snapshots };
  });
  return store.snapshots;
}

export async function deleteSnapshot(id: string): Promise<Snapshot[]> {
  const store = await mutateStore<HistoryStore>(STORE_FILE, { snapshots: [] }, (current) => ({
    snapshots: current.snapshots.filter((snapshot) => snapshot.id !== id),
  }));
  return store.snapshots;
}

/**
 * Compare two snapshots (defaults: latest two) and quantify the change in WiFi
 * health, RSSI, latency and issue count.
 */
export async function compareSnapshots(beforeId?: string, afterId?: string): Promise<HealthComparison> {
  const snapshots = await listSnapshots();
  if (snapshots.length < 2) {
    return {
      before: null,
      after: snapshots[0] ?? null,
      deltas: null,
      verdict: 'Save at least two snapshots (before and after router changes) to unlock the comparison.',
    };
  }
  const after = (afterId ? snapshots.find((snapshot) => snapshot.id === afterId) : snapshots[0]) ?? snapshots[0] ?? null;
  const before =
    (beforeId ? snapshots.find((snapshot) => snapshot.id === beforeId) : snapshots[1]) ?? snapshots[1] ?? null;
  if (!before || !after || before.id === after.id) {
    return { before, after, deltas: null, verdict: 'Select two distinct snapshots to compare.' };
  }

  const delta = (a: number | null, b: number | null): number | null => (a === null || b === null ? null : Math.round((a - b) * 10) / 10);
  const deltas = {
    healthScore: after.analysis.healthScore - before.analysis.healthScore,
    rssi: delta(after.analysis.rssi, before.analysis.rssi) ?? 0,
    gatewayMs: delta(after.analysis.gatewayMs, before.analysis.gatewayMs),
    internetMs: delta(after.analysis.internetMs, before.analysis.internetMs),
    lossPct: delta(after.analysis.lossPct, before.analysis.lossPct),
    issueCount: after.analysis.issueCount - before.analysis.issueCount,
  };
  const verdict =
    deltas.healthScore >= 5
      ? `Improved by ${deltas.healthScore} points after the change. Keep this configuration.`
      : deltas.healthScore <= -5
        ? `Regressed by ${Math.abs(deltas.healthScore)} points. Revert or re-check the channel/security changes.`
        : 'Health is stable. Try moving the AP or narrowing 2.4 GHz if you wanted a bigger gain.';
  return { before, after, deltas, verdict };
}
