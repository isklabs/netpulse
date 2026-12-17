'use client';

import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import {
  ApiClientError,
  applyRouterUi,
  loadRouterAutomationKey,
  previewRouterUi,
  probeRouterUi,
  purgeRouterArtifacts,
  testRouterGateway,
  type RouterReachabilityResponse,
} from '@/lib/client-api';
import type { RouterAutomationResult } from '@/lib/types';
import type { GatewayInfo, HuaweiApplyPlan, RouterConfigPlan } from '@/lib/types';
import type { DataMode } from '@/lib/types';
import type { ToastItem } from '@/hooks/useToasts';
import { encryptRouterCredentials } from '@/lib/router-crypto';
import { DEFAULT_HUAWEI_PLAN, buildRollbackPlan, toHuaweiPlan } from '@/lib/router-automation-plan';
import { classifyConnectionContext, connectionKindLabel, routerAutomationGuard } from '@/lib/connection-context';
import type { ConnectionContext } from '@/lib/types';
import {
  COMMON_GATEWAY_PRESETS,
  isRfc1918Ipv4,
  publicRouterGatewayOverride,
  resolveRouterGateway,
  type GatewaySource,
} from '@/lib/gateway-resolution';
import { buildRouterConfigBackup } from '@/lib/router-config-backup';
import {
  classifyFiveGhzChannel,
  dfsFallbackChannels,
  getFiveGhzProfile,
  type FiveGhzFallback,
  type FiveGhzProfileId,
} from '@/lib/regulatory';
import { Icon } from './icons';
import { Badge, Button } from './ui';
import { RouterAutomationLog } from './RouterAutomationLog';

export function RouterApplyModal({
  open,
  onClose,
  mode,
  gateway,
  detectedGatewayIp,
  gatewaySource,
  connectionContext,
  plan,
  profile,
  pushToast,
}: {
  open: boolean;
  onClose: () => void;
  mode: DataMode;
  gateway: GatewayInfo | null;
  detectedGatewayIp: string | null;
  gatewaySource: GatewaySource | null;
  connectionContext: ConnectionContext | null;
  plan: RouterConfigPlan | null;
  profile: FiveGhzProfileId;
  pushToast: (toast: Omit<ToastItem, 'id' | 'ts'>) => void;
}): ReactElement | null {
  const [publicKey, setPublicKey] = useState<{ publicKey: string; algorithm: string } | null>(null);
  const [keyError, setKeyError] = useState<string | null>(null);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [gatewayInput, setGatewayInput] = useState('');
  const [gatewayEdited, setGatewayEdited] = useState(false);
  const [advancedHotspotOverride, setAdvancedHotspotOverride] = useState(false);
  const [reachability, setReachability] = useState<RouterReachabilityResponse | null>(null);
  const [reachabilityRunning, setReachabilityRunning] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [running, setRunning] = useState<'probe' | 'preview' | 'apply' | null>(null);
  const [result, setResult] = useState<RouterAutomationResult | null>(null);
  const [previewToken, setPreviewToken] = useState<string | null>(null);
  const [error, setError] = useState<{ message: string; action: string | null } | null>(null);
  const [channel5Override, setChannel5Override] = useState<number | null>(null);
  const [width5Override, setWidth5Override] = useState<20 | 40 | 80 | null>(null);
  const [rollbackPlan, setRollbackPlan] = useState<HuaweiApplyPlan | null>(null);
  const [rollbackNotice, setRollbackNotice] = useState<string | null>(null);

  const applyPlan = useMemo<HuaweiApplyPlan>(() => {
    if (rollbackPlan) return rollbackPlan;
    const base = plan ? toHuaweiPlan(plan, profile) : DEFAULT_HUAWEI_PLAN;
    return channel5Override === null
      ? base
      : { ...base, channel5: channel5Override, width5: width5Override ?? base.width5 };
  }, [plan, channel5Override, width5Override, rollbackPlan, profile]);
  const detectedIp = detectedGatewayIp ?? gateway?.ip ?? null;
  const gatewaySeed = detectedGatewayIp ?? gateway?.ip ?? null;
  const networkKey = connectionContext
    ? `${connectionContext.kind}|${connectionContext.gatewayIp ?? ''}`
    : '';
  const clientEnvGateway = publicRouterGatewayOverride();
  const enteredGateway = gatewayInput.trim();
  const gatewayInvalid = enteredGateway.length > 0 && !isRfc1918Ipv4(enteredGateway);
  const gatewayResolution = resolveRouterGateway({
    explicit: gatewayEdited && !gatewayInvalid ? enteredGateway : null,
    envOverride: clientEnvGateway,
    osDetected: gatewaySeed,
  });
  const gatewaySourceLabel: GatewaySource = gatewayEdited
    ? gatewayResolution.source
    : clientEnvGateway
      ? 'env'
      : (gatewaySource ?? gatewayResolution.source);
  const gatewayIp = gatewayResolution.ip;
  const gatewayIsDetected = detectedIp !== null && detectedIp === gatewayIp;
  const effectiveConnectionContext = classifyConnectionContext({
    gatewayIp,
    bssid: gatewayIsDetected ? (connectionContext?.bssid ?? null) : null,
    interfaceType: connectionContext?.interfaceType ?? 'wifi',
    wifiScanAvailable: connectionContext?.wifiScanAvailable ?? true,
  });
  const automationGuard = routerAutomationGuard(effectiveConnectionContext, advancedHotspotOverride);
  const backup = result
    ? buildRouterConfigBackup({ result, gatewayIp, profile })
    : null;
  const demo = mode === 'demo';
  const profileInfo = getFiveGhzProfile(profile);
  const channelGuard = classifyFiveGhzChannel(applyPlan.channel5, profile);
  const fallbacks = dfsFallbackChannels(profile);
  const lockedFields = (result?.fieldStates ?? []).filter((field) => field.disabled || field.readOnly);
  const canPreview =
    !demo &&
    Boolean(plan) &&
    !gatewayInvalid &&
    username.trim().length > 0 &&
    password.length > 0 &&
    running === null &&
    publicKey !== null &&
    channelGuard.allowed &&
    automationGuard.allowed;
  const canApply =
    !demo &&
    Boolean(previewToken && result?.mode === 'preview') &&
    confirm &&
    running === null &&
    lockedFields.length === 0 &&
    !gatewayInvalid &&
    channelGuard.allowed &&
    automationGuard.allowed &&
    Boolean(plan);

  useEffect(() => {
    if (!open) return;
    setResult(null);
    setPreviewToken(null);
    setError(null);
    setKeyError(null);
    setConfirm(false);
    setChannel5Override(null);
    setWidth5Override(null);
    setRollbackPlan(null);
    setRollbackNotice(null);
    setReachability(null);
    setReachabilityRunning(false);
    setGatewayEdited(false);
    setAdvancedHotspotOverride(false);
    setGatewayInput(
      resolveRouterGateway({
        envOverride: publicRouterGatewayOverride(),
        osDetected: gatewaySeed,
      }).ip,
    );
    if (demo) return;
    let cancelled = false;
    void loadRouterAutomationKey()
      .then((key) => {
        if (!cancelled) setPublicKey({ publicKey: key.publicKey, algorithm: key.algorithm });
      })
      .catch((loadError: unknown) => {
        if (!cancelled) setKeyError(loadError instanceof Error ? loadError.message : String(loadError));
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, mode, gatewaySeed]);

  const previousNetworkKey = useRef<string | null>(null);

  useEffect(() => {
    if (!open) {
      previousNetworkKey.current = networkKey;
      return;
    }
    if (previousNetworkKey.current === null) {
      previousNetworkKey.current = networkKey;
      return;
    }
    if (previousNetworkKey.current === networkKey) return;
    previousNetworkKey.current = networkKey;
    const hadPreview = previewToken !== null || result?.mode === 'preview';
    setPreviewToken(null);
    setConfirm(false);
    setReachability(null);
    setError(null);
    if (hadPreview) setResult(null);
    const nextGateway = connectionContext?.gatewayIp ?? detectedIp;
    if (nextGateway) {
      setGatewayInput(nextGateway);
      setGatewayEdited(false);
    }
    if (hadPreview) {
      pushToast({
        severity: 'info',
        title: 'Preview token invalidated by network change',
        detail: `Now on ${connectionKindLabel(connectionContext?.kind)} (${
          connectionContext?.gatewayIp ?? 'unknown gateway'
        }). Re-run Preview against the new network before applying.`,
      });
    }
  }, [open, networkKey, previewToken, result, connectionContext, detectedIp, pushToast]);

  useEffect(() => {
    if (!open) {
      setPassword('');
      setShowPassword(false);
      setUsername('');
      setResult(null);
      setPreviewToken(null);
      setError(null);
      setConfirm(false);
    }
    const previousOverflow = document.body.style.overflow;
    if (open) document.body.style.overflow = 'hidden';
    const handler = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && !running) onClose();
    };
    window.addEventListener('keydown', handler);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handler);
    };
  }, [open, running, onClose]);

  const encryptForRequest = async (): Promise<Awaited<ReturnType<typeof encryptRouterCredentials>>> => {
    if (!publicKey) throw new Error('Encryption key is not ready. Reopen the modal or retry.');
    return encryptRouterCredentials(publicKey.publicKey, { username, password });
  };

  const chooseFallback = (fallback: FiveGhzFallback): void => {
    setRollbackPlan(null);
    setRollbackNotice(null);
    setChannel5Override(fallback.channel);
    setWidth5Override(fallback.widthMhz);
    setPreviewToken(null);
    setResult(null);
    setConfirm(false);
    pushToast({
      severity: 'info',
      title: `5 GHz channel set to ${fallback.label}`,
      detail: `Re-run Preview to authorize Apply for the ${profileInfo.shortLabel} fallback.`,
    });
  };

  const handleStartRollback = (): void => {
    if (!result?.previousConfig) return;
    const rollback = buildRollbackPlan(result.previousConfig, profile);
    if (!rollback.plan) {
      pushToast({ severity: 'warning', title: 'Rollback unavailable', detail: rollback.error ?? 'Missing previous values.' });
      return;
    }
    setRollbackPlan(rollback.plan);
    setChannel5Override(null);
    setWidth5Override(null);
    setPreviewToken(null);
    setResult(null);
    setConfirm(false);
    setPassword('');
    setRollbackNotice(
      `Rollback plan loaded: 2.4G CH ${rollback.plan.channel24}/20 MHz, 5G CH ${rollback.plan.channel5}/${rollback.plan.width5} MHz, DNS ${rollback.plan.dnsPrimary}/${rollback.plan.dnsSecondary}. Re-enter credentials, Preview, then confirm Apply.`,
    );
  };

  const updateGateway = (value: string): void => {
    setGatewayInput(value);
    setGatewayEdited(true);
    setReachability(null);
    setPreviewToken(null);
    setResult(null);
    setConfirm(false);
    setError(null);
  };

  const handleReachability = async (): Promise<void> => {
    if (gatewayInvalid) return;
    setReachabilityRunning(true);
    setReachability(null);
    try {
      const data = await testRouterGateway(gatewayIp);
      setReachability(data);
      pushToast({
        severity: data.reachable ? 'success' : 'warning',
        title: data.reachable ? 'Gateway reachable' : 'Gateway did not answer',
        detail: data.detail,
      });
    } catch (reachError) {
      const message = reachError instanceof Error ? reachError.message : String(reachError);
      setError({ message, action: reachError instanceof ApiClientError ? reachError.action : null });
    } finally {
      setReachabilityRunning(false);
    }
  };

  const handleDownloadBackup = (): void => {
    if (!backup) return;
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `netpulse-router-config-${backup.runId.slice(0, 8)}.json`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    pushToast({
      severity: 'success',
      title: 'Config backup downloaded',
      detail: 'Channel, width and DNS values only — no credentials, preview token or screenshots.',
    });
  };

  const handlePurgeArtifacts = async (): Promise<void> => {
    if (!result) return;
    try {
      const response = await purgeRouterArtifacts(result.runId);
      setResult((previous) =>
        previous
          ? {
              ...previous,
              screenshots: [],
              steps: previous.steps.map((step) => ({ ...step, screenshotUrl: null })),
            }
          : previous,
      );
      pushToast({
        severity: 'success',
        title: 'Router screenshots deleted',
        detail: `${response.cleanup.deletedRuns} run folder(s) removed from .data/router-runs.`,
      });
    } catch (purgeError) {
      pushToast({
        severity: 'critical',
        title: 'Screenshot cleanup failed',
        detail: purgeError instanceof Error ? purgeError.message : String(purgeError),
      });
    }
  };

  const handleProbe = async (): Promise<void> => {
    if (!gatewayIp) return;
    setRunning('probe');
    setError(null);
    try {
      const data = await probeRouterUi(gatewayIp, applyPlan, profile);
      setResult(data.result);
      pushToast({ severity: 'info', title: 'Router UI probed', detail: data.result.message });
    } catch (probeError) {
      const message = probeError instanceof Error ? probeError.message : String(probeError);
      setError({ message, action: probeError instanceof ApiClientError ? probeError.action : null });
    } finally {
      setRunning(null);
    }
  };

  const handlePreview = async (): Promise<void> => {
    if (!gatewayIp || !publicKey) return;
    setRunning('preview');
    setError(null);
    try {
      const credentials = await encryptForRequest();
      const data = await previewRouterUi(gatewayIp, applyPlan, credentials, profile, advancedHotspotOverride);
      setResult(data.result);
      setPreviewToken(data.result.previewToken);
      pushToast({
        severity: data.result.previewToken ? 'success' : 'warning',
        title: data.result.previewToken ? 'Preview complete — review before saving' : 'Preview needs manual fallback',
        detail: data.result.message,
      });
    } catch (previewError) {
      const message = previewError instanceof Error ? previewError.message : String(previewError);
      setError({ message, action: previewError instanceof ApiClientError ? previewError.action : null });
    } finally {
      setRunning(null);
    }
  };

  const handleApply = async (): Promise<void> => {
    if (!gatewayIp || !previewToken || !confirm) return;
    setRunning('apply');
    setError(null);
    try {
      const credentials = await encryptForRequest();
      const data = await applyRouterUi({
        gatewayIp,
        plan: applyPlan,
        credentials,
        previewToken,
        confirm: true,
        profile,
        advancedOverride: advancedHotspotOverride,
      });
      setResult(data.result);
      setPassword('');
      setShowPassword(false);
      setPreviewToken(null);
      setConfirm(false);
      pushToast({
        severity: data.result.saved ? 'success' : 'warning',
        title: data.result.saved ? 'Router configuration saved' : 'Apply finished with warnings',
        detail: data.result.message,
      });
    } catch (applyError) {
      const message = applyError instanceof Error ? applyError.message : String(applyError);
      setError({ message, action: applyError instanceof ApiClientError ? applyError.action : null });
    } finally {
      setRunning(null);
    }
  };

  if (!open) return null;


  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/70 p-gutter-md backdrop-blur-sm sm:items-center"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !running) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="router-apply-title"
        className="my-gutter-lg w-full max-w-3xl rounded-md border border-dark-outline-variant bg-dark-surface-container shadow-2xl"
      >
        <div className="flex items-start justify-between gap-gutter-md border-b border-dark-outline-variant px-gutter-lg py-gutter-md">
          <div className="flex items-start gap-gutter-sm">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded border border-dark-outline-variant bg-dark-surface-container-high text-dark-secondary">
              <Icon name="terminal" size={18} />
            </span>
            <div>
              <h2 id="router-apply-title" className="font-headline text-headline-md text-dark-on-surface">
                Huawei ONT · Playwright Auto-Apply
              </h2>
              <p className="font-body text-body-sm text-dark-on-surface-variant">
                {gatewayIp} · Preview first, then explicitly confirm before saving.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={running !== null}
            aria-label="Close router auto-apply"
            className="rounded p-1 text-dark-on-surface-variant hover:text-dark-on-surface disabled:opacity-40"
          >
            <Icon name="x" size={18} />
          </button>
        </div>

        <div className="flex flex-col gap-gutter-md px-gutter-lg py-gutter-md">
          <div className="flex flex-wrap items-center gap-gutter-sm">
            <Badge tone="cyan">Huawei ONT selectors</Badge>
            <Badge tone={gatewayIsDetected && gateway?.brand === 'Huawei' ? 'optimal' : 'warning'}>
              Detected brand: {gatewayIsDetected ? (gateway?.brand ?? 'unknown') : 'manual gateway'}
            </Badge>
            <Badge tone="neutral">{profileInfo.shortLabel}</Badge>
            <Badge tone={effectiveConnectionContext.mobileHotspot ? 'warning' : effectiveConnectionContext.kind === 'wired-or-usb' ? 'cyan' : 'neutral'}>
              {effectiveConnectionContext.label}
            </Badge>
            <Badge tone="neutral">AES-256-GCM + RSA-OAEP</Badge>
            {publicKey ? <Badge tone="neutral">{publicKey.algorithm}</Badge> : null}
          </div>

          {effectiveConnectionContext.mobileHotspot ? (
            <div className="flex flex-col gap-gutter-sm rounded border border-warning/50 bg-warning/10 p-gutter-sm">
              <div className="flex items-start gap-gutter-sm">
                <Icon name="alert" size={16} className="mt-0.5 shrink-0 text-warning" />
                <div>
                  <p className="font-body text-body-md text-dark-on-surface">
                    {automationGuard.error ??
                      `${effectiveConnectionContext.label} detected — ${
                        advancedHotspotOverride ? 'advanced override enabled' : 'router automation blocked'
                      }`}
                  </p>
                  <p className="font-body text-body-sm text-dark-on-surface-variant">
                    {advancedHotspotOverride
                      ? 'Preview/Apply will try to reach this gateway. Mobile hotspots normally have no router admin UI, so expect a failure; use the phone settings instead.'
                      : (automationGuard.detail ??
                        'The phone manages this hotspot. Preview and Apply cannot configure iOS/Android hotspot settings.')}
                  </p>
                  {!advancedHotspotOverride && automationGuard.action ? (
                    <p className="font-body text-body-sm text-dark-on-surface-variant">{automationGuard.action}</p>
                  ) : null}
                </div>
              </div>
              <label className="flex cursor-pointer items-start gap-gutter-sm rounded border border-dark-outline-variant bg-dark-surface-container-low p-gutter-sm">
                <input
                  type="checkbox"
                  checked={advancedHotspotOverride}
                  onChange={(event) => {
                    setAdvancedHotspotOverride(event.target.checked);
                    setPreviewToken(null);
                    setConfirm(false);
                  }}
                  disabled={running !== null}
                  className="mt-0.5 h-4 w-4 shrink-0 rounded border-dark-outline bg-dark-surface accent-dark-primary"
                />
                <span className="font-body text-body-sm text-dark-on-surface-variant">
                  Advanced override: attempt Preview/Apply against this hotspot gateway anyway. This normally fails
                  because mobile hotspots do not expose router admin pages.
                </span>
              </label>
            </div>
          ) : null}

          <div className="flex items-start gap-gutter-sm rounded border border-warning/30 bg-warning/5 p-gutter-sm">
            <Icon name="lock" size={16} className="mt-0.5 shrink-0 text-warning" />
            <p className="font-body text-body-sm text-dark-on-surface-variant">
              Your router password is encrypted in this browser with an ephemeral server key, decrypted in memory for the
              Playwright login, and never written to disk or logs. The ONT admin page is HTTP on your LAN — use this only on a
              trusted network. Apply can briefly interrupt WiFi.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-gutter-sm rounded border border-dark-outline-variant bg-dark-surface-container-low p-gutter-md sm:grid-cols-2">
            <div className="flex flex-col gap-gutter-sm">
              <div className="flex flex-col gap-1">
                <label
                  htmlFor="router-gateway-input"
                  className="font-label text-label-sm uppercase text-dark-on-surface-variant"
                >
                  Target gateway
                </label>
                <input
                  id="router-gateway-input"
                  value={gatewayInput}
                  onChange={(event) => updateGateway(event.target.value)}
                  disabled={running !== null || reachabilityRunning}
                  list="router-gateway-presets"
                  inputMode="decimal"
                  spellCheck={false}
                  placeholder="Auto-detect or enter 192.168.x.x"
                  className="w-full rounded border border-dark-outline-variant bg-dark-surface-container px-gutter-sm py-2 font-mono text-mono-md tabular-nums text-dark-on-surface placeholder:text-dark-on-surface-variant/60 focus:border-dark-secondary focus:outline-none disabled:opacity-50"
                />
                <datalist id="router-gateway-presets">
                  {detectedIp ? <option value={detectedIp} label="OS auto-detected gateway" /> : null}
                  {COMMON_GATEWAY_PRESETS.map((preset) => (
                    <option key={preset} value={preset} label="Common private router IP" />
                  ))}
                </datalist>
                <p className="font-mono text-mono-sm tabular-nums text-dark-on-surface-variant">
                  OS-detected: {detectedIp ?? 'not detected'} · source: {gatewaySourceLabel}
                </p>
                {gatewayInvalid ? (
                  <p className="font-body text-body-sm text-dark-error">
                    Enter a private RFC1918 IPv4 address (10.x.x.x, 172.16–31.x.x, 192.168.x.x).
                  </p>
                ) : null}
              </div>
              <div className="flex flex-wrap gap-1">
                {detectedIp ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => updateGateway(detectedIp)}
                    disabled={running !== null || reachabilityRunning}
                  >
                    Use detected {detectedIp}
                  </Button>
                ) : null}
                {COMMON_GATEWAY_PRESETS.map((preset) => (
                  <Button
                    key={preset}
                    size="sm"
                    variant="ghost"
                    onClick={() => updateGateway(preset)}
                    disabled={running !== null || reachabilityRunning}
                  >
                    {preset}
                  </Button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-gutter-sm">
                <Button
                  size="sm"
                  variant="secondary"
                  icon="radar"
                  onClick={() => void handleReachability()}
                  loading={reachabilityRunning}
                  disabled={demo || gatewayInvalid || reachabilityRunning || running !== null}
                >
                  Test Gateway Reachability
                </Button>
                {reachability ? (
                  <Badge tone={reachability.reachable ? 'optimal' : 'critical'}>
                    {reachability.reachable
                      ? `HTTP ${reachability.status ?? '—'} · ${reachability.latencyMs ?? '—'} ms`
                      : 'No response'}
                  </Badge>
                ) : null}
              </div>
              {reachability ? (
                <p className="font-body text-body-sm text-dark-on-surface-variant">{reachability.detail}</p>
              ) : null}
              <p className="font-mono text-mono-sm text-dark-on-surface-variant">
                {gatewayIsDetected ? `${gateway?.vendor ?? 'unknown'} · ${gateway?.mac ?? 'no MAC'}` : 'Manual/ENV override'}
              </p>
            </div>
            <div>
              <span className="font-label text-label-sm uppercase text-dark-on-surface-variant">Plan to apply</span>
              <p className="font-mono text-mono-sm tabular-nums text-dark-on-surface">
                2.4G CH {applyPlan.channel24} · 20 MHz · 5G CH {applyPlan.channel5} · {applyPlan.width5} MHz
              </p>
              <p className="font-mono text-mono-sm text-dark-on-surface-variant">
                DNS {applyPlan.dnsPrimary} / {applyPlan.dnsSecondary}
              </p>
            </div>
          </div>

          {!channelGuard.allowed ? (
            <div className="flex flex-col gap-gutter-sm rounded border border-dark-error/50 bg-dark-error-container/15 p-gutter-sm">
              <div className="flex items-start gap-gutter-sm">
                <Icon name="alert" size={16} className="mt-0.5 shrink-0 text-dark-error" />
                <div>
                  <p className="font-body text-body-md text-dark-error">
                    5 GHz CH {applyPlan.channel5} is blocked by the {profileInfo.shortLabel} profile
                  </p>
                  <p className="font-body text-body-sm text-dark-on-surface-variant">{channelGuard.reason}</p>
                  <p className="font-body text-body-sm text-dark-on-surface-variant">
                    Apply is disabled until a legal channel is selected. Use a profile fallback below.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-gutter-sm">
                {fallbacks.map((fallback) => (
                  <Button
                    key={`${fallback.channel}-${fallback.widthMhz}`}
                    size="sm"
                    variant="secondary"
                    onClick={() => chooseFallback(fallback)}
                  >
                    Use {fallback.label}
                  </Button>
                ))}
              </div>
            </div>
          ) : channelGuard.isDfs ? (
            <div className="flex flex-col gap-gutter-sm rounded border border-warning/50 bg-warning/10 p-gutter-sm">
              <div className="flex items-start gap-gutter-sm">
                <Icon name="alert" size={16} className="mt-0.5 shrink-0 text-warning" />
                <div>
                  <p className="font-body text-body-md text-dark-on-surface">
                    DFS channel CH {applyPlan.channel5} selected
                  </p>
                  <p className="font-body text-body-sm text-dark-on-surface-variant">
                    {channelGuard.reason} This is allowed by {profileInfo.shortLabel}. If that outage is unacceptable,
                    fall back to a non-DFS channel now.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-gutter-sm">
                {fallbacks.map((fallback) => (
                  <Button
                    key={`${fallback.channel}-${fallback.widthMhz}`}
                    size="sm"
                    variant="secondary"
                    onClick={() => chooseFallback(fallback)}
                  >
                    Use non-DFS {fallback.label}
                  </Button>
                ))}
              </div>
            </div>
          ) : null}

          {rollbackNotice ? (
            <div className="flex items-start gap-gutter-sm rounded border border-dark-secondary/40 bg-dark-secondary-container/15 p-gutter-sm">
              <Icon name="history" size={16} className="mt-0.5 shrink-0 text-dark-secondary" />
              <p className="font-body text-body-sm text-dark-on-surface-variant">{rollbackNotice}</p>
            </div>
          ) : null}

          {demo ? (
            <div className="flex items-start gap-gutter-sm rounded border border-dark-secondary/30 bg-dark-secondary-container/15 p-gutter-sm">
              <Icon name="info" size={16} className="mt-0.5 shrink-0 text-dark-secondary" />
              <p className="font-body text-body-sm text-dark-on-surface-variant">
                Auto-apply is disabled in Demo Mode. Switch Demo Mode off to launch Playwright against the real gateway.
              </p>
            </div>
          ) : null}

          {keyError ? <p className="font-mono text-mono-sm text-dark-error">Encryption key unavailable: {keyError}</p> : null}


          <div className="grid grid-cols-1 gap-gutter-sm sm:grid-cols-2">
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm uppercase text-dark-on-surface-variant">Router username</span>
              <input
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                disabled={demo || running !== null}
                autoComplete="username"
                spellCheck={false}
                placeholder="From the router label"
                className="rounded border border-dark-outline-variant bg-dark-surface-container-low px-gutter-sm py-2 font-mono text-mono-md text-dark-on-surface placeholder:text-dark-on-surface-variant/60 focus:border-dark-secondary focus:outline-none disabled:opacity-50"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm uppercase text-dark-on-surface-variant">Router password</span>
              <span className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  disabled={demo || running !== null}
                  autoComplete="current-password"
                  spellCheck={false}
                  placeholder="Never stored"
                  className="w-full rounded border border-dark-outline-variant bg-dark-surface-container-low px-gutter-sm py-2 pr-10 font-mono text-mono-md text-dark-on-surface placeholder:text-dark-on-surface-variant/60 focus:border-dark-secondary focus:outline-none disabled:opacity-50"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((previous) => !previous)}
                  className="absolute right-1 top-1/2 -translate-y-1/2 rounded p-1.5 text-dark-on-surface-variant hover:text-dark-on-surface"
                  aria-label={showPassword ? 'Hide router password' : 'Show router password'}
                >
                  <Icon name={showPassword ? 'eye-off' : 'eye'} size={15} />
                </button>
              </span>
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-gutter-sm">
            <Button
              size="sm"
              variant="secondary"
              icon="radar"
              onClick={() => void handleProbe()}
              loading={running === 'probe'}
              disabled={demo || gatewayInvalid || running !== null}
            >
              Probe UI (no login)
            </Button>
            <Button
              size="sm"
              variant="primary"
              icon="play"
              onClick={() => void handlePreview()}
              loading={running === 'preview'}
              disabled={!canPreview}
            >
              Preview changes (dry-run)
            </Button>
            {previewToken ? <Badge tone="info">Preview token active</Badge> : null}
            {backup ? (
              <Button size="sm" variant="ghost" icon="download" onClick={handleDownloadBackup} disabled={running !== null}>
                Download Config Backup (.json)
              </Button>
            ) : null}
          </div>

          {lockedFields.length > 0 ? (
            <div className="flex items-start gap-gutter-sm rounded border border-dark-error/40 bg-dark-error-container/15 p-gutter-sm">
              <Icon name="lock" size={16} className="mt-0.5 shrink-0 text-dark-error" />
              <div>
                <p className="font-body text-body-md text-dark-error">ISP-locked fields detected — Apply is blocked</p>
                <p className="font-body text-body-sm text-dark-on-surface-variant">
                  {lockedFields.map((field) => `${field.label} (${field.disabled ? 'disabled' : 'readonly'})`).join(' · ')}
                </p>
                <p className="font-body text-body-sm text-dark-on-surface-variant">
                  ISP firmware customization prevents automatic edits here. Use the manual fallback checklist or ask the ISP
                  to unlock WLAN/DNS management.
                </p>
              </div>
            </div>
          ) : null}

          <label className="flex cursor-pointer items-start gap-gutter-sm rounded border border-dark-error/30 bg-dark-error-container/10 p-gutter-sm">
            <input
              type="checkbox"
              checked={confirm}
              onChange={(event) => setConfirm(event.target.checked)}
              disabled={!previewToken || running !== null}
              className="mt-0.5 h-4 w-4 shrink-0 rounded border-dark-outline bg-dark-surface accent-dark-primary"
            />
            <span className="font-body text-body-sm text-dark-on-surface-variant">
              I reviewed the preview screenshots and understand that applying will write channel/width/DNS values to the
              Huawei ONT and may briefly interrupt WiFi. This action requires the single-use preview token.
            </span>
          </label>

          <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <div className="flex flex-wrap items-center gap-gutter-sm">
              <Button
                size="sm"
                variant="danger"
                icon="zap"
                onClick={() => void handleApply()}
                loading={running === 'apply'}
                disabled={!canApply}
              >
                Apply & save to router
              </Button>
              {result?.mode === 'apply' && result.saved && buildRollbackPlan(result.previousConfig, profile).plan ? (
                <Button size="sm" variant="secondary" icon="history" onClick={handleStartRollback}>
                  Revert to Previous Settings
                </Button>
              ) : null}
              <Button size="sm" variant="ghost" onClick={onClose} disabled={running !== null}>
                Cancel
              </Button>
            </div>
            <span className="font-mono text-mono-sm text-dark-on-surface-variant">
              {running ? `Running ${running}…` : previewToken ? 'Ready to apply after confirmation' : 'Preview required before saving'}
            </span>
          </div>

          {error ? (
            <div className="rounded border border-dark-error/40 bg-dark-error-container/20 p-gutter-sm">
              <p className="font-body text-body-md text-dark-error">{error.message}</p>
              {error.action ? <p className="font-body text-body-sm text-dark-on-surface-variant">{error.action}</p> : null}
            </div>
          ) : null}

          <RouterAutomationLog result={result} onPurge={result ? () => void handlePurgeArtifacts() : undefined} />

          <p className="border-t border-dark-outline-variant pt-gutter-sm font-body text-body-sm text-dark-on-surface-variant">
            Login and selector automation is best-effort across Huawei firmware revisions. If a form is not found, no value is
            guessed or written; use the fallback checklist and screenshots. Credentials are never persisted; closing clears the
            fields.
          </p>
        </div>
      </div>
    </div>
  );
}

