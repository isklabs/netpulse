import type { Metadata, Viewport } from 'next';
import { Inter, JetBrains_Mono, Space_Grotesk } from 'next/font/google';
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

const spaceGrotesk = Space_Grotesk({
  subsets: ['latin'],
  weight: ['600', '700'],
  variable: '--font-grotesk',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'NetPulse Telemetry — Local-First Wi-Fi Analyzer & Network Diagnostics',
  description:
    'Local-first WiFi analyzer, channel optimizer, LAN scanner, bufferbloat and public-WiFi security diagnostics.',
  applicationName: 'NetPulse Telemetry',
  manifest: '/manifest.webmanifest',
};

export const viewport: Viewport = {
  themeColor: '#0B0F17',
  colorScheme: 'light dark',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>): React.ReactElement {
  return (
    <html lang="en" className={`dark ${inter.variable} ${jetbrains.variable} ${spaceGrotesk.variable}`}>
      <body className="min-h-screen font-body antialiased">
        {children}
        <ServiceWorkerRegistrar />
      </body>
    </html>
  );
}
