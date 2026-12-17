'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { DataMode, TelemetryAlert, TelemetryFrame, TelemetrySample, WifiInterfaceInfo } from '@/lib/types';

export interface TelemetryStreamState {
  samples: TelemetrySample[];
  latest: TelemetrySample | null;
  latestAlerts: TelemetryAlert[];
  connected: boolean;
  error: string | null;
  interfaceInfo: WifiInterfaceInfo | null;
  message: string | null;
}

const MAX_SAMPLES = 180;

/**
 * Subscribe to /api/stream via SSE. EventSource reconnects automatically; we
 * keep a rolling buffer for the walk-test chart.
 */
export function useTelemetryStream(mode: DataMode, enabled: boolean, intervalMs = 2500): TelemetryStreamState {
  const [state, setState] = useState<TelemetryStreamState>({
    samples: [],
    latest: null,
    latestAlerts: [],
    connected: false,
    error: null,
    interfaceInfo: null,
    message: null,
  });

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;
    let source: EventSource | null = new EventSource(`/api/stream?mode=${mode}&interval=${intervalMs}`);

    const handleMessage = (event: MessageEvent<string>): void => {
      try {
        const frame = JSON.parse(event.data) as TelemetryFrame;
        if (frame.type === 'hello') {
          setState((previous) => ({
            ...previous,
            connected: true,
            error: null,
            interfaceInfo: frame.interface ?? previous.interfaceInfo,
            message: frame.message ?? null,
          }));
          return;
        }
        if (frame.type === 'telemetry' && frame.sample) {
          const sample = frame.sample;
          setState((previous) => ({
            ...previous,
            connected: true,
            latest: sample,
            samples: [...previous.samples, sample].slice(-MAX_SAMPLES),
            latestAlerts: frame.alerts ?? [],
            interfaceInfo: frame.interface ?? previous.interfaceInfo,
          }));
          return;
        }
        if (frame.type === 'alert' && frame.alerts) {
          setState((previous) => ({ ...previous, latestAlerts: frame.alerts ?? [] }));
        }
      } catch {
        setState((previous) => ({ ...previous, error: 'Malformed telemetry frame' }));
      }
    };

    source.addEventListener('message', handleMessage);
    source.addEventListener('open', () => {
      setState((previous) => ({ ...previous, connected: true, error: null }));
    });
    source.addEventListener('error', () => {
      setState((previous) => ({
        ...previous,
        connected: false,
        error: 'Telemetry stream disconnected — retrying…',
      }));
    });

    return () => {
      source?.removeEventListener('message', handleMessage);
      source?.close();
      source = null;
    };
  }, [mode, enabled, intervalMs]);

  const reset = useCallback(() => {
    setState((previous) => ({ ...previous, samples: [], latest: null, latestAlerts: [] }));
  }, []);

  void reset;
  return state;
}
