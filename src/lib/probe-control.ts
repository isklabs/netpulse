export const PROBE_TIMEOUT_MS = 15_000;

export interface ProbeAbort {
  signal: AbortSignal;
  didTimeout: () => boolean;
  cleanup: () => void;
}

/**
 * Create an AbortController that aborts when the parent signal is cancelled or
 * after a strict per-probe timeout (never more than 15 seconds).
 */
export function createProbeAbort(parent?: AbortSignal, timeoutMs = PROBE_TIMEOUT_MS): ProbeAbort {
  const controller = new AbortController();
  let timedOut = false;
  const effectiveTimeout = Math.max(1, Math.min(Math.floor(timeoutMs), PROBE_TIMEOUT_MS));
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort(new Error(`Probe timed out after ${effectiveTimeout} ms`));
  }, effectiveTimeout);
  timer.unref?.();

  const onParentAbort = (): void => {
    controller.abort(parent?.reason ?? new Error('Probe cancelled by user'));
  };
  if (parent) {
    if (parent.aborted) onParentAbort();
    else parent.addEventListener('abort', onParentAbort, { once: true });
  }

  return {
    signal: controller.signal,
    didTimeout: () => timedOut,
    cleanup: () => {
      clearTimeout(timer);
      parent?.removeEventListener('abort', onParentAbort);
    },
  };
}

export function isAbortError(error: unknown): boolean {
  if (error instanceof Error) return error.name === 'AbortError';
  if (typeof error === 'object' && error !== null && 'name' in error) {
    return (error as { name?: unknown }).name === 'AbortError';
  }
  return false;
}

/**
 * Run one network/probe operation with a strict timeout and cancellation.
 * The returned promise always settles quickly with `fallback()` when the
 * parent signal aborts, the timeout fires, or the underlying task rejects.
 */
export async function runProbeWithTimeout<T>(input: {
  run: (signal: AbortSignal) => Promise<T>;
  fallback: () => T;
  signal?: AbortSignal;
  timeoutMs?: number;
}): Promise<T> {
  const abort = createProbeAbort(input.signal, input.timeoutMs ?? PROBE_TIMEOUT_MS);
  try {
    if (abort.signal.aborted) return input.fallback();
    return await new Promise<T>((resolve) => {
      let settled = false;
      const finish = (value: T): void => {
        if (settled) return;
        settled = true;
        abort.signal.removeEventListener('abort', onAbort);
        resolve(value);
      };
      const onAbort = (): void => finish(input.fallback());
      abort.signal.addEventListener('abort', onAbort, { once: true });
      void Promise.resolve()
        .then(() => input.run(abort.signal))
        .then(
          (value) => finish(value),
          () => finish(input.fallback()),
        );
    });
  } finally {
    abort.cleanup();
  }
}
