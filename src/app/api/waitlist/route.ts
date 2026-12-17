import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { createSlidingWindowRateLimiter } from '@/lib/rate-limit';
import { mutateStore } from '@/lib/store';
import { validateWaitlistPayload, type WaitlistSignup } from '@/lib/waitlist';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const STORE_FILE = 'waitlist.json';
const MAX_WAITLIST_ENTRIES = 500;
const RATE_LIMIT_MAX_PER_WINDOW = 5;
const RATE_LIMIT_WINDOW_MS = 10 * 60_000;
const MAX_BODY_BYTES = 4_096;
const DELIVERY_TIMEOUT_MS = 8_000;
const DEFAULT_NOTIFY_EMAIL = 'ilham@teknohere.com';

const limiter = createSlidingWindowRateLimiter();

interface WaitlistEntry extends WaitlistSignup {
  id: string;
  createdAt: string;
}

const NO_STORE = { 'Cache-Control': 'no-store' } as const;

function clientKey(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  return forwarded || request.headers.get('x-real-ip')?.trim() || 'unknown';
}

function json(body: Record<string, unknown>, status = 200, headers: Record<string, string> = {}): NextResponse {
  return NextResponse.json(body, { status, headers: { ...NO_STORE, ...headers } });
}

async function persistWaitlistEntry(entry: WaitlistEntry): Promise<void> {
  await mutateStore<{ entries: WaitlistEntry[] }>(STORE_FILE, { entries: [] }, (current) => ({
    entries: [entry, ...current.entries].slice(0, MAX_WAITLIST_ENTRIES),
  }));
}

async function deliverWaitlistEntry(entry: WaitlistEntry): Promise<void> {
  const webhookUrl = process.env.NETPULSE_WAITLIST_WEBHOOK_URL?.trim();
  if (webhookUrl) {
    const response = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ type: 'netpulse_windows_beta_signup', ...entry }),
      signal: AbortSignal.timeout(DELIVERY_TIMEOUT_MS),
      cache: 'no-store',
    });
    if (!response.ok) throw new Error(`Waitlist webhook returned HTTP ${response.status}`);
    return;
  }

  // Zero-signup email relay: set NETPULSE_WAITLIST_WEBHOOK_URL for Formspree/Zapier/etc.
  // sendm8's email-in-URL endpoint stores submissions and sends a one-time confirmation
  // email to NETPULSE_WAITLIST_EMAIL on first use; delivery starts after confirmation.
  const notifyEmail = process.env.NETPULSE_WAITLIST_EMAIL?.trim() || DEFAULT_NOTIFY_EMAIL;
  const response = await fetch(`https://sendm8.com/f/${encodeURIComponent(notifyEmail)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      email: entry.email,
      useCase: entry.useCase || 'unspecified',
      pain: entry.pain || '(not provided)',
      source: entry.source,
      submittedAt: entry.createdAt,
      subject: 'NetPulse Windows beta waitlist signup',
    }),
    signal: AbortSignal.timeout(DELIVERY_TIMEOUT_MS),
    cache: 'no-store',
  });
  if (!response.ok) throw new Error(`sendm8 returned HTTP ${response.status}`);
  const payload = (await response.json().catch(() => null)) as { ok?: boolean; error?: { message?: string } } | null;
  if (!payload?.ok) throw new Error(payload?.error?.message ?? 'sendm8 rejected the waitlist signup.');
}

export async function POST(request: Request): Promise<NextResponse> {
  const decision = limiter.check(clientKey(request), {
    maxPerMinute: RATE_LIMIT_MAX_PER_WINDOW,
    windowMs: RATE_LIMIT_WINDOW_MS,
  });
  if (!decision.allowed) {
    return json(
      { ok: false, error: 'Too many waitlist requests. Please try again in a few minutes.' },
      429,
      { 'Retry-After': String(decision.retryAfterSeconds) },
    );
  }

  const contentLength = Number(request.headers.get('content-length') ?? '0');
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    return json({ ok: false, error: 'Request body is too large.' }, 413);
  }

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return json({ ok: false, error: 'Invalid JSON body.' }, 400);
  }

  const parsed = validateWaitlistPayload(raw);
  if (!parsed.ok) return json({ ok: false, error: parsed.error }, 400);
  if (parsed.honeypot) return json({ ok: true });

  const entry: WaitlistEntry = {
    id: randomUUID(),
    createdAt: new Date().toISOString(),
    ...parsed.signup,
  };

  // Best-effort local persistence (durable on self-hosted disks, backup on serverless).
  try {
    await persistWaitlistEntry(entry);
  } catch (error) {
    console.error('[waitlist] local persistence failed', error);
  }

  try {
    await deliverWaitlistEntry(entry);
  } catch (error) {
    console.error('[waitlist] delivery failed', error);
    return json(
      { ok: false, error: 'Could not save your email right now. Please try again in a minute.' },
      502,
    );
  }

  return json({ ok: true });
}
