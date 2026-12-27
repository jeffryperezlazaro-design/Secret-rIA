import { useMemo, useState } from 'react';
import { Check, MapPin, Trash2 } from 'lucide-react';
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
  formatEventTimeRange,
  formatFullDate,
  formatLocalIsoDate,
  formatShortDateNumeric,
  getEventStatus,
  getPastelStyleForTitle,
  isSameDay,
} from '../utils/dateUtils';
import { MiniMonthCalendar } from './MiniMonthCalendar';
import { PlannerAssistantCard } from './PlannerAssistantCard';

interface PlannerHomeViewProps {
  visibleMonth: Date;
  selectedDate: Date;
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
  onSelectDate: (date: Date) => void;
  onRefreshGoogle: () => void;
  onSelectEvent: (event: CalendarEvent) => void;
  onSaveEventToGoogle: (draft: ParsedEventDraft) => Promise<void>;
  onSaveTaskLocal: (draft: ParsedTaskDraft) => void;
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

export function PlannerHomeView({
  visibleMonth,
  selectedDate,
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
  onSelectDate,
  onRefreshGoogle,
  onSelectEvent,
  onSaveEventToGoogle,
  onSaveTaskLocal,
  onToggleReminder,
  onUpdateReminder,
  onDeleteReminder,
}: PlannerHomeViewProps) {
  const [showAllTasks, setShowAllTasks] = useState(false);

  const selectedDayIso = formatLocalIsoDate(selectedDate);
  const isSelectedToday = isSameDay(selectedDate, now);

  const dayClasses = useMemo(
    () =>
      events
        .filter((ev) => eventOccursOnDay(ev, selectedDate))
        .sort((a, b) => {
          if (a.isAllDay !== b.isAllDay) return a.isAllDay ? -1 : 1;
          return a.start.getTime() - b.start.getTime();
        }),
    [events, selectedDate]
  );

  // Classe actual en temps real (per mostrar compte enrere discret si n'hi ha)
  const currentEvent = useMemo(
    () =>
      events.find(
        (ev) => !ev.isAllDay && getEventStatus(ev, now) === 'current'
      ) ?? null,
    [events, now]
  );

  const dayTasks = useMemo(
    () => reminders.filter((r) => !r.completed && r.dueDate === selectedDayIso),
    [reminders, selectedDayIso]
  );

  const pendingReminders = useMemo(
    () => reminders.filter((r) => !r.completed),
    [reminders]
  );

  const visiblePendingList = showAllTasks
    ? reminders
    : pendingReminders;

  return (
    <div className="space-y-4">
      {/* 1. Targeta superior: El meu planificador (text + veu + Actualitza Google) */}
      <PlannerAssistantCard
        writableCalendars={writableCalendars}
        reminders={reminders}
        onRefreshGoogle={onRefreshGoogle}
        isRefreshing={isRefreshing}
        lastStatusText={lastStatusText}
        onSaveEventToGoogle={onSaveEventToGoogle}
        onSaveTaskLocal={onSaveTaskLocal}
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
          onSelectDate={(date) => {
            onSelectDate(date);
            setShowAllTasks(false);
          }}
        />

        {/* Targeta dreta: Dia DD/MM/YYYY */}
        <section
          aria-label={`Resum del dia ${formatShortDateNumeric(selectedDate)}`}
          className="rounded-xl border border-[#DDE1E6] dark:border-[#2A2F38] bg-white dark:bg-[#171A1F] p-4 flex flex-col justify-between gap-4"
        >
          <div className="space-y-3">
            <div className="pb-2.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
              <h2 className="font-display text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                Dia {formatShortDateNumeric(selectedDate)}
              </h2>
              {!isSelectedToday && (
                <button
                  type="button"
                  onClick={() => onSelectDate(new Date())}
                  className="text-xs font-medium text-upf-600 dark:text-upf-400 hover:underline cursor-pointer"
                >
                  Torna a avui
                </button>
              )}
            </div>

            {/* Indicador compacte de classe en curs amb compte enrere real */}
            {currentEvent && isSelectedToday && (
              <button
                type="button"
                onClick={() => onSelectEvent(currentEvent)}
                className="w-full text-left rounded-xl bg-emerald-50 dark:bg-emerald-950/35 border border-emerald-200/80 dark:border-emerald-900/60 px-3 py-2.5 space-y-0.5 cursor-pointer hover:brightness-97 transition-[filter]"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                    Ara en curs
                  </span>
                  <span className="font-mono font-semibold text-emerald-800 dark:text-emerald-300 tabular-nums">
                    Acaba en {formatCountdown(currentEvent.end.getTime() - now.getTime())}
                  </span>
                </div>
                <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                  {currentEvent.title}
                </div>
              </button>
            )}

            {/* Deures o notes d'aquest dia */}
            {dayTasks.length === 0 ? (
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Encara no hi ha res.
              </p>
            ) : (
              <ul className="space-y-2">
                {dayTasks.map((task) => (
                  <li key={task.id} className="flex items-start gap-2.5 text-sm">
                    <button
                      type="button"
                      onClick={() => onToggleReminder(task.id)}
                      aria-label="Marca com a fet"
                      className="mt-0.5 w-4 h-4 rounded border border-slate-300 dark:border-slate-600 hover:border-upf-500 shrink-0 cursor-pointer"
                    />
                    <span className="text-slate-800 dark:text-slate-200 break-words">
                      {task.text}
                    </span>
                  </li>
                ))}
              </ul>
            )}

            <div>
              <button
                type="button"
                onClick={() => setShowAllTasks((prev) => !prev)}
                className="min-h-[38px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-medium text-slate-800 dark:text-slate-200 transition-colors cursor-pointer"
              >
                {showAllTasks ? 'Només pendents' : 'Mostra-ho tot'}
              </button>
            </div>
          </div>

          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums pt-2 border-t border-slate-100 dark:border-slate-800">
            {dayClasses.length} {dayClasses.length === 1 ? 'classe' : 'classes'} aquest dia
          </p>
        </section>
      </div>

      {/* 3. Classes · [dia seleccionat] amb targetes pastel arrodonides */}
      <section
        aria-label={`Classes del ${formatFullDate(selectedDate, timeZone)}`}
        className="rounded-xl border border-[#DDE1E6] dark:border-[#2A2F38] bg-white dark:bg-[#171A1F] p-4 space-y-3"
      >
        <h2 className="font-display text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
          Classes · {formatFullDate(selectedDate, timeZone)}
        </h2>

        {dayClasses.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400 py-2">
            No tens cap classe ni esdeveniment programat aquest dia.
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

      {/* 4. Deures pendents */}
      <section
        aria-label="Deures pendents"
        className="rounded-xl border border-[#DDE1E6] dark:border-[#2A2F38] bg-white dark:bg-[#171A1F] p-4 space-y-3"
      >
        <div className="pb-2 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
          <h2 className="font-display text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
            {showAllTasks ? 'Tots els deures i notes' : 'Deures pendents'}
          </h2>
          {visiblePendingList.length > 0 && (
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {visiblePendingList.length}
            </span>
          )}
        </div>

        {visiblePendingList.length === 0 ? (
          <p className="text-sm text-slate-600 dark:text-slate-400 py-1">
            Cap deure pendent.
          </p>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {visiblePendingList.map((item) => (
              <li key={item.id} className="py-2.5 flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => onToggleReminder(item.id)}
                  aria-label={item.completed ? 'Marca com a pendent' : 'Marca com a fet'}
                  className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                    item.completed
                      ? 'bg-emerald-600 border-emerald-600 text-white'
                      : 'border-slate-300 dark:border-slate-600 hover:border-upf-500'
                  }`}
                >
                  {item.completed && <Check className="w-3.5 h-3.5" strokeWidth={3} />}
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
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                    {CATEGORY_LABELS[item.category]}
                    {item.dueDate ? ` · ${item.dueDate}` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onDeleteReminder(item.id)}
                  aria-label={`Elimina ${item.text}`}
                  className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer shrink-0"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
