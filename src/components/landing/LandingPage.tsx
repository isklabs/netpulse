'use client';

import { track } from '@vercel/analytics';
import { useState, type ReactElement, type ReactNode } from 'react';
import { BpIcon, SignalMark, type BpIconName } from './BpIcon';
import { ProductTourVideo } from './ProductTourVideo';
import { WindowsBetaWaitlist } from './WindowsBetaWaitlist';

const GITHUB_URL = 'https://github.com/isklabs/netpulse';

const NAV_LINKS = [
  { label: 'Product', href: '#tour' },
  { label: 'Live Demo', href: '/demo' },
  { label: 'Windows Beta', href: '#windows-beta' },
  { label: 'Security', href: '#security' },
  { label: 'FAQ', href: '#faq' },
];

const PRIMARY_BTN =
  'inline-flex items-center justify-center min-h-[44px] shrink-0 px-gutter-lg py-2.5 rounded-full bg-electric-indigo text-on-electric-indigo border border-outline-strong bp-hard-shadow-sm bp-hard-shadow-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electric-indigo focus-visible:ring-offset-2';
const GHOST_BTN =
  'inline-flex items-center justify-center min-h-[44px] px-gutter-lg py-2.5 rounded-full bg-surface text-on-surface border border-outline hover:border-outline-strong bp-hard-shadow-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electric-indigo focus-visible:ring-offset-2';
const INK_BTN =
  'inline-flex items-center gap-gutter-sm min-h-[44px] px-gutter-lg py-2.5 rounded-full bg-ink text-on-ink border border-outline-strong bp-hard-shadow-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electric-indigo focus-visible:ring-offset-2';
const EYEBROW = 'font-mono text-bp-mono-label uppercase';

type TourTab = {
  id: string;
  label: string;
  title: string;
  body: ReactNode;
  bullets: string[];
  preview: ReactElement;
};

function CheckItem({ children }: { children: ReactNode }): ReactElement {
  return (
    <li className="flex items-center gap-gutter-sm">
      <BpIcon name="checkCircle" size={18} className="shrink-0 text-electric-indigo" />
      <span className="font-body text-bp-body-md text-ink">{children}</span>
    </li>
  );
}

function BrowserShot({ path, children }: { path: string; children: ReactNode }): ReactElement {
  return (
    <div className="bg-paper border border-outline-strong rounded-bp-xl overflow-hidden bp-hard-shadow-md">
      <div className="bg-surface-subtle border-b border-outline px-gutter-md py-2 flex items-center justify-between">
        <span className="font-mono text-bp-mono-sm text-ink-secondary">{path}</span>
        <span className="font-mono text-bp-mono-sm px-2 py-0.5 rounded-full bg-signal-lime text-on-signal-lime border border-outline-strong">
          Demo data
        </span>
      </div>
      <div className="bg-ink text-on-ink p-gutter-md md:p-gutter-lg">{children}</div>
    </div>
  );
}

const TOUR_TABS: TourTab[] = [
  {
    id: 'spectrum',
    label: '5 GHz Spectrum',
    title: 'See every overlapping neighbor on the air.',
    body: (
      <>
        <p className="font-body text-bp-body-md text-ink-secondary">
          NetPulse parses real BSSID scans from native OS commands (netsh on Windows, nmcli/iwlist on Linux,
          system_profiler/wdutil on macOS) and plots exact channel widths across 2.4, 5, and 6 GHz.
        </p>
        <p className="font-body text-bp-body-md text-ink-secondary">
          Spot co-channel and adjacent-channel overlap in seconds instead of reading raw terminal tables.
        </p>
      </>
    ),
    bullets: [
      'Custom SVG RF spectrum for 20 / 40 / 80 / 160 MHz',
      'Security audit badges (WPA3 / WPA2 / WPS / Open, A–F)',
      'Verified on Windows 11 with Linux & macOS parsers',
    ],
    preview: (
      <BrowserShot path="127.0.0.1:3000/spectrum">
        <div className="flex items-center justify-between mb-gutter-md">
          <span className="font-mono text-bp-mono-label text-signal-lime uppercase">2.4 / 5 / 6 GHZ CHANNEL CONGESTION</span>
          <span className="font-mono text-bp-mono-sm text-ink-muted">14 BSSIDS DETECTED</span>
        </div>
        <svg viewBox="0 0 520 180" className="w-full h-auto" role="img" aria-label="Custom SVG RF spectrum showing overlapping channels">
          <line x1="20" y1="150" x2="500" y2="150" stroke="#5B616B" strokeWidth="1" />
          <path d="M 30 150 Q 85 25 140 150" fill="rgba(255,107,74,0.22)" stroke="#FF6B4A" strokeWidth="2" />
          <path d="M 65 150 Q 120 45 175 150" fill="rgba(255,107,74,0.16)" stroke="#FF6B4A" strokeWidth="1.5" />
          <path d="M 190 150 Q 245 70 300 150" fill="rgba(185,217,255,0.18)" stroke="#B9D9FF" strokeWidth="2" />
          <path d="M 340 150 Q 410 20 480 150" fill="rgba(201,241,88,0.2)" stroke="#C9F158" strokeWidth="2.5" />
          <text x="65" y="168" fill="#9AA0A8" fontFamily="JetBrains Mono, monospace" fontSize="11">
            CH 36 (BUSY)
          </text>
          <text x="220" y="168" fill="#9AA0A8" fontFamily="JetBrains Mono, monospace" fontSize="11">
            CH 100 (DFS)
          </text>
          <text x="380" y="168" fill="#C9F158" fontFamily="JetBrains Mono, monospace" fontSize="11">
            CH 157 (CLEAR)
          </text>
        </svg>
      </BrowserShot>
    ),
  },
  {
    id: 'optimizer',
    label: 'Channel Optimizer',
    title: 'Pick the cleanest legal channel in your region.',
    body: (
      <>
        <p className="font-body text-bp-body-md text-ink-secondary">
          Scores every channel against neighbor interference, channel bonding overlap, and local regulatory
          constraints.
        </p>
        <p className="font-body text-bp-body-md text-ink-secondary">
          Defaults to Indonesia 5.8 GHz (CH 149–165) with explicit DFS awareness so you never lock onto a channel
          your router will drop.
        </p>
      </>
    ),
    bullets: [
      'Country-aware channel & EIRP regulatory profiles',
      'DFS radar-drop flags and non-DFS preference',
      'Direct 1-click handoff to your router checklist',
    ],
    preview: (
      <BrowserShot path="127.0.0.1:3000/optimizer">
        <span className="font-mono text-bp-mono-label text-signal-lime uppercase">
          REGULATORY PROFILE: INDONESIA 5.8 GHZ (CH 149-165)
        </span>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm mt-gutter-md">
          <div className="p-3 rounded-bp-md bg-ink-surface border border-signal-lime">
            <span className="font-mono text-bp-mono-sm text-signal-lime block">RANK #1</span>
            <span className="font-grotesk text-bp-title-md text-on-ink block mt-1">CH 157</span>
            <span className="font-mono text-bp-mono-sm text-ink-muted">Score 94 · Non-DFS</span>
          </div>
          <div className="p-3 rounded-bp-md bg-ink-surface border border-ink-secondary">
            <span className="font-mono text-bp-mono-sm text-soft-sky block">RANK #2</span>
            <span className="font-grotesk text-bp-title-md text-on-ink block mt-1">CH 149</span>
            <span className="font-mono text-bp-mono-sm text-ink-muted">Score 86 · Non-DFS</span>
          </div>
          <div className="p-3 rounded-bp-md bg-ink-surface border border-ink-secondary">
            <span className="font-mono text-bp-mono-sm text-coral block">AVOID</span>
            <span className="font-grotesk text-bp-title-md text-on-ink block mt-1">CH 52</span>
            <span className="font-mono text-bp-mono-sm text-ink-muted">DFS Radar Risk</span>
          </div>
        </div>
      </BrowserShot>
    ),
  },
  {
    id: 'diagnostics',
    label: 'Path & DNS',
    title: 'Separate Wi-Fi drops from ISP & DNS slowdowns.',
    body: (
      <>
        <p className="font-body text-bp-body-md text-ink-secondary">
          Test gateway RTT, WAN jitter, packet loss, DNS resolver race timings, and bufferbloat under load from one
          screen.
        </p>
        <p className="font-body text-bp-body-md text-ink-secondary">
          Includes captive portal checks and cafe/video-call readiness scoring before you join a call.
        </p>
      </>
    ),
    bullets: [
      'Gateway vs WAN RTT isolation',
      'Bufferbloat latency-under-load grading',
      'LAN ICMP sweep + ARP + OUI vendor baseline',
    ],
    preview: (
      <BrowserShot path="127.0.0.1:3000/diagnostics">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
          <div className="p-3 rounded-bp-md bg-ink-surface border border-ink-secondary">
            <span className="font-mono text-bp-mono-sm text-ink-muted block">GATEWAY RTT / JITTER</span>
            <span className="font-grotesk text-bp-title-md text-signal-lime tabular-nums">2.4 ms · 0.6 ms</span>
          </div>
          <div className="p-3 rounded-bp-md bg-ink-surface border border-ink-secondary">
            <span className="font-mono text-bp-mono-sm text-ink-muted block">BUFFERBLOAT LOAD</span>
            <span className="font-grotesk text-bp-title-md text-on-ink tabular-nums">+11 ms (Grade A)</span>
          </div>
          <div className="p-3 rounded-bp-md bg-ink-surface border border-ink-secondary">
            <span className="font-mono text-bp-mono-sm text-ink-muted block">DNS RACE WINNER</span>
            <span className="font-grotesk text-bp-title-md text-soft-sky tabular-nums">1.1.1.1 · 9 ms</span>
          </div>
          <div className="p-3 rounded-bp-md bg-ink-surface border border-ink-secondary">
            <span className="font-mono text-bp-mono-sm text-ink-muted block">CALL READINESS</span>
            <span className="font-grotesk text-bp-title-md text-signal-lime">Ready · 0% Loss</span>
          </div>
        </div>
      </BrowserShot>
    ),
  },
  {
    id: 'heatmap',
    label: 'Walk-Test Heatmap',
    title: 'Walk room to room and map real dead zones.',
    body: (
      <>
        <p className="font-body text-bp-body-md text-ink-secondary">
          Server-Sent Events (SSE) stream live RSSI samples as you carry your laptop through each room.
        </p>
        <p className="font-body text-bp-body-md text-ink-secondary">
          Pin measurements onto a room grid and export a clean PNG heatmap to decide where an AP or mesh node
          belongs.
        </p>
      </>
    ),
    bullets: [
      'Live SSE RSSI telemetry stream',
      'Room-by-room dBm heatmap rendering',
      '1-click PNG export for documentation',
    ],
    preview: (
      <BrowserShot path="127.0.0.1:3000/walk-test">
        <div className="flex items-center justify-between mb-gutter-sm">
          <span className="font-mono text-bp-mono-label text-signal-lime uppercase">SSE LIVE RSSI FLOORPLAN</span>
          <span className="font-mono text-bp-mono-sm text-ink-muted">EXPORT PNG READY</span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <div className="p-3 rounded-bp-sm bg-ink-surface border border-signal-lime text-center">
            <span className="font-mono text-bp-mono-sm text-ink-muted block">Desk</span>
            <span className="font-grotesk text-bp-title-md text-signal-lime tabular-nums">-44 dBm</span>
          </div>
          <div className="p-3 rounded-bp-sm bg-ink-surface border border-soft-sky text-center">
            <span className="font-mono text-bp-mono-sm text-ink-muted block">Hallway</span>
            <span className="font-grotesk text-bp-title-md text-soft-sky tabular-nums">-58 dBm</span>
          </div>
          <div className="p-3 rounded-bp-sm bg-ink-surface border border-coral text-center">
            <span className="font-mono text-bp-mono-sm text-ink-muted block">Kitchen</span>
            <span className="font-grotesk text-bp-title-md text-coral tabular-nums">-74 dBm</span>
          </div>
          <div className="p-3 rounded-bp-sm bg-ink-surface border border-coral text-center">
            <span className="font-mono text-bp-mono-sm text-ink-muted block">Balcony</span>
            <span className="font-grotesk text-bp-title-md text-coral tabular-nums">-81 dBm</span>
          </div>
        </div>
      </BrowserShot>
    ),
  },
  {
    id: 'router',
    label: 'Router Guide',
    title: 'Brand-specific checklists, plus safe dry-run auto-apply.',
    body: (
      <>
        <p className="font-body text-bp-body-md text-ink-secondary">
          Follow step-by-step checklists tailored to your router vendor, or use the optional Playwright-based Huawei
          ONT auto-apply workflow.
        </p>
        <p className="font-body text-bp-body-md text-ink-secondary">
          Every automated change requires a preview token, captures screenshots, and keeps a rollback path — with a
          dry-run mock included.
        </p>
      </>
    ),
    bullets: [
      'Vendor-specific router configuration checklists',
      'Optional Huawei ONT Playwright auto-apply',
      'Preview token, rollback & dry-run mock built in',
    ],
    preview: (
      <BrowserShot path="127.0.0.1:3000/router-guide">
        <div className="flex flex-col gap-gutter-sm">
          <span className="font-mono text-bp-mono-label text-signal-lime uppercase">HUAWEI ONT · DRY-RUN PREVIEW TOKEN</span>
          <div className="p-3 rounded-bp-md bg-ink-surface border border-ink-secondary font-mono text-bp-mono-sm text-on-ink">
            [PREVIEW] Set 5GHz Channel: Auto -&gt; 157 (80MHz)
            <br />
            [PREVIEW] Disable WPS PIN · Enforce WPA2/WPA3-SAE
            <br />
            [SAFEGUARD] Rollback snapshot + before/after screenshots ready
          </div>
        </div>
      </BrowserShot>
    ),
  },
];

type Feature = {
  title: string;
  detail: string;
  icon: BpIconName;
  wide?: boolean;
};

const FEATURES: Feature[] = [
  {
    title: 'Channel scoring & regulatory profiles',
    detail:
      'Scores 2.4, 5, and 6 GHz channels with DFS awareness and Indonesia 5.8 GHz CH 149-165 defaults.',
    icon: 'ssidChart',
    wide: true,
  },
  {
    title: 'Wi-Fi security audit',
    detail:
      'Grades nearby and connected APs from A to F across WPA3, WPA2, WPS exposure, and open networks.',
    icon: 'shieldLock',
    wide: true,
  },
  {
    title: 'LAN device discovery',
    detail: 'ICMP sweep, ARP table lookup, OUI vendor resolution, and known-device baseline diffing.',
    icon: 'devices',
  },
  {
    title: 'Bufferbloat & DNS diagnostics',
    detail: 'Gateway/WAN RTT, jitter, loss, DNS race, captive portal detection, and call readiness.',
    icon: 'networkCheck',
  },
  {
    title: 'Walk-test RSSI heatmap',
    detail: 'SSE live walk-test stream plots RSSI across rooms and exports a clean PNG map.',
    icon: 'gridOn',
  },
  {
    title: 'Router guide & safe auto-apply',
    detail: 'Brand checklists plus optional Huawei ONT Playwright auto-apply with preview token & rollback.',
    icon: 'router',
  },
  {
    title: 'PWA offline mode',
    detail: 'Installable offline-first PWA with cross-tab state synchronization.',
    icon: 'offlinePin',
  },
  {
    title: 'History, trends & exports',
    detail: '24h trend monitor, snapshot comparison, and sanitized CSV/JSON export-import.',
    icon: 'history',
  },
];

const FAQS: Array<{ question: string; answer: ReactNode }> = [
  {
    question: 'Is my data uploaded anywhere?',
    answer: (
      <>
        No. NetPulse Telemetry runs locally on your machine bound to 127.0.0.1. There is no cloud backend, no
        account, and no app analytics telemetry. Only the hosted landing page counts visits and Windows-beta
        waitlist clicks with first-party Vercel Web Analytics; the hosted{' '}
        <code className="font-mono text-[13px]">/demo</code> route uses synthetic data only.
      </>
    ),
  },
  {
    question: 'Do I need special hardware?',
    answer: (
      <>
        No. It uses your laptop&apos;s existing Wi-Fi adapter via native OS commands. If you do not have wireless
        hardware available, you can toggle Demo Mode or open the public demo.
      </>
    ),
  },
  {
    question: 'Which OSes are supported?',
    answer: (
      <>
        Built and verified on Windows 11 (netsh). Native parsers for Linux (nmcli / iwlist) and macOS
        (system_profiler / wdutil) are included in the codebase.
      </>
    ),
  },
  {
    question: 'Why does it only listen on localhost?',
    answer: (
      <>
        Binding to 127.0.0.1 with Host/Origin/Sec-Fetch-Site guards and a per-boot HttpOnly session token prevents
        remote network access, CSRF, and DNS rebinding.
      </>
    ),
  },
  {
    question: 'How is this different from a phone Wi-Fi analyzer app?',
    answer: (
      <>
        Mobile OSes throttle or restrict background RF scans. NetPulse pairs desktop RF scanning with bufferbloat
        load tests, DNS racing, LAN discovery, and router checklists in one browser UI.
      </>
    ),
  },
  {
    question: 'Is router auto-apply safe?',
    answer: (
      <>
        Router auto-apply is optional (Huawei ONT via Playwright) and requires a preview token, captures
        before/after screenshots, supports rollback, and includes a dry-run mock.
      </>
    ),
  },
  {
    question: 'Can I run it on a VPS or Vercel?',
    answer: (
      <>
        A cloud host has no access to your local Wi-Fi radio. For live RF scanning, run it locally on 127.0.0.1. For
        hosted deployments, <code className="font-mono text-[13px]">NETPULSE_PUBLIC_DEMO=1</code> locks the server
        to synthetic read-only data with no OS access or saved credentials, powering the public demo.
      </>
    ),
  },
  {
    question: 'Is there a free demo?',
    answer: (
      <>
        Yes. NetPulse Telemetry is 100% open-source (MIT) with a built-in Demo Mode using realistic synthetic data.
        The hosted demo lives at{' '}
        <a href="/demo" className="text-electric-indigo underline underline-offset-4 hover:text-ink">
          /demo
        </a>
        .
      </>
    ),
  },
];

export function LandingPage(): ReactElement {
  const [activeTourId, setActiveTourId] = useState(TOUR_TABS[0]?.id ?? 'spectrum');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const moveTour = (direction: 1 | -1): void => {
    const index = TOUR_TABS.findIndex((tab) => tab.id === activeTourId);
    const next = (index + direction + TOUR_TABS.length) % TOUR_TABS.length;
    setActiveTourId(TOUR_TABS[next]?.id ?? 'spectrum');
  };

  return (
    <div className="bp-scope min-h-screen bg-paper text-on-paper font-body antialiased bp-blueprint-grid">
      <header className="sticky top-0 z-40 bg-paper border-b border-outline">
        <div className="max-w-[1200px] mx-auto px-gutter-lg h-16 flex items-center justify-between gap-gutter-md">
          <a href="#" className="inline-flex items-center gap-gutter-sm rounded-bp-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electric-indigo">
            <SignalMark />
            <span className="font-grotesk text-bp-title-md text-ink">NetPulse</span>
            <span className="font-mono text-bp-mono-label text-ink-secondary uppercase hidden sm:inline">Telemetry</span>
          </a>

          <nav aria-label="Primary" className="hidden lg:flex items-center gap-gutter-lg">
            {NAV_LINKS.map((link) => (
              <a
                key={link.label}
                href={link.href}
                onClick={() => {
                  if (link.href === '#windows-beta') track('windows_beta_cta_click', { location: 'nav' });
                }}
                className="font-label text-bp-label-md text-ink-secondary hover:text-ink transition-colors duration-state-change whitespace-nowrap"
              >
                {link.label}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-gutter-sm shrink-0">
            <a
              href={GITHUB_URL}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Star NetPulse Telemetry on GitHub (opens in new tab)"
              onClick={() => track('github_star_click', { location: 'header' })}
              className="hidden sm:inline-flex items-center gap-gutter-xs whitespace-nowrap px-3 py-1.5 rounded-full bg-surface text-on-surface border border-outline hover:border-outline-strong transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electric-indigo"
            >
              <BpIcon name="star" size={14} className="text-electric-indigo" />
              <span className="font-mono text-bp-mono-label uppercase">Star on GitHub</span>
            </a>
            <a href="/demo" className={PRIMARY_BTN}>
              <span className="font-label text-bp-label-lg">Open live demo</span>
            </a>
            <button
              type="button"
              aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={mobileMenuOpen}
              onClick={() => setMobileMenuOpen((open) => !open)}
              className="lg:hidden inline-flex items-center justify-center w-11 h-11 rounded-full bg-surface text-on-surface border border-outline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electric-indigo"
            >
              <BpIcon name={mobileMenuOpen ? 'close' : 'menu'} size={20} />
            </button>
          </div>
        </div>
        {mobileMenuOpen ? (
          <nav aria-label="Mobile" className="lg:hidden border-t border-outline bg-paper px-gutter-lg py-gutter-md flex flex-col gap-gutter-md">
            {NAV_LINKS.map((link) => (
              <a
                key={link.label}
                href={link.href}
                onClick={() => {
                  if (link.href === '#windows-beta') track('windows_beta_cta_click', { location: 'mobile_menu' });
                  setMobileMenuOpen(false);
                }}
                className="font-label text-bp-label-md text-ink-secondary hover:text-ink"
              >
                {link.label}
              </a>
            ))}
            <a
              href={GITHUB_URL}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Star NetPulse Telemetry on GitHub (opens in new tab)"
              onClick={() => track('github_star_click', { location: 'header' })}
              className="inline-flex items-center gap-2 min-h-11 py-2 font-label text-bp-label-md text-electric-indigo"
            >
              <BpIcon name="star" size={15} />
              Star on GitHub
            </a>
          </nav>
        ) : null}
      </header>

      <main className="flex-1">
        {/* 2. HERO */}
        <section className="max-w-[1200px] mx-auto px-gutter-lg pt-section-md pb-section-md">
          <div className="grid grid-cols-12 gap-gutter-xl items-center">
            <div className="col-span-12 lg:col-span-7 flex flex-col gap-gutter-lg">
              <div className="inline-flex items-center gap-gutter-sm">
                <span className="w-2 h-2 rounded-full bg-electric-indigo" aria-hidden="true" />
                <span className={`${EYEBROW} text-ink-secondary`}>LOCAL-FIRST WI-FI TELEMETRY</span>
              </div>

              <h1 className="font-grotesk text-bp-display-lg-mobile lg:text-bp-display-lg text-ink text-balance">
                See what your <span className="whitespace-nowrap">Wi-Fi</span> is really doing.
              </h1>

              <p className="font-body text-bp-body-lg text-ink-secondary max-w-prose text-pretty">
                Scan real radio channels, find the cleanest channel, test bufferbloat and DNS, map dead zones, and get
                a router checklist — all from one local Next.js app. No account. No cloud. Nothing leaves your
                machine.
              </p>

              <div className="flex flex-wrap items-center gap-gutter-md pt-gutter-xs">
                <a href="/demo" className={PRIMARY_BTN}>
                  <span className="font-label text-bp-label-lg">Open live demo</span>
                </a>
                <a
                  href="#windows-beta"
                  onClick={() => track('windows_beta_cta_click', { location: 'hero' })}
                  className={INK_BTN}
                >
                  <span className="font-label text-bp-label-lg">Join Windows beta</span>
                  <BpIcon name="arrowRight" size={16} />
                </a>
                <a
                  href={GITHUB_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Star NetPulse Telemetry on GitHub (opens in new tab)"
                  onClick={() => track('github_star_click', { location: 'hero' })}
                  className={`${GHOST_BTN} gap-gutter-xs`}
                >
                  <BpIcon name="star" size={16} className="text-electric-indigo" />
                  <span className="font-label text-bp-label-lg">Star on GitHub</span>
                </a>
              </div>

              <div className="flex flex-wrap items-center gap-gutter-sm pt-gutter-xs">
                {['MIT licensed', 'Runs on 127.0.0.1', '127 Vitest tests', 'Windows · Linux · macOS parsers'].map((chip) => (
                  <span
                    key={chip}
                    className="inline-flex items-center px-3 py-1.5 rounded-full bg-surface text-on-surface border border-outline"
                  >
                    <span className="font-mono text-bp-mono-label uppercase">{chip}</span>
                  </span>
                ))}
              </div>
            </div>

            <div className="col-span-12 lg:col-span-5 relative">
              <div className="flex flex-wrap items-center justify-between gap-gutter-sm mb-gutter-sm">
                <span className="inline-flex items-center gap-gutter-xs px-3 py-1 rounded-full bg-signal-lime text-on-signal-lime border border-outline-strong bp-hard-shadow-sm">
                  <span className="w-2 h-2 rounded-full bg-ink" aria-hidden="true" />
                  <span className="font-mono text-bp-mono-label uppercase">DEMO DATA</span>
                </span>
                <span className="inline-flex items-center gap-gutter-xs px-3 py-1 rounded-full bg-surface text-ink border border-outline">
                  <BpIcon name="cloudOff" size={14} className="text-electric-indigo" />
                  <span className="font-mono text-bp-mono-label uppercase">NO CLOUD · 127.0.0.1:3000</span>
                </span>
              </div>

              <div className="bg-surface border border-outline-strong rounded-bp-xl overflow-hidden bp-hard-shadow-md">
                <div className="bg-surface-subtle border-b border-outline px-gutter-md py-2.5 flex items-center justify-between gap-gutter-sm">
                  <div className="flex items-center gap-1.5" aria-hidden="true">
                    <span className="w-2.5 h-2.5 rounded-full bg-coral border border-outline-strong" />
                    <span className="w-2.5 h-2.5 rounded-full bg-signal-lime border border-outline-strong" />
                    <span className="w-2.5 h-2.5 rounded-full bg-soft-sky border border-outline-strong" />
                  </div>
                  <div className="flex-1 mx-2 px-3 py-1 rounded-full bg-paper border border-outline flex items-center justify-between">
                    <span className="font-mono text-bp-mono-sm text-ink-secondary">http://127.0.0.1:3000/spectrum</span>
                    <span className="font-mono text-bp-mono-sm text-electric-indigo">LOCAL</span>
                  </div>
                </div>

                <div className="bg-ink text-on-ink p-gutter-md flex flex-col gap-gutter-md">
                  <div className="flex items-center justify-between gap-gutter-sm">
                    <div>
                      <p className="font-mono text-bp-mono-sm text-ink-muted uppercase">
                        5 GHZ RF SPECTRUM · INDONESIA (CH 149-165)
                      </p>
                      <p className="font-grotesk text-bp-title-md text-on-ink mt-0.5">Recommended: CH 157 (80 MHz)</p>
                    </div>
                    <div className="px-3 py-1.5 rounded-bp-md bg-ink-surface border border-ink-secondary text-right">
                      <span className="font-mono text-bp-mono-sm text-ink-muted block uppercase">HEALTH</span>
                      <span className="font-grotesk text-bp-title-md text-signal-lime tabular-nums">92 / 100</span>
                    </div>
                  </div>

                  <div className="bg-ink-surface border border-ink-secondary rounded-bp-md p-gutter-sm">
                    <svg viewBox="0 0 420 150" className="w-full h-auto" role="img" aria-label="5 GHz RF spectrum channel occupancy chart">
                      <line x1="24" y1="120" x2="400" y2="120" stroke="#5B616B" strokeWidth="1" />
                      <line x1="24" y1="80" x2="400" y2="80" stroke="#5B616B" strokeWidth="0.5" strokeDasharray="3 3" />
                      <line x1="24" y1="40" x2="400" y2="40" stroke="#5B616B" strokeWidth="0.5" strokeDasharray="3 3" />
                      <path d="M 34 120 Q 74 26 114 120" fill="rgba(255, 107, 74, 0.18)" stroke="#FF6B4A" strokeWidth="2" className="bp-rf-trace" />
                      <path d="M 74 120 Q 114 42 154 120" fill="rgba(255, 107, 74, 0.14)" stroke="#FF6B4A" strokeWidth="1.5" strokeDasharray="4 3" />
                      <path d="M 154 120 Q 194 64 234 120" fill="rgba(185, 217, 255, 0.15)" stroke="#B9D9FF" strokeWidth="1.5" />
                      <path d="M 274 120 Q 324 22 374 120" fill="rgba(201, 241, 88, 0.18)" stroke="#C9F158" strokeWidth="2.5" className="bp-rf-trace" />
                      <circle cx="324" cy="70" r="3.5" fill="#C9F158" />
                      <text x="58" y="138" fill="#9AA0A8" fontFamily="JetBrains Mono, monospace" fontSize="10">CH 36</text>
                      <text x="178" y="138" fill="#9AA0A8" fontFamily="JetBrains Mono, monospace" fontSize="10">CH 100</text>
                      <text x="304" y="138" fill="#C9F158" fontFamily="JetBrains Mono, monospace" fontSize="10">CH 157</text>
                    </svg>
                  </div>

                  <div className="grid grid-cols-3 gap-gutter-sm">
                    <div className="bg-ink-surface rounded-bp-sm p-2.5 border border-ink-secondary">
                      <span className="font-mono text-bp-mono-sm text-ink-muted block uppercase">RSSI</span>
                      <span className="font-label text-bp-label-lg text-on-ink tabular-nums">-49 dBm</span>
                    </div>
                    <div className="bg-ink-surface rounded-bp-sm p-2.5 border border-ink-secondary">
                      <span className="font-mono text-bp-mono-sm text-ink-muted block uppercase">BUFFERBLOAT</span>
                      <span className="font-label text-bp-label-lg text-signal-lime tabular-nums">Grade A</span>
                    </div>
                    <div className="bg-ink-surface rounded-bp-sm p-2.5 border border-ink-secondary">
                      <span className="font-mono text-bp-mono-sm text-ink-muted block uppercase">SECURITY</span>
                      <span className="font-label text-bp-label-lg text-soft-sky tabular-nums">WPA3 · A</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 3. PRODUCT TOUR VIDEO */}
        <section id="watch" className="max-w-[1200px] mx-auto px-gutter-lg pb-section-md md:pb-section-lg">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-gutter-lg mb-gutter-lg">
            <div>
              <span className={`${EYEBROW} text-electric-indigo`}>PRODUCT TOUR · 33 SECONDS</span>
              <h2 className="font-grotesk text-bp-headline-lg-mobile md:text-bp-headline-lg text-ink mt-2 text-balance">
                Watch NetPulse diagnose a network.
              </h2>
            </div>
            <p className="font-body text-bp-body-md text-ink-secondary max-w-md text-pretty">
              A real walkthrough of the public demo — channel scan, walk-test heatmap, LAN devices, and the router + DNS
              checklist. Muted, captioned, no sign-up.
            </p>
          </div>

          <div className="bg-paper border border-outline-strong rounded-bp-xl overflow-hidden bp-hard-shadow-md">
            <div className="bg-surface-subtle border-b border-outline px-gutter-md py-2.5 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between sm:gap-gutter-sm">
              <span className="font-mono text-bp-mono-sm text-ink-secondary">Product tour · 0:33 · synthetic data</span>
              <a
                href="/demo"
                className="font-label text-bp-label-md text-electric-indigo hover:underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electric-indigo rounded-bp-sm whitespace-nowrap"
              >
                Open live demo →
              </a>
            </div>
            <ProductTourVideo />
          </div>
        </section>

        {/* 4. WINDOWS DESKTOP BETA WAITLIST */}
        <section
          id="windows-beta"
          className="max-w-[1200px] mx-auto px-gutter-lg pb-section-md md:pb-section-lg scroll-mt-24"
        >
          <div className="bg-ink text-on-ink border border-outline-strong rounded-bp-xl bp-hard-shadow-md overflow-hidden">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg lg:gap-gutter-xl p-gutter-md sm:p-gutter-lg md:p-gutter-xl items-center">
              <div className="lg:col-span-7 flex flex-col gap-gutter-md">
                <span className={`${EYEBROW} text-signal-lime`}>WINDOWS DESKTOP APP · BETA WAITLIST</span>
                <h2 className="font-grotesk text-bp-headline-lg-mobile md:text-bp-headline-lg text-on-ink text-balance">
                  Windows app — join the beta.
                </h2>
                <p className="font-body text-bp-body-lg text-ink-muted max-w-prose text-pretty">
                  The local dashboard still needs Node.js and a terminal. I&apos;m validating a one-click Windows
                  installer: bundled runtime, guided Location Services setup, and the same loopback-only privacy
                  model. Join the beta list and tell me what your Wi-Fi keeps doing wrong.
                </p>
                <ul className="flex flex-col gap-gutter-sm pt-gutter-xs">
                  {[
                    'One-click .exe installer — no Node.js, npm or terminal',
                    'Guided preflight for Location Services, WLAN service and Wi-Fi adapter',
                    'Same local-only architecture: 127.0.0.1, no account, MIT licensed',
                  ].map((item) => (
                    <li key={item} className="flex items-start gap-gutter-sm">
                      <BpIcon name="checkCircle" size={18} className="shrink-0 text-signal-lime mt-0.5" />
                      <span className="font-body text-bp-body-md text-on-ink">{item}</span>
                    </li>
                  ))}
                </ul>
                <div className="flex flex-wrap items-center gap-gutter-md pt-gutter-xs">
                  <a
                    href="/demo"
                    className="font-label text-bp-label-md text-signal-lime hover:underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-signal-lime rounded-bp-sm"
                  >
                    Try the live demo first →
                  </a>
                  <span className="font-mono text-bp-mono-sm text-ink-muted uppercase">
                    No spam · one email when ready
                  </span>
                </div>
              </div>

              <div className="lg:col-span-5 w-full">
                <div className="bg-paper text-on-paper rounded-bp-lg border border-outline-strong p-gutter-md sm:p-gutter-lg bp-hard-shadow-sm">
                  <WindowsBetaWaitlist />
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 5. PRINCIPLES STRIP */}
        <section className="border-y border-outline bg-surface">
          <div className="max-w-[1200px] mx-auto px-gutter-lg">
            <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-outline">
              {[
                {
                  n: '01',
                  title: 'No cloud',
                  text: 'Bound to 127.0.0.1. Your SSIDs, MAC addresses, and LAN scans never touch an external server.',
                },
                {
                  n: '02',
                  title: 'No account',
                  text: 'Clone, install, and launch immediately. Zero sign-ups, zero license keys, zero paywalls.',
                },
                {
                  n: '03',
                  title: 'No app telemetry',
                  text: 'The self-hosted app sends zero analytics or crash reports. This hosted landing page counts visits and beta-waitlist clicks with first-party Vercel Web Analytics only.',
                },
              ].map((item) => (
                <div key={item.n} className="py-gutter-lg md:px-gutter-lg first:md:pl-0 last:md:pr-0 flex items-start gap-gutter-md">
                  <span className="font-mono text-bp-mono-label text-electric-indigo uppercase pt-1">{item.n}</span>
                  <div>
                    <h2 className="font-grotesk text-bp-title-md text-ink">{item.title}</h2>
                    <p className="font-body text-bp-body-sm text-ink-secondary mt-1">{item.text}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 4. PROBLEM STATEMENT */}
        <section className="max-w-[1200px] mx-auto px-gutter-lg py-section-md md:py-section-lg">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-gutter-lg mb-gutter-xl">
            <div>
              <span className={`${EYEBROW} text-electric-indigo`}>WHY SIGNAL BARS LIE</span>
              <h2 className="font-grotesk text-bp-headline-lg-mobile md:text-bp-headline-lg text-ink mt-2 text-balance">
                Signal bars are not a diagnosis.
              </h2>
            </div>
            <p className="font-body text-bp-body-md text-ink-secondary max-w-md text-pretty">
              Full bars only measure raw carrier strength to the nearest AP. They hide co-channel interference,
              upload latency spikes, and misconfigured router defaults.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-lg items-stretch">
            {[
              {
                tag: 'RF CONGESTION',
                tagClass: 'bg-coral-tint text-on-coral-tint',
                iconClass: 'text-coral',
                icon: 'sensors' as const,
                title: 'Invisible channel overlap',
                text: 'Adjacent 80 MHz networks collide silently on crowded 2.4 GHz and 5 GHz channels, slashing throughput even at -45 dBm.',
                meta: '2.4 / 5 / 6 GHZ',
              },
              {
                tag: 'BUFFERBLOAT',
                tagClass: 'bg-indigo-tint text-on-indigo-tint',
                iconClass: 'text-electric-indigo',
                icon: 'speed' as const,
                title: 'Latency spikes during calls',
                text: 'Idle ping looks fast until a background upload fills router queues, pushing RTT from 12 ms to 240 ms mid-meeting.',
                meta: 'GATEWAY & WAN RTT',
              },
              {
                tag: 'ROUTER GUESSWORK',
                tagClass: 'bg-lime-tint text-on-lime-tint',
                iconClass: 'text-ink',
                icon: 'tune' as const,
                title: 'Opaque ISP ONT menus',
                text: 'Auto-channel and WPS defaults vary by router brand. Guessing settings risks dropping clients or picking DFS radar channels.',
                meta: 'CHECKLIST + ROLLBACK',
              },
            ].map((card) => (
              <article key={card.tag} className="bg-surface border border-outline rounded-bp-lg p-gutter-lg flex flex-col justify-between gap-gutter-md">
                <div>
                  <span className={`inline-flex px-2.5 py-1 rounded-full font-mono text-bp-mono-sm uppercase mb-gutter-md ${card.tagClass}`}>
                    {card.tag}
                  </span>
                  <h3 className="font-grotesk text-bp-headline-sm text-ink">{card.title}</h3>
                  <p className="font-body text-bp-body-md text-ink-secondary mt-2">{card.text}</p>
                </div>
                <div className="pt-gutter-sm border-t border-outline flex items-center justify-between">
                  <span className="font-mono text-bp-mono-sm text-ink-secondary">{card.meta}</span>
                  <BpIcon name={card.icon} size={18} className={card.iconClass} />
                </div>
              </article>
            ))}
          </div>
        </section>

        {/* 5. TOUR */}
        <section id="tour" className="border-y border-outline bg-surface py-section-md md:py-section-lg">
          <div className="max-w-[1200px] mx-auto px-gutter-lg">
            <div className="flex flex-col gap-gutter-sm mb-gutter-xl">
              <span className={`${EYEBROW} text-electric-indigo`}>TAKE THE TOUR</span>
              <h2 className="font-grotesk text-bp-headline-lg-mobile md:text-bp-headline-lg text-ink">
                Five diagnostic surfaces in one local workspace.
              </h2>
            </div>

            <div>
              <div
                role="tablist"
                aria-label="NetPulse Telemetry tour"
                className="inline-flex flex-wrap items-center gap-gutter-xs p-gutter-xs rounded-full bg-paper border border-outline mb-gutter-xl"
                onKeyDown={(event) => {
                  if (event.key === 'ArrowRight') {
                    event.preventDefault();
                    moveTour(1);
                  } else if (event.key === 'ArrowLeft') {
                    event.preventDefault();
                    moveTour(-1);
                  }
                }}
              >
                {TOUR_TABS.map((tab) => {
                  const active = tab.id === activeTourId;
                  return (
                    <button
                      key={tab.id}
                      role="tab"
                      id={`tour-tab-${tab.id}`}
                      aria-selected={active}
                      aria-controls={`tour-panel-${tab.id}`}
                      tabIndex={active ? 0 : -1}
                      onClick={() => setActiveTourId(tab.id)}
                      className={
                        active
                          ? 'min-h-[44px] px-gutter-md py-2 rounded-full bg-ink text-on-ink transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electric-indigo'
                          : 'min-h-[44px] px-gutter-md py-2 rounded-full bg-transparent text-ink-secondary hover:text-ink transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electric-indigo'
                      }
                    >
                      <span className="font-label text-bp-label-md">{tab.label}</span>
                    </button>
                  );
                })}
              </div>

              {TOUR_TABS.map((tab) => (
                <div
                  key={tab.id}
                  role="tabpanel"
                  id={`tour-panel-${tab.id}`}
                  aria-labelledby={`tour-tab-${tab.id}`}
                  hidden={tab.id !== activeTourId}
                  className="grid grid-cols-12 gap-gutter-xl items-center"
                >
                  <div className="col-span-12 lg:col-span-7">{tab.preview}</div>
                  <div className="col-span-12 lg:col-span-5 flex flex-col gap-gutter-md">
                    <h3 className="font-grotesk text-bp-headline-md text-ink">{tab.title}</h3>
                    {tab.body}
                    <ul className="flex flex-col gap-gutter-sm pt-gutter-xs">
                      {tab.bullets.map((bullet) => (
                        <CheckItem key={bullet}>{bullet}</CheckItem>
                      ))}
                    </ul>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 6. HOW IT WORKS */}
        <section id="setup" className="max-w-[1200px] mx-auto px-gutter-lg py-section-md md:py-section-lg">
          <div className="grid grid-cols-12 gap-gutter-xl items-start">
            <div className="col-span-12 lg:col-span-5 flex flex-col gap-gutter-lg">
              <div>
                <span className={`${EYEBROW} text-electric-indigo`}>LOCAL SETUP</span>
                <h2 className="font-grotesk text-bp-headline-lg-mobile md:text-bp-headline-lg text-ink mt-2">
                  Up in three commands.
                </h2>
              </div>

              <ol className="flex flex-col gap-gutter-md">
                {[
                  {
                    n: '1',
                    title: 'Clone the repository',
                    text: 'Pull the MIT-licensed Next.js 15 source from github.com/isklabs/netpulse.',
                    active: false,
                  },
                  {
                    n: '2',
                    title: 'Install and run',
                    text: 'Run npm install then npm run dev (or npm run start:open / Windows launcher).',
                    active: false,
                  },
                  {
                    n: '3',
                    title: 'Open 127.0.0.1:3000',
                    text: 'No hardware or Wi-Fi adapter? Toggle built-in Demo Mode with realistic synthetic data.',
                    active: true,
                  },
                ].map((step) => (
                  <li key={step.n} className="bg-surface border border-outline rounded-bp-lg p-gutter-md flex items-start gap-gutter-md">
                    <span
                      className={
                        step.active
                          ? 'font-mono text-bp-mono-label px-2.5 py-1 rounded-full bg-electric-indigo text-on-electric-indigo'
                          : 'font-mono text-bp-mono-label px-2.5 py-1 rounded-full bg-ink text-on-ink'
                      }
                    >
                      {step.n}
                    </span>
                    <div>
                      <h3 className="font-grotesk text-bp-title-md text-ink">{step.title}</h3>
                      <p className="font-body text-bp-body-sm text-ink-secondary mt-1">{step.text}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>

            <div className="col-span-12 lg:col-span-7">
              <div className="bg-ink text-on-ink border border-outline-strong rounded-bp-xl overflow-hidden bp-hard-shadow-md">
                <div className="bg-ink-surface border-b border-ink-secondary px-gutter-lg py-3 flex items-center justify-between">
                  <span className="font-mono text-bp-mono-label text-signal-lime uppercase">ENGINEERING NOTEBOOK · LOCAL SHELL</span>
                  <span className="font-mono text-bp-mono-sm text-ink-muted">127.0.0.1:3000</span>
                </div>
                <pre className="p-gutter-lg font-mono text-bp-mono-code text-on-ink overflow-x-auto leading-relaxed">
                  <code>
                    <span className="text-ink-muted"># 1. Clone the repo</span>
                    {'\n'}git clone https://github.com/isklabs/netpulse.git
                    {'\n'}cd netpulse
                    {'\n\n'}
                    <span className="text-ink-muted"># 2. Install dependencies and start local server</span>
                    {'\n'}npm install
                    {'\n'}npm run dev
                    {'\n\n'}
                    <span className="text-ink-muted"># Optional: production start + browser launch (Windows launcher ready)</span>
                    {'\n'}npm run start:open
                    {'\n\n'}
                    <span className="text-signal-lime">✓ Listening on http://127.0.0.1:3000 (loopback-only)</span>
                    {'\n'}
                    <span className="text-soft-sky">ℹ No Wi-Fi hardware? Toggle Demo Mode in the top bar.</span>
                  </code>
                </pre>
                <div className="bg-ink-surface border-t border-ink-secondary px-gutter-lg py-3">
                  <p className="font-body text-bp-body-sm text-ink-muted">
                    Requires Node.js. Built and verified on Windows 11; Linux (nmcli/iwlist) and macOS
                    (system_profiler/wdutil) parsers included.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 7. SECURITY & PRIVACY CONTRAST BAND */}
        <section id="security" className="bg-ink text-on-ink py-section-md md:py-section-lg border-y border-outline-strong">
          <div className="max-w-[1200px] mx-auto px-gutter-lg">
            <div className="grid grid-cols-12 gap-gutter-xl items-center mb-gutter-xl">
              <div className="col-span-12 lg:col-span-7">
                <span className={`${EYEBROW} text-signal-lime`}>SECURITY & DATA INTEGRITY</span>
                <h2 className="font-grotesk text-bp-headline-lg-mobile md:text-bp-headline-lg text-on-ink mt-2 text-balance">
                  Local by architecture, not by promise.
                </h2>
                <p className="font-body text-bp-body-lg text-ink-muted mt-3 max-w-prose">
                  NetPulse enforces loopback isolation, per-boot session tokens, and strict input/export sanitization
                  at the HTTP layer.
                </p>
              </div>

              <div className="col-span-12 lg:col-span-5">
                <div className="bg-ink-surface border border-ink-secondary rounded-bp-lg p-gutter-lg flex flex-col gap-gutter-md">
                  <div className="flex items-center justify-between gap-2 text-center">
                    <div className="flex-1 p-2.5 rounded-bp-sm bg-ink border border-ink-secondary">
                      <span className="font-mono text-bp-mono-sm text-on-ink block">Browser</span>
                    </div>
                    <BpIcon name="arrowRight" size={18} className="shrink-0 text-signal-lime" />
                    <div className="flex-1 p-2.5 rounded-bp-sm bg-ink border border-electric-indigo">
                      <span className="font-mono text-bp-mono-sm text-signal-lime block">127.0.0.1</span>
                    </div>
                    <BpIcon name="arrowRight" size={18} className="shrink-0 text-signal-lime" />
                    <div className="flex-1 p-2.5 rounded-bp-sm bg-ink border border-ink-secondary">
                      <span className="font-mono text-bp-mono-sm text-on-ink block">OS Tools</span>
                    </div>
                  </div>
                  <div className="pt-gutter-sm border-t border-ink-secondary flex items-center justify-center gap-gutter-sm">
                    <BpIcon name="cloudOff" size={18} className="text-coral" />
                    <span className="font-mono text-bp-mono-label text-ink-muted uppercase">NOTHING LEAVES THIS MACHINE</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-gutter-md items-stretch">
              {[
                {
                  tag: 'GUARD 01',
                  title: 'Loopback-only guard',
                  text: 'Host, Origin, and Sec-Fetch-Site checks reject non-loopback requests.',
                },
                {
                  tag: 'GUARD 02',
                  title: 'Per-boot session token',
                  text: 'HttpOnly per-boot token blocks CSRF and DNS rebinding attacks.',
                },
                {
                  tag: 'GUARD 03',
                  title: 'Strict CSP + headers',
                  text: 'Hardened Content-Security-Policy and HTTP security headers on every route.',
                },
                {
                  tag: 'GUARD 04',
                  title: 'Rate-limited APIs',
                  text: 'Per-client rate limiting protects OS command execution endpoints.',
                },
                {
                  tag: 'GUARD 05',
                  title: 'Safe CSV/JSON I/O',
                  text: 'Formula-injection sanitized CSV with UTF-8 BOM and prototype-safe JSON schema validation.',
                },
              ].map((guard) => (
                <article key={guard.tag} className="bg-ink-surface border border-ink-secondary rounded-bp-lg p-gutter-md flex flex-col gap-gutter-sm">
                  <span className="font-mono text-bp-mono-sm text-signal-lime uppercase">{guard.tag}</span>
                  <h3 className="font-grotesk text-bp-title-md text-on-ink">{guard.title}</h3>
                  <p className="font-body text-bp-body-sm text-ink-muted">{guard.text}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* 8. FEATURE BENTO GRID */}
        <section className="max-w-[1200px] mx-auto px-gutter-lg py-section-md md:py-section-lg">
          <div className="mb-gutter-xl">
            <span className={`${EYEBROW} text-electric-indigo`}>CAPABILITIES</span>
            <h2 className="font-grotesk text-bp-headline-lg-mobile md:text-bp-headline-lg text-ink mt-2">
              Every diagnostic tool in one local workbench.
            </h2>
          </div>

          <div className="grid grid-cols-12 gap-gutter-lg items-stretch">
            {FEATURES.map((feature) =>
              feature.wide ? (
                <article
                  key={feature.title}
                  className="col-span-12 md:col-span-6 bg-surface border border-outline rounded-bp-lg p-gutter-lg flex flex-col justify-between gap-gutter-md"
                >
                  <div className="flex items-start justify-between gap-gutter-md">
                    <div>
                      <h3 className="font-grotesk text-bp-headline-sm text-ink">{feature.title}</h3>
                      <p className="font-body text-bp-body-md text-ink-secondary mt-2">{feature.detail}</p>
                    </div>
                    <BpIcon name={feature.icon} size={24} className="shrink-0 text-electric-indigo" />
                  </div>
                </article>
              ) : (
                <article
                  key={feature.title}
                  className="col-span-12 md:col-span-6 lg:col-span-4 bg-surface border border-outline rounded-bp-lg p-gutter-lg flex flex-col justify-between gap-gutter-md"
                >
                  <BpIcon name={feature.icon} size={24} className="text-electric-indigo" />
                  <div>
                    <h3 className="font-grotesk text-bp-title-md text-ink">{feature.title}</h3>
                    <p className="font-body text-bp-body-sm text-ink-secondary mt-1.5">{feature.detail}</p>
                  </div>
                </article>
              ),
            )}
          </div>
        </section>

        {/* 9. ENGINEERING CREDIBILITY */}
        <section className="border-y border-outline bg-surface py-section-md md:py-section-lg">
          <div className="max-w-[1200px] mx-auto px-gutter-lg">
            <div className="grid grid-cols-12 gap-gutter-xl items-center">
              <div className="col-span-12 lg:col-span-7 flex flex-col gap-gutter-md">
                <span className={`${EYEBROW} text-electric-indigo`}>ENGINEERING CREDIBILITY</span>
                <h2 className="font-grotesk text-bp-headline-lg-mobile md:text-bp-headline-lg text-ink">Built in the open.</h2>
                <p className="font-body text-bp-body-md text-ink-secondary max-w-prose">
                  Written in strict TypeScript on Next.js 15 App Router and gated by{' '}
                  <code className="font-mono text-bp-mono-code bg-paper px-1.5 py-0.5 rounded-bp-sm border border-outline">
                    npm run verify:release
                  </code>{' '}
                  before every release.
                </p>

                <div className="flex flex-wrap items-center gap-gutter-sm pt-gutter-xs">
                  {['Next.js 15', 'TypeScript', 'Tailwind CSS', 'SSE', 'Playwright', 'Vitest'].map((tech) => (
                    <span key={tech} className="px-3 py-1.5 rounded-full bg-paper border border-outline font-mono text-bp-mono-label uppercase">
                      {tech}
                    </span>
                  ))}
                </div>

                <div className="pt-gutter-sm flex flex-wrap items-center gap-gutter-md">
                  <a
                    href={GITHUB_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="Star NetPulse Telemetry on GitHub (opens in new tab)"
                    onClick={() => track('github_star_click', { location: 'credibility' })}
                    className={INK_BTN}
                  >
                    <span className="font-label text-bp-label-lg">Star on GitHub</span>
                    <BpIcon name="star" size={16} className="text-signal-lime" />
                  </a>
                  <a
                    href={GITHUB_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-label text-bp-label-md text-ink-secondary underline underline-offset-4 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electric-indigo rounded-bp-sm"
                  >
                    Read the source
                  </a>
                </div>
              </div>

              <div className="col-span-12 lg:col-span-5 grid grid-cols-3 gap-gutter-md">
                <div className="bg-paper border border-outline rounded-bp-lg p-gutter-md text-center">
                  <span className="font-grotesk text-bp-headline-lg text-ink tabular-nums block">127</span>
                  <span className="font-mono text-bp-mono-sm text-ink-secondary uppercase mt-1 block">Vitest tests</span>
                </div>
                <div className="bg-paper border border-outline rounded-bp-lg p-gutter-md text-center">
                  <span className="font-grotesk text-bp-headline-lg text-ink tabular-nums block">24</span>
                  <span className="font-mono text-bp-mono-sm text-ink-secondary uppercase mt-1 block">Test files</span>
                </div>
                <div className="bg-paper border border-outline rounded-bp-lg p-gutter-md text-center">
                  <span className="font-grotesk text-bp-headline-lg text-electric-indigo tabular-nums block">MIT</span>
                  <span className="font-mono text-bp-mono-sm text-ink-secondary uppercase mt-1 block">1 License</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 10. FAQ */}
        <section id="faq" className="max-w-[1200px] mx-auto px-gutter-lg py-section-md md:py-section-lg">
          <div className="max-w-3xl mx-auto">
            <div className="mb-gutter-xl">
              <span className={`${EYEBROW} text-electric-indigo`}>FAQ</span>
              <h2 className="font-grotesk text-bp-headline-lg-mobile md:text-bp-headline-lg text-ink mt-2">Straight answers.</h2>
            </div>

            <div className="flex flex-col gap-gutter-sm">
              {FAQS.map((faq, index) => (
                <details
                  key={faq.question}
                  open={index === 0}
                  className="group bg-surface text-on-surface border border-outline rounded-bp-lg overflow-hidden"
                >
                  <summary className="flex items-center justify-between gap-gutter-md min-h-[44px] px-gutter-lg py-gutter-md cursor-pointer list-none hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electric-indigo [&::-webkit-details-marker]:hidden">
                    <span className="font-grotesk text-bp-title-md text-ink">{faq.question}</span>
                    <BpIcon name="expandMore" size={20} className="shrink-0 text-ink-secondary transition-transform duration-state-change group-open:rotate-180" />
                  </summary>
                  <div className="px-gutter-lg pb-gutter-lg pt-2 border-t border-outline">
                    <p className="font-body text-bp-body-md text-ink-secondary">{faq.answer}</p>
                  </div>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* 11. FINAL CTA */}
        <section className="bg-signal-lime text-on-signal-lime border-t border-outline-strong py-section-md">
          <div className="max-w-[1200px] mx-auto px-gutter-lg flex flex-col md:flex-row items-start md:items-center justify-between gap-gutter-xl">
            <div>
              <h2 className="font-grotesk text-bp-headline-lg-mobile md:text-bp-headline-lg text-ink">Bring your Wi-Fi into focus.</h2>
              <p className="font-mono text-bp-mono-label text-ink mt-2">
                git clone https://github.com/isklabs/netpulse.git · MIT · 2026 isklabs
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-gutter-md">
              <a href="/demo" className={PRIMARY_BTN}>
                <span className="font-label text-bp-label-lg">Open live demo</span>
              </a>
              <a href={GITHUB_URL} target="_blank" rel="noopener noreferrer" className={GHOST_BTN}>
                <span className="font-label text-bp-label-lg">Read the docs on GitHub</span>
              </a>
            </div>
          </div>
        </section>
      </main>

      {/* 12. FOOTER */}
      <footer className="bg-paper border-t border-outline py-section-md">
        <div className="max-w-[1200px] mx-auto px-gutter-lg">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-gutter-xl pb-gutter-xl border-b border-outline">
            <div className="md:col-span-5 flex flex-col gap-gutter-sm">
              <span className="font-grotesk text-bp-title-md text-ink">NetPulse Telemetry</span>
              <p className="font-body text-bp-body-sm text-ink-secondary max-w-sm">
                Open-source local-first Wi-Fi analyzer, network diagnostics, and router optimization workbench.
              </p>
            </div>
            <div className="md:col-span-2 flex flex-col gap-gutter-sm">
              <span className="font-mono text-bp-mono-label text-ink uppercase">Product</span>
              <a href="#tour" className="font-body text-bp-body-sm text-ink-secondary hover:text-ink">5 GHz Spectrum</a>
              <a href="#tour" className="font-body text-bp-body-sm text-ink-secondary hover:text-ink">Channel Optimizer</a>
              <a href="#tour" className="font-body text-bp-body-sm text-ink-secondary hover:text-ink">Walk-Test Heatmap</a>
            </div>
            <div className="md:col-span-2 flex flex-col gap-gutter-sm">
              <span className="font-mono text-bp-mono-label text-ink uppercase">Resources</span>
              <a href="#security" className="font-body text-bp-body-sm text-ink-secondary hover:text-ink">Security Architecture</a>
              <a href="#faq" className="font-body text-bp-body-sm text-ink-secondary hover:text-ink">FAQ</a>
              <a href="/demo" className="font-body text-bp-body-sm text-ink-secondary hover:text-ink">Demo Mode</a>
            </div>
            <div className="md:col-span-3 flex flex-col gap-gutter-sm">
              <span className="font-mono text-bp-mono-label text-ink uppercase">Open Source</span>
              <a
                href={GITHUB_URL}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Star NetPulse Telemetry on GitHub (opens in new tab)"
                onClick={() => track('github_star_click', { location: 'footer' })}
                className="font-body text-bp-body-sm text-ink-secondary hover:text-ink"
              >
                Star on GitHub
              </a>
              <a href={GITHUB_URL} target="_blank" rel="noopener noreferrer" className="font-body text-bp-body-sm text-ink-secondary hover:text-ink">GitHub</a>
              <a href={`${GITHUB_URL}/blob/main/LICENSE`} target="_blank" rel="noopener noreferrer" className="font-body text-bp-body-sm text-ink-secondary hover:text-ink">MIT License</a>
              <a href={`${GITHUB_URL}/issues`} target="_blank" rel="noopener noreferrer" className="font-body text-bp-body-sm text-ink-secondary hover:text-ink">Issues</a>
            </div>
          </div>
          <div className="pt-gutter-lg flex flex-col sm:flex-row items-start sm:items-center justify-between gap-gutter-sm">
            <span className="font-mono text-bp-mono-sm text-ink-secondary">
              Local-first · Made for people who want to understand their network
            </span>
            <span className="font-body text-bp-body-sm text-ink-secondary">© 2026 isklabs</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
