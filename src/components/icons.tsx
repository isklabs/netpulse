import type { ReactElement, ReactNode } from 'react';

export type IconName =
  | 'tower'
  | 'radar'
  | 'speed'
  | 'lan'
  | 'wifi'
  | 'router'
  | 'walk'
  | 'devices'
  | 'checklist'
  | 'location-add'
  | 'bell'
  | 'bell-off'
  | 'x'
  | 'alert'
  | 'alert-circle'
  | 'check'
  | 'check-circle'
  | 'chevron-down'
  | 'external'
  | 'refresh'
  | 'download'
  | 'shield'
  | 'shield-check'
  | 'key'
  | 'globe'
  | 'server'
  | 'history'
  | 'play'
  | 'pause'
  | 'upload'
  | 'trash'
  | 'lock'
  | 'unlock'
  | 'activity'
  | 'zap'
  | 'map'
  | 'image'
  | 'terminal'
  | 'eye'
  | 'eye-off'
  | 'target'
  | 'info';

const PATHS: Record<IconName, ReactNode> = {
  tower: (
    <>
      <path d="M6 20a9 9 0 0 1 0-13" />
      <path d="M18 7a9 9 0 0 1 0 13" />
      <path d="M9 17a4.5 4.5 0 0 1 0-7" />
      <path d="M15 10a4.5 4.5 0 0 1 0 7" />
      <circle cx="12" cy="13.5" r="1.5" />
    </>
  ),
  radar: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="4.5" />
      <path d="M12 12l6-4" />
      <circle cx="12" cy="12" r="0.9" fill="currentColor" stroke="none" />
    </>
  ),
  speed: (
    <>
      <path d="M4 17a9 9 0 1 1 16 0" />
      <path d="M12 12l4-2.5" />
      <circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none" />
    </>
  ),
  lan: (
    <>
      <circle cx="12" cy="5" r="2" />
      <circle cx="5" cy="19" r="2" />
      <circle cx="19" cy="19" r="2" />
      <path d="M12 7v6M12 13l-5.5 4M12 13l5.5 4" />
    </>
  ),
  wifi: (
    <>
      <path d="M3 9a15 15 0 0 1 18 0" />
      <path d="M6 12.5a10.5 10.5 0 0 1 12 0" />
      <path d="M9 16a6 6 0 0 1 6 0" />
      <circle cx="12" cy="19" r="1" fill="currentColor" stroke="none" />
    </>
  ),
  router: (
    <>
      <rect x="3" y="11" width="18" height="8" rx="2" />
      <path d="M7 15h.01M10 15h.01M17 6l2-2M17 9V5" />
      <circle cx="16" cy="7" r="2" />
    </>
  ),
  walk: (
    <>
      <circle cx="13" cy="4.5" r="1.8" />
      <path d="M11 9l-2 4 3 2 1 5M11 9l4 1 2 3M9 13l-3 5M15 15l3 3" />
    </>
  ),
  devices: (
    <>
      <rect x="3" y="5" width="12" height="9" rx="1.5" />
      <path d="M7 18h4M9 14v4" />
      <rect x="16" y="9" width="5" height="10" rx="1.2" />
    </>
  ),
  checklist: (
    <>
      <path d="M9 5h11M9 12h11M9 19h11" />
      <path d="M3 5l1.5 1.5L7 4M3 12l1.5 1.5L7 11M3 19l1.5 1.5L7 18" />
    </>
  ),
  'location-add': (
    <>
      <path d="M12 21s7-5.2 7-11a7 7 0 1 0-14 0c0 5.8 7 11 7 11Z" />
      <circle cx="12" cy="10" r="2.5" />
      <path d="M19 4v4M17 6h4" />
    </>
  ),
  bell: (
    <>
      <path d="M6 9a6 6 0 1 1 12 0c0 4 1.5 5 1.5 5h-15S6 13 6 9Z" />
      <path d="M10 18a2 2 0 0 0 4 0" />
    </>
  ),
  'bell-off': (
    <>
      <path d="M6 9a6 6 0 0 1 9-4.5M18 9c0 4 1.5 5 1.5 5h-11" />
      <path d="M10 18a2 2 0 0 0 4 0M3 3l18 18" />
    </>
  ),
  x: <path d="M6 6l12 12M18 6L6 18" />,
  alert: (
    <>
      <path d="M12 3l9.5 16.5h-19L12 3Z" />
      <path d="M12 9v5M12 17h.01" />
    </>
  ),
  'alert-circle': (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v6M12 16h.01" />
    </>
  ),
  check: <path d="M4 12.5l5 5L20 6.5" />,
  'check-circle': (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M8 12.5l2.5 2.5L16.5 9" />
    </>
  ),
  'chevron-down': <path d="M6 9l6 6 6-6" />,
  external: (
    <>
      <path d="M14 4h6v6M20 4l-8 8" />
      <path d="M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4" />
    </>
  ),
  refresh: (
    <>
      <path d="M20 11a8 8 0 1 0-2.3 5.7" />
      <path d="M20 4v7h-7" />
    </>
  ),
  download: (
    <>
      <path d="M12 3v12M7 10l5 5 5-5" />
      <path d="M4 19h16" />
    </>
  ),
  shield: <path d="M12 3l8 3v6c0 4.5-3.2 7.8-8 9-4.8-1.2-8-4.5-8-9V6l8-3Z" />,
  'shield-check': (
    <>
      <path d="M12 3l8 3v6c0 4.5-3.2 7.8-8 9-4.8-1.2-8-4.5-8-9V6l8-3Z" />
      <path d="M8.5 12l2.3 2.3 4.7-4.8" />
    </>
  ),
  key: (
    <>
      <circle cx="8" cy="12" r="4" />
      <path d="M12 12h9M17 12v3M20 12v2" />
    </>
  ),
  globe: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18" />
    </>
  ),
  server: (
    <>
      <rect x="3" y="4" width="18" height="6" rx="1.5" />
      <rect x="3" y="14" width="18" height="6" rx="1.5" />
      <path d="M7 7h.01M7 17h.01" />
    </>
  ),
  history: (
    <>
      <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
      <path d="M3 3v5h5" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  play: <path d="M7 4l13 8-13 8V4Z" />,
  pause: <path d="M8 4v16M16 4v16" />,
  upload: (
    <>
      <path d="M12 16V4M7 9l5-5 5 5" />
      <path d="M4 20h16" />
    </>
  ),
  trash: (
    <>
      <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" />
      <path d="M10 11v5M14 11v5" />
    </>
  ),
  lock: (
    <>
      <rect x="5" y="10" width="14" height="10" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" />
    </>
  ),
  unlock: (
    <>
      <rect x="5" y="10" width="14" height="10" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 7-2.6" />
    </>
  ),
  activity: <path d="M3 12h4l2.5-7 4 14 2.5-7h5" />,
  zap: <path d="M13 2L4 14h6l-1 8 9-12h-6l1-8Z" />,
  map: (
    <>
      <path d="M9 4l6 2 6-2v14l-6 2-6-2-6 2V6l6-2Z" />
      <path d="M9 4v14M15 6v14" />
    </>
  ),
  image: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <circle cx="8.5" cy="9.5" r="1.5" />
      <path d="M4 17l5-5 4 4 3-3 4 4" />
    </>
  ),
  terminal: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M7 9l3 3-3 3M12 15h5" />
    </>
  ),
  eye: (
    <>
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  'eye-off': (
    <>
      <path d="M4 4l16 16" />
      <path d="M9.9 5.8A10.8 10.8 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a17 17 0 0 1-3 3.7M6.6 7.1A17.3 17.3 0 0 0 2.5 12S6 18.5 12 18.5c1 0 2-.2 2.9-.5" />
    </>
  ),
  target: (
    <>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="5" />
      <circle cx="12" cy="12" r="1" fill="currentColor" stroke="none" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5M12 8h.01" />
    </>
  ),
};

export function Icon({
  name,
  size = 18,
  className = '',
  strokeWidth = 1.7,
}: {
  name: IconName;
  size?: number;
  className?: string;
  strokeWidth?: number;
}): ReactElement {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      {PATHS[name]}
    </svg>
  );
}

