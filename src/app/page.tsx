import type { Metadata } from 'next';
import type { ReactElement } from 'react';
import { LandingAnalytics } from '@/components/landing/LandingAnalytics';
import { LandingPage } from '@/components/landing/LandingPage';

export const metadata: Metadata = {
  title: 'NetPulse Telemetry — Local-First Wi-Fi Analyzer & Network Diagnostics',
  description:
    'Scan real radio channels, optimize channels, test bufferbloat and DNS, map dead zones, and follow router checklists — all locally on 127.0.0.1. Open source, MIT.',
};

export default function HomePage(): ReactElement {
  const analyticsEnabled = process.env.VERCEL === '1' || process.env.NETPULSE_ENABLE_ANALYTICS === '1';
  return (
    <>
      <LandingPage />
      {analyticsEnabled ? <LandingAnalytics /> : null}
    </>
  );
}
