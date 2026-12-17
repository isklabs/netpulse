'use client';

import { track } from '@vercel/analytics';
import { useState, type FormEvent, type ReactElement } from 'react';
import { BpIcon } from './BpIcon';

type SubmitStatus = 'idle' | 'submitting' | 'success' | 'error';

const USE_CASE_OPTIONS = [
  { value: '', label: 'Select your setup' },
  { value: 'remote-work', label: 'Remote work / video calls' },
  { value: 'homelab', label: 'Homelab / power user' },
  { value: 'cafe-office', label: 'Café / small office IT' },
  { value: 'other', label: 'Other' },
] as const;

const INPUT_CLASS =
  'w-full min-h-[44px] rounded-bp-md border border-outline bg-paper px-3.5 py-2.5 font-body text-bp-body-md text-ink placeholder:text-ink-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electric-indigo';
const LABEL_CLASS = 'font-mono text-bp-mono-label uppercase text-ink-secondary';

export function WindowsBetaWaitlist(): ReactElement {
  const [email, setEmail] = useState('');
  const [useCase, setUseCase] = useState('');
  const [pain, setPain] = useState('');
  const [website, setWebsite] = useState('');
  const [status, setStatus] = useState<SubmitStatus>('idle');
  const [error, setError] = useState('');

  const handleSubmit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    if (status === 'submitting') return;

    const segment = useCase || 'unspecified';
    track('windows_beta_waitlist_submit', { use_case: segment });
    setStatus('submitting');
    setError('');

    try {
      const response = await fetch('/api/waitlist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email,
          useCase,
          pain,
          website,
          source: 'landing-windows-beta',
        }),
      });
      const payload = (await response.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!response.ok || !payload?.ok) {
        track('windows_beta_waitlist_error', { reason: 'http', status: response.status });
        setStatus('error');
        setError(payload?.error || 'Could not join the waitlist right now. Please try again.');
        return;
      }
      track('windows_beta_waitlist_success', { use_case: segment });
      setStatus('success');
    } catch {
      track('windows_beta_waitlist_error', { reason: 'network' });
      setStatus('error');
      setError('Could not join the waitlist right now. Please check your connection and try again.');
    }
  };

  if (status === 'success') {
    return (
      <div role="status" aria-live="polite" className="flex flex-col items-start gap-gutter-md">
        <span className="inline-flex items-center justify-center w-11 h-11 rounded-full bg-signal-lime text-on-signal-lime border border-outline-strong">
          <BpIcon name="checkCircle" size={22} />
        </span>
        <div>
          <h3 className="font-grotesk text-bp-headline-sm text-ink">You&apos;re on the beta list.</h3>
          <p className="font-body text-bp-body-md text-ink-secondary mt-2">
            I&apos;ll email <span className="font-semibold text-ink">{email}</span> when the Windows beta installer is
            ready. No newsletter — only beta updates.
          </p>
        </div>
      </div>
    );
  }

  const submitting = status === 'submitting';

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-gutter-md">
      <div>
        <h3 className="font-grotesk text-bp-title-md text-ink">Get on the beta list</h3>
        <p className="font-body text-bp-body-sm text-ink-secondary mt-1">
          This validates demand before I spend weeks on packaging. Real signups decide whether the installer gets
          built.
        </p>
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="waitlist-email" className={LABEL_CLASS}>
          Email <span className="normal-case text-ink-muted">(required)</span>
        </label>
        <input
          id="waitlist-email"
          name="email"
          type="email"
          required
          autoComplete="email"
          placeholder="you@example.com"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          disabled={submitting}
          className={INPUT_CLASS}
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="waitlist-use-case" className={LABEL_CLASS}>
          Your setup <span className="normal-case text-ink-muted">(optional)</span>
        </label>
        <select
          id="waitlist-use-case"
          name="useCase"
          value={useCase}
          onChange={(event) => setUseCase(event.target.value)}
          disabled={submitting}
          className={INPUT_CLASS}
        >
          {USE_CASE_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="waitlist-pain" className={LABEL_CLASS}>
          Biggest Wi-Fi pain <span className="normal-case text-ink-muted">(optional)</span>
        </label>
        <input
          id="waitlist-pain"
          name="pain"
          type="text"
          maxLength={240}
          autoComplete="off"
          placeholder="e.g. calls freeze on upload"
          value={pain}
          onChange={(event) => setPain(event.target.value)}
          disabled={submitting}
          className={INPUT_CLASS}
        />
      </div>

      <div className="hidden" aria-hidden="true">
        <label htmlFor="waitlist-website">Website</label>
        <input
          id="waitlist-website"
          name="website"
          type="text"
          tabIndex={-1}
          autoComplete="off"
          value={website}
          onChange={(event) => setWebsite(event.target.value)}
        />
      </div>

      {status === 'error' && error ? (
        <p role="alert" className="font-body text-bp-body-sm text-coral">
          {error}
        </p>
      ) : null}

      <button
        type="submit"
        disabled={submitting}
        className="inline-flex items-center justify-center gap-2 min-h-[46px] w-full px-gutter-lg py-2.5 rounded-full bg-electric-indigo text-on-electric-indigo border border-outline-strong bp-hard-shadow-sm bp-hard-shadow-hover disabled:opacity-60 disabled:cursor-wait focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electric-indigo focus-visible:ring-offset-2"
      >
        <span className="font-label text-bp-label-lg">
          {submitting ? 'Joining waitlist…' : 'Join the beta waitlist'}
        </span>
        {submitting ? null : <BpIcon name="arrowRight" size={16} />}
      </button>

      <p className="font-body text-bp-body-sm text-ink-muted">
        Used only to contact you about the Windows beta. No newsletter, no sharing; delivery via sendm8. First-party
        Vercel Web Analytics counts landing visits and waitlist clicks — never your email.
      </p>
    </form>
  );
}
