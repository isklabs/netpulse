import type { Metadata } from 'next';
import type { ReactElement } from 'react';
import { LandingPage } from '@/components/landing/LandingPage';

export const metadata: Metadata = {
  title: 'NetPulse Telemetry — Local-First Wi-Fi Analyzer & Network Diagnostics',
  description:
    'Scan real radio channels, optimize channels, test bufferbloat and DNS, map dead zones, and follow router checklists — all locally on 127.0.0.1. Open source, MIT.',
};

export default function HomePage(): ReactElement {
  return <LandingPage />;
}
