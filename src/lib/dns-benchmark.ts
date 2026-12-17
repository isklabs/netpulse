import { Resolver } from 'node:dns/promises';
import { PROBE_TIMEOUT_MS, runProbeWithTimeout } from './probe-control';
import type { DnsBenchmarkEntry } from './types';
import { median } from './wifi-utils';

const BENCHMARK_DOMAINS = ['apple.com', 'cloudflare.com', 'wikipedia.org', 'github.com', 'netflix.com'];

interface ResolverConfig {
  id: string;
  label: string;
  servers: string[];
  isSystem: boolean;
  note: string | null;
}

const PUBLIC_RESOLVERS: ResolverConfig[] = [
  { id: 'cloudflare', label: 'Cloudflare', servers: ['1.1.1.1', '1.0.0.1'], isSystem: false, note: 'DoH capable · privacy-first' },
  { id: 'google', label: 'Google', servers: ['8.8.8.8', '8.8.4.4'], isSystem: false, note: 'Global anycast' },
  { id: 'quad9', label: 'Quad9', servers: ['9.9.9.9'], isSystem: false, note: 'Malware-blocking resolver' },
];

async function timeQueries(
  servers: string[],
  domains: string[],
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<{ times: number[]; failures: number }> {
  if (signal?.aborted) return { times: [], failures: domains.length };
  const resolver = new Resolver({ timeout: timeoutMs, tries: 1 });
  const onAbort = (): void => resolver.cancel();
  signal?.addEventListener('abort', onAbort, { once: true });
  try {
    resolver.setServers(servers);
  } catch {
    signal?.removeEventListener('abort', onAbort);
    return { times: [], failures: domains.length };
  }
  const times: number[] = [];
  let failures = 0;
  try {
    for (let index = 0; index < domains.length; index += 1) {
      if (signal?.aborted) {
        failures += domains.length - index;
        break;
      }
      const started = Date.now();
      try {
        await resolver.resolve4(domains[index] ?? '');
        times.push(Date.now() - started);
      } catch {
        failures += 1;
      }
    }
  } finally {
    signal?.removeEventListener('abort', onAbort);
  }
  return { times, failures };
}

function toEntry(config: ResolverConfig, times: number[], failures: number, total: number): DnsBenchmarkEntry {
  return {
    id: config.id,
    label: config.label,
    servers: config.servers,
    medianMs: median(times) === null ? null : Math.round((median(times) ?? 0) * 10) / 10,
    minMs: times.length > 0 ? Math.min(...times) : null,
    maxMs: times.length > 0 ? Math.max(...times) : null,
    successRate: total === 0 ? 0 : Math.round(((total - failures) / total) * 100),
    isSystem: config.isSystem,
    note: config.note,
  };
}

/**
 * Benchmark the system resolver against Cloudflare / Google / Quad9.
 * Uses the core dns.Resolver so results measure DNS only (no HTTP overhead).
 */
export async function benchmarkDns(
  systemServers: string[],
  timeoutMs = 1500,
  signal?: AbortSignal,
): Promise<DnsBenchmarkEntry[]> {
  const systemConfig: ResolverConfig = {
    id: 'system',
    label: systemServers.length > 0 ? 'System DNS (OS)' : 'System DNS (unavailable)',
    servers: systemServers,
    isSystem: true,
    note: systemServers.length > 0 ? 'Configured by DHCP / router' : 'Could not discover OS resolvers',
  };

  const configs: ResolverConfig[] = [systemConfig, ...PUBLIC_RESOLVERS];
  const results = await Promise.all(
    configs.map(async (config) => {
      if (config.servers.length === 0) return toEntry(config, [], BENCHMARK_DOMAINS.length, BENCHMARK_DOMAINS.length);
      return runProbeWithTimeout({
        signal,
        timeoutMs: PROBE_TIMEOUT_MS,
        run: async (probeSignal) => {
          const { times, failures } = await timeQueries(config.servers, BENCHMARK_DOMAINS, timeoutMs, probeSignal);
          return toEntry(config, times, failures, BENCHMARK_DOMAINS.length);
        },
        fallback: () => toEntry(config, [], BENCHMARK_DOMAINS.length, BENCHMARK_DOMAINS.length),
      });
    }),
  );
  return results;
}

export function fastestDnsEntry(entries: DnsBenchmarkEntry[]): DnsBenchmarkEntry | null {
  const sorted = entries
    .filter((entry) => entry.medianMs !== null && entry.successRate >= 60)
    .sort((a, b) => (a.medianMs ?? Infinity) - (b.medianMs ?? Infinity));
  return sorted[0] ?? null;
}
