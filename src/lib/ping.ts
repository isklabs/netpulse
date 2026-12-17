import { runCommand } from './exec';
import { PROBE_TIMEOUT_MS, runProbeWithTimeout } from './probe-control';
import type { PingSummary } from './types';
import { jitterFromSamples } from './wifi-utils';

/** Parse time= / ttl= fields from Windows or Unix ping output. */
export function parsePingOutput(output: string, expectedCount: number): PingSummary {
  const samples: number[] = [];
  for (const match of output.matchAll(/(?:time|tiempo|temps|zeit)[=<]\s*(\d+(?:\.\d+)?)\s*ms/gi)) {
    const value = Number.parseFloat(match[1] ?? '');
    if (Number.isFinite(value)) samples.push(value);
  }
  const replies = (output.match(/ttl[=:]\s*\d+/gi) ?? []).length;
  const sent = Math.max(expectedCount, replies + (output.match(/request timed out|timed out|100% packet loss/gi) ?? []).length);
  const received = samples.length > 0 ? samples.length : replies;
  const lossPct = sent > 0 ? Math.max(0, Math.round(((sent - received) / sent) * 1000) / 10) : 100;
  const avg = samples.length > 0 ? samples.reduce((sum, value) => sum + value, 0) / samples.length : null;
  return {
    target: '',
    sent,
    received,
    lossPct,
    minMs: samples.length > 0 ? Math.min(...samples) : null,
    avgMs: avg === null ? null : Math.round(avg * 10) / 10,
    maxMs: samples.length > 0 ? Math.max(...samples) : null,
    jitterMs: jitterFromSamples(samples) === null ? null : Math.round((jitterFromSamples(samples) ?? 0) * 10) / 10,
    samples,
  };
}

function pingArgs(target: string, count: number): string[] {
  if (process.platform === 'win32') return ['-n', String(count), '-w', '1500', target];
  if (process.platform === 'darwin') return ['-c', String(count), '-i', '0.3', target];
  return ['-c', String(count), '-i', '0.3', '-W', '2', target];
}

/**
 * Ping a host with N echo requests in a single native invocation.
 * Never throws: failures/cancellation are represented as 100% loss. Each call
 * is capped at the strict 15 second per-probe timeout and accepts an external
 * AbortSignal for user cancellation.
 */
export async function pingHost(
  target: string,
  count = 5,
  options: { signal?: AbortSignal; timeoutMs?: number } = {},
): Promise<PingSummary> {
  const timeoutMs = Math.min(options.timeoutMs ?? count * 2000 + 4000, PROBE_TIMEOUT_MS);
  const parsed = await runProbeWithTimeout<PingSummary>({
    signal: options.signal,
    timeoutMs,
    run: async (signal) => {
      const result = await runCommand('ping', pingArgs(target, count), { timeoutMs, signal });
      return { ...parsePingOutput(result.stdout || result.stderr, count), target };
    },
    fallback: () => ({ ...parsePingOutput('', count), target }),
  });
  return { ...parsed, target };
}
