import { useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  MapPin,
  Trash2,
} from 'lucide-react';
import {
  CalendarEvent,
  CalendarItem,
  ParsedEventDraft,
  ParsedTaskDraft,
  ReminderCategory,
  ReminderItem,
} from '../types/calendar';
import {
  eventOccursOnDay,
  formatCountdown,
  formatDayMonth,
  formatEventTimeRange,
  formatFullDate,
  formatLocalIsoDate,
  formatShortDateNumeric,
  formatWeekRange,
  getEventStatus,
  getPastelStyleForTitle,
  getWeekDays,
  isSameDay,
} from '../utils/dateUtils';
import { isClassEvent } from '../utils/universityMatcher';
import { MiniMonthCalendar } from './MiniMonthCalendar';
import { PlannerAssistantCard } from './PlannerAssistantCard';

interface PlannerHomeViewProps {
  visibleMonth: Date;
  selectedDate: Date;
  weekStart: Date;
  now: Date;
  timeZone: string;
  events: CalendarEvent[];
  reminders: ReminderItem[];
  writableCalendars: CalendarItem[];
  isRefreshing: boolean;
  lastStatusText: string;
  needsWriteReauth: boolean;
  onReconnectGoogle: () => void;
  onChangeMonth: (delta: number) => void;
  onChangeWeek: (direction: 'prev' | 'next' | 'today') => void;
  onSelectDate: (date: Date) => void;
  onRefreshGoogle: () => void;
  onSelectEvent: (event: CalendarEvent) => void;
  onSaveEventToGoogle: (draft: ParsedEventDraft) => Promise<void>;
  onDeleteEventFromGoogle: (event: CalendarEvent) => Promise<void>;
  onRescheduleEventInGoogle: (event: CalendarEvent, newDateIso: string) => Promise<void>;
  onSaveTaskLocal: (draft: ParsedTaskDraft) => void;
  onRestoreReminder: (item: ReminderItem) => void;
  onToggleReminder: (id: string) => void;
  onUpdateReminder: (
    id: string,
    patch: Partial<Pick<ReminderItem, 'text' | 'dueDate' | 'category' | 'scope' | 'completed'>>
  ) => void;
  onDeleteReminder: (id: string) => void;
}

const CATEGORY_LABELS: Record<ReminderCategory, string> = {
  deure: 'Deure',
  recordatori: 'Recordatori',
  idea: 'Idea',
  estudi: 'Estudi',
};

function formatAgendaDayHeading(date: Date, timeZone: string): string {
  const weekday = new Intl.DateTimeFormat('ca-ES', {
    weekday: 'long',
    timeZone,
  }).format(date);
  const capitalized = weekday.charAt(0).toUpperCase() + weekday.slice(1);
  return `${capitalized} ${formatDayMonth(date, timeZone)}`;
}

export function PlannerHomeView({
  visibleMonth,
  selectedDate,
  weekStart,
  now,
  timeZone,
  events,
  reminders,
  writableCalendars,
  isRefreshing,
  lastStatusText,
  needsWriteReauth,
  onReconnectGoogle,
  onChangeMonth,
  onChangeWeek,
  onSelectDate,
  onRefreshGoogle,
  onSelectEvent,
  onSaveEventToGoogle,
  onDeleteEventFromGoogle,
  onRescheduleEventInGoogle,
  onSaveTaskLocal,
  onRestoreReminder,
  onToggleReminder,
  onUpdateReminder,
  onDeleteReminder,
}: PlannerHomeViewProps) {
  const [showUndated, setShowUndated] = useState(false);

  const isSelectedToday = isSameDay(selectedDate, now);

  // Només classes per al dia seleccionat
  const dayClasses = useMemo(
    () =>
      events
        .filter((ev) => eventOccursOnDay(ev, selectedDate) && isClassEvent(ev))
        .sort((a, b) => a.start.getTime() - b.start.getTime()),
    [events, selectedDate]
  );

  // Només esdeveniments (no classes) per al dia seleccionat
  const dayEvents = useMemo(
    () =>
      events
        .filter((ev) => eventOccursOnDay(ev, selectedDate) && !isClassEvent(ev))
        .sort((a, b) => {
          if (a.isAllDay !== b.isAllDay) return a.isAllDay ? -1 : 1;
          return a.start.getTime() - b.start.getTime();
        }),
    [events, selectedDate]
  );

  // Dies de la setmana activa a l'agenda (dilluns a diumenge)
  const agendaDays = useMemo(() => getWeekDays(weekStart), [weekStart]);

  const agendaDayEntries = useMemo(
    () =>
      agendaDays.map((day) => {
        const iso = formatLocalIsoDate(day);
        const dayNonClassEvents = events
          .filter((ev) => eventOccursOnDay(ev, day) && !isClassEvent(ev))
          .sort((a, b) => {
            if (a.isAllDay !== b.isAllDay) return a.isAllDay ? -1 : 1;
            return a.start.getTime() - b.start.getTime();
          });
        const dayReminders = reminders
          .filter((r) => r.dueDate === iso)
          .sort((a, b) => Number(a.completed) - Number(b.completed));

        return {
          day,
          iso,
          events: dayNonClassEvents,
          reminders: dayReminders,
        };
      }),
    [agendaDays, events, reminders]
  );

  const agendaTotalItems = useMemo(
    () =>
      agendaDayEntries.reduce(
        (sum, entry) => sum + entry.events.length + entry.reminders.length,
        0
      ),
    [agendaDayEntries]
  );

  const undatedPendingReminders = useMemo(
    () => reminders.filter((r) => !r.dueDate && !r.completed),
    [reminders]
  );

  return (
    <div className="space-y-4">
      {/* 1. Targeta superior: El meu planificador (text + veu + Actualitza Google) */}
      <PlannerAssistantCard
        writableCalendars={writableCalendars}
        events={events}
        reminders={reminders}
        onRefreshGoogle={onRefreshGoogle}
        isRefreshing={isRefreshing}
        lastStatusText={lastStatusText}
        onSaveEventToGoogle={onSaveEventToGoogle}
        onDeleteEventFromGoogle={onDeleteEventFromGoogle}
        onRescheduleEventInGoogle={onRescheduleEventInGoogle}
        onSaveTaskLocal={onSaveTaskLocal}
        onRestoreReminder={onRestoreReminder}
        onUpdateReminder={onUpdateReminder}
        onDeleteReminder={onDeleteReminder}
        timeZone={timeZone}
        needsWriteReauth={needsWriteReauth}
        onReconnectGoogle={onReconnectGoogle}
      />

      {/* 2. Graella compacta de 2 columnes (mòbil: apilat, tauleta/escriptori: costat a costat) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch">
        <MiniMonthCalendar
          visibleMonth={visibleMonth}
          selectedDate={selectedDate}
          now={now}
          events={events}
          reminders={reminders}
          timeZone={timeZone}
          onChangeMonth={onChangeMonth}
          onSelectDate={onSelectDate}
        />

        {/* Targeta dreta: Esdeveniments del dia seleccionat (sense classes) */}
        <section
          aria-label={`Esdeveniments del dia ${formatShortDateNumeric(selectedDate)}`}
          className="rounded-xl border border-[#DDE1E6] dark:border-[#2A2F38] bg-white dark:bg-[#171A1F] p-4 flex flex-col justify-between gap-4"
        >
          <div className="space-y-3 min-w-0">
            <div className="pb-2.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
              <h2 className="font-display text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 tabular-nums truncate">
                Esdeveniments · {formatShortDateNumeric(selectedDate)}
              </h2>
              {!isSelectedToday && (
                <button
                  type="button"
                  onClick={() => onSelectDate(new Date())}
                  className="text-xs font-medium text-upf-600 dark:text-upf-400 hover:underline cursor-pointer whitespace-nowrap shrink-0"
                >
                  Torna a avui
                </button>
              )}
            </div>

            {dayEvents.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Cap esdeveniment aquest dia.
              </p>
            ) : (
              <ul className="space-y-2">
                {dayEvents.map((ev) => {
                  const style = getPastelStyleForTitle(ev.title);
                  const status = !ev.isAllDay ? getEventStatus(ev, now) : 'upcoming';
                  const isPast = isSelectedToday && status === 'past';
                  const isCurrent = isSelectedToday && status === 'current';

                  return (
                    <li key={ev.id}>
                      <button
                        type="button"
                        onClick={() => onSelectEvent(ev)}
                        className={`w-full text-left rounded-xl border px-3 py-2.5 transition-[filter,opacity] hover:brightness-97 dark:hover:brightness-110 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-upf-500 ${style.cardClass} ${
                          isPast ? 'opacity-65' : ''
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-sm font-medium leading-snug break-words">
                            {ev.title}
                          </span>
                          {isCurrent && (
                            <span className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300 whitespace-nowrap shrink-0">
                              En curs
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-x-2 text-xs opacity-80 mt-0.5 tabular-nums">
                          <span className="font-mono">{formatEventTimeRange(ev, timeZone)}</span>
                          {isCurrent && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono">
                                acaba en {formatCountdown(ev.end.getTime() - now.getTime())}
                              </span>
                            </>
                          )}
                          {ev.location && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-1 truncate max-w-full">
                                <MapPin className="w-3 h-3 shrink-0" />
                                <span className="truncate">{ev.location.split(',')[0]}</span>
                              </span>
                            </>
                          )}
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums pt-2 border-t border-slate-100 dark:border-slate-800">
            {dayEvents.length} {dayEvents.length === 1 ? 'esdeveniment' : 'esdeveniments'} aquest dia
          </p>
        </section>
      </div>

      {/* 3. Classes · [dia seleccionat] (només classes) */}
      <section
        aria-label={`Classes del ${formatFullDate(selectedDate, timeZone)}`}
        className="rounded-xl border border-[#DDE1E6] dark:border-[#2A2F38] bg-white dark:bg-[#171A1F] p-4 space-y-3"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
            Classes · {formatFullDate(selectedDate, timeZone)}
          </h2>
          {dayClasses.length > 0 && (
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
              {dayClasses.length} {dayClasses.length === 1 ? 'classe' : 'classes'}
            </span>
          )}
        </div>

        {dayClasses.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400 py-1">
            No tens cap classe aquest dia.
          </p>
        ) : (
          <div className="space-y-2.5">
            {dayClasses.map((ev) => {
              const style = getPastelStyleForTitle(ev.title);
              const status = !ev.isAllDay ? getEventStatus(ev, now) : 'upcoming';
              const isPast = isSelectedToday && status === 'past';
              const isCurrent = isSelectedToday && status === 'current';
              const displayTitle =
                ev.location && !ev.title.includes(ev.location)
                  ? `${ev.title} | ${ev.location.split(',')[0]}`
                  : ev.title;

              return (
                <button
                  key={ev.id}
                  type="button"
                  onClick={() => onSelectEvent(ev)}
                  className={`w-full text-left rounded-xl border px-4 py-3 transition-[filter,opacity] hover:brightness-97 dark:hover:brightness-110 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-upf-500 ${style.cardClass} ${
                    isPast ? 'opacity-65' : ''
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="font-medium text-sm sm:text-[15px] leading-snug break-words">
                      {displayTitle}
                    </div>
                    {isCurrent && (
                      <span className="text-xs font-semibold text-emerald-800 dark:text-emerald-300 whitespace-nowrap shrink-0">
                        En curs
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2 text-xs opacity-80 mt-1 tabular-nums">
                    <span className="font-mono">{formatEventTimeRange(ev, timeZone)}</span>
                    {isCurrent && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">
                          acaba en {formatCountdown(ev.end.getTime() - now.getTime())}
                        </span>
                      </>
                    )}
                    {isPast && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>Finalitzada</span>
                      </>
                    )}
                    {ev.location && ev.title.includes(ev.location) && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="w-3 h-3" />
                          {ev.location}
                        </span>
                      </>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* 4. Agenda setmanal (esdeveniments i deures per dia, sense classes) */}
      <section
        aria-label="Agenda setmanal"
        className="rounded-xl border border-[#DDE1E6] dark:border-[#2A2F38] bg-white dark:bg-[#171A1F] p-4 space-y-3"
      >
        <div className="pb-3 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="font-display text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
              Agenda
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
              {formatWeekRange(weekStart, timeZone)}
            </p>
          </div>

          <div
            className="inline-flex items-center gap-1 shrink-0"
            role="group"
            aria-label="Navegació de setmanes"
          >
            <button
              type="button"
              onClick={() => onChangeWeek('prev')}
              aria-label="Setmana anterior"
              className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-lg border border-[#DDE1E6] dark:border-[#2A2F38] bg-white dark:bg-[#171A1F] hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onChangeWeek('today')}
              className="min-h-[34px] px-2.5 inline-flex items-center justify-center rounded-lg border border-[#DDE1E6] dark:border-[#2A2F38] bg-white dark:bg-[#171A1F] hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
            >
              Avui
            </button>
            <button
              type="button"
              onClick={() => onChangeWeek('next')}
              aria-label="Setmana següent"
              className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-lg border border-[#DDE1E6] dark:border-[#2A2F38] bg-white dark:bg-[#171A1F] hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
          {agendaDayEntries.map(({ day, iso, events: entryEvents, reminders: entryReminders }) => {
            const isToday = isSameDay(day, now);
            const isSelected = isSameDay(day, selectedDate);
            const hasItems = entryEvents.length > 0 || entryReminders.length > 0;

            return (
              <div key={iso} className="py-2.5 first:pt-1 last:pb-1 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onSelectDate(day)}
                    className={`inline-flex items-center gap-2 text-left text-xs sm:text-sm font-semibold transition-colors cursor-pointer hover:underline ${
                      isToday
                        ? 'text-upf-600 dark:text-upf-400'
                        : isSelected
                          ? 'text-slate-900 dark:text-white'
                          : 'text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <span className="tabular-nums">{formatAgendaDayHeading(day, timeZone)}</span>
                    {isToday && (
                      <span className="text-[11px] font-medium px-1.5 py-0.5 rounded bg-upf-50 dark:bg-upf-950/50 text-upf-700 dark:text-upf-300">
                        Avui
                      </span>
                    )}
                  </button>

                  {!hasItems && (
                    <span className="text-xs text-slate-400 dark:text-slate-500">
                      Dia lliure
                    </span>
                  )}
                </div>

                {hasItems && (
                  <ul className="space-y-1.5 pl-0.5">
                    {entryEvents.map((ev) => {
                      const style = getPastelStyleForTitle(ev.title);
                      return (
                        <li key={ev.id}>
                          <button
                            type="button"
                            onClick={() => onSelectEvent(ev)}
                            className="w-full text-left flex items-center gap-2.5 px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-slate-800/45 hover:bg-slate-100 dark:hover:bg-slate-800/75 transition-colors cursor-pointer"
                          >
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: style.dotColor }}
                              aria-hidden="true"
                            />
                            <span className="min-w-0 flex-1 text-sm text-slate-900 dark:text-slate-100 truncate">
                              {ev.title}
                            </span>
                            <span className="text-xs font-mono text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0 tabular-nums">
                              {formatEventTimeRange(ev, timeZone)}
                            </span>
                          </button>
                        </li>
                      );
                    })}

                    {entryReminders.map((item) => (
                      <li
                        key={item.id}
                        className="flex items-center gap-2.5 px-2.5 py-2 rounded-lg border border-slate-100 dark:border-slate-800/90"
                      >
                        <button
                          type="button"
                          onClick={() => onToggleReminder(item.id)}
                          aria-label={item.completed ? 'Marca com a pendent' : 'Marca com a fet'}
                          className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                            item.completed
                              ? 'bg-emerald-600 border-emerald-600 text-white'
                              : 'border-slate-300 dark:border-slate-600 hover:border-upf-500'
                          }`}
                        >
                          {item.completed && <Check className="w-3 h-3" strokeWidth={3} />}
                        </button>
                        <div className="min-w-0 flex-1">
                          <p
                            className={`text-sm break-words ${
                              item.completed
                                ? 'text-slate-400 dark:text-slate-500 line-through'
                                : 'text-slate-900 dark:text-slate-100'
                            }`}
                          >
                            {item.text}
                          </p>
                        </div>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
                          {CATEGORY_LABELS[item.category]}
                        </span>
                        <button
                          type="button"
                          onClick={() => onDeleteReminder(item.id)}
                          aria-label={`Elimina ${item.text}`}
                          className="min-h-[30px] min-w-[30px] inline-flex items-center justify-center rounded-md text-slate-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </div>

        {agendaTotalItems === 0 && (
          <p className="text-xs text-slate-500 dark:text-slate-400 pt-1">
            Cap esdeveniment ni deure aquesta setmana.
          </p>
        )}

        {/* Grup plegable discret per als deures o recordatoris sense data */}
        {undatedPendingReminders.length > 0 && (
          <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 space-y-2">
            <button
              type="button"
              onClick={() => setShowUndated((prev) => !prev)}
              className="w-full flex items-center justify-between text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 cursor-pointer"
            >
              <span className="tabular-nums">
                Sense data ({undatedPendingReminders.length})
              </span>
              {showUndated ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>

            {showUndated && (
              <ul className="space-y-1.5">
                {undatedPendingReminders.map((item) => (
                  <li
                    key={item.id}
                    className="flex items-center gap-2.5 px-2.5 py-2 rounded-lg border border-slate-100 dark:border-slate-800/90"
                  >
                    <button
                      type="button"
                      onClick={() => onToggleReminder(item.id)}
                      aria-label="Marca com a fet"
                      className="w-4 h-4 rounded border border-slate-300 dark:border-slate-600 hover:border-upf-500 shrink-0 cursor-pointer"
                    />
                    <span className="min-w-0 flex-1 text-sm text-slate-900 dark:text-slate-100 break-words">
                      {item.text}
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
                      {CATEGORY_LABELS[item.category]}
                    </span>
                    <button
                      type="button"
                      onClick={() => onDeleteReminder(item.id)}
                      aria-label={`Elimina ${item.text}`}
                      className="min-h-[30px] min-w-[30px] inline-flex items-center justify-center rounded-md text-slate-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
