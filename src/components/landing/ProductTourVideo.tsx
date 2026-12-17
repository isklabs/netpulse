'use client';

import { useEffect, useRef, useState, type ReactElement } from 'react';

export function ProductTourVideo(): ReactElement {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    video.muted = true;

    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            video.play().catch(() => {
              // Autoplay can be blocked; the visible play button stays available.
            });
          } else {
            video.pause();
          }
        }
      },
      { threshold: 0.35 },
    );

    observer.observe(video);
    return () => observer.disconnect();
  }, []);

  const togglePlayback = (): void => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      video.play().catch(() => {});
    } else {
      video.pause();
    }
  };

  return (
    <div className="bg-ink">
      <video
        ref={videoRef}
        className="block w-full h-auto aspect-video bg-ink cursor-pointer"
        poster="/media/netpulse-tour-poster.webp"
        width={1440}
        height={810}
        muted
        loop
        playsInline
        preload="metadata"
        aria-label="33-second NetPulse Telemetry product tour: landing page, 5 GHz channel scan, walk-test heatmap, LAN devices, and diagnostics"
        onClick={togglePlayback}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
      >
        <source src="/media/netpulse-tour.mp4" type="video/mp4" />
        Your browser does not support embedded MP4 video. Watch the interactive demo at /demo instead.
      </video>

      <div className="border-t border-ink-secondary px-gutter-md py-2.5 flex items-center justify-between gap-gutter-sm">
        <span className="font-mono text-bp-mono-sm text-ink-muted uppercase">
          Muted · burned-in captions · loops
        </span>
        <button
          type="button"
          onClick={togglePlayback}
          aria-label={playing ? 'Pause product tour video' : 'Play product tour video'}
          className="inline-flex shrink-0 items-center gap-2 min-h-[36px] px-3.5 py-1.5 rounded-full bg-paper text-ink border border-outline-strong hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-signal-lime focus-visible:ring-offset-2 focus-visible:ring-offset-ink"
        >
          {playing ? (
            <svg width="12" height="12" viewBox="0 0 14 14" aria-hidden="true" fill="currentColor">
              <rect x="2" y="1.5" width="3.5" height="11" rx="1" />
              <rect x="8.5" y="1.5" width="3.5" height="11" rx="1" />
            </svg>
          ) : (
            <svg width="12" height="12" viewBox="0 0 14 14" aria-hidden="true" fill="currentColor">
              <path d="M3 1.8v10.4a1 1 0 0 0 1.5.87l8.4-5.2a1 1 0 0 0 0-1.74L4.5.93A1 1 0 0 0 3 1.8Z" />
            </svg>
          )}
          <span className="font-mono text-bp-mono-label uppercase">{playing ? 'Pause tour' : 'Play tour'}</span>
        </button>
      </div>
    </div>
  );
}
