import { describe, expect, it, vi } from 'vitest';
import { PROBE_TIMEOUT_MS, createProbeAbort, runProbeWithTimeout } from '../src/lib/probe-control';

describe('probe timeout and cancellation control', () => {
  it('returns the fallback promptly when a stalled probe hits its timeout', async () => {
    const started = Date.now();
    const result = await runProbeWithTimeout({
      timeoutMs: 30,
      run: () =>
        new Promise<string>(() => {
          // Never resolves, simulating a hung network probe.
        }),
      fallback: () => 'timed-out',
    });
    expect(result).toBe('timed-out');
    expect(Date.now() - started).toBeLessThan(1_000);
  });

  it('propagates external user cancellation immediately', async () => {
    const controller = new AbortController();
    setTimeout(() => controller.abort(), 20);
    const started = Date.now();
    const result = await runProbeWithTimeout({
      signal: controller.signal,
      timeoutMs: 10_000,
      run: () => new Promise<string>(() => undefined),
      fallback: () => 'cancelled',
    });
    expect(result).toBe('cancelled');
    expect(Date.now() - started).toBeLessThan(1_000);
  });

  it('strictly caps per-probe timeouts at 15 seconds', () => {
    vi.useFakeTimers();
    try {
      const abort = createProbeAbort(undefined, 999_999);
      expect(abort.signal.aborted).toBe(false);
      vi.advanceTimersByTime(PROBE_TIMEOUT_MS - 1);
      expect(abort.signal.aborted).toBe(false);
      vi.advanceTimersByTime(1);
      expect(abort.signal.aborted).toBe(true);
      expect(abort.didTimeout()).toBe(true);
      abort.cleanup();
    } finally {
      vi.useRealTimers();
    }
  });
});
