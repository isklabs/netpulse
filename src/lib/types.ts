/**
 * Shared domain types for the NetPulse Telemetry stack.
 *
 * These types are intentionally runtime-agnostic (no Node-only imports) so the
 * optimizer and UI can share them on both the server and the client.
 */

export type DataMode = 'live' | 'demo';

export type StorageBackendStatus = 'local-disk' | 'memory-fallback' | 'demo';

export type WifiBand = '2.4' | '5' | '6';

export type WifiStandard =
  | '802.11a'
  | '802.11b'
  | '802.11g'
  | '802.11n'
  | '802.11ac'
  | '802.11ax'
  | '802.11be'
  | 'unknown';

export type SecurityProtocol =
  | 'Open'
  | 'WEP'
  | 'WPA'
  | 'WPA2'
  | 'WPA2-Enterprise'
  | 'WPA3'
  | 'WPA3-Enterprise'
  | 'WPA2/WPA3'
  | 'OWE'
  | 'Unknown';

export interface AccessPoint {
  ssid: string;
  bssid: string;
  /** Primary (control) channel. */
  channel: number;
  band: WifiBand;
  /** Center frequency of the primary channel in MHz. */
  frequencyMhz: number;
  /** Channel width in MHz. */
  widthMhz: number;
  /** True when the OS did not report the width and it was inferred. */
  widthInferred: boolean;
  /** RSSI in dBm (negative). */
  rssi: number;
  /** OS reported signal percentage, when available. */
  signalPercent: number | null;
  standard: WifiStandard;
  security: SecurityProtocol;
  cipher: string | null;
  wps: boolean | null;
  hidden: boolean;
  connected: boolean;
  vendor: string | null;
  stationCount: number | null;
  /** BSS Load channel utilisation, percentage 0-100. */
  channelUtilization: number | null;
  isDfs: boolean;
  phyRateMbps: number | null;
}

export interface WifiInterfaceInfo {
  name: string;
  description: string | null;
  mac: string | null;
  state: string;
  ssid: string | null;
  bssid: string | null;
  band: WifiBand | null;
  channel: number | null;
  widthMhz: number | null;
  rssi: number | null;
  standard: WifiStandard;
  security: SecurityProtocol | null;
  cipher: string | null;
  rxRateMbps: number | null;
  txRateMbps: number | null;
  ipv4: string | null;
}

export type ToolCheckStatus = 'pass' | 'warn' | 'fail' | 'skip';

export interface ToolCheck {
  id: string;
  label: string;
  status: ToolCheckStatus;
  detail: string;
  action: string | null;
  /** Deep link such as ms-settings:privacy-location. */
  actionUri?: string | null;
}

export interface ToolAvailability {
  name: string;
  available: boolean;
  purpose: string;
  installHint: string;
}

export interface PreflightResult {
  platform: string;
  platformLabel: string;
  isAdmin: boolean | null;
  tools: ToolAvailability[];
  checks: ToolCheck[];
  adapterDetected: boolean;
  demoRecommended: boolean;
  timestamp: string;
}

export interface ScanWarning {
  code: string;
  message: string;
  action: string | null;
  actionUri?: string | null;
}

export interface ScanResult {
  scannedAt: string;
  durationMs: number;
  source: DataMode;
  platform: string;
  interface: WifiInterfaceInfo | null;
  accessPoints: AccessPoint[];
  warnings: ScanWarning[];
}

/* ------------------------------------------------------------------ */
/* Connection context / hotspot guardrails                             */
/* ------------------------------------------------------------------ */

export type ConnectionContextKind = 'ios-hotspot' | 'android-hotspot' | 'wired-or-usb' | 'router';

export type ConnectionInterfaceType = 'wifi' | 'wired' | 'usb' | 'unknown';

export interface ConnectionContext {
  kind: ConnectionContextKind;
  gatewayIp: string | null;
  bssid: string | null;
  interfaceType: ConnectionInterfaceType;
  wifiScanAvailable: boolean;
  mobileHotspot: boolean;
  routerAutomationAllowed: boolean;
  advancedOverrideRequired: boolean;
  label: string;
  detail: string;
  /** Shown next to channel recommendations when RF planning does not apply. */
  channelRecommendationNotice: string | null;
}

export interface RouterAutomationGuard {
  allowed: boolean;
  error: string | null;
  detail: string | null;
  action: string | null;
}

/* ------------------------------------------------------------------ */
/* Network / diagnostics                                               */
/* ------------------------------------------------------------------ */

export interface GatewayInfo {
  ip: string | null;
  mac: string | null;
  vendor: string | null;
  brand: RouterBrand;
  interfaceName: string | null;
  localIp: string | null;
  subnet: string | null;
  subnetCidr: number | null;
  adminUrl: string | null;
  ssid: string | null;
  dnsServers: string[];
  dhcpEnabled: boolean | null;
}

export type RouterBrand =
  | 'ZTE'
  | 'Huawei'
  | 'FiberHome'
  | 'TP-Link'
  | 'Netgear'
  | 'ASUS'
  | 'Ubiquiti'
  | 'MikroTik'
  | 'Google Nest'
  | 'Eero'
  | 'Generic'
  | 'Unknown';

export interface PingSummary {
  target: string;
  sent: number;
  received: number;
  lossPct: number;
  minMs: number | null;
  avgMs: number | null;
  maxMs: number | null;
  jitterMs: number | null;
  samples: number[];
}

export interface DnsBenchmarkEntry {
  id: string;
  label: string;
  servers: string[];
  medianMs: number | null;
  minMs: number | null;
  maxMs: number | null;
  successRate: number;
  isSystem: boolean;
  note: string | null;
}

export interface BufferbloatResult {
  grade: string;
  idleLatencyMs: number | null;
  downloadLatencyMs: number | null;
  uploadLatencyMs: number | null;
  downloadIncreaseMs: number | null;
  uploadIncreaseMs: number | null;
  downloadMbps: number | null;
  uploadMbps: number | null;
  message: string;
}

export interface CaptivePortalResult {
  detected: boolean;
  status: 'open' | 'portal' | 'blocked' | 'unknown';
  httpStatus: number | null;
  portalUrl: string | null;
  detail: string;
}

export interface PortProbeResult {
  id: string;
  label: string;
  protocol: 'tcp' | 'udp';
  host: string;
  port: number;
  status: 'open' | 'blocked' | 'unknown';
  latencyMs: number | null;
  detail: string;
}

export interface CafeReadinessResult {
  verdict: 'ready' | 'degraded' | 'not-ready' | 'unknown';
  score: number;
  stun: PortProbeResult;
  ports: PortProbeResult[];
  uploadMbps: number | null;
  jitterMs: number | null;
  notes: string[];
}

export interface DnsLeakResult {
  status: 'ok' | 'warning' | 'critical' | 'unknown';
  vpnDetected: boolean;
  vpnInterfaces: string[];
  encryptedDns: 'yes' | 'no' | 'unknown';
  dnsServers: string[];
  systemDnsPointsToGateway: boolean;
  detail: string;
}

export interface NetworkProfileResult {
  profile: 'Public' | 'Private' | 'Domain' | 'Unknown';
  interfaceName: string | null;
  detail: string;
  warning: string | null;
}

export interface SecuritySnapshot {
  openNetwork: boolean;
  openSsid: string | null;
  evilTwinRisk: 'none' | 'suspicious' | 'high';
  evilTwinDetail: string | null;
  gatewayMacChanged: boolean;
  gatewayMacCurrent: string | null;
  gatewayMacBaseline: string | null;
  networkProfile: NetworkProfileResult;
  dnsLeak: DnsLeakResult;
  vpnDetected: boolean;
  vpnInterfaces: string[];
  encryptedDns: 'yes' | 'no' | 'unknown';
  findings: SecurityFinding[];
}

export interface SpeedDiagnostics {
  mode: DataMode;
  timestamp: string;
  durationMs: number;
  gateway: PingSummary | null;
  internet: PingSummary | null;
  dns: DnsBenchmarkEntry[];
  bufferbloat: BufferbloatResult;
  captivePortal: CaptivePortalResult;
  cafeReadiness: CafeReadinessResult;
  mtu: number | null;
  publicIp: string | null;
  /** Connection context when these diagnostics were recorded. */
  connectionKind: ConnectionContextKind | null;
  gatewayIp: string | null;
  warnings: ScanWarning[];
}

/* ------------------------------------------------------------------ */
/* LAN discovery                                                       */
/* ------------------------------------------------------------------ */

export interface LanDevice {
  ip: string;
  mac: string;
  vendor: string;
  hostname: string | null;
  latencyMs: number | null;
  isGateway: boolean;
  isSelf: boolean;
  isStatic: boolean;
  isRandomMac: boolean;
  isNew: boolean;
  firstSeen: string | null;
  lastSeen: string;
  connectionHint: 'wired' | 'wireless' | 'unknown';
}

export interface LanScanResult {
  scannedAt: string;
  durationMs: number;
  source: DataMode;
  subnet: string | null;
  gatewayIp: string | null;
  selfIp: string | null;
  devices: LanDevice[];
  unknownDevices: LanDevice[];
  warnings: ScanWarning[];
}

/* ------------------------------------------------------------------ */
/* Optimization                                                        */
/* ------------------------------------------------------------------ */

export interface ChannelCandidate {
  channel: number;
  frequencyMhz: number;
  widthMhz: number;
  score: number;
  interference: number;
  neighborCount: number;
  coChannelCount: number;
  dfs: boolean;
}

export interface ChannelRecommendation extends ChannelCandidate {
  band: '2.4' | '5';
  bandLabel: string;
  rationale: string;
  alternatives: ChannelCandidate[];
}

export interface WifiIssue {
  id: string;
  severity: 'critical' | 'warning' | 'info';
  title: string;
  detail: string;
  recommendation: string;
}

export interface SecurityFinding {
  id: string;
  severity: 'critical' | 'warning' | 'info';
  title: string;
  detail: string;
  recommendation: string;
}

export interface SecurityAudit {
  grade: 'A' | 'B' | 'C' | 'D' | 'F';
  score: number;
  wpa3Count: number;
  wpa2Count: number;
  legacyCount: number;
  openCount: number;
  wpsEnabledCount: number;
  standards: { standard: WifiStandard; count: number }[];
  findings: SecurityFinding[];
}

export interface HealthInput {
  rssi: number | null;
  congestion: number;
  gatewayMs: number | null;
  internetMs: number | null;
  jitterMs: number | null;
  packetLossPct: number | null;
  securityScore: number;
}

export interface HealthFactor {
  label: string;
  weight: number;
  score: number;
}

export interface HealthScore {
  score: number;
  label: 'Optimal' | 'Good' | 'Fair' | 'Poor';
  factors: HealthFactor[];
}

export interface OptimizationReport {
  healthScore: number;
  healthLabel: 'Optimal' | 'Good' | 'Fair' | 'Poor';
  healthFactors: HealthFactor[];
  best24: ChannelRecommendation;
  best5: ChannelRecommendation;
  issues: WifiIssue[];
  security: SecurityAudit;
  currentRssi: number | null;
  noiseFloorDbm: number;
  phyRateMbps: number | null;
  recommendedStandard: WifiStandard;
  recommendedSecurity: string;
}

/* ------------------------------------------------------------------ */
/* Router guide / adapter                                              */
/* ------------------------------------------------------------------ */

export interface GuideStep {
  id: string;
  title: string;
  detail: string;
  brandPath: string | null;
  priority: 'critical' | 'recommended' | 'optional';
  verified: boolean;
}

export interface RouterGuide {
  brand: RouterBrand;
  adminUrl: string | null;
  gatewayIp: string | null;
  menuHints: string[];
  steps: GuideStep[];
  summary: string;
}

export interface RouterConfigPlan {
  ssid24: string;
  ssid5: string;
  channel24: number;
  width24: number;
  channel5: number;
  width5: number;
  mode: WifiStandard;
  dnsPrimary: string;
  dnsSecondary: string;
  security: string;
  disableWps: boolean;
}

export interface RouterApplyStep {
  label: string;
  status: 'success' | 'simulated' | 'skipped' | 'failed';
  detail: string;
}

export interface RouterApplyResult {
  adapterId: string;
  brand: RouterBrand;
  dryRun: boolean;
  applied: boolean;
  supported: boolean;
  message: string;
  steps: RouterApplyStep[];
}

export interface RouterAdapterInfo {
  id: string;
  label: string;
  description: string;
  brands: RouterBrand[];
  automationImplemented: boolean;
}

/* ------------------------------------------------------------------ */
/* Playwright router automation (Huawei ONT / ISP firmware)          */
/* ------------------------------------------------------------------ */

export interface EncryptedCredentialPayload {
  /** Base64 RSA-OAEP(SHA-256)-encrypted AES-256 key. */
  encryptedKey: string;
  /** Base64 12-byte AES-GCM IV. */
  iv: string;
  /** Base64 AES-GCM ciphertext with the 16-byte auth tag appended. */
  ciphertext: string;
}

export type RouterAutomationMode = 'preview' | 'apply';

export type RouterAutomationStepStatus = 'success' | 'warning' | 'failed' | 'skipped';

export interface RouterAutomationStep {
  id: string;
  label: string;
  status: RouterAutomationStepStatus;
  detail: string;
  at: string;
  durationMs: number;
  screenshotUrl: string | null;
}

export interface RouterAutomationScreenshot {
  label: string;
  url: string;
}

export interface HuaweiApplyPlan {
  channel24: number;
  width24: 20;
  channel5: number;
  width5: 20 | 40 | 80;
  dnsPrimary: string;
  dnsSecondary: string;
}

export interface RouterAutomationDetected {
  url: string;
  title: string;
  executable: string | null;
  loginUserSelector: string | null;
  loginPasswordSelector: string | null;
  channel24Selector: string | null;
  channel5Selector: string | null;
  dnsSelectors: string[];
  frames: number;
}

export interface RouterAutomationFieldState {
  kind: 'channel24' | 'width24' | 'channel5' | 'width5' | 'dnsPrimary' | 'dnsSecondary';
  label: string;
  selector: string;
  value: string | null;
  disabled: boolean;
  readOnly: boolean;
}

export interface HuaweiPreviousConfig {
  channel24: number | null;
  width24: number | null;
  channel5: number | null;
  width5: number | null;
  dnsPrimary: string | null;
  dnsSecondary: string | null;
}

export interface RouterApplyVerification {
  checkedAt: string;
  waitMs: number;
  passed: boolean;
  connectedSsid: string | null;
  connectedBssid: string | null;
  band: WifiBand | null;
  channel: number | null;
  widthMhz: number | null;
  rssi: number | null;
  linkSpeedMbps: number | null;
  dnsTarget: string;
  dnsOk: boolean;
  dnsLatencyMs: number | null;
  systemDnsServers: string[];
  notes: string[];
}

export interface RouterAutomationResult {
  runId: string;
  adapterId: 'huawei-ont-playwright';
  brand: RouterBrand;
  gatewayIp: string | null;
  mode: RouterAutomationMode | 'probe';
  plan: HuaweiApplyPlan;
  previewToken: string | null;
  previewExpiresAt: string | null;
  saved: boolean;
  steps: RouterAutomationStep[];
  screenshots: RouterAutomationScreenshot[];
  fallbackChecklist: GuideStep[];
  detected: RouterAutomationDetected;
  fieldStates: RouterAutomationFieldState[];
  previousConfig: HuaweiPreviousConfig;
  verification: RouterApplyVerification | null;
  message: string;
}

export interface RouterAutomationSession {
  token: string;
  gatewayIp: string;
  plan: HuaweiApplyPlan;
  createdAt: string;
  expiresAt: string;
}

export interface CollectorStatus {
  mode: DataMode;
  active: boolean;
  intervalMinutes: number;
  startedAt: string | null;
  lastRunAt: string | null;
  nextRunAt: string | null;
  sampleCount: number;
  lastSampleAt: string | null;
  lastError: string | null;
  dataDirBytes: number;
  dataDirFiles: number;
  dataDirPath: string;
  checkedAt: string;
}




/* ------------------------------------------------------------------ */
/* Telemetry / SSE                                                     */
/* ------------------------------------------------------------------ */

export interface TelemetrySample {
  ts: number;
  rssi: number | null;
  gatewayMs: number | null;
  internetMs: number | null;
  jitterMs: number | null;
  lossPct: number | null;
  healthScore: number | null;
  mode: DataMode;
  /** Active associated basic service set (mesh/repeater awareness). */
  bssid: string | null;
  ssid: string | null;
  band: WifiBand | null;
  linkSpeedMbps: number | null;
}

export interface TelemetryAlert {
  id: string;
  severity: 'critical' | 'warning' | 'info';
  title: string;
  detail: string;
  ts: number;
}

export interface TelemetryFrame {
  type: 'telemetry' | 'alert' | 'hello';
  sample?: TelemetrySample;
  alerts?: TelemetryAlert[];
  interface?: WifiInterfaceInfo | null;
  message?: string;
}

/* ------------------------------------------------------------------ */
/* History / trend / report                                            */
/* ------------------------------------------------------------------ */

export interface SnapshotAnalysis {
  healthScore: number;
  best24Channel: number;
  best5Channel: number;
  best5Width: number;
  securityGrade: string;
  issueCount: number;
  gatewayMs: number | null;
  internetMs: number | null;
  lossPct: number | null;
  ssid: string | null;
  bssid: string | null;
  rssi: number | null;
  accessPointCount: number;
}

export interface SnapshotDiagnostics {
  gatewayMs: number | null;
  internetMs: number | null;
  lossPct: number | null;
  jitterMs: number | null;
  dnsMs: number | null;
  bufferbloatGrade: string | null;
  mtu: number | null;
  captivePortalDetected: boolean | null;
  connectionKind?: ConnectionContextKind | null;
  gatewayIp?: string | null;
}

export interface Snapshot {
  id: string;
  createdAt: string;
  label: string;
  mode: DataMode;
  analysis: SnapshotAnalysis;
  accessPoints: AccessPoint[];
  gatewayIp: string | null;
  diagnosticsSummary: SnapshotDiagnostics | null;
}


export interface HealthComparison {
  before: Snapshot | null;
  after: Snapshot | null;
  deltas: {
    healthScore: number;
    rssi: number;
    gatewayMs: number | null;
    internetMs: number | null;
    lossPct: number | null;
    issueCount: number;
  } | null;
  verdict: string;
}

export interface TrendSample {
  ts: number;
  gatewayMs: number | null;
  internetMs: number | null;
  jitterMs: number | null;
  lossPct: number | null;
  dnsMs: number | null;
  healthScore: number | null;
  /** Connection context at sample time; absent on legacy samples. */
  connectionKind?: ConnectionContextKind | null;
  gatewayIp?: string | null;
  /** Data source for strict live/demo isolation (absent = legacy live sample). */
  mode?: DataMode;
  /** Latest known bufferbloat grade for this check (demo/diagnostics merge). */
  bufferbloatGrade?: string | null;
}

/** Compact persisted diagnostics record used for connection comparison. */
export interface DiagnosticsHistoryRecord {
  ts: number;
  connectionKind: ConnectionContextKind | null;
  /** Optional sanitized display label restored from a portable export. */
  label?: string | null;
  gatewayIp: string | null;
  gatewayMs: number | null;
  internetMs: number | null;
  /** Optional extra probe metrics carried by portable diagnostics records. */
  latencyMs?: number | null;
  downloadMbps?: number | null;
  uploadMbps?: number | null;
  jitterMs: number | null;
  lossPct: number | null;
  dnsMs: number | null;
  bufferbloatGrade: string | null;
  healthScore: number | null;
  /** Data source for strict live/demo isolation (absent = legacy live record). */
  mode?: DataMode;
}

export type ConnectionComparisonWindow = '1h' | '24h' | '7d';

export type ConnectionComparisonsByWindow = Partial<
  Record<ConnectionComparisonWindow, ConnectionComparison | null>
>;

export interface ConnectionContextSummary {
  kind: ConnectionContextKind;
  label: string;
  sampleCount: number;
  gatewayIps: string[];
  avgGatewayMs: number | null;
  avgInternetMs: number | null;
  avgJitterMs: number | null;
  avgLossPct: number | null;
  avgDnsMs: number | null;
  /** Most recent non-empty bufferbloat grade observed for this link type. */
  bufferbloatGrade: string | null;
  score: number;
}

export interface ConnectionComparison {
  contexts: ConnectionContextSummary[];
  bestKind: ConnectionContextKind | null;
  bestLabel: string | null;
  insight: string;
  sampleCount: number;
  /** Mode and window used for the comparison (for report export). */
  mode?: DataMode;
  window?: ConnectionComparisonWindow;
  generatedAt?: number;
}

export interface TrendAnalysis {
  peakHourLabel: string | null;
  peakInternetMs: number | null;
  baselineInternetMs: number | null;
  degradationPct: number | null;
  insight: string;
}

export interface TrendPayload {
  mode: DataMode;
  intervalMinutes: number;
  samples: TrendSample[];
  analysis: TrendAnalysis;
  nextRunAt: string | null;
  connectionComparison?: ConnectionComparison | null;
  /** Precomputed 1h / 24h / 7d comparisons for the selector card. */
  connectionComparisons?: ConnectionComparisonsByWindow | null;
  /** Active persistence backend so the UI badge reflects real disk fallback. */
  storageBackend?: StorageBackendStatus;
  /** Number of live diagnostics records eligible for the clear-history action. */
  diagnosticsHistoryCount?: number;
}

/* ------------------------------------------------------------------ */
/* Saved networks                                                      */
/* ------------------------------------------------------------------ */

export interface SavedNetwork {
  name: string;
  security: string | null;
  password: string | null;
  error: string | null;
}

export interface SavedNetworksResult {
  supported: boolean;
  platform: string;
  networks: SavedNetwork[];
  error: string | null;
}

/* ------------------------------------------------------------------ */
/* API envelope                                                        */
/* ------------------------------------------------------------------ */

export interface ApiError {
  error: string;
  detail?: string;
  action?: string;
}



