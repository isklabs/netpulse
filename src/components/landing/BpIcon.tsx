import type { ReactElement, ReactNode } from 'react';

export type BpIconName =
  | 'cloudOff'
  | 'sensors'
  | 'speed'
  | 'tune'
  | 'checkCircle'
  | 'arrowRight'
  | 'ssidChart'
  | 'shieldLock'
  | 'devices'
  | 'networkCheck'
  | 'gridOn'
  | 'router'
  | 'offlinePin'
  | 'history'
  | 'expandMore'
  | 'info'
  | 'close'
  | 'menu'
  | 'github'
  | 'star';

const PATHS: Record<BpIconName, ReactNode> = {
  cloudOff: (
    <>
      <path d="M3 3l18 18" />
      <path d="M7.5 18.5h9.2a4 4 0 0 0 1.1-7.85A6 6 0 0 0 7 8.6" />
      <path d="M6.2 10.2A4.5 4.5 0 0 0 7.5 18.5" />
    </>
  ),
  sensors: (
    <>
      <circle cx="12" cy="12" r="2" />
      <path d="M7.5 7.5a6.4 6.4 0 0 0 0 9M16.5 7.5a6.4 6.4 0 0 1 0 9" />
      <path d="M4.5 4.5a10.6 10.6 0 0 0 0 15M19.5 4.5a10.6 10.6 0 0 1 0 15" />
    </>
  ),
  speed: (
    <>
      <path d="M4 17a9 9 0 1 1 16 0" />
      <path d="M12 12l4-2.5" />
      <circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none" />
    </>
  ),
  tune: (
    <>
      <path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h9M17 18h3" />
      <circle cx="15" cy="6" r="2" />
      <circle cx="9" cy="12" r="2" />
      <circle cx="15" cy="18" r="2" />
    </>
  ),
  checkCircle: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M8.2 12.2l2.6 2.6 5-5.2" />
    </>
  ),
  arrowRight: (
    <>
      <path d="M4 12h16" />
      <path d="M14 6l6 6-6 6" />
    </>
  ),
  ssidChart: (
    <>
      <path d="M4 19V9M9 19V5M14 19v-7M19 19v-4" />
      <path d="M3 19h18" />
    </>
  ),
  shieldLock: (
    <>
      <path d="M12 3l7 3v5c0 4.5-2.9 7.7-7 9-4.1-1.3-7-4.5-7-9V6l7-3Z" />
      <rect x="9" y="11" width="6" height="5" rx="1" />
      <path d="M10.5 11V9.8a1.5 1.5 0 0 1 3 0V11" />
    </>
  ),
  devices: (
    <>
      <rect x="3" y="4" width="12" height="9" rx="1.5" />
      <path d="M7 18h5M9.5 13v5" />
      <rect x="16" y="9" width="5" height="10" rx="1.2" />
    </>
  ),
  networkCheck: (
    <>
      <rect x="9" y="3" width="6" height="4" rx="1" />
      <rect x="3" y="17" width="6" height="4" rx="1" />
      <rect x="15" y="17" width="6" height="4" rx="1" />
      <path d="M12 7v8M12 15l-6 2M12 15l6 2" />
    </>
  ),
  gridOn: (
    <>
      <rect x="4" y="4" width="16" height="16" rx="2" />
      <path d="M4 10h16M4 15h16M10 4v16M15 4v16" />
    </>
  ),
  router: (
    <>
      <rect x="3" y="13" width="18" height="7" rx="2" />
      <path d="M7 16.5h.01M11 16.5h.01" />
      <path d="M12 13V7M8.5 8.5a5 5 0 0 1 7 0M6 6a8.5 8.5 0 0 1 12 0" />
    </>
  ),
  offlinePin: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M8.5 12.3l2.3 2.3 4.7-4.9" />
    </>
  ),
  history: (
    <>
      <path d="M3.5 12a8.5 8.5 0 1 0 2.5-6" />
      <path d="M3 4v4h4" />
      <path d="M12 8v4l2.8 1.8" />
    </>
  ),
  expandMore: <path d="M6 9l6 6 6-6" />,
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5" />
      <circle cx="12" cy="7.8" r="0.8" fill="currentColor" stroke="none" />
    </>
  ),
  close: <path d="M6 6l12 12M18 6L6 18" />,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  star: (
    <path d="M12 3.5l2.65 5.37 5.93.86-4.29 4.18 1.01 5.9L12 16.99l-5.3 2.82 1.01-5.9L3.42 9.73l5.93-.86L12 3.5Z" />
  ),
  github: (
    <path
      d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z"
      fill="currentColor"
      stroke="none"
    />
  ),
};

export function BpIcon({
  name,
  size = 18,
  className,
}: {
  name: BpIconName;
  size?: number;
  className?: string;
}): ReactElement {
  const isFilled = name === 'github';
  return (
    <svg
      width={size}
      height={size}
      viewBox={isFilled ? '0 0 16 16' : '0 0 24 24'}
      fill="none"
      stroke={isFilled ? undefined : 'currentColor'}
      strokeWidth={isFilled ? undefined : 1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {PATHS[name]}
    </svg>
  );
}

export function SignalMark({ width = 28, height = 24 }: { width?: number; height?: number }): ReactElement {
  return (
    <svg width={width} height={height} viewBox="0 0 28 24" fill="none" aria-hidden="true">
      <rect x="1" y="1" width="26" height="22" rx="5" fill="#121417" />
      <path
        d="M5 17C8 17 9.5 7 12.5 7C15.5 7 16.5 14 19 14C21 14 21.5 10 23 10"
        stroke="#C9F158"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <circle cx="12.5" cy="7" r="2" fill="#4B4BFF" />
    </svg>
  );
}
