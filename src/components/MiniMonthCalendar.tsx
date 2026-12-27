import { useMemo } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { CalendarEvent, ReminderItem } from '../types/calendar';
import {
  eventOccursOnDay,
  formatLocalIsoDate,
  formatMonthYear,
  getMonthGridCells,
  getPastelStyleForTitle,
  isSameDay,
} from '../utils/dateUtils';

interface MiniMonthCalendarProps {
  visibleMonth: Date;
  selectedDate: Date;
  now: Date;
  events: CalendarEvent[];
  reminders: ReminderItem[];
  timeZone: string;
  onChangeMonth: (delta: number) => void;
  onSelectDate: (date: Date) => void;
}

const WEEKDAY_HEADERS = ['dl', 'dt', 'dc', 'dj', 'dv', 'ds', 'dg'];

export function MiniMonthCalendar({
  visibleMonth,
  selectedDate,
  now,
  events,
  reminders,
  timeZone,
  onChangeMonth,
  onSelectDate,
}: MiniMonthCalendarProps) {
  const cells = useMemo(() => getMonthGridCells(visibleMonth), [visibleMonth]);

  return (
    <section
      aria-label="Calendari mensual"
      className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 space-y-3"
    >
      {/* Capçalera del mes */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => onChangeMonth(-1)}
          aria-label="Mes anterior"
          className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>

        <h2 className="font-display text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 text-center">
          {formatMonthYear(visibleMonth, timeZone)}
        </h2>

        <button
          type="button"
          onClick={() => onChangeMonth(1)}
          aria-label="Mes següent"
          className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      {/* Dies de la setmana */}
      <div className="grid grid-cols-7 gap-1 text-center">
        {WEEKDAY_HEADERS.map((label) => (
          <div
            key={label}
            className="text-xs font-medium text-slate-500 dark:text-slate-400 py-1"
          >
            {label}
          </div>
        ))}
      </div>

      {/* Caselles del mes amb punts de colors */}
      <div className="grid grid-cols-7 gap-1.5">
        {cells.map((day, idx) => {
          if (!day) {
            return <div key={`empty-${idx}`} aria-hidden="true" className="min-h-[44px]" />;
          }

          const isSelected = isSameDay(day, selectedDate);
          const isToday = isSameDay(day, now);
          const dayIso = formatLocalIsoDate(day);

          const dayEvents = events.filter((ev) => eventOccursOnDay(ev, day));
          const hasDueTask = reminders.some((r) => !r.completed && r.dueDate === dayIso);

          // Fins a 5 punts de colors representant les classes/esdeveniments del dia
          const dotColors = dayEvents
            .slice(0, hasDueTask ? 4 : 5)
            .map((ev) => getPastelStyleForTitle(ev.title).dotColor);
          if (hasDueTask) {
            dotColors.push(isSelected ? '#FFFFFF' : '#6366F1');
          }

          return (
            <button
              key={dayIso}
              type="button"
              onClick={() => onSelectDate(day)}
              aria-label={`${day.getDate()} de ${formatMonthYear(visibleMonth, timeZone)}`}
              aria-pressed={isSelected}
              className={`min-h-[44px] rounded-xl border flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                isSelected
                  ? 'bg-indigo-600 border-indigo-600 text-white shadow-xs'
                  : isToday
                  ? 'bg-indigo-50/70 dark:bg-indigo-950/40 border-indigo-300 dark:border-indigo-700 text-indigo-900 dark:text-indigo-200 font-semibold'
                  : 'bg-white dark:bg-[#0f1623] border-slate-200/80 dark:border-slate-800 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/80'
              }`}
            >
              <span className="text-xs sm:text-sm font-medium tabular-nums leading-none">
                {day.getDate()}
              </span>
              <span className="flex items-center justify-center gap-[3px] min-h-[7px]">
                {dotColors.map((color, dIdx) => (
                  <span
                    key={`${dayIso}-dot-${dIdx}`}
                    className="w-[5px] h-[5px] rounded-full shrink-0"
                    style={{
                      backgroundColor: isSelected ? '#FDE68A' : color,
                      opacity: isSelected ? 0.95 : 1,
                    }}
                    aria-hidden="true"
                  />
                ))}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
