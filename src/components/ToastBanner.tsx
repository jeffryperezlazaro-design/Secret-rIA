import { Bell, X } from 'lucide-react';
import { InAppToast } from '../types/calendar';
import { formatTime } from '../utils/dateUtils';

interface ToastBannerProps {
  toasts: InAppToast[];
  onDismiss: (id: string) => void;
  timeZone: string;
}

export function ToastBanner({ toasts, onDismiss, timeZone }: ToastBannerProps) {
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed bottom-18 md:bottom-6 right-4 left-4 sm:left-auto sm:w-96 z-50 flex flex-col gap-2 pointer-events-none"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          role="status"
          className="pointer-events-auto animate-toast-in rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111827] shadow-lg p-4 flex items-start gap-3"
        >
          <div className="w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
            <Bell className="w-4 h-4" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-baseline justify-between gap-2">
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                {toast.title}
              </p>
              <span className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums shrink-0">
                {formatTime(toast.timestamp, timeZone)}
              </span>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-300 mt-0.5 leading-snug whitespace-pre-line">
              {toast.message}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onDismiss(toast.id)}
            aria-label="Tanca avís"
            className="min-h-[32px] min-w-[32px] -mr-1 -mt-1 inline-flex items-center justify-center rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      ))}
    </div>
  );
}
