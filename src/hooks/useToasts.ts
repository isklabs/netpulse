'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

export type ToastSeverity = 'critical' | 'warning' | 'info' | 'success';

export interface ToastItem {
  id: string;
  severity: ToastSeverity;
  title: string;
  detail: string;
  ts: number;
}

const AUTO_DISMISS_MS = 7000;

export function useToasts(): {
  toasts: ToastItem[];
  push: (toast: Omit<ToastItem, 'id' | 'ts'>, options?: { desktop?: boolean }) => void;
  dismiss: (id: string) => void;
  notificationPermission: NotificationPermission | 'unsupported';
  requestNotifications: () => Promise<void>;
} {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [notificationPermission, setNotificationPermission] = useState<NotificationPermission | 'unsupported'>('unsupported');
  const timers = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  useEffect(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    setNotificationPermission(Notification.permission);
    return () => {
      timers.current.forEach((timer) => clearTimeout(timer));
      timers.current.clear();
    };
  }, []);

  const dismiss = useCallback((id: string) => {
    setToasts((previous) => previous.filter((toast) => toast.id !== id));
    const timer = timers.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timers.current.delete(id);
    }
  }, []);

  const push = useCallback(
    (toast: Omit<ToastItem, 'id' | 'ts'>, options?: { desktop?: boolean }) => {
      const id = `${toast.severity}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const item: ToastItem = { ...toast, id, ts: Date.now() };
      setToasts((previous) => [...previous.filter((entry) => entry.title !== toast.title), item].slice(-4));
      const timer = setTimeout(() => dismiss(id), AUTO_DISMISS_MS);
      timers.current.set(id, timer);

      if (
        typeof window !== 'undefined' &&
        'Notification' in window &&
        Notification.permission === 'granted' &&
        document.visibilityState === 'hidden' &&
        (options?.desktop ?? toast.severity !== 'info')
      ) {
        try {
          new Notification(`NetPulse · ${toast.title}`, { body: toast.detail, tag: id });
        } catch {
          // Notifications can be blocked by the OS even with permission.
        }
      }
    },
    [dismiss],
  );

  const requestNotifications = useCallback(async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setNotificationPermission('unsupported');
      return;
    }
    const permission = await Notification.requestPermission();
    setNotificationPermission(permission);
  }, []);

  return { toasts, push, dismiss, notificationPermission, requestNotifications };
}
