import { useEffect } from 'react';
import { Calendar, Clock, ExternalLink, MapPin, User, Video, X } from 'lucide-react';
import { CalendarEvent } from '../types/calendar';
import {
  formatDurationHuman,
  formatEventTimeRange,
  formatFullDate,
  stripHtmlToText,
} from '../utils/dateUtils';

interface EventDetailModalProps {
  event: CalendarEvent | null;
  timeZone: string;
  onClose: () => void;
}

export function EventDetailModal({ event, timeZone, onClose }: EventDetailModalProps) {
  useEffect(() => {
    if (!event) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [event, onClose]);

  if (!event) return null;

  const cleanNotes = stripHtmlToText(event.description);
  const durationLabel = event.isAllDay
    ? 'Tot el dia'
    : formatDurationHuman(event.end.getTime() - event.start.getTime());

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="event-modal-title"
    >
      <div
        className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="relative w-full sm:max-w-lg max-h-[88vh] bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-2xl shadow-2xl flex flex-col overflow-hidden animate-drawer-in">
        {/* Agafador visual per a mòbil */}
        <div className="sm:hidden pt-3 pb-1 flex justify-center">
          <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700" aria-hidden="true" />
        </div>

        <div className="p-6 pb-4 flex items-start justify-between gap-4 border-b border-slate-100 dark:border-slate-800">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: event.calendarColor }}
                  aria-hidden="true"
                />
                <span className="truncate font-medium text-slate-700 dark:text-slate-300">
                  {event.calendarName}
                </span>
              </span>
              {event.isUniversity && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Universitat</span>
                </>
              )}
            </div>
            <h2
              id="event-modal-title"
              className="font-display text-xl font-bold text-slate-900 dark:text-slate-50 leading-snug"
            >
              {event.title}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tanca detalls"
            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto subtle-scroll space-y-5">
          <div className="space-y-3 text-sm">
            <div className="flex items-start gap-3">
              <Calendar className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" />
              <div>
                <div className="font-medium text-slate-900 dark:text-slate-100">
                  {formatFullDate(event.start, timeZone)}
                </div>
                <div className="text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                  {formatEventTimeRange(event, timeZone)} · {durationLabel}
                </div>
              </div>
            </div>

            {event.location && (
              <div className="flex items-start gap-3">
                <MapPin className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" />
                <div className="text-slate-800 dark:text-slate-200 break-words">
                  {event.location}
                </div>
              </div>
            )}

            {event.meetLink && (
              <div className="flex items-start gap-3">
                <Video className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" />
                <a
                  href={event.meetLink}
                  target="_blank"
                  rel="noreferrer"
                  className="text-blue-600 dark:text-blue-400 hover:underline break-all"
                >
                  Obre la videotrucada
                </a>
              </div>
            )}

            {event.organizerName && (
              <div className="flex items-start gap-3">
                <User className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" />
                <div className="text-slate-600 dark:text-slate-300 break-words">
                  {event.organizerName}
                </div>
              </div>
            )}
          </div>

          {cleanNotes && (
            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2">
              <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Notes i descripció
              </h3>
              <p className="text-sm text-slate-700 dark:text-slate-300 whitespace-pre-wrap leading-relaxed break-words">
                {cleanNotes}
              </p>
            </div>
          )}

          {!cleanNotes && !event.location && (
            <p className="text-sm text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800">
              Aquest esdeveniment no té ubicació ni notes afegides a Google Calendar.
            </p>
          )}
        </div>

        <div className="p-4 px-6 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3 bg-slate-50/70 dark:bg-slate-900/40">
          {event.htmlLink ? (
            <a
              href={event.htmlLink}
              target="_blank"
              rel="noreferrer"
              className="min-h-[40px] inline-flex items-center gap-2 text-sm font-medium text-blue-600 dark:text-blue-400 hover:underline"
            >
              <ExternalLink className="w-4 h-4" />
              <span>Obre a Google Calendar</span>
            </a>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
              <Clock className="w-3.5 h-3.5" />
              {timeZone}
            </span>
          )}

          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] px-4 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-sm font-medium hover:opacity-90 transition-opacity cursor-pointer"
          >
            Tanca
          </button>
        </div>
      </div>
    </div>
  );
}
