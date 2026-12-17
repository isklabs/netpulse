import { NextResponse } from 'next/server';
import { isLoopbackRequest } from '@/lib/api-utils';
import { isPublicDemoMode } from '@/lib/public-demo';
import { routerAutomationGuard } from '@/lib/connection-context';
import { detectConnectionContext } from '@/lib/connection-context-server';
import {
  isRfc1918Ipv4,
  resolveRouterGateway,
  routerGatewayEnvOverride,
  type GatewaySource,
} from '@/lib/gateway-resolution';
import { getGatewayInfo } from '@/lib/network-info';
import { getRouterEncryptionPublicKey, decryptRouterCredentials } from '@/lib/router-credentials';
import { DEFAULT_FIVEG_PROFILE, parseFiveGhzProfile, type FiveGhzProfileId } from '@/lib/regulatory';
import { DEFAULT_HUAWEI_PLAN, sanitizeHuaweiPlan } from '@/lib/router-automation-plan';
import {
  acquireRouterAutomationLock,
  consumePreviewSession,
  createPreviewSession,
  plansMatch,
  releaseRouterAutomationLock,
} from '@/lib/router-preview-store';
import { runHuaweiOntAutomation } from '@/lib/router-automation/huawei';
import {
  purgeAllRouterArtifacts,
  purgeRouterRun,
  readRouterArtifact,
  saveRouterRunRecord,
  startRouterArtifactCleanup,
} from '@/lib/router-automation/artifacts';
import { verifyAppliedConfig } from '@/lib/router-post-apply';
import type { EncryptedCredentialPayload, HuaweiApplyPlan } from '@/lib/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 180;

const localOnly = (): NextResponse =>
  NextResponse.json(
    {
      error: 'Router auto-apply is only available from this device',
      detail: 'Open http://localhost:3000 on the machine running the server. The server binds to loopback.',
    },
    { status: 403 },
  );

const publicDemoDisabled = (): NextResponse =>
  NextResponse.json(
    {
      error: 'Router auto-apply is disabled in the public demo',
      detail: 'This deployment serves synthetic data only. Run NetPulse locally on 127.0.0.1 for router automation.',
    },
    { status: 403 },
  );

function errorResponse(message: string, status = 400, detail?: string, action?: string): NextResponse {
  return NextResponse.json({ error: message, detail, action }, { status });
}

function isEncryptedPayload(value: unknown): value is EncryptedCredentialPayload {
  if (!value || typeof value !== 'object') return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.encryptedKey === 'string' &&
    typeof record.iv === 'string' &&
    typeof record.ciphertext === 'string' &&
    record.encryptedKey.length > 0 &&
    record.iv.length > 0 &&
    record.ciphertext.length > 0
  );
}

interface ResolvedRouterGateway {
  ip: string;
  brand: string;
  source: GatewaySource;
  osDetectedIp: string | null;
}

async function resolveGateway(requestedGateway: string | null): Promise<ResolvedRouterGateway> {
  const osGateway = await getGatewayInfo();
  const resolution = resolveRouterGateway({
    explicit: requestedGateway,
    envOverride: routerGatewayEnvOverride(),
    osDetected: osGateway.ip,
  });
  return {
    ip: resolution.ip,
    brand: osGateway.ip === resolution.ip ? osGateway.brand : 'Generic',
    source: resolution.source,
    osDetectedIp: osGateway.ip,
  };
}

interface ReachabilityResult {
  gatewayIp: string;
  reachable: boolean;
  status: number | null;
  latencyMs: number | null;
  title: string | null;
  adminUrl: string;
  detail: string;
}

/** Password-free HTTP probe. Redirects are not followed, so TLS errors cannot occur. */
async function probeGatewayReachability(gatewayIp: string): Promise<ReachabilityResult> {
  const started = Date.now();
  try {
    const response = await fetch(`http://${gatewayIp}/`, {
      redirect: 'manual',
      signal: AbortSignal.timeout(4000),
      headers: { accept: 'text/html' },
    });
    const latencyMs = Date.now() - started;
    let title: string | null = null;
    if (response.status >= 200 && response.status < 400) {
      const body = (await response.text()).slice(0, 20_000);
      title = /<title[^>]*>([^<]{1,120})<\/title>/i.exec(body)?.[1]?.trim() ?? null;
    }
    return {
      gatewayIp,
      reachable: true,
      status: response.status,
      latencyMs,
      title,
      adminUrl: `http://${gatewayIp}`,
      detail: `Gateway answered HTTP ${response.status} in ${latencyMs} ms${title ? ` — “${title}”` : ''}.`,
    };
  } catch (error) {
    return {
      gatewayIp,
      reachable: false,
      status: null,
      latencyMs: Date.now() - started,
      title: null,
      adminUrl: `http://${gatewayIp}`,
      detail: `No HTTP response from ${gatewayIp}: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

function previewIsUsable(result: Awaited<ReturnType<typeof runHuaweiOntAutomation>>): boolean {
  const login = result.steps.find((step) => step.id === 'login');
  if (login?.status !== 'success') return false;
  const requiredSteps = ['wlan-2.4', 'wlan-5', 'dns'];
  if (!requiredSteps.every((id) => result.steps.find((step) => step.id === id)?.status === 'success')) return false;
  if (result.fieldStates.some((field) => field.disabled || field.readOnly)) return false;
  return Boolean(
    result.detected.channel24Selector &&
      result.detected.channel5Selector &&
      result.detected.dnsSelectors.length >= 2,
  );
}

export async function GET(request: Request): Promise<Response> {
  if (isPublicDemoMode()) return publicDemoDisabled();
  if (!isLoopbackRequest(request)) return localOnly();
  startRouterArtifactCleanup();
  const url = new URL(request.url);
  const action = url.searchParams.get('action');

  if (action === 'public-key') {
    const key = getRouterEncryptionPublicKey();
    return NextResponse.json(
      { ...key, ttlMinutes: 5, usage: 'Hybrid RSA-OAEP(SHA-256) + AES-256-GCM; private key never leaves this process.' },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  }

  if (action === 'artifact') {
    const runId = url.searchParams.get('runId') ?? '';
    const name = url.searchParams.get('name') ?? '';
    const buffer = await readRouterArtifact(runId, name);
    if (!buffer) return new NextResponse('Not found', { status: 404 });
    return new Response(new Uint8Array(buffer), {
      headers: {
        'Content-Type': 'image/png',
        'Content-Disposition': 'inline',
        'Cache-Control': 'no-store, max-age=0',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  }

  return errorResponse('Unsupported action. Use action=public-key or action=artifact.', 400);
}

export async function POST(request: Request): Promise<NextResponse> {
  if (isPublicDemoMode()) return publicDemoDisabled();
  if (!isLoopbackRequest(request)) return localOnly();
  startRouterArtifactCleanup();

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return errorResponse('Invalid JSON body.');
  const action = body.action;
  if (
    action !== 'probe' &&
    action !== 'preview' &&
    action !== 'apply' &&
    action !== 'reachability' &&
    action !== 'purge-artifacts'
  ) {
    return errorResponse('Unsupported action. Use reachability, probe, preview, apply or purge-artifacts.');
  }
  if (body.mode === 'demo') {
    return errorResponse('Auto-apply requires live mode. Switch Demo Mode off first.', 400);
  }
  if (action === 'purge-artifacts') {
    const runId = typeof body.runId === 'string' ? body.runId : null;
    try {
      const cleanup = runId ? await purgeRouterRun(runId) : await purgeAllRouterArtifacts();
      return NextResponse.json({ ok: true, cleanup });
    } catch (error) {
      return errorResponse('Could not purge screenshots', 400, error instanceof Error ? error.message : String(error));
    }
  }

  const requestedGatewayRaw = typeof body.gatewayIp === 'string' ? body.gatewayIp.trim() : '';
  if (requestedGatewayRaw && !isRfc1918Ipv4(requestedGatewayRaw)) {
    return errorResponse(
      'Gateway must be a private RFC1918 IPv4 address',
      400,
      `${requestedGatewayRaw} is not 10.x.x.x, 172.16–31.x.x or 192.168.x.x.`,
      'Use the auto-detected gateway or one of the common private presets. Public hosts are rejected to prevent SSRF.',
    );
  }
  const gateway = await resolveGateway(requestedGatewayRaw || null);
  const connectionContext = await detectConnectionContext(gateway.ip);
  const advancedOverride = body.advancedOverride === true;

  if (action === 'preview' || action === 'apply') {
    const guard = routerAutomationGuard(connectionContext, advancedOverride);
    if (!guard.allowed) {
      return NextResponse.json(
        {
          error: guard.error,
          detail: guard.detail,
          action: guard.action,
          connectionContext,
        },
        { status: 400 },
      );
    }
  }

  if (action === 'reachability') {
    const reachability = await probeGatewayReachability(gateway.ip);
    return NextResponse.json({
      ...reachability,
      gatewaySource: gateway.source,
      osDetectedGatewayIp: gateway.osDetectedIp,
      connectionContext,
    });
  }

  const fiveGhzProfile: FiveGhzProfileId = parseFiveGhzProfile(body.profile) ?? DEFAULT_FIVEG_PROFILE;
  const planResult =
    body.plan === undefined
      ? { plan: DEFAULT_HUAWEI_PLAN as HuaweiApplyPlan, error: null }
      : sanitizeHuaweiPlan(body.plan, fiveGhzProfile);
  if (!planResult.plan) return errorResponse('Invalid automation plan.', 400, planResult.error ?? undefined);

  if (!acquireRouterAutomationLock()) {
    return errorResponse(
      'Another router automation run is in progress',
      409,
      'Wait for it to finish (or two minutes) before starting another Playwright session.',
    );
  }

  try {
    if (action === 'probe') {
      const result = await runHuaweiOntAutomation({
        mode: 'probe',
        gatewayIp: gateway.ip,
        plan: planResult.plan,
      });
      await saveRouterRunRecord(result).catch(() => undefined);
      return NextResponse.json({ result, gateway, fiveGhzProfile, connectionContext });
    }

    if (!isEncryptedPayload(body.credentials)) {
      return errorResponse(
        'Encrypted router credentials are required',
        400,
        'The UI must fetch the ephemeral public key and send a hybrid-encrypted payload.',
      );
    }
    let credentials: { username: string; password: string };
    try {
      credentials = decryptRouterCredentials(body.credentials as EncryptedCredentialPayload);
    } catch (error) {
      return errorResponse(
        'Could not decrypt router credentials',
        400,
        error instanceof Error ? error.message : undefined,
        'Reload the modal to fetch a fresh public key and re-enter credentials.',
      );
    }

    if (action === 'preview') {
      const result = await runHuaweiOntAutomation({
        mode: 'preview',
        gatewayIp: gateway.ip,
        plan: planResult.plan,
        credentials,
      });
      if (previewIsUsable(result)) {
        const session = createPreviewSession(gateway.ip, planResult.plan);
        result.previewToken = session.token;
        result.previewExpiresAt = session.expiresAt;
        result.message = `${result.message} Preview token valid for 5 minutes; Apply requires explicit confirmation.`;
      } else {
        const lockedCount = result.fieldStates.filter((field) => field.disabled || field.readOnly).length;
        const failedStep = result.steps.find((step) => step.status !== 'success' && ['wlan-2.4', 'wlan-5', 'dns'].includes(step.id));
        result.message = `${result.message} ${
          lockedCount > 0
            ? `${lockedCount} ISP-locked field(s) prevent Apply.`
            : failedStep
              ? `Preview could not verify ${failedStep.label}.`
              : 'Preview did not match all Huawei selectors.'
        } No preview token was issued — use the screenshots and manual fallback checklist.`;
      }
      await saveRouterRunRecord(result).catch(() => undefined);
      return NextResponse.json({ result, gateway, fiveGhzProfile, connectionContext });
    }

    if (body.confirm !== true) {
      return errorResponse(
        'Explicit confirmation is required',
        400,
        'Review the preview screenshots, then set confirm=true. No router changes are saved without it.',
      );
    }
    if (typeof body.previewToken !== 'string' || body.previewToken.length === 0) {
      return errorResponse('A preview token is required before saving', 409, 'Run Preview first, then apply within 5 minutes.');
    }
    const session = consumePreviewSession(body.previewToken);
    if (!session) {
      return errorResponse(
        'Preview token is invalid or expired',
        409,
        'Preview tokens last five minutes and are single-use. Run Preview again.',
      );
    }
    if (session.gatewayIp !== gateway.ip) {
      return errorResponse(
        'Gateway changed since the preview',
        409,
        `Preview was for ${session.gatewayIp}; detected ${gateway.ip}. Rediscover and preview again.`,
      );
    }
    if (!plansMatch(session.plan, planResult.plan)) {
      return errorResponse(
        'Plan changed since the preview',
        409,
        'The channel/width/DNS plan must match the previewed plan exactly. Re-run Preview.',
      );
    }

    const result = await runHuaweiOntAutomation({
      mode: 'apply',
      gatewayIp: gateway.ip,
      plan: session.plan,
      credentials,
    });
    result.previewToken = null;
    result.previewExpiresAt = null;

    if (result.saved) {
      try {
        const verification = await verifyAppliedConfig(session.plan);
        result.verification = verification;
        result.steps.push({
          id: 'connectivity-verification',
          label: 'Post-apply connectivity check',
          status: verification.passed ? 'success' : 'warning',
          detail: verification.passed
            ? `Observed ${verification.band ?? '—'} GHz CH ${verification.channel ?? '—'} (${verification.widthMhz ?? '—'} MHz) and DNS ${verification.dnsTarget} answers in ${verification.dnsLatencyMs ?? '—'} ms.`
            : verification.notes.join(' '),
          at: new Date().toISOString(),
          durationMs: verification.waitMs,
          screenshotUrl: null,
        });
        result.message = `${result.message} Post-apply connectivity check ${verification.passed ? 'passed' : 'needs attention'}.`;
      } catch (error) {
        result.steps.push({
          id: 'connectivity-verification',
          label: 'Post-apply connectivity check',
          status: 'warning',
          detail: `Verification failed: ${error instanceof Error ? error.message : String(error)}`,
          at: new Date().toISOString(),
          durationMs: 0,
          screenshotUrl: null,
        });
      }
    }
    await saveRouterRunRecord(result).catch(() => undefined);
    return NextResponse.json({ result, gateway, fiveGhzProfile, connectionContext });
  } catch (error) {
    return errorResponse(
      'Router automation failed',
      500,
      error instanceof Error ? error.message : String(error),
      'Use the fallback manual checklist and verify the router UI before retrying.',
    );
  } finally {
    releaseRouterAutomationLock();
  }
}

