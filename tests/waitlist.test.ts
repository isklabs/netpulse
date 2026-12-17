import { describe, expect, it } from 'vitest';
import {
  WAITLIST_PAIN_MAX_LENGTH,
  normalizeWaitlistEmail,
  normalizeWaitlistUseCase,
  validateWaitlistPayload,
} from '../src/lib/waitlist';

describe('Windows beta waitlist validation', () => {
  it('normalizes a valid email and bounds optional fields', () => {
    const result = validateWaitlistPayload({
      email: '  Ilham@Example.COM ',
      useCase: 'HOMELAB',
      pain: '  Bufferbloat\n\tin video calls\u0000  ' + 'x'.repeat(400),
      source: 'landing-windows-beta',
    });
    expect(result.ok).toBe(true);
    if (!result.ok || result.honeypot) throw new Error('expected signup');
    expect(result.signup.email).toBe('ilham@example.com');
    expect(result.signup.useCase).toBe('homelab');
    expect(result.signup.pain.startsWith('Bufferbloat in video calls')).toBe(true);
    expect(result.signup.pain.length).toBe(WAITLIST_PAIN_MAX_LENGTH);
    expect(result.signup.source).toBe('landing-windows-beta');
  });

  it('rejects malformed emails and control-character injection', () => {
    expect(normalizeWaitlistEmail('not-an-email')).toBeNull();
    expect(normalizeWaitlistEmail('a@b')).toBeNull();
    expect(normalizeWaitlistEmail('line\nbreak@example.com')).toBeNull();
    expect(normalizeWaitlistEmail('x'.repeat(250) + '@example.com')).toBeNull();
    expect(validateWaitlistPayload({ email: '' })).toEqual({ ok: false, error: 'Enter a valid email address.' });
  });

  it('accepts only allowlisted use cases and defaults empty optional fields', () => {
    expect(normalizeWaitlistUseCase('cafe-office')).toBe('cafe-office');
    expect(normalizeWaitlistUseCase('remote-work')).toBe('remote-work');
    expect(normalizeWaitlistUseCase('other')).toBe('other');
    expect(normalizeWaitlistUseCase('not-a-segment')).toBe('');
    expect(normalizeWaitlistUseCase(123)).toBe('');

    const result = validateWaitlistPayload({ email: 'user@example.com' });
    expect(result).toEqual({
      ok: true,
      honeypot: false,
      signup: {
        email: 'user@example.com',
        useCase: '',
        pain: '',
        source: 'landing-windows-beta',
      },
    });
  });

  it('silently accepts honeypot submissions and rejects non-object bodies', () => {
    expect(validateWaitlistPayload({ email: 'user@example.com', website: 'https://spam.example' })).toEqual({
      ok: true,
      honeypot: true,
    });
    expect(validateWaitlistPayload(null).ok).toBe(false);
    expect(validateWaitlistPayload(['user@example.com']).ok).toBe(false);
    expect(validateWaitlistPayload('user@example.com').ok).toBe(false);
  });
});
