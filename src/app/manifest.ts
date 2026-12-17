import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'NetPulse Telemetry — WiFi & Network Diagnostics',
    short_name: 'NetPulse',
    description:
      'Local-first WiFi analyzer, network diagnostics, connection comparison and offline-capable telemetry dashboard.',
    start_url: '/app',
    scope: '/',
    display: 'standalone',
    orientation: 'any',
    background_color: '#0B0F17',
    theme_color: '#0B0F17',
    icons: [
      {
        src: '/icon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
        purpose: 'any',
      },
    ],
  };
}
