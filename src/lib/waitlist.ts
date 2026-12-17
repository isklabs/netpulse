/** Validation + normalization for the Windows desktop beta waitlist. */

export const WAITLIST_USE_CASES = ['remote-work', 'homelab', 'cafe-office', 'other'] as const;
export type WaitlistUseCase = (typeof WAITLIST_USE_CASES)[number];

export const WAITLIST_EMAIL_MAX_LENGTH = 254;
export const WAITLIST_PAIN_MAX_LENGTH = 240;
export const WAITLIST_SOURCE_MAX_LENGTH = 64;

export interface WaitlistSignup {
  email: string;
  useCase: WaitlistUseCase | '';
  pain: string;
  source: string;
}

export type WaitlistValidation =
  | { ok: true; honeypot: true }
  | { ok: true; honeypot: false; signup: WaitlistSignup }
  | { ok: false; error: string };

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function cleanText(value: unknown, maxLength: number): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[\u0000-\u001F\u007F-\u009F]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

export function normalizeWaitlistEmail(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  if (/[\r\n\u0000-\u001F\u007F-\u009F]/.test(value)) return null;
  const email = value.trim().toLowerCase();
  if (!email || email.length > WAITLIST_EMAIL_MAX_LENGTH) return null;
  return EMAIL_PATTERN.test(email) ? email : null;
}

export function normalizeWaitlistUseCase(value: unknown): WaitlistUseCase | '' {
  if (typeof value !== 'string') return '';
  const normalized = value.trim().toLowerCase();
  return (WAITLIST_USE_CASES as readonly string[]).includes(normalized)
    ? (normalized as WaitlistUseCase)
    : '';
}

export function validateWaitlistPayload(raw: unknown): WaitlistValidation {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return { ok: false, error: 'Invalid request body.' };
  }
  const record = raw as Record<string, unknown>;
  const honeypot = cleanText(record.website, 64);
  if (honeypot.length > 0) return { ok: true, honeypot: true };

  const email = normalizeWaitlistEmail(record.email);
  if (!email) return { ok: false, error: 'Enter a valid email address.' };

  return {
    ok: true,
    honeypot: false,
    signup: {
      email,
      useCase: normalizeWaitlistUseCase(record.useCase),
      pain: cleanText(record.pain, WAITLIST_PAIN_MAX_LENGTH),
      source: cleanText(record.source, WAITLIST_SOURCE_MAX_LENGTH) || 'landing-windows-beta',
    },
  };
}
