'use client';

import { useEffect, useRef, useState, type ReactElement } from 'react';
import type { SavedNetworksResult } from '@/lib/types';
import { PASSWORD_REVEAL_TIMEOUT_MS } from '@/lib/local-security';
import { Icon } from './icons';
import { Badge, Button, Card, Skeleton } from './ui';

export function SavedNetworksCard({
  passwords,
  loading,
  revealing,
  revealed,
  onLoad,
  onReveal,
  onHidePassword,
}: {
  passwords: SavedNetworksResult | null;
  loading: boolean;
  revealing: string | null;
  revealed: Record<string, string | null>;
  onLoad: () => void;
  onReveal: (name: string) => void;
  onHidePassword: (name: string) => void;
}): ReactElement {
  const [visible, setVisible] = useState<Record<string, boolean>>({});
  const [copied, setCopied] = useState<string | null>(null);
  const [pendingName, setPendingName] = useState<string | null>(null);
  const timers = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  useEffect(() => {
    const timerMap = timers.current;
    return () => {
      timerMap.forEach((timer) => clearTimeout(timer));
      timerMap.clear();
    };
  }, []);

  const hidePassword = (name: string): void => {
    const timer = timers.current.get(name);
    if (timer) {
      clearTimeout(timer);
      timers.current.delete(name);
    }
    setVisible((previous) => ({ ...previous, [name]: false }));
    onHidePassword(name);
  };

  const confirmReveal = (name: string): void => {
    setPendingName(null);
    if (revealed[name] === undefined) onReveal(name);
    setVisible((previous) => ({ ...previous, [name]: true }));
    const existing = timers.current.get(name);
    if (existing) clearTimeout(existing);
    const timer = setTimeout(() => {
      setVisible((previous) => ({ ...previous, [name]: false }));
      onHidePassword(name);
      timers.current.delete(name);
    }, PASSWORD_REVEAL_TIMEOUT_MS);
    timers.current.set(name, timer);
  };

  const copy = async (name: string, value: string): Promise<void> => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(name);
      setTimeout(() => setCopied(null), 1500);
    } catch {
      setCopied(null);
    }
  };

  return (
    <>
      <Card className="flex flex-col gap-gutter-md p-gutter-lg">

      <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
        <div>
          <h3 className="flex items-center gap-2 font-title text-title-md text-dark-on-surface">
            <Icon name="key" size={18} className="text-warning" /> Saved WiFi Passwords
          </h3>
          <p className="font-body text-body-sm text-dark-on-surface-variant">
            Recall networks your own OS has joined before (cafes, hotels). Secrets never leave this machine.
          </p>
        </div>
        <Button size="sm" variant="secondary" icon="refresh" onClick={onLoad} loading={loading}>
          {passwords ? 'Refresh profiles' : 'Load saved profiles'}
        </Button>
      </div>

      <div className="flex items-start gap-gutter-sm rounded border border-warning/30 bg-warning/5 p-gutter-sm">
        <Icon name="lock" size={15} className="mt-0.5 shrink-0 text-warning" />
        <p className="font-body text-body-sm text-dark-on-surface-variant">
          Own-device only: Windows reads `netsh wlan show profile key=clear`, macOS uses the Keychain, Linux reads
          NetworkManager (may require root). Keep this dashboard on localhost.
        </p>
      </div>

      {loading && !passwords ? <Skeleton className="h-20 w-full" /> : null}

      {passwords && !passwords.supported ? (
        <p className="font-body text-body-sm text-warning">{passwords.error ?? 'Saved WiFi profiles are not supported on this OS.'}</p>
      ) : null}

      {passwords && passwords.supported ? (
        <>
          {passwords.networks.length === 0 ? (
            <p className="font-body text-body-sm text-dark-on-surface-variant">
              {passwords.error ?? 'No saved WiFi profiles found for this user.'}
            </p>
          ) : (
            <div className="flex flex-col divide-y divide-dark-outline-variant">

              {passwords.networks.map((network) => {
                const isRevealed = Boolean(visible[network.name]) && revealed[network.name] !== undefined;
                const value = revealed[network.name];
                return (
                  <div key={network.name} className="flex flex-wrap items-center justify-between gap-gutter-sm py-gutter-sm">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-gutter-sm">
                        <span className="truncate font-body text-body-md text-dark-on-surface">{network.name}</span>
                        <Badge
                          tone={
                            network.security?.includes('WPA3')
                              ? 'optimal'
                              : network.security === 'Open' || network.security === 'WEP'
                                ? 'critical'
                                : 'neutral'
                          }
                        >
                          {network.security ?? 'security unknown'}
                        </Badge>
                      </div>
                      <div className="mt-gutter-xs flex items-center gap-gutter-sm font-mono text-mono-md tabular-nums">
                        {isRevealed && value ? (
                          <>
                            <span className="text-dark-primary">{value}</span>
                            <Badge tone="warning">auto-masks in 15s</Badge>
                            <button
                              type="button"
                              onClick={() => void copy(network.name, value)}
                              className="font-label text-label-sm text-dark-secondary hover:text-white"
                            >
                              {copied === network.name ? 'Copied' : 'Copy'}
                            </button>
                          </>
                        ) : (
                          <span className="text-dark-on-surface-variant">••••••••••</span>
                        )}
                      </div>
                      {revealed[network.name] === null ? (
                        <p className="font-body text-body-sm text-warning">{network.error ?? 'No plaintext key available.'}</p>
                      ) : null}
                    </div>
                    <div className="flex items-center gap-gutter-sm">
                      {isRevealed ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          icon="eye-off"
                          onClick={() => hidePassword(network.name)}
                        >
                          Hide
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="secondary"
                          icon="eye"
                          loading={revealing === network.name}
                          onClick={() => setPendingName(network.name)}
                        >
                          Reveal
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          {passwords.error && passwords.networks.length > 0 ? (
            <p className="font-body text-body-sm text-warning">{passwords.error}</p>
          ) : null}
        </>
      ) : null}

      {!passwords && !loading ? (
        <p className="font-body text-body-sm text-dark-on-surface-variant">
          Passwords are listed only after you click “Load saved profiles”, and each key is fetched individually on demand.
        </p>
      ) : null}
      </Card>

      {pendingName ? (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-gutter-md backdrop-blur-sm"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setPendingName(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="password-reveal-title"
            className="w-full max-w-md rounded-md border border-warning/40 bg-dark-surface-container p-gutter-lg shadow-2xl"
          >
            <div className="flex items-start gap-gutter-sm">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-warning/15 text-warning">
                <Icon name="key" size={18} />
              </span>
              <div>
                <h3 id="password-reveal-title" className="font-headline text-headline-md text-dark-on-surface">
                  Reveal saved WiFi password?
                </h3>
                <p className="mt-1 font-body text-body-sm text-dark-on-surface-variant">
                  <span className="font-mono text-mono-sm text-dark-on-surface">{pendingName}</span> will be shown in
                  plaintext for <span className="text-warning">15 seconds</span>, then automatically masked again. Only
                  continue if you are on your own device and no one can see your screen.
                </p>
              </div>
            </div>
            <div className="mt-gutter-md flex flex-wrap justify-end gap-gutter-sm">
              <Button size="sm" variant="ghost" onClick={() => setPendingName(null)}>
                Cancel
              </Button>
              <Button size="sm" variant="primary" icon="eye" onClick={() => confirmReveal(pendingName)}>
                Reveal password
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}


