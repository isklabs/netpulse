import { Resolver } from 'node:dns/promises';
import { classifyConnectionContext, inferInterfaceType } from './connection-context';
import { computeHealthScore } from './optimizer';
import { getPlatformNetworkInfo } from './network-info';
import { pingHost } from './ping';
import { getWifiInterface } from './wifi-scanner';
import { getDataDirStats } from './data-stats';
import { listDiagnosticsHistory } from './diagnostics-store';
import { getStorageBackendStatus, mutateStore, readStore } from './store';
import { analyzeTrend, compareTrendConnections, pruneTrendSamples } from './trend';
import type { CollectorStatus, ConnectionComparisonWindow, DataMode, TrendPayload, TrendSample } from './types';
import { clamp } from './wifi-utils';

interface TrendStore {
  samples: TrendSample[];
  lastRunAt: string | null;
  lastError: string | null;
}

const STORE_FILE = 'trend.json';
const MAX_SAMPLES = 2000;
const MAX_AGE_MS = 7 * 24 * 3600 * 1000;
const EMPTY_STORE: TrendStore = { samples: [], lastRunAt: null, lastError: null };

interface TrendGlobals {
  __netpulseTrendTimer?: NodeJS.Timeout;
  __netpulseTrendRunning?: boolean;
  __netpulseTrendStarted?: boolean;
  __netpulseTrendStartedAt?: string;
  __netpulseTrendNextRunAt?: string;
}

const globals = globalThis as typeof globalThis & TrendGlobals;

export function trendIntervalMinutes(): number {
  const raw = Number.parseInt(process.env.NETPULSE_TREND_INTERVAL_MINUTES ?? '', 10);
  return Number.isFinite(raw) ? clamp(raw, 5, 180) : 30;
}

async function timeDns(servers: string[]): Promise<number | null> {
  if (servers.length === 0) return null;
  try {
    const resolver = new Resolver({ timeout: 1500, tries: 1 });
    resolver.setServers(servers);
    const started = Date.now();
    await resolver.resolve4('wikipedia.org');
    return Date.now() - started;
  } catch {
    return null;
  }
}

/** One lightweight 24h-monitor sample: pings, DNS and score. */
export async function runTrendCheck(): Promise<TrendSample | null> {
  if (globals.__netpulseTrendRunning) return null;
  globals.__netpulseTrendRunning = true;
  try {
    const info = await getPlatformNetworkInfo();
    const [iface, gateway, internet, dnsMs] = await Promise.all([
      getWifiInterface(),
      info.gatewayIp ? pingHost(info.gatewayIp, 3) : Promise.resolve(null),
      pingHost('1.1.1.1', 3),
      timeDns(info.dnsServers.length > 0 ? info.dnsServers : ['1.1.1.1']),
    ]);
    const wifiConnected = iface?.state.toLowerCase() === 'connected';
    const connectionContext = classifyConnectionContext({
      gatewayIp: info.gatewayIp,
      bssid: iface?.bssid ?? null,
      interfaceType: inferInterfaceType({
        interfaceName: info.interfaceName,
        wifiConnected,
        wifiInterfacePresent: iface !== null,
      }),
      wifiScanAvailable: wifiConnected,
    });
    const health = computeHealthScore({
      rssi: iface?.rssi ?? null,
      congestion: 80,
      gatewayMs: gateway?.avgMs ?? null,
      internetMs: internet.avgMs,
      jitterMs: internet.jitterMs,
      packetLossPct: internet.lossPct,
      securityScore: 80,
    });
    const sample: TrendSample = {
      ts: Date.now(),
      gatewayMs: gateway?.avgMs ?? null,
      internetMs: internet.avgMs,
      jitterMs: internet.jitterMs,
      lossPct: internet.lossPct,
      dnsMs,
      healthScore: health.score,
      connectionKind: connectionContext.kind,
      gatewayIp: info.gatewayIp,
      mode: 'live',
      bufferbloatGrade: null,
    };
    await mutateStore<TrendStore>(STORE_FILE, EMPTY_STORE, (store) => ({
      samples: pruneTrendSamples([...store.samples, sample], Date.now(), MAX_AGE_MS, MAX_SAMPLES),
      lastRunAt: new Date().toISOString(),
      lastError: null,
    }));
    return sample;
  } catch (error) {
    await mutateStore<TrendStore>(STORE_FILE, EMPTY_STORE, (store) => ({
      ...store,
      samples: pruneTrendSamples(store.samples, Date.now(), MAX_AGE_MS, MAX_SAMPLES),
      lastError: error instanceof Error ? error.message : String(error),
    })).catch(() => undefined);
    return null;
  } finally {
    globals.__netpulseTrendRunning = false;
  }
}

function scheduleNext(): void {
  if (globals.__netpulseTrendTimer) clearTimeout(globals.__netpulseTrendTimer);
  const intervalMinutes = trendIntervalMinutes();
  globals.__netpulseTrendNextRunAt = new Date(Date.now() + intervalMinutes * 60_000).toISOString();
  const timer = setTimeout(async () => {
    await runTrendCheck();
    scheduleNext();
  }, intervalMinutes * 60_000);
  timer.unref?.();
  globals.__netpulseTrendTimer = timer;
}

/** Start the background 30–60 minute monitor for this Node process (singleton). */
export function startTrendMonitor(): void {
  if (globals.__netpulseTrendStarted) return;
  globals.__netpulseTrendStarted = true;
  globals.__netpulseTrendStartedAt ??= new Date().toISOString();
  scheduleNext();
}

/** Status for the header/trend collector card and disk-usage badge. */
export async function getCollectorStatus(mode: DataMode = 'live'): Promise<CollectorStatus> {
  const [store, stats] = await Promise.all([readStore<TrendStore>(STORE_FILE, EMPTY_STORE), getDataDirStats()]);
  const intervalMinutes = trendIntervalMinutes();
  const samples = pruneTrendSamples(store.samples, Date.now(), MAX_AGE_MS, MAX_SAMPLES);
  const lastSample = samples[samples.length - 1] ?? null;
  const startedAt = globals.__netpulseTrendStartedAt ?? null;
  const lastRunAt = store.lastRunAt;
  const baseForNext = lastRunAt ? Date.parse(lastRunAt) : startedAt ? Date.parse(startedAt) : null;
  return {
    mode,
    active: Boolean(globals.__netpulseTrendStarted),
    intervalMinutes,
    startedAt,
    lastRunAt,
    nextRunAt:
      globals.__netpulseTrendNextRunAt ??
      (baseForNext === null ? null : new Date(baseForNext + intervalMinutes * 60_000).toISOString()),
    sampleCount: samples.length,
    lastSampleAt: lastSample ? new Date(lastSample.ts).toISOString() : null,
    lastError: store.lastError,
    dataDirBytes: stats.bytes,
    dataDirFiles: stats.files,
    dataDirPath: stats.path,
    checkedAt: new Date().toISOString(),
  };
}

export async function runTrendCheckNow(): Promise<TrendPayload> {
  await runTrendCheck();
  return getTrendPayload('live', false);
}

/**
 * Return the persisted 24h series. Starts the scheduled monitor as a side
 * effect so simply opening the dashboard enables background sampling.
 */
export async function getTrendPayload(mode: 'live' | 'demo', allowInitialCheck = true): Promise<TrendPayload> {
  let store = await readStore<TrendStore>(STORE_FILE, { samples: [], lastRunAt: null, lastError: null });
  if (allowInitialCheck && store.samples.length === 0) {
    await runTrendCheck();
    store = await readStore<TrendStore>(STORE_FILE, { samples: [], lastRunAt: null, lastError: null });
  }
  startTrendMonitor();
  const now = Date.now();
  const cutoff = now - 24 * 3600 * 1000;
  const samples = store.samples.filter((sample) => sample.ts >= cutoff);
  const comparisonSamples = pruneTrendSamples(store.samples, now, MAX_AGE_MS, MAX_SAMPLES);
  const allDiagnosticsHistory = await listDiagnosticsHistory().catch(() => []);
  const diagnosticsHistory = allDiagnosticsHistory.filter((record) => record.ts >= now - MAX_AGE_MS);
  const compareWindow = (window: ConnectionComparisonWindow) =>
    compareTrendConnections(comparisonSamples, diagnosticsHistory, { mode: 'live', window, now });
  const connectionComparisons = {
    '1h': compareWindow('1h'),
    '24h': compareWindow('24h'),
    '7d': compareWindow('7d'),
  };
  const intervalMinutes = trendIntervalMinutes();
  return {
    mode,
    intervalMinutes,
    samples,
    analysis: analyzeTrend(samples),
    nextRunAt: store.lastRunAt ? new Date(Date.parse(store.lastRunAt) + intervalMinutes * 60_000).toISOString() : null,
    connectionComparison: connectionComparisons['24h'],
    connectionComparisons,
    storageBackend: mode === 'demo' ? 'demo' : getStorageBackendStatus(),
    diagnosticsHistoryCount: allDiagnosticsHistory.length,
  };
}

