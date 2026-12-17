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
    <div className="bp-scope min-h-screen bg-dark-surface text-dark-on-surface font-body antialiased flex flex-col">
      <header className="sticky top-0 z-40 bg-ink text-on-ink border-b border-ink-secondary">
        <div className="max-w-[1440px] mx-auto px-gutter-md md:px-gutter-lg min-h-[44px] py-2 flex flex-wrap items-center justify-between gap-gutter-sm">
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
              href="/#windows-beta"
              className="hidden sm:inline font-label text-bp-label-md text-signal-lime hover:underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-signal-lime rounded-bp-sm"
            >
              Windows beta
            </a>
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

        <div className="border-t border-ink-secondary bg-ink-surface">
          <div className="max-w-[1440px] mx-auto px-gutter-md md:px-gutter-lg py-2 flex flex-wrap items-center justify-between gap-gutter-sm">
            <div className="flex items-center gap-gutter-sm">
              <SignalMark width={22} height={18} />
              <span className="font-grotesk text-bp-title-md text-on-ink">NetPulse Telemetry</span>
              <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-ink border border-ink-secondary">
                <span className="font-mono text-bp-mono-sm text-ink-muted uppercase">Demo dataset</span>
              </span>
            </div>

            <nav
              aria-label="Demo sections"
              className="flex flex-wrap items-center gap-gutter-xs p-1 rounded-bp-lg bg-ink border border-ink-secondary max-w-full"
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
                        ? 'min-h-[36px] px-3.5 py-1 rounded-full bg-signal-lime text-on-signal-lime font-label text-bp-label-md transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-signal-lime'
                        : 'min-h-[36px] px-3.5 py-1 rounded-full bg-transparent text-ink-muted hover:text-on-ink font-label text-bp-label-md transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-signal-lime'
                    }
                  >
                    {pill.label}
                  </button>
                );
              })}
            </nav>
          </div>
        </div>
      </header>

      {noteVisible ? (
        <div id="setup-note" className="bg-surface text-on-surface border-b border-outline">
          <div className="max-w-[1440px] mx-auto px-gutter-md md:px-gutter-lg py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-sm">
            <div className="flex items-center gap-gutter-sm">
              <BpIcon name="info" size={18} className="shrink-0 text-electric-indigo" />
              <p className="font-body text-bp-body-sm text-ink-secondary">
                This public demo runs entirely on synthetic data. Self-host NetPulse on your own machine for live
                scans, diagnostics and router tools.
              </p>
            </div>
            <div className="flex items-center gap-gutter-sm shrink-0">
              <a
                href="/#setup"
                className="inline-flex items-center justify-center min-h-[36px] px-3.5 py-1.5 rounded-full bg-electric-indigo text-on-electric-indigo border border-outline-strong bp-hard-shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electric-indigo"
              >
                <span className="font-label text-bp-label-md">View setup guide</span>
              </a>
              <button
                id="dismiss-note-btn"
                type="button"
                aria-label="Dismiss demo notice"
                onClick={() => setNoteVisible(false)}
                className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-paper text-ink-secondary border border-outline hover:border-outline-strong hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electric-indigo"
              >
                <BpIcon name="close" size={16} />
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <main className="flex-1 w-full bg-dark-surface text-dark-on-surface">
        <Dashboard publicDemo />
      </main>
    </div>
  );
}
