import type { DataMode } from './types';
import { isPublicDemoMode } from './public-demo';
import { DEFAULT_FIVEG_PROFILE, parseFiveGhzProfile, type FiveGhzProfileId } from './regulatory';

export function parseMode(request: Request): DataMode {
  if (isPublicDemoMode()) return 'demo';
  try {
    const url = new URL(request.url);
    return url.searchParams.get('mode') === 'demo' ? 'demo' : 'live';
  } catch {
    return 'live';
  }
}

export function parseBoolean(request: Request, key: string): boolean {
  try {
    const value = new URL(request.url).searchParams.get(key);
    return value === '1' || value === 'true' || value === 'yes';
  } catch {
    return false;
  }
}

/** Read the runtime 5 GHz profile override from the query string. */
export function parseFiveGhzProfileParam(
  request: Request,
  fallback: FiveGhzProfileId = DEFAULT_FIVEG_PROFILE,
): FiveGhzProfileId {
  try {
    const value = new URL(request.url).searchParams.get('profile');
    return parseFiveGhzProfile(value) ?? fallback;
  } catch {
    return fallback;
  }
}

export function parseInteger(request: Request, key: string, fallback: number, min: number, max: number): number {
  try {
    const raw = Number.parseInt(new URL(request.url).searchParams.get(key) ?? '', 10);
    if (!Number.isFinite(raw)) return fallback;
    return Math.min(max, Math.max(min, raw));
  } catch {
    return fallback;
  }
}

/** True when the request Host is localhost/loopback (own-device only). */
export function isLoopbackRequest(request: Request): boolean {
  const hostHeader = request.headers.get('host') ?? '';
  if (!hostHeader) return false;
  const host = hostHeader.trim().toLowerCase();
  return (
    host === 'localhost' ||
    host.startsWith('localhost:') ||
    host === '127.0.0.1' ||
    host.startsWith('127.0.0.1:') ||
    host === '[::1]' ||
    host.startsWith('[::1]:')
  );
}

/** Next.js route handlers must be dynamic and Node-based for child_process. */
export const routeRuntime = 'nodejs' as const;
export const routeDynamic = 'force-dynamic' as const;
