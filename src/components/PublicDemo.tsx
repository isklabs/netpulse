'use client';

import { useEffect, useState, type ReactElement } from 'react';
import { Dashboard } from '@/components/Dashboard';
import { BpIcon, SignalMark } from '@/components/landing/BpIcon';

type DemoTabId = '5ghz' | '24ghz' | 'walktest' | 'lan' | 'diagnostics';

const DEMO_PILLS: Array<{ id: DemoTabId; label: string }> = [
  { id: '5ghz', label: '5 GHz' },
  { id: '24ghz', label: '2.4 GHz' },
  { id: 'walktest', label: 'Walk-Test & Heatmap' },
  { id: 'lan', label: 'LAN Devices' },
  { id: 'diagnostics', label: 'Diagnostics & Router' },
];

function isDemoTab(value: string): value is DemoTabId {
  return DEMO_PILLS.some((pill) => pill.id === value);
}

export function PublicDemo(): ReactElement {
  const [activeTab, setActiveTab] = useState<DemoTabId>('5ghz');
  const [noteVisible, setNoteVisible] = useState(true);

  useEffect(() => {
    const handleTabChanged = (event: Event): void => {
      const tab = (event as CustomEvent<string>).detail;
      if (isDemoTab(tab)) {
        setActiveTab(tab);
        if (window.location.hash !== `#${tab}`) {
          window.history.replaceState(null, '', `#${tab}`);
        }
      }
    };
    window.addEventListener('netpulse:tab-changed', handleTabChanged);
    const initialHash = window.location.hash.replace(/^#/, '');
    if (isDemoTab(initialHash)) {
      setActiveTab(initialHash);
      window.setTimeout(() => {
        window.dispatchEvent(new CustomEvent('netpulse:select-tab', { detail: initialHash }));
      }, 80);
    }
    return () => window.removeEventListener('netpulse:tab-changed', handleTabChanged);
  }, []);

  const selectTab = (tab: DemoTabId): void => {
    setActiveTab(tab);
    window.history.replaceState(null, '', `#${tab}`);
    window.dispatchEvent(new CustomEvent('netpulse:select-tab', { detail: tab }));
  };

  return (
    <div className="bp-scope min-h-screen bg-paper text-on-paper font-body antialiased bp-blueprint-grid flex flex-col">
      <header className="sticky top-0 z-40 bg-ink text-on-ink border-b border-outline-strong">
        <div className="max-w-[1360px] mx-auto px-gutter-md md:px-gutter-lg min-h-[48px] py-2 flex flex-wrap items-center justify-between gap-gutter-sm md:gap-gutter-md">
          <div className="flex items-center gap-gutter-sm min-w-0">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-signal-lime text-on-signal-lime shrink-0">
              <span className="w-2 h-2 rounded-full bg-ink" aria-hidden="true" />
              <span className="font-mono text-bp-mono-sm uppercase">LIVE</span>
            </span>
            <p className="font-mono text-bp-mono-sm text-on-ink">
              PUBLIC DEMO — synthetic data · read-only · no OS access or saved credentials
            </p>
          </div>

          <div className="flex items-center gap-gutter-md shrink-0">
            <a
              href="/#setup"
              className="font-label text-bp-label-md text-signal-lime hover:underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-signal-lime rounded-bp-sm"
            >
              Self-host this
            </a>
            <a
              href="/"
              className="inline-flex items-center gap-1.5 min-h-[36px] px-3.5 py-1.5 rounded-full bg-ink-surface text-on-ink border border-ink-secondary hover:border-signal-lime transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-signal-lime"
            >
              <span className="font-label text-bp-label-md">← Back to overview</span>
            </a>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-[1360px] w-full mx-auto px-gutter-md md:px-gutter-lg py-gutter-md md:py-gutter-lg flex flex-col gap-gutter-md">
        <div className="flex flex-wrap items-center justify-between gap-gutter-md">
          <div className="flex items-center gap-gutter-sm">
            <SignalMark width={24} height={20} />
            <span className="font-grotesk text-bp-title-md text-ink">NetPulse Telemetry</span>
            <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-surface border border-outline">
              <span className="font-mono text-bp-mono-sm text-ink-secondary uppercase">Demo dataset</span>
            </span>
          </div>

          <nav
            aria-label="Demo sections"
            className="flex flex-wrap sm:flex-nowrap items-center gap-gutter-xs p-1 rounded-bp-lg sm:rounded-full bg-surface border border-outline max-w-full sm:overflow-x-auto hide-scrollbar"
          >
            {DEMO_PILLS.map((pill) => {
              const active = pill.id === activeTab;
              return (
                <button
                  key={pill.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => selectTab(pill.id)}
                  className={
                    active
                      ? 'shrink-0 min-h-[36px] px-3.5 py-1 rounded-full bg-ink text-on-ink font-label text-bp-label-md transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electric-indigo'
                      : 'shrink-0 min-h-[36px] px-3.5 py-1 rounded-full bg-transparent text-ink-secondary hover:text-ink font-label text-bp-label-md transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electric-indigo'
                  }
                >
                  {pill.label}
                </button>
              );
            })}
          </nav>
        </div>

        {noteVisible ? (
          <div id="setup-note" className="bg-surface border border-outline rounded-bp-lg px-gutter-md md:px-gutter-lg py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md">
            <div className="flex items-center gap-gutter-sm">
              <BpIcon name="info" size={20} className="shrink-0 text-electric-indigo" />
              <p className="font-body text-bp-body-sm text-ink-secondary">
                This public demo runs entirely on synthetic data. Self-host NetPulse on your own machine for live
                scans, diagnostics and router tools.
              </p>
            </div>
            <div className="flex items-center gap-gutter-sm shrink-0">
              <a
                href="/#setup"
                className="inline-flex items-center justify-center min-h-[44px] px-gutter-md py-2 rounded-full bg-electric-indigo text-on-electric-indigo border border-outline-strong bp-hard-shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electric-indigo"
              >
                <span className="font-label text-bp-label-md">View setup guide</span>
              </a>
              <button
                id="dismiss-note-btn"
                type="button"
                aria-label="Dismiss demo notice"
                onClick={() => setNoteVisible(false)}
                className="inline-flex items-center justify-center w-11 h-11 rounded-full bg-paper text-ink-secondary border border-outline hover:border-outline-strong hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electric-indigo"
              >
                <BpIcon name="close" size={18} />
              </button>
            </div>
          </div>
        ) : null}

        <section
          aria-label="Embedded NetPulse Telemetry application"
          className="flex-1 bg-surface border border-outline-strong rounded-bp-xl overflow-hidden bp-hard-shadow-md flex flex-col"
        >
          <div className="bg-surface-subtle border-b border-outline px-gutter-md py-2.5 flex items-center justify-between gap-gutter-md">
            <div className="flex items-center gap-1.5" aria-hidden="true">
              <span className="w-2.5 h-2.5 rounded-full bg-coral border border-outline-strong" />
              <span className="w-2.5 h-2.5 rounded-full bg-signal-lime border border-outline-strong" />
              <span className="w-2.5 h-2.5 rounded-full bg-soft-sky border border-outline-strong" />
            </div>
            <div className="flex-1 min-w-0 max-w-md px-3 py-1 rounded-full bg-paper border border-outline flex items-center justify-between gap-2">
              <span id="demo-url-bar" className="font-mono text-bp-mono-sm text-ink-secondary truncate">
                https://netpulse.local/demo#{activeTab}
              </span>
              <span className="shrink-0 whitespace-nowrap font-mono text-bp-mono-sm text-electric-indigo uppercase">READ-ONLY</span>
            </div>
            <span className="hidden md:inline font-mono text-bp-mono-sm text-ink-secondary uppercase">
              SYNTHETIC SNAPSHOT
            </span>
          </div>

          <div className="bg-dark-surface text-dark-on-surface lg:max-h-[calc(100vh-220px)] lg:overflow-y-auto">
            <Dashboard publicDemo />
          </div>
        </section>
      </main>
    </div>
  );
}
