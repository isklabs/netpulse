import type { Metadata, Viewport } from 'next';
import { Inter, JetBrains_Mono } from 'next/font/google';
import { ServiceWorkerRegistrar } from '@/components/ServiceWorkerRegistrar';
import './globals.css';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
});

const jetbrains = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'NetPulse Telemetry — WiFi & Network Diagnostics',
  description:
    'Local-first WiFi analyzer, channel optimizer, LAN scanner, bufferbloat and public-WiFi security diagnostics.',
  applicationName: 'NetPulse Telemetry',
  manifest: '/manifest.webmanifest',
};

export const viewport: Viewport = {
  themeColor: '#0B0F17',
  colorScheme: 'dark',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>): React.ReactElement {
  return (
    <html lang="en" className={`dark ${inter.variable} ${jetbrains.variable}`}>
      <body className="min-h-screen bg-dark-surface font-body text-dark-on-surface antialiased selection:bg-dark-primary-container selection:text-dark-on-primary-container">
        {children}
        <ServiceWorkerRegistrar />
      </body>
    </html>
  );
}
