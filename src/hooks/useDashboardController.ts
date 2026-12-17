'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ApiClientError,
  apiGet,
  compareHistory,
  loadCollectorStatus,
  loadConnectionContext,
  loadDiagnostics,
  loadHistory,
  loadPreflight,
  loadRouterContext,
  loadSavedNetworks,
  loadScan,
  loadSecurity,
  loadTrend,
  resetGatewayBaseline,
  revealPassword,
  runRouterDryRun,
  runTrendCheck,
  saveSnapshot as saveSnapshotApi,
} from '@/lib/client-api';
import type {
  DiagnosticsResponse,
  HistoryResponse,
  RouterActionResult,
  RouterContextResponse,
  ScanResponse,
  SecurityResponse,
} from '@/lib/client-api';
import { useLocalStorageState } from '@/hooks/useLocalStorageState';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';
import { useTelemetryStream, type TelemetryStreamState } from '@/hooks/useTelemetryStream';
import { useToasts, type ToastItem } from '@/hooks/useToasts';
import { connectionKindLabel, isDisconnectedConnectionContext } from '@/lib/connection-context';
import { analyzeScan } from '@/lib/optimizer';
import { broadcastTabSync, getTabId, subscribeTabSync } from '@/lib/tab-sync';
import {
  DEFAULT_FIVEG_PROFILE,
  resolveFiveGhzProfile,
  type FiveGhzProfileId,
} from '@/lib/regulatory';
import type {
  CollectorStatus,
  ConnectionContext,
  DataMode,
  HealthComparison,
  LanScanResult,
  OptimizationReport,
  PreflightResult,
  SavedNetworksResult,
  TrendPayload,
} from '@/lib/types';

export type DashboardTab = '5ghz' | '24ghz' | 'walktest' | 'lan' | 'diagnostics';

function connectionContextKey(context: ConnectionContext): string {
  return [
    context.kind,
    context.gatewayIp ?? '',
    context.interfaceType,
    context.wifiScanAvailable ? '1' : '0',
    context.bssid ?? '',
  ].join('|');
}

const CONTEXT_POLL_MS = 15_000;
const CONTEXT_POLL_MAX_BACKOFF_MS = 120_000;
const CONTEXT_BACKOFF_JITTER_RATIO = 0.15;
const INSTANT_CHECK_DEBOUNCE_MS = 300;
const TRANSIENT_CONTEXT_GRACE_MS = 2_000;

function withBackoffJitter(delayMs: number, random: () => number = Math.random): number {
  const jitter = delayMs * CONTEXT_BACKOFF_JITTER_RATIO;
  return Math.max(0, Math.round(delayMs - jitter + random() * jitter * 2));
}

function isAbortError(error: unknown): boolean {
  if (error instanceof Error) return error.name === 'AbortError';
  if (typeof error === 'object' && error !== null && 'name' in error) {
    const name = (error as { name?: unknown }).name;
    return name === 'AbortError';
  }
  return false;
}

export type BusyKey =
  | 'scan'
  | 'preflight'
  | 'quick'
  | 'full'
  | 'lan'
  | 'router'
  | 'dryRun'
  | 'security'
  | 'resetMac'
  | 'trend'
  | 'passwords'
  | 'snapshot'
  | 'compare';

export interface DashboardController {
  mode: DataMode;
  activeTab: DashboardTab;
  setActiveTab: (tab: DashboardTab) => void;
  setMode: (mode: DataMode) => void;
  streaming: boolean;
  setStreaming: (streaming: boolean) => void;
  hasUnexportedLiveData: boolean;
  isOffline: boolean;
  rateLimitNotice: string | null;
  scanData: ScanResponse | null;
  report: OptimizationReport | null;
  connectionContext: ConnectionContext | null;
  fiveGhzProfile: FiveGhzProfileId;
  setFiveGhzProfile: (profile: FiveGhzProfileId) => void;
  diagnostics: DiagnosticsResponse | null;
  preflight: PreflightResult | null;
  lan: LanScanResult | null;
  history: HistoryResponse | null;
  comparison: HealthComparison | null;
  routerContext: RouterContextResponse | null;
  routerResult: RouterActionResult | null;
  security: SecurityResponse | null;
  trend: TrendPayload | null;
  passwords: SavedNetworksResult | null;
  revealedPasswords: Record<string, string | null>;
  revealingName: string | null;
  collector: CollectorStatus | null;
  adapterId: string;
  setAdapterId: (id: string) => void;
  checklistOverrides: Record<string, boolean>;
  toggleCheck: (id: string, checked: boolean) => void;
  busy: Record<BusyKey, boolean>;
  telemetry: TelemetryStreamState;
  toasts: ToastItem[];
  dismissToast: (id: string) => void;
  pushToast: (toast: Omit<ToastItem, 'id' | 'ts'>) => void;
  notificationPermission: NotificationPermission | 'unsupported';
  requestNotifications: () => void;
  scanRssi: number | null;
  actions: {
    scan: () => void;
    runQuickDiagnostics: () => void;
    runFullDiagnostics: () => void;
    rescanLan: () => void;
    reloadRouter: () => void;
    runDryRun: () => void;
    runSecurity: () => void;
    resetMac: () => void;
    runTrend: () => void;
    refreshTrend: () => void;
    loadPasswords: () => void;
    revealSavedPassword: (name: string) => void;
    forgetSavedPassword: (name: string) => void;
    saveSnapshot: () => void;
    compareSnapshots: (beforeId: string, afterId: string) => void;
    refreshPreflight: () => void;
    markLiveDataExported: () => void;
    cancelDiagnostics: () => void;
  };
}

export function useDashboardController(options: { initialMode?: DataMode } = {}): DashboardController {
  const [mode, setMode] = useState<DataMode>(options.initialMode ?? 'live');
  const [activeTab, setActiveTab] = useState<DashboardTab>('5ghz');
  const [streaming, setStreaming] = useState(true);
  const [storedFiveGhzProfile, setStoredFiveGhzProfile] = useLocalStorageState<string>(
    'netpulse.fiveghz-profile.v1',
    DEFAULT_FIVEG_PROFILE,
  );
  const fiveGhzProfile = resolveFiveGhzProfile(storedFiveGhzProfile);
  const [scanData, setScanData] = useState<ScanResponse | null>(null);
  const [diagnostics, setDiagnostics] = useState<DiagnosticsResponse | null>(null);
  const [hasUnexportedLiveData, setHasUnexportedLiveData] = useState(false);
  const [rateLimitNotice, setRateLimitNotice] = useState<string | null>(null);
  const [preflight, setPreflight] = useState<PreflightResult | null>(null);
  const [lan, setLan] = useState<LanScanResult | null>(null);
  const [history, setHistory] = useState<HistoryResponse | null>(null);
  const [comparison, setComparison] = useState<HealthComparison | null>(null);
  const [routerContext, setRouterContext] = useState<RouterContextResponse | null>(null);
  const [routerResult, setRouterResult] = useState<RouterActionResult | null>(null);
  const [liveConnectionContext, setLiveConnectionContext] = useState<ConnectionContext | null>(null);
  const [security, setSecurity] = useState<SecurityResponse | null>(null);
  const [trend, setTrend] = useState<TrendPayload | null>(null);
  const [collector, setCollector] = useState<CollectorStatus | null>(null);
  const [passwords, setPasswords] = useState<SavedNetworksResult | null>(null);
  const [revealedPasswords, setRevealedPasswords] = useState<Record<string, string | null>>({});
  const [revealingName, setRevealingName] = useState<string | null>(null);
  const [adapterId, setAdapterId] = useState('');
  const [checklistOverrides, setChecklistOverrides] = useLocalStorageState<Record<string, boolean>>(
    'netpulse.checklist.v1',
    {},
  );
  const [busy, setBusy] = useState<Record<BusyKey, boolean>>({
    scan: false,
    preflight: false,
    quick: false,
    full: false,
    lan: false,
    router: false,
    dryRun: false,
    security: false,
    resetMac: false,
    trend: false,
    passwords: false,
    snapshot: false,
    compare: false,
  });

  const { toasts, push, dismiss, notificationPermission, requestNotifications } = useToasts();
  const telemetry = useTelemetryStream(mode, streaming, 2500);
  const modeRef = useRef<DataMode>(mode);
  modeRef.current = mode;
  const profileRef = useRef<FiveGhzProfileId>(fiveGhzProfile);
  profileRef.current = fiveGhzProfile;
  const scanSequence = useRef(0);
  const seenAlerts = useRef<Map<string, number>>(new Map());
  const seenSecurity = useRef<Set<string>>(new Set());
  const seenLan = useRef<Set<string>>(new Set());
  const connectionContextRef = useRef<ConnectionContext | null>(null);
  const diagnosticsControllers = useRef<Map<BusyKey, AbortController>>(new Map());
  const browserOnline = useOnlineStatus();
  const isOffline = !browserOnline;
  const onlineRef = useRef(browserOnline);
  onlineRef.current = browserOnline;
  const ensureOnline = useCallback((targetMode: DataMode): boolean => targetMode !== 'live' || onlineRef.current, []);

  const markBusy = useCallback((key: BusyKey, value: boolean) => {
    setBusy((previous) => (previous[key] === value ? previous : { ...previous, [key]: value }));
  }, []);

  const toastError = useCallback(
    (title: string, error: unknown) => {
      push({ severity: 'critical', title, detail: error instanceof Error ? error.message : String(error) });
    },
    [push],
  );

  const setFiveGhzProfile = useCallback(
    (profile: FiveGhzProfileId): void => {
      setStoredFiveGhzProfile(profile);
      push({
        severity: 'info',
        title: '5 GHz regulatory profile updated',
        detail: `${profile} applied at runtime. Channel, width, router plan and Huawei preview now use this profile.`,
      });
    },
    [push, setStoredFiveGhzProfile],
  );

  const report = useMemo<OptimizationReport | null>(() => {
    if (!scanData) return null;
    const data = diagnostics?.diagnostics;
    return analyzeScan(scanData.scan, {
      gatewayMs: data?.gateway?.avgMs ?? null,
      internetMs: data?.internet?.avgMs ?? null,
      jitterMs: data?.internet?.jitterMs ?? null,
      packetLossPct: data?.internet?.lossPct ?? null,
      dnsMs: data?.dns.find((entry) => entry.isSystem)?.medianMs ?? null,
      bufferbloatGrade: data?.bufferbloat.grade ?? null,
      fiveGhzProfile,
    });
  }, [scanData, diagnostics, fiveGhzProfile]);

  const scanRssi = report?.currentRssi ?? scanData?.scan.interface?.rssi ?? null;
  const connectionContext: ConnectionContext | null =
    liveConnectionContext ?? routerContext?.connectionContext ?? scanData?.connectionContext ?? null;
  connectionContextRef.current = connectionContext;

  const refreshPreflight = useCallback(async (): Promise<void> => {
    markBusy('preflight', true);
    try {
      const data = await loadPreflight('live');
      setPreflight(data);
    } catch (error) {
      toastError('Preflight failed', error);
    } finally {
      markBusy('preflight', false);
    }
  }, [markBusy, toastError]);

  const runDiagnostics = useCallback(
    async (targetMode: DataMode, full: boolean, quick: boolean, expectedSequence?: number): Promise<void> => {
      if (!ensureOnline(targetMode)) return;
      const key: BusyKey = full ? 'full' : 'quick';
      const previousController = diagnosticsControllers.current.get(key);
      if (previousController) previousController.abort();
      const controller = new AbortController();
      diagnosticsControllers.current.set(key, controller);
      markBusy(key, true);
      try {
        const data = await loadDiagnostics(targetMode, full, quick, controller.signal);
        if (controller.signal.aborted) return;
        if (targetMode !== modeRef.current) return;
        if (expectedSequence !== undefined && expectedSequence !== scanSequence.current) return;
        setDiagnostics(data);
        setRateLimitNotice(null);
        if (targetMode === 'live' && data.storageBackend === 'memory-fallback') {
          setHasUnexportedLiveData(true);
        }
        if (data.storageBackend) {
          setTrend((previous) =>
            previous && previous.storageBackend !== data.storageBackend
              ? { ...previous, storageBackend: data.storageBackend }
              : previous,
          );
        }
        if (targetMode === 'live') {
          broadcastTabSync({ type: 'diagnostics-recorded', source: getTabId() });
        }
        if (full) {
          push({
            severity: 'success',
            title: 'Full diagnostics complete',
            detail: `Bufferbloat ${data.diagnostics.bufferbloat.grade} · gateway ${data.diagnostics.gateway?.avgMs ?? '—'} ms · internet ${data.diagnostics.internet?.avgMs ?? '—'} ms.`,
          });
        }
      } catch (error) {
        if (controller.signal.aborted || isAbortError(error)) return;
        if (error instanceof ApiClientError && error.status === 429) {
          setRateLimitNotice(error.message);
          push({ severity: 'warning', title: 'Diagnostics rate limited', detail: error.message });
          return;
        }
        if (expectedSequence === undefined || expectedSequence === scanSequence.current) {
          toastError(full ? 'Full diagnostics failed' : 'Quick diagnostics failed', error);
        }
      } finally {
        if (diagnosticsControllers.current.get(key) === controller) {
          diagnosticsControllers.current.delete(key);
          markBusy(key, false);
        }
      }
    },
    [ensureOnline, markBusy, push, toastError],
  );

  const cancelDiagnostics = useCallback((): void => {
    const controllers = [...diagnosticsControllers.current.values()];
    if (controllers.length === 0) return;
    for (const controller of controllers) controller.abort();
    diagnosticsControllers.current.clear();
    markBusy('quick', false);
    markBusy('full', false);
    push({
      severity: 'info',
      title: 'Diagnostics cancelled',
      detail: 'The in-flight speed/latency test was cancelled.',
    });
  }, [markBusy, push]);

  useEffect(() => {
    const controllers = diagnosticsControllers.current;
    return () => {
      for (const controller of controllers.values()) controller.abort();
      controllers.clear();
    };
  }, []);

  const wasOnlineRef = useRef(browserOnline);
  useEffect(() => {
    if (wasOnlineRef.current === browserOnline) return;
    wasOnlineRef.current = browserOnline;
    if (!browserOnline) {
      // Abort any in-flight live probes immediately when the browser goes offline.
      for (const controller of diagnosticsControllers.current.values()) controller.abort();
      diagnosticsControllers.current.clear();
      markBusy('quick', false);
      markBusy('full', false);
      push({
        severity: 'warning',
        title: 'Offline',
        detail: 'No network connection detected. Live network probes are disabled until connectivity returns.',
      });
    } else {
      push({
        severity: 'info',
        title: 'Back online',
        detail: 'Connectivity restored. Live network probes are enabled again.',
      });
    }
  }, [browserOnline, markBusy, push]);

  const loadLanData = useCallback(
    async (targetMode: DataMode, silent: boolean, expectedSequence?: number): Promise<void> => {
      if (!ensureOnline(targetMode)) return;
      markBusy('lan', true);
      try {
        const data = await apiGet<LanScanResult>(`/api/lan-scan?mode=${targetMode === 'demo' ? 'demo' : 'live'}`);
        if (targetMode !== modeRef.current) return;
        if (expectedSequence !== undefined && expectedSequence !== scanSequence.current) return;
        setLan(data);
        const fresh = data.unknownDevices.filter((device) => !seenLan.current.has(device.mac));
        fresh.forEach((device) => seenLan.current.add(device.mac));
        if (fresh.length > 0) {
          push(
            {
              severity: 'warning',
              title: `${fresh.length} new device${fresh.length === 1 ? '' : 's'} on your LAN`,
              detail: fresh.map((device) => `${device.ip} · ${device.vendor}`).join(' | '),
            },
            { desktop: true },
          );
        }
      } catch (error) {
        if (!silent) toastError('LAN scan failed', error);
      } finally {
        markBusy('lan', false);
      }
    },
    [ensureOnline, markBusy, push, toastError],
  );

  const runScan = useCallback(
    async (targetMode: DataMode, manual: boolean): Promise<void> => {
      if (!ensureOnline(targetMode)) return;
      const sequence = scanSequence.current + 1;
      scanSequence.current = sequence;
      markBusy('scan', true);
      try {
        const data = await loadScan(targetMode, profileRef.current);
        if (sequence !== scanSequence.current) return;
        setScanData(data);
        if (data.connectionContext) setLiveConnectionContext(data.connectionContext);
        if (manual) {
          push({
            severity: 'success',
            title: 'RF scan complete',
            detail: `${data.scan.accessPoints.length} BSSIDs in ${data.scan.durationMs} ms · gateway ${data.gateway.ip ?? 'unknown'}.`,
          });
        }
        const warning = data.scan.warnings.find((entry) => entry.code !== 'demo-mode');
        if (warning) push({ severity: 'warning', title: 'Scan limitation', detail: warning.message });
        void runDiagnostics(targetMode, false, true, sequence);
        void loadLanData(targetMode, true, sequence);
      } catch (error) {
        if (sequence !== scanSequence.current) return;
        toastError('WiFi scan failed', error);
        if (targetMode === 'live') {
          push({
            severity: 'info',
            title: 'Live Wi-Fi scan unavailable',
            detail:
              'Ping, jitter, DNS, bufferbloat and trend tests can still run. Demo Mode remains available manually from the header.',
          });
        }
      } finally {
        if (sequence === scanSequence.current) markBusy('scan', false);
      }
    },
    [ensureOnline, loadLanData, markBusy, push, runDiagnostics, toastError],
  );

  const reloadRouter = useCallback(async (): Promise<void> => {
    const targetMode = modeRef.current;
    if (!ensureOnline(targetMode)) return;
    markBusy('router', true);
    try {
      const data = await loadRouterContext(targetMode, profileRef.current);
      if (targetMode !== modeRef.current) return;
      setRouterContext(data);
      setAdapterId((previous) => previous || data.adapters[0]?.id || 'mock-ont');
    } catch (error) {
      toastError('Router discovery failed', error);
    } finally {
      markBusy('router', false);
    }
  }, [ensureOnline, markBusy, toastError]);

  const lastProfileRef = useRef<FiveGhzProfileId>(fiveGhzProfile);
  useEffect(() => {
    if (lastProfileRef.current === fiveGhzProfile) return;
    lastProfileRef.current = fiveGhzProfile;
    if (routerContext) void reloadRouter();
  }, [fiveGhzProfile, routerContext, reloadRouter]);

  const runDryRun = useCallback(async (): Promise<void> => {
    const targetMode = modeRef.current;
    if (!ensureOnline(targetMode)) return;
    markBusy('dryRun', true);
    try {
      const data = await runRouterDryRun(targetMode, adapterId || undefined, profileRef.current);
      if (targetMode !== modeRef.current) return;
      setRouterResult(data);
      setAdapterId((previous) => previous || data.result.adapterId);
      push({ severity: 'info', title: 'Adapter dry-run complete', detail: data.result.message });
    } catch (error) {
      toastError('Router adapter dry-run failed', error);
    } finally {
      markBusy('dryRun', false);
    }
  }, [adapterId, ensureOnline, markBusy, push, toastError]);

  const runSecurity = useCallback(
    async (announce = true): Promise<void> => {
      const targetMode = modeRef.current;
      if (!ensureOnline(targetMode)) return;
      markBusy('security', true);
      try {
        const data = await loadSecurity(targetMode);
        if (targetMode !== modeRef.current) return;
        setSecurity(data);
        if (announce) {
          const critical = data.security.findings.filter((finding) => finding.severity === 'critical');
          const warnings = data.security.findings.filter((finding) => finding.severity === 'warning');
          push({
            severity: critical.length > 0 ? 'critical' : warnings.length > 0 ? 'warning' : 'success',
            title:
              critical.length > 0
                ? 'Critical security findings'
                : warnings.length > 0
                  ? 'Security audit warnings'
                  : 'Security audit clean',
            detail:
              critical[0]?.title ??
              warnings[0]?.title ??
              `Link encrypted; evil-twin risk ${data.security.evilTwinRisk}; DNS leak ${data.security.dnsLeak.status}.`,
          });
        }
      } catch (error) {
        toastError('Security audit failed', error);
      } finally {
        markBusy('security', false);
      }
    },
    [ensureOnline, markBusy, push, toastError],
  );

  const resetMac = useCallback(async (): Promise<void> => {
    if (modeRef.current === 'demo') {
      push({ severity: 'info', title: 'Live-only action', detail: 'Switch Demo Mode off to reset the real gateway MAC baseline.' });
      return;
    }
    if (!ensureOnline(modeRef.current)) return;
    markBusy('resetMac', true);
    try {
      await resetGatewayBaseline();
      push({ severity: 'success', title: 'Gateway MAC baseline reset', detail: 'The next audit will trust the current gateway MAC.' });
      await runSecurity(false);
    } catch (error) {
      toastError('Could not reset MAC baseline', error);
    } finally {
      markBusy('resetMac', false);
    }
  }, [ensureOnline, markBusy, push, runSecurity, toastError]);

  const fetchTrend = useCallback(
    async (force: boolean, announce: boolean): Promise<void> => {
      const targetMode = modeRef.current;
      // Read-only trend refreshes can be served by the PWA cache while offline;
      // only the active live probe (force=true) requires connectivity.
      if (force && !ensureOnline(targetMode)) return;
      markBusy('trend', true);
      try {
        const data = force ? await runTrendCheck(targetMode) : await loadTrend(targetMode);
        if (targetMode !== modeRef.current) return;
        setTrend(data);
        if (announce) {
          push({
            severity: data.analysis.degradationPct !== null && data.analysis.degradationPct >= 60 ? 'warning' : 'info',
            title: 'Trend check complete',
            detail: data.analysis.insight,
          });
        }
      } catch (error) {
        if (announce) toastError('Trend check failed', error);
      } finally {
        markBusy('trend', false);
      }
    },
    [ensureOnline, markBusy, push, toastError],
  );

  useEffect(() => {
    return subscribeTabSync((event) => {
      if (event.source === getTabId()) return;
      if (modeRef.current !== 'live') return;
      if (event.type === 'diagnostics-history-cleared') {
        setHasUnexportedLiveData(false);
        void fetchTrend(false, false);
      } else if (event.type === 'diagnostics-recorded' || event.type === 'diagnostics-history-imported') {
        void fetchTrend(false, false);
      }
    });
  }, [fetchTrend]);

  // Warn before closing the tab when live diagnostics only exist in the
  // ephemeral memory-fallback store and have not been exported yet.
  useEffect(() => {
    if (!hasUnexportedLiveData || typeof window === 'undefined') return;
    const handleBeforeUnload = (event: BeforeUnloadEvent): void => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [hasUnexportedLiveData]);

  const loadPasswords = useCallback(async (): Promise<void> => {
    const targetMode = modeRef.current;
    if (!ensureOnline(targetMode)) return;
    markBusy('passwords', true);
    try {
      const data = await loadSavedNetworks(targetMode);
      if (targetMode !== modeRef.current) return;
      setPasswords(data);
      setRevealedPasswords({});
      if (data.error) push({ severity: 'warning', title: 'Saved profiles', detail: data.error });
    } catch (error) {
      toastError('Could not list saved WiFi profiles', error);
    } finally {
      markBusy('passwords', false);
    }
  }, [ensureOnline, markBusy, push, toastError]);

  const revealSavedPassword = useCallback(
    async (name: string): Promise<void> => {
      const targetMode = modeRef.current;
      if (!ensureOnline(targetMode)) return;
      setRevealingName(name);
      try {
        const result = await revealPassword(targetMode, name);
        setRevealedPasswords((previous) => ({ ...previous, [name]: result.error ? null : result.password }));
        if (result.error) push({ severity: 'warning', title: `Could not reveal ${name}`, detail: result.error });
      } catch (error) {
        toastError(`Could not reveal ${name}`, error);
      } finally {
        setRevealingName(null);
      }
    },
    [ensureOnline, push, toastError],
  );

  const saveSnapshot = useCallback(async (): Promise<void> => {
    const targetMode = modeRef.current;
    if (!ensureOnline(targetMode)) return;
    markBusy('snapshot', true);
    try {
      const label = `${targetMode === 'demo' ? 'Demo' : 'Live'} snapshot · ${new Date().toLocaleTimeString()}`;
      const data = await saveSnapshotApi(targetMode, label);
      if (targetMode !== modeRef.current) return;
      setHistory({ snapshots: data.snapshots, comparison: data.comparison });
      setComparison(data.comparison);
      push({
        severity: 'success',
        title: 'Snapshot saved',
        detail: `${data.snapshot.analysis.healthScore}/100 health · ${data.snapshot.analysis.accessPointCount} BSSIDs. Compare it after router changes.`,
      });
    } catch (error) {
      toastError('Could not save snapshot', error);
    } finally {
      markBusy('snapshot', false);
    }
  }, [ensureOnline, markBusy, push, toastError]);

  const compareSnapshots = useCallback(
    async (beforeId: string, afterId: string): Promise<void> => {
      markBusy('compare', true);
      try {
        const data = await compareHistory(beforeId, afterId);
        setComparison(data.comparison);
        push({ severity: 'info', title: 'Snapshots compared', detail: data.comparison.verdict });
      } catch (error) {
        toastError('Comparison failed', error);
      } finally {
        markBusy('compare', false);
      }
    },
    [markBusy, push, toastError],
  );

  const toggleCheck = useCallback(
    (id: string, checked: boolean) => {
      setChecklistOverrides((previous) => ({ ...previous, [id]: checked }));
    },
    [setChecklistOverrides],
  );

  const forgetSavedPassword = useCallback((name: string) => {
    setRevealedPasswords((previous) => {
      if (!(name in previous)) return previous;
      const next = { ...previous };
      delete next[name];
      return next;
    });
  }, []);

  useEffect(() => {
    void refreshPreflight();
  }, [refreshPreflight]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const data = await loadHistory();
        if (cancelled) return;
        setHistory(data);
        setComparison(data.comparison);
      } catch {
        // Snapshots are optional; a read failure should not block the dashboard.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (mode !== 'live') {
      setCollector(null);
      return;
    }
    let cancelled = false;
    const poll = async (): Promise<void> => {
      try {
        const status = await loadCollectorStatus('live');
        if (!cancelled) setCollector(status);
      } catch {
        // Status polling is best-effort; do not toast on transient failures.
      }
    };
    void poll();
    const timer = setInterval(() => void poll(), 30_000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [mode]);

  const autoDemo = useRef(false);
  useEffect(() => {
    if (!preflight?.demoRecommended || mode !== 'live' || autoDemo.current) return;
    // Wait for the live scan/context so USB tethering or wired Ethernet is not
    // mistaken for a broken Wi-Fi setup and silently replaced with Demo Mode.
    if (!scanData || scanData.scan.source !== 'live') return;
    if (scanData.connectionContext?.kind === 'wired-or-usb') {
      autoDemo.current = true;
      return;
    }
    autoDemo.current = true;
    setMode('demo');
    push({
      severity: 'info',
      title: 'Demo Mode enabled automatically',
      detail: 'No usable WiFi adapter/tooling was found. Fix the preflight prompts, then toggle Demo Mode off.',
    });
  }, [preflight, mode, scanData, push]);

  useEffect(() => {
    if (connectionContext?.kind !== 'wired-or-usb') return;
    if (activeTab === '5ghz' || activeTab === '24ghz' || activeTab === 'walktest') {
      setActiveTab('diagnostics');
    }
  }, [connectionContext, activeTab]);

  // Background network-switch detector: lightweight context refresh on focus,
  // online events, or a gentle 15s tick while the tab is visible. A newer check
  // aborts any in-flight request (sequence-guarded), failures back off
  // exponentially, and transient disconnected states need 2s to persist before
  // they can update state or emit a toast.
  useEffect(() => {
    if (mode !== 'live') return;
    let cancelled = false;
    let activeController: AbortController | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let instantTimer: ReturnType<typeof setTimeout> | null = null;
    let transientTimer: ReturnType<typeof setTimeout> | null = null;
    let failureCount = 0;
    let requestSequence = 0;
    let pendingTransient: { key: string; context: ConnectionContext; firstSeenAt: number } | null = null;

    const clearTimer = (): void => {
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
    };
    const clearInstantTimer = (): void => {
      if (instantTimer !== null) {
        clearTimeout(instantTimer);
        instantTimer = null;
      }
    };
    const clearTransientTimer = (): void => {
      if (transientTimer !== null) {
        clearTimeout(transientTimer);
        transientTimer = null;
      }
    };
    const commitContext = (next: ConnectionContext): void => {
      const current = connectionContextRef.current;
      const changed =
        current !== null &&
        (current.kind !== next.kind || (current.gatewayIp ?? null) !== (next.gatewayIp ?? null));
      if (current === null || connectionContextKey(current) !== connectionContextKey(next)) {
        setLiveConnectionContext(next);
        connectionContextRef.current = next;
      }
      if (changed) {
        push({
          severity: 'info',
          title: `Network changed to ${connectionKindLabel(next.kind)} (${next.gatewayIp ?? 'unknown gateway'})`,
          detail:
            'Header status, hotspot guardrails and any open router preview now follow the new connection. Re-run diagnostics or a scan for fresh readings.',
        });
      }
    };
    const schedule = (delayMs: number): void => {
      if (cancelled) return;
      clearTimer();
      timer = setTimeout(() => {
        timer = null;
        if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
          schedule(CONTEXT_POLL_MS);
          return;
        }
        void check();
      }, delayMs);
    };
    const check = async (): Promise<void> => {
      if (cancelled) return;
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
        schedule(CONTEXT_POLL_MS);
        return;
      }
      clearTimer();
      if (activeController) activeController.abort();
      const controller = new AbortController();
      activeController = controller;
      const sequence = requestSequence + 1;
      requestSequence = sequence;
      try {
        const next = await loadConnectionContext('live', controller.signal);
        if (cancelled || sequence !== requestSequence || controller.signal.aborted || modeRef.current !== 'live') {
          return;
        }
        activeController = null;
        failureCount = 0;
        schedule(CONTEXT_POLL_MS);
        const current = connectionContextRef.current;
        const isTransientChange =
          current !== null && !isDisconnectedConnectionContext(current) && isDisconnectedConnectionContext(next);
        if (isTransientChange) {
          const nextKey = connectionContextKey(next);
          if (pendingTransient && pendingTransient.key === nextKey) {
            if (Date.now() - pendingTransient.firstSeenAt >= TRANSIENT_CONTEXT_GRACE_MS) {
              const pending = pendingTransient;
              pendingTransient = null;
              clearTransientTimer();
              commitContext(pending.context);
            }
            return;
          }
          pendingTransient = { key: nextKey, context: next, firstSeenAt: Date.now() };
          clearTransientTimer();
          transientTimer = setTimeout(() => {
            transientTimer = null;
            if (cancelled) return;
            const pending = pendingTransient;
            pendingTransient = null;
            if (!pending) return;
            const latest = connectionContextRef.current;
            if (latest !== null && connectionContextKey(latest) === pending.key) return;
            commitContext(pending.context);
          }, TRANSIENT_CONTEXT_GRACE_MS);
          return;
        }
        pendingTransient = null;
        clearTransientTimer();
        commitContext(next);
      } catch (error) {
        if (cancelled || sequence !== requestSequence || controller.signal.aborted || modeRef.current !== 'live') {
          return;
        }
        activeController = null;
        if (isAbortError(error)) {
          schedule(CONTEXT_POLL_MS);
          return;
        }
        failureCount = Math.min(failureCount + 1, 5);
        const baseDelay = Math.min(CONTEXT_POLL_MS * 2 ** failureCount, CONTEXT_POLL_MAX_BACKOFF_MS);
        schedule(withBackoffJitter(baseDelay));
      }
    };
    const triggerImmediate = (): void => {
      if (cancelled) return;
      failureCount = 0;
      clearTimer();
      clearInstantTimer();
      instantTimer = setTimeout(() => {
        instantTimer = null;
        if (cancelled) return;
        if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
          schedule(CONTEXT_POLL_MS);
          return;
        }
        void check();
      }, INSTANT_CHECK_DEBOUNCE_MS);
    };
    const handleFocus = (): void => {
      triggerImmediate();
    };
    const handleOnline = (): void => {
      triggerImmediate();
    };
    const handleVisibilityChange = (): void => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') triggerImmediate();
    };
    window.addEventListener('focus', handleFocus);
    window.addEventListener('online', handleOnline);
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', handleVisibilityChange);
    schedule(CONTEXT_POLL_MS);
    return () => {
      cancelled = true;
      if (activeController) activeController.abort();
      clearTimer();
      clearInstantTimer();
      clearTransientTimer();
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('online', handleOnline);
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [mode, push]);

  useEffect(() => {
    setScanData(null);
    setDiagnostics(null);
    setLan(null);
    setRouterContext(null);
    setRouterResult(null);
    setLiveConnectionContext(null);
    setSecurity(null);
    setTrend(null);
    setPasswords(null);
    setRevealedPasswords({});
    setComparison(null);
    setAdapterId('');
    void runScan(mode, false);
    // Router/security/trend are lazy, but refresh them immediately if the user is
    // already looking at the diagnostics tab when the data source flips.
    if (activeTab === 'diagnostics') {
      void reloadRouter();
      void runSecurity(false);
      void fetchTrend(false, false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  useEffect(() => {
    if (activeTab === 'diagnostics') {
      if (!routerContext && !busy.router) void reloadRouter();
      if (!security && !busy.security) void runSecurity(false);
      if (!trend && !busy.trend) void fetchTrend(false, false);
    }
    if (activeTab === 'lan' && !lan && !busy.lan) void loadLanData(mode, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab]);

  useEffect(() => {
    for (const alert of telemetry.latestAlerts) {
      const last = seenAlerts.current.get(alert.id) ?? 0;
      if (Date.now() - last < 30_000) continue;
      seenAlerts.current.set(alert.id, Date.now());
      push(
        { severity: alert.severity, title: alert.title, detail: alert.detail },
        { desktop: alert.severity !== 'info' },
      );
    }
  }, [telemetry.latest?.ts, telemetry.latestAlerts, push]);

  useEffect(() => {
    const snapshot = security?.security;
    if (!snapshot) return;
    if (snapshot.openNetwork && !seenSecurity.current.has('open')) {
      seenSecurity.current.add('open');
      push(
        {
          severity: 'critical',
          title: 'Unencrypted public WiFi',
          detail: `${snapshot.openSsid ?? 'This network'} is open. Start a VPN before signing in to anything.`,
        },
        { desktop: true },
      );
    }
    if (snapshot.gatewayMacChanged && !seenSecurity.current.has('mac')) {
      seenSecurity.current.add('mac');
      push(
        {
          severity: 'critical',
          title: 'Gateway MAC address changed',
          detail: `Was ${snapshot.gatewayMacBaseline ?? 'unknown'}, now ${snapshot.gatewayMacCurrent ?? 'unknown'}. Possible ARP spoofing.`,
        },
        { desktop: true },
      );
    }
    if (snapshot.evilTwinRisk !== 'none' && !seenSecurity.current.has('twin')) {
      seenSecurity.current.add('twin');
      push(
        { severity: 'warning', title: 'Possible evil-twin SSID', detail: snapshot.evilTwinDetail ?? 'Duplicate SSID detected.' },
        { desktop: true },
      );
    }
  }, [security, push]);

  useEffect(() => {
    if (!diagnostics?.diagnostics.captivePortal.detected || seenSecurity.current.has('captive')) return;
    seenSecurity.current.add('captive');
    push(
      {
        severity: 'warning',
        title: 'Captive portal detected',
        detail: diagnostics.diagnostics.captivePortal.detail,
      },
      { desktop: true },
    );
  }, [diagnostics, push]);

  return {
    mode,
    activeTab,
    setActiveTab,
    setMode,
    streaming,
    setStreaming,
    hasUnexportedLiveData,
    isOffline,
    rateLimitNotice,
    scanData,
    report,
    connectionContext,
    fiveGhzProfile,
    setFiveGhzProfile,
    diagnostics,
    preflight,
    lan,
    history,
    comparison,
    routerContext,
    routerResult,
    security,
    trend,
    collector,
    passwords,
    revealedPasswords,
    revealingName,
    adapterId,
    setAdapterId,
    checklistOverrides,
    toggleCheck,
    busy,
    telemetry,
    toasts,
    dismissToast: dismiss,
    pushToast: push,
    notificationPermission,
    requestNotifications: () => {
      void requestNotifications();
    },
    scanRssi,
    actions: {
      scan: () => {
        void runScan(mode, true);
      },
      runQuickDiagnostics: () => {
        void runDiagnostics(mode, false, true);
      },
      runFullDiagnostics: () => {
        void runDiagnostics(mode, true, false);
      },
      rescanLan: () => {
        void loadLanData(mode, false);
      },
      reloadRouter: () => {
        void reloadRouter();
      },
      runDryRun: () => {
        void runDryRun();
      },
      runSecurity: () => {
        void runSecurity(true);
      },
      resetMac: () => {
        void resetMac();
      },
      runTrend: () => {
        void fetchTrend(true, true);
      },
      refreshTrend: () => {
        void fetchTrend(false, false);
      },
      loadPasswords: () => {
        void loadPasswords();
      },
      revealSavedPassword: (name: string) => {
        void revealSavedPassword(name);
      },
      forgetSavedPassword,
      saveSnapshot: () => {
        void saveSnapshot();
      },
      compareSnapshots: (beforeId: string, afterId: string) => {
        void compareSnapshots(beforeId, afterId);
      },
      refreshPreflight: () => {
        void refreshPreflight();
      },
      markLiveDataExported: () => {
        setHasUnexportedLiveData(false);
      },
      cancelDiagnostics: () => {
        cancelDiagnostics();
      },
    },
  };
}





