import type { GatewayInfo } from './types';

/** Common private router admin IPs offered as UI presets (not a default). */
export const COMMON_GATEWAY_PRESETS = ['192.168.1.1', '192.168.0.1', '192.168.100.1', '192.168.18.1'] as const;

/** Generic last-resort gateway when the OS reports no default route. */
export const FALLBACK_ROUTER_GATEWAY = '192.168.1.1';

export type GatewaySource = 'explicit' | 'env' | 'os' | 'fallback';

export interface GatewayResolution {
  ip: string;
  source: GatewaySource;
}

export interface GatewayResolutionInput {
  /** Explicit UI field value. */
  explicit?: string | null;
  /** Optional ROUTER_GATEWAY_IP / NEXT_PUBLIC_ROUTER_GATEWAY_IP override. */
  envOverride?: string | null;
  /** Live OS default gateway from ipconfig / ip route / route. */
  osDetected?: string | null;
  fallback?: string;
}

/** Strict RFC1918 IPv4 validation (octets checked, no loopback/public). */
export function isRfc1918Ipv4(value: string): boolean {
  const parts = value.trim().split('.');
  if (parts.length !== 4) return false;
  if (!parts.every((part) => /^\d{1,3}$/.test(part))) return false;
  const numbers = parts.map((part) => Number.parseInt(part, 10));
  if (!numbers.every((part) => part >= 0 && part <= 255)) return false;
  const [first, second] = numbers as [number, number, number, number];
  if (first === 10) return true;
  if (first === 192 && second === 168) return true;
  if (first === 172 && second >= 16 && second <= 31) return true;
  return false;
}

export function normalizeRouterGateway(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  return isRfc1918Ipv4(trimmed) ? trimmed : null;
}

/** Read `.env.local` overrides. Server uses ROUTER_GATEWAY_IP first. */
export function routerGatewayEnvOverride(): string | null {
  if (typeof process === 'undefined') return null;
  return normalizeRouterGateway(process.env.ROUTER_GATEWAY_IP) ?? normalizeRouterGateway(process.env.NEXT_PUBLIC_ROUTER_GATEWAY_IP);
}

/** Browser-visible override only (server-only env is not inlined into client bundles). */
export function publicRouterGatewayOverride(): string | null {
  if (typeof process === 'undefined') return null;
  return normalizeRouterGateway(process.env.NEXT_PUBLIC_ROUTER_GATEWAY_IP);
}

/**
 * Priority: explicit UI value > env override > OS-detected default gateway >
 * generic fallback. Invalid values are skipped.
 */
export function resolveRouterGateway(input: GatewayResolutionInput = {}): GatewayResolution {
  const explicit = normalizeRouterGateway(input.explicit);
  if (explicit) return { ip: explicit, source: 'explicit' };
  const env = normalizeRouterGateway(input.envOverride);
  if (env) return { ip: env, source: 'env' };
  const os = normalizeRouterGateway(input.osDetected);
  if (os) return { ip: os, source: 'os' };
  const fallback = normalizeRouterGateway(input.fallback) ?? FALLBACK_ROUTER_GATEWAY;
  return { ip: fallback, source: 'fallback' };
}

/** Merge a resolved gateway IP into OS-derived gateway metadata. */
export function applyResolvedGateway(base: GatewayInfo, resolution: GatewayResolution): GatewayInfo {
  const adminUrl = `http://${resolution.ip}`;
  if (base.ip === resolution.ip) return { ...base, ip: resolution.ip, adminUrl: base.adminUrl ?? adminUrl };
  return {
    ...base,
    ip: resolution.ip,
    mac: null,
    vendor: null,
    brand: 'Generic',
    adminUrl,
  };
}
