import { useCallback, useRef, useState } from 'react';
import { InAppToast } from '../types/calendar';

export function useInAppReminder() {
  const [toasts, setToasts] = useState<InAppToast[]>([]);
  const timersRef = useRef<Map<string, number>>(new Map());

  const dismissToast = useCallback((id: string) => {
    const existingTimer = timersRef.current.get(id);
    if (existingTimer) {
      window.clearTimeout(existingTimer);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback(
    (title: string, message: string, durationMs = 6000) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const toast: InAppToast = { id, title, message, timestamp: new Date() };
      setToasts((prev) => [toast, ...prev].slice(0, 3));

      const timerId = window.setTimeout(() => {
        dismissToast(id);
      }, durationMs);
      timersRef.current.set(id, timerId);
      return id;
    },
    [dismissToast]
  );

  return { toasts, pushToast, dismissToast };
}
