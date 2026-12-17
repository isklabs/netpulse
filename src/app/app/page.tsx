import type { Metadata } from 'next';
import type { ReactElement } from 'react';
import { Dashboard } from '@/components/Dashboard';

export const metadata: Metadata = {
  title: 'NetPulse Telemetry — Live Dashboard',
  description: 'Local-first Wi-Fi analyzer, network diagnostics and router optimization dashboard.',
};

export default function AppPage(): ReactElement {
  return (
    <div className="min-h-screen bg-dark-surface text-dark-on-surface selection:bg-dark-primary-container selection:text-dark-on-primary-container">
      <Dashboard />
    </div>
  );
}
