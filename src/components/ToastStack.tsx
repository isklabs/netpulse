'use client';

import type { ReactElement } from 'react';
import { Icon } from './icons';
import type { ToastItem, ToastSeverity } from '@/hooks/useToasts';
import { cn } from '@/lib/ui-utils';

const STYLES: Record<ToastSeverity, { border: string; icon: string; label: string; iconName: 'alert' | 'alert-circle' | 'info' | 'check-circle' }> = {
  critical: { border: 'border-dark-error/50', icon: 'text-dark-error', label: 'Critical', iconName: 'alert' },
  warning: { border: 'border-warning/50', icon: 'text-warning', label: 'Warning', iconName: 'alert-circle' },
  info: { border: 'border-dark-secondary/50', icon: 'text-dark-secondary', label: 'Info', iconName: 'info' },
  success: { border: 'border-dark-primary/50', icon: 'text-dark-primary', label: 'OK', iconName: 'check-circle' },
};

export function ToastStack({
  toasts,
  onDismiss,
}: {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}): ReactElement | null {
  if (toasts.length === 0) return null;
  return (
    <div
      className="pointer-events-none fixed bottom-gutter-lg right-gutter-lg z-50 flex w-[min(360px,calc(100vw-2rem))] flex-col gap-gutter-sm"
      role="region"
      aria-label="Notifications"
      aria-live="polite"
    >
      {toasts.map((toast) => {
        const style = STYLES[toast.severity];
        return (
          <div
            key={toast.id}
            className={cn(
              'pointer-events-auto animate-fade-in rounded-md border bg-dark-surface-container-high/95 px-gutter-md py-gutter-sm shadow-2xl backdrop-blur',
              style.border,
            )}
          >
            <div className="flex items-start gap-gutter-sm">
              <span className={cn('mt-0.5 shrink-0', style.icon)}>
                <Icon name={style.iconName} size={18} />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-gutter-sm">
                  <p className="font-title text-title-md text-dark-on-surface">{toast.title}</p>
                  <button
                    type="button"
                    onClick={() => onDismiss(toast.id)}
                    className="shrink-0 rounded p-0.5 text-dark-on-surface-variant hover:text-dark-on-surface"
                    aria-label="Dismiss notification"
                  >
                    <Icon name="x" size={14} />
                  </button>
                </div>
                <p className="mt-0.5 font-body text-body-sm text-dark-on-surface-variant">{toast.detail}</p>
                <span className={cn('mt-gutter-xs inline-block font-label text-label-sm uppercase', style.icon)}>
                  {style.label}
                </span>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
