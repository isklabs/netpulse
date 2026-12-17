export interface SecurityHeader {
  key: string;
  value: string;
}

/**
 * Content-Security-Policy tuned for Next.js App Router. Next.js injects inline
 * hydration/bootstrap scripts and inline style attributes, so production keeps
 * `'unsafe-inline'` for scripts/styles but disallows remote code, eval, frames
 * and objects. Development additionally needs `'unsafe-eval'` and WebSocket
 * origins for React Fast Refresh / HMR.
 */
export function buildContentSecurityPolicy(isDev = process.env.NODE_ENV !== 'production'): string {
  const scriptSrc = isDev ? "'self' 'unsafe-inline' 'unsafe-eval'" : "'self' 'unsafe-inline'";
  const connectSrc = isDev ? "'self' ws: wss:" : "'self'";
  return [
    "default-src 'self'",
    `script-src ${scriptSrc}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src ${connectSrc}`,
    "media-src 'self' blob:",
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    "object-src 'none'",
    "frame-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
}

export const PERMISSIONS_POLICY =
  'camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=(), bluetooth=(), gyroscope=(), accelerometer=(), magnetometer=()';

/** Hardened HTTP response headers applied to every route via next.config. */
export function securityHeaders(isDev = process.env.NODE_ENV !== 'production'): SecurityHeader[] {
  return [
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'X-Frame-Options', value: 'DENY' },
    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
    { key: 'Permissions-Policy', value: PERMISSIONS_POLICY },
    { key: 'Content-Security-Policy', value: buildContentSecurityPolicy(isDev) },
  ];
}
