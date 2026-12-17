import type { FiveGhzProfileId } from './regulatory';
import type { GatewaySource } from './gateway-resolution';
import type {
  CollectorStatus,
  ConnectionContext,
  DataMode,
  DiagnosticsHistoryRecord,
  EncryptedCredentialPayload,
  GatewayInfo,
  HealthComparison,
  OptimizationReport,
  PreflightResult,
  RouterAdapterInfo,
  RouterApplyResult,
  RouterAutomationResult,
  RouterConfigPlan,
  RouterGuide,
  SavedNetworksResult,
  ScanResult,
  ScanWarning,
  SecuritySnapshot,
  Snapshot,
  SpeedDiagnostics,
  StorageBackendStatus,
  TrendPayload,
} from './types';

export interface ScanResponse {
  scan: ScanResult;
  gateway: GatewayInfo;
  analysis: OptimizationReport;
  fiveGhzProfile?: FiveGhzProfileId;
  connectionContext?: ConnectionContext;
}

export interface DiagnosticsResponse {
  diagnostics: SpeedDiagnostics;
  gateway: GatewayInfo;
  connectionContext?: ConnectionContext;
  storageBackend?: StorageBackendStatus;
}

export interface HistoryResponse {
  snapshots: Snapshot[];
  comparison: HealthComparison;
}

export interface SnapshotSaveResponse extends HistoryResponse {
  snapshot: Snapshot;
}

export interface SecurityResponse {
  security: SecuritySnapshot;
  gateway: GatewayInfo;
  warnings: ScanWarning[];
}

export interface RouterContextResponse {
  gateway: GatewayInfo;
  guide: RouterGuide;
  plan: RouterConfigPlan;
  adapters: RouterAdapterInfo[];
  brandTitle: string | null;
  fiveGhzProfile?: FiveGhzProfileId;
  detectedGatewayIp?: string | null;
  gatewaySource?: GatewaySource;
  connectionContext?: ConnectionContext;
}

export interface RouterActionResult {
  result: RouterApplyResult;
  plan: RouterConfigPlan;
  guide: RouterGuide;
  gateway: GatewayInfo;
  adapters: RouterAdapterInfo[];
  detectedGatewayIp?: string | null;
  gatewaySource?: GatewaySource;
  connectionContext?: ConnectionContext;
}

export class ApiClientError extends Error {
  readonly status: number;
  readonly action: string | null;

  constructor(message: string, status: number, action: string | null = null) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.action = action;
  }
}

function errorMessage(payload: unknown, fallback: string): { message: string; action: string | null } {
  if (payload && typeof payload === 'object') {
    const record = payload as Record<string, unknown>;
    const message = typeof record.error === 'string' ? record.error : fallback;
    const detail = typeof record.detail === 'string' ? `: ${record.detail}` : '';
    const action = typeof record.action === 'string' ? record.action : null;
    return { message: `${message}${detail}`, action };
  }
  return { message: fallback, action: null };
}

export async function apiGet<T>(path: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(path, { cache: 'no-store', signal });
  if (!response.ok) {
    const payload: unknown = await response.json().catch(() => null);
    const { message, action } = errorMessage(payload, `Request failed (${response.status})`);
    throw new ApiClientError(message, response.status, action);
  }
  return (await response.json()) as T;
}

export async function apiPost<T>(path: string, body: unknown, signal?: AbortSignal): Promise<T> {
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    cache: 'no-store',
    signal,
  });
  if (!response.ok) {
    const payload: unknown = await response.json().catch(() => null);
    const { message, action } = errorMessage(payload, `Request failed (${response.status})`);
    throw new ApiClientError(message, response.status, action);
  }
  return (await response.json()) as T;
}

export async function apiDelete<T>(path: string, body: unknown): Promise<T> {
  const response = await fetch(path, {
    method: 'DELETE',
    headers: {
      'content-type': 'application/json',
      'x-requested-with': 'XMLHttpRequest',
    },
    body: JSON.stringify(body),
    cache: 'no-store',
  });
  if (!response.ok) {
    const payload: unknown = await response.json().catch(() => null);
    const { message, action } = errorMessage(payload, `Request failed (${response.status})`);
    throw new ApiClientError(message, response.status, action);
  }
  return (await response.json()) as T;
}

export function modeParam(mode: DataMode): string {
  return mode === 'demo' ? 'demo' : 'live';
}

export async function loadPreflight(mode: DataMode): Promise<PreflightResult> {
  return apiGet<PreflightResult>(`/api/preflight?mode=${modeParam(mode)}`);
}

export async function loadScan(mode: DataMode, profile?: FiveGhzProfileId): Promise<ScanResponse> {
  const params = new URLSearchParams({ mode: modeParam(mode) });
  if (profile) params.set('profile', profile);
  return apiGet<ScanResponse>(`/api/scan?${params.toString()}`);
}

export async function loadDiagnostics(
  mode: DataMode,
  full = false,
  quick = false,
  signal?: AbortSignal,
): Promise<DiagnosticsResponse> {
  const params = new URLSearchParams({ mode: modeParam(mode) });
  if (full) params.set('full', '1');
  if (quick) params.set('quick', '1');
  return apiGet<DiagnosticsResponse>(`/api/speed-diagnostics?${params.toString()}`, signal);
}

/** Lightweight background check that does not trigger a Wi-Fi RF scan. */
export async function loadConnectionContext(
  mode: DataMode = 'live',
  signal?: AbortSignal,
): Promise<ConnectionContext> {
  const response = await apiGet<{ connectionContext: ConnectionContext }>(
    `/api/connection-context?mode=${modeParam(mode)}`,
    signal,
  );
  return response.connectionContext;
}

export async function loadHistory(): Promise<HistoryResponse> {
  return apiGet<HistoryResponse>('/api/history');
}

export async function saveSnapshot(mode: DataMode, label: string): Promise<SnapshotSaveResponse> {
  return apiPost<SnapshotSaveResponse>('/api/history', { action: 'save', mode, label });
}

export async function compareHistory(beforeId?: string, afterId?: string): Promise<{ comparison: HealthComparison }> {
  return apiPost<{ comparison: HealthComparison }>('/api/history', { action: 'compare', beforeId, afterId });
}

export async function loadSecurity(mode: DataMode): Promise<SecurityResponse> {
  return apiGet<SecurityResponse>(`/api/security?mode=${modeParam(mode)}`);
}

export async function loadRouterContext(
  mode: DataMode,
  profile?: FiveGhzProfileId,
  gateway?: string,
): Promise<RouterContextResponse> {
  const params = new URLSearchParams({ mode: modeParam(mode) });
  if (profile) params.set('profile', profile);
  if (gateway) params.set('gateway', gateway);
  return apiGet<RouterContextResponse>(`/api/router?${params.toString()}`);
}

export async function runRouterDryRun(
  mode: DataMode,
  adapterId?: string,
  profile?: FiveGhzProfileId,
  gateway?: string,
): Promise<RouterActionResult> {
  return apiPost<RouterActionResult>(`/api/router?mode=${modeParam(mode)}`, {
    action: 'dry-run',
    adapterId,
    dryRun: true,
    mode,
    profile,
    gateway,
  });
}

export async function resetGatewayBaseline(): Promise<{ ok: boolean }> {
  return apiPost<{ ok: boolean }>('/api/router', { action: 'reset-mac' });
}

export async function loadTrend(mode: DataMode): Promise<TrendPayload> {
  return apiGet<TrendPayload>(`/api/trend?mode=${modeParam(mode)}`);
}

export function loadCollectorStatus(mode: DataMode): Promise<CollectorStatus> {
  return apiGet<CollectorStatus>(`/api/collector?mode=${modeParam(mode)}`);
}

export async function runTrendCheck(mode: DataMode): Promise<TrendPayload> {
  return apiPost<TrendPayload>(`/api/trend?mode=${modeParam(mode)}`, {});
}

export async function loadSavedNetworks(mode: DataMode): Promise<SavedNetworksResult> {
  return apiGet<SavedNetworksResult>(`/api/passwords?mode=${modeParam(mode)}`);
}

/** Clear live local diagnostics history (explicit confirmation + loopback middleware protected). */
export async function clearDiagnosticsHistory(
  mode: DataMode = 'live',
): Promise<{ ok: boolean; cleared: number; storageBackend: StorageBackendStatus }> {
  return apiDelete<{ ok: boolean; cleared: number; storageBackend: StorageBackendStatus }>(
    `/api/diagnostics-history?mode=${modeParam(mode)}`,
    { confirm: true },
  );
}

/** Fetch persisted live diagnostics records for portable JSON export. */
export async function loadDiagnosticsHistory(
  mode: DataMode = 'live',
): Promise<{ records: DiagnosticsHistoryRecord[]; count: number; storageBackend: StorageBackendStatus }> {
  return apiGet<{ records: DiagnosticsHistoryRecord[]; count: number; storageBackend: StorageBackendStatus }>(
    `/api/diagnostics-history?mode=${modeParam(mode)}`,
  );
}

export interface DiagnosticsImportResponse {
  ok: boolean;
  imported: number;
  duplicates: number;
  skipped: number;
  total: number;
  storageBackend: StorageBackendStatus;
}

/** Restore validated live diagnostics records into the active local/fallback store. */
export async function importDiagnosticsHistory(
  records: DiagnosticsHistoryRecord[],
): Promise<DiagnosticsImportResponse> {
  const response = await fetch(`/api/diagnostics-history?mode=live`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-requested-with': 'XMLHttpRequest',
    },
    body: JSON.stringify({ schemaVersion: 1, mode: 'live', records }),
    cache: 'no-store',
  });
  if (!response.ok) {
    const payload: unknown = await response.json().catch(() => null);
    const { message, action } = errorMessage(payload, `Request failed (${response.status})`);
    throw new ApiClientError(message, response.status, action);
  }
  return (await response.json()) as DiagnosticsImportResponse;
}

export async function revealPassword(
  mode: DataMode,
  name: string,
): Promise<{ name: string; password: string | null; security: string | null; error: string | null }> {
  return apiPost(`/api/passwords?mode=${modeParam(mode)}`, { name });
}

export async function trustLanDevice(mac: string, label?: string): Promise<{ ok: boolean; count: number }> {
  return apiPost('/api/lan-scan', { action: 'trust', mac, label });
}

export interface RouterAutomationResponse {
  result: RouterAutomationResult;
  gateway: GatewayInfo;
  connectionContext?: ConnectionContext;
}

export interface RouterPublicKeyResponse {
  publicKey: string;
  algorithm: string;
  ttlMinutes: number;
  usage: string;
}

export function loadRouterAutomationKey(): Promise<RouterPublicKeyResponse> {
  return apiGet<RouterPublicKeyResponse>('/api/router-apply?action=public-key');
}

export interface RouterReachabilityResponse {
  gatewayIp: string;
  reachable: boolean;
  status: number | null;
  latencyMs: number | null;
  title: string | null;
  adminUrl: string;
  detail: string;
  connectionContext?: ConnectionContext;
}

export function testRouterGateway(gatewayIp: string): Promise<RouterReachabilityResponse> {
  return apiPost<RouterReachabilityResponse>('/api/router-apply', { action: 'reachability', gatewayIp });
}

export function probeRouterUi(
  gatewayIp: string,
  plan: unknown,
  profile?: FiveGhzProfileId,
): Promise<RouterAutomationResponse> {
  return apiPost<RouterAutomationResponse>('/api/router-apply', { action: 'probe', gatewayIp, plan, profile });
}

export function previewRouterUi(
  gatewayIp: string,
  plan: unknown,
  credentials: EncryptedCredentialPayload,
  profile?: FiveGhzProfileId,
  advancedOverride = false,
): Promise<RouterAutomationResponse> {
  return apiPost<RouterAutomationResponse>('/api/router-apply', {
    action: 'preview',
    gatewayIp,
    plan,
    credentials,
    profile,
    advancedOverride,
  });
}

export function applyRouterUi(input: {
  gatewayIp: string;
  plan: unknown;
  credentials: EncryptedCredentialPayload;
  previewToken: string;
  confirm: boolean;
  profile?: FiveGhzProfileId;
  advancedOverride?: boolean;
}): Promise<RouterAutomationResponse> {
  return apiPost<RouterAutomationResponse>('/api/router-apply', {
    action: 'apply',
    gatewayIp: input.gatewayIp,
    plan: input.plan,
    credentials: input.credentials,
    previewToken: input.previewToken,
    confirm: input.confirm,
    profile: input.profile,
    advancedOverride: input.advancedOverride === true,
  });
}

export function purgeRouterArtifacts(runId?: string): Promise<{
  ok: boolean;
  cleanup: { deletedRuns: number; keptRuns: number; freedBytes: number };
}> {
  return apiPost('/api/router-apply', { action: 'purge-artifacts', runId });
}


