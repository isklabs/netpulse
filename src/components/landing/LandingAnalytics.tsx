'use client';

import { Analytics } from '@vercel/analytics/next';
import type { ReactElement } from 'react';

/**
 * First-party Vercel Web Analytics for the hosted landing page only.
 * beforeSend drops every event whose URL is not exactly `/` so the dashboard,
 * public demo and self-hosted routes never send analytics.
 */
export function LandingAnalytics(): ReactElement {
  return (
    <Analytics
      beforeSend={(event) => {
        try {
          return new URL(event.url).pathname === '/' ? event : null;
        } catch {
          return null;
        }
      }}
    />
  );
}
