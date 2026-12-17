import type { ReactElement, ReactNode, Ref } from 'react';
import { Icon, type IconName } from './icons';
import { cn, healthHex, TONE_BADGE, TONE_DOT, type SemanticTone } from '@/lib/ui-utils';

export function Card({
  children,
  className = '',
  as: Tag = 'div',
}: {
  children: ReactNode;
  className?: string;
  as?: 'div' | 'section' | 'article' | 'aside';
}): ReactElement {
  return (
    <Tag className={cn('rounded-md border border-dark-outline-variant bg-dark-surface-container', className)}>
      {children}
    </Tag>
  );
}

export function Badge({
  children,
  tone = 'neutral',
  className = '',
  wrap = false,
}: {
  children: ReactNode;
  tone?: SemanticTone;
  className?: string;
  wrap?: boolean;
}): ReactElement {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-label text-label-sm',
        wrap ? 'whitespace-normal break-words text-left' : 'whitespace-nowrap',
        TONE_BADGE[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export function StatusDot({ tone = 'optimal', pulse = false }: { tone?: SemanticTone; pulse?: boolean }): ReactElement {
  return (
    <span className="relative flex h-2 w-2" aria-hidden="true">
      {pulse ? (
        <span className={cn('absolute inline-flex h-full w-full rounded-full opacity-50 animate-pulse-ring', TONE_DOT[tone])} />
      ) : null}
      <span className={cn('relative inline-flex h-2 w-2 rounded-full', TONE_DOT[tone])} />
    </span>
  );
}

export function Button({
  children,
  onClick,
  variant = 'secondary',
  size = 'md',
  icon,
  iconRight,
  disabled = false,
  loading = false,
  type = 'button',
  className = '',
  title,
  ariaLabel,
  buttonRef,
}: {
  children?: ReactNode;
  onClick?: () => void;
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md';
  icon?: IconName;
  iconRight?: IconName;
  disabled?: boolean;
  loading?: boolean;
  type?: 'button' | 'submit';
  className?: string;
  title?: string;
  ariaLabel?: string;
  buttonRef?: Ref<HTMLButtonElement>;
}): ReactElement {
  const variants: Record<'primary' | 'secondary' | 'ghost' | 'danger', string> = {
    primary:
      'bg-dark-primary text-dark-on-primary border border-dark-primary hover:opacity-90 font-semibold focus-visible:outline-dark-primary',
    secondary:
      'bg-dark-surface-container-high text-dark-on-surface border border-dark-outline-variant hover:border-dark-secondary/60 hover:text-white focus-visible:outline-dark-secondary',
    ghost:
      'bg-transparent text-dark-on-surface-variant border border-transparent hover:bg-dark-surface-container-high hover:text-dark-on-surface focus-visible:outline-dark-secondary',
    danger:
      'bg-dark-error-container text-dark-on-error-container border border-dark-error/40 hover:bg-dark-error/25 focus-visible:outline-dark-error',
  };
  const sizes: Record<'sm' | 'md', string> = {
    md: 'px-gutter-md py-2 font-label text-label-lg gap-gutter-sm rounded',
    sm: 'px-2.5 py-1 font-label text-label-sm gap-1.5 rounded-sm',
  };
  return (
    <button
      ref={buttonRef}
      type={type}
      onClick={onClick}
      disabled={disabled || loading}
      title={title}
      aria-label={ariaLabel}
      className={cn(
        'inline-flex items-center justify-center whitespace-nowrap transition-colors duration-state-change focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50',
        variants[variant],
        sizes[size],
        className,
      )}
    >
      {loading ? (
        <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden="true" />
      ) : icon ? (
        <Icon name={icon} size={size === 'sm' ? 14 : 16} />
      ) : null}
      {children}
      {iconRight && !loading ? <Icon name={iconRight} size={size === 'sm' ? 14 : 16} /> : null}
    </button>
  );
}

export function IconButton({
  icon,
  onClick,
  label,
  disabled = false,
  className = '',
}: {
  icon: IconName;
  onClick?: () => void;
  label: string;
  disabled?: boolean;
  className?: string;
}): ReactElement {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className={cn(
        'inline-flex h-8 w-8 items-center justify-center rounded border border-dark-outline-variant bg-dark-surface-container-high text-dark-on-surface-variant transition-colors duration-state-change hover:border-dark-secondary/50 hover:text-dark-on-surface disabled:opacity-40',
        className,
      )}
    >
      <Icon name={icon} size={16} />
    </button>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  id,
  disabled = false,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  id?: string;
  disabled?: boolean;
}): ReactElement {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors duration-state-change focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dark-primary disabled:cursor-not-allowed disabled:opacity-50',
        checked ? 'bg-dark-primary' : 'bg-dark-outline',
      )}
    >
      <span
        className={cn(
          'pointer-events-none inline-block h-4 w-4 rounded-full transition-transform duration-state-change',
          checked ? 'translate-x-6 bg-dark-on-primary' : 'translate-x-1 bg-dark-on-surface-variant',
        )}
      />
    </button>
  );
}

export function HealthGauge({
  score,
  size = 48,
  strokeWidth = 4.5,
}: {
  score: number;
  size?: number;
  strokeWidth?: number;
}): ReactElement {
  const radius = 19;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.min(100, Math.max(0, score));
  const color = healthHex(clamped);
  return (
    <div className="relative flex items-center justify-center" style={{ width: size, height: size }}>
      <svg
        viewBox="0 0 48 48"
        width={size}
        height={size}
        className="-rotate-90"
        role="img"
        aria-label={`WiFi health ${clamped} out of 100`}
      >
        <circle cx="24" cy="24" r={radius} fill="none" stroke="#1E293B" strokeWidth={strokeWidth} />
        <circle
          cx="24"
          cy="24"
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference.toFixed(2)}
          strokeDashoffset={(circumference * (1 - clamped / 100)).toFixed(2)}
          style={{ transition: 'stroke-dashoffset 400ms cubic-bezier(0.2,0,0,1), stroke 200ms ease' }}
        />
      </svg>
      <span className="absolute font-mono text-mono-md font-bold tabular-nums text-dark-on-surface">{clamped}</span>
    </div>
  );
}

export function MeterBar({
  value,
  tone = 'optimal',
  className = '',
}: {
  value: number;
  tone?: SemanticTone;
  className?: string;
}): ReactElement {
  const colors: Record<SemanticTone, string> = {
    optimal: 'bg-dark-primary',
    warning: 'bg-warning',
    critical: 'bg-dark-error',
    info: 'bg-dark-secondary',
    neutral: 'bg-dark-on-surface-variant',
    cyan: 'bg-dark-secondary',
  };
  return (
    <div
      className={cn('h-1.5 w-full overflow-hidden rounded-full bg-dark-surface-container-high', className)}
      role="presentation"
    >
      <div
        className={cn('h-full rounded-full transition-all duration-500', colors[tone])}
        style={{ width: `${Math.min(100, Math.max(0, value))}%` }}
      />
    </div>
  );
}

export function Skeleton({ className = '' }: { className?: string }): ReactElement {
  return <div className={cn('skeleton rounded', className)} />;
}

export function Spinner({ className = '' }: { className?: string }): ReactElement {
  return (
    <span
      className={cn('inline-block h-4 w-4 animate-spin rounded-full border-2 border-dark-secondary border-t-transparent', className)}
      aria-hidden="true"
    />
  );
}

export function SectionHeading({
  title,
  description,
  badge,
  actions,
  icon,
}: {
  title: string;
  description?: string;
  badge?: ReactNode;
  actions?: ReactNode;
  icon?: IconName;
}): ReactElement {
  return (
    <div className="flex flex-col gap-gutter-sm sm:flex-row sm:items-center sm:justify-between">
      <div className="flex flex-col gap-gutter-xs">
        <div className="flex flex-wrap items-center gap-gutter-sm">
          {icon ? <Icon name={icon} size={18} className="text-dark-secondary" /> : null}
          <h2 className="font-headline text-headline-md text-dark-on-surface">{title}</h2>
          {badge}
        </div>
        {description ? <p className="font-body text-body-sm text-dark-on-surface-variant">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-gutter-sm">{actions}</div> : null}
    </div>
  );
}

export function MetricRow({
  label,
  value,
  valueClassName = 'text-dark-on-surface',
  border = true,
}: {
  label: string;
  value: ReactNode;
  valueClassName?: string;
  border?: boolean;
}): ReactElement {
  return (
    <div
      className={cn(
        'flex items-center justify-between gap-gutter-md py-gutter-xs',
        border && 'border-b border-dark-outline-variant',
      )}
    >
      <span className="font-body text-body-sm text-dark-on-surface-variant">{label}</span>
      <span className={cn('font-mono text-mono-sm tabular-nums', valueClassName)}>{value}</span>
    </div>
  );
}

export function EmptyState({
  icon = 'target',
  title,
  detail,
  action,
}: {
  icon?: IconName;
  title: string;
  detail: string;
  action?: ReactNode;
}): ReactElement {
  return (
    <div className="flex flex-col items-center justify-center gap-gutter-sm rounded border border-dashed border-dark-outline-variant bg-dark-surface-container-low px-gutter-lg py-gutter-xl text-center">
      <span className="flex h-10 w-10 items-center justify-center rounded-full bg-dark-surface-container-high text-dark-on-surface-variant">
        <Icon name={icon} size={20} />
      </span>
      <h3 className="font-title text-title-md text-dark-on-surface">{title}</h3>
      <p className="max-w-md font-body text-body-sm text-dark-on-surface-variant">{detail}</p>
      {action}
    </div>
  );
}


