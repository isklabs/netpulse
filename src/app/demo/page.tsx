import type { Metadata } from 'next';
import type { ReactElement } from 'react';
import { PublicDemo } from '@/components/PublicDemo';

export const metadata: Metadata = {
  title: 'NetPulse Telemetry — Public Demo',
  description:
    'Interactive synthetic-data demo of NetPulse Telemetry. Read-only, no OS access, no saved credentials.',
};

export default function DemoPage(): ReactElement {
  return <PublicDemo />;
}
