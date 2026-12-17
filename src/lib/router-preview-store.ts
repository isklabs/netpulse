import { randomUUID } from 'node:crypto';
import type { HuaweiApplyPlan, RouterAutomationSession } from './types';

const TTL_MS = 5 * 60_000;

interface PreviewGlobals {
  __netpulseRouterPreviews?: Map<string, RouterAutomationSession>;
  __netpulseRouterLastRun?: number;
}

const globals = globalThis as typeof globalThis & PreviewGlobals;
globals.__netpulseRouterPreviews ??= new Map<string, RouterAutomationSession>();

function prune(now = Date.now()): void {
  const sessions = globals.__netpulseRouterPreviews;
  if (!sessions) return;
  for (const [token, session] of sessions) {
    if (Date.parse(session.expiresAt) <= now) sessions.delete(token);
  }
  while (sessions.size > 20) {
    const oldest = [...sessions.entries()].sort((a, b) => Date.parse(a[1].createdAt) - Date.parse(b[1].createdAt))[0];
    if (!oldest) break;
    sessions.delete(oldest[0]);
  }
}

/** Create a credential-free preview session; the plan is the only state held. */
export function createPreviewSession(gatewayIp: string, plan: HuaweiApplyPlan): RouterAutomationSession {
  prune();
  const now = new Date();
  const session: RouterAutomationSession = {
    token: randomUUID(),
    gatewayIp,
    plan,
    createdAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + TTL_MS).toISOString(),
  };
  globals.__netpulseRouterPreviews?.set(session.token, session);
  return session;
}

export function getPreviewSession(token: string): RouterAutomationSession | null {
  prune();
  return globals.__netpulseRouterPreviews?.get(token) ?? null;
}

/** Apply calls consume the preview token so a second save requires a new preview. */
export function consumePreviewSession(token: string): RouterAutomationSession | null {
  prune();
  const sessions = globals.__netpulseRouterPreviews;
  if (!sessions) return null;
  const session = sessions.get(token) ?? null;
  sessions.delete(token);
  return session;
}

export function plansMatch(a: HuaweiApplyPlan, b: HuaweiApplyPlan): boolean {
  return (
    a.channel24 === b.channel24 &&
    a.width24 === b.width24 &&
    a.channel5 === b.channel5 &&
    a.width5 === b.width5 &&
    a.dnsPrimary === b.dnsPrimary &&
    a.dnsSecondary === b.dnsSecondary
  );
}

/** Prevent concurrent Playwright sessions from fighting over one router UI. */
export function acquireRouterAutomationLock(): boolean {
  const now = Date.now();
  if (globals.__netpulseRouterLastRun && now - globals.__netpulseRouterLastRun < 120_000) return false;
  globals.__netpulseRouterLastRun = now;
  return true;
}

export function releaseRouterAutomationLock(): void {
  globals.__netpulseRouterLastRun = 0;
}
