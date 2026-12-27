import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, MapPin } from 'lucide-react';
import { CalendarEvent } from '../types/calendar';
import {
  eventOccursOnDay,
  formatEventTimeRange,
  formatShortWeekday,
  formatTime,
  formatWeekRange,
  getPastelStyleForTitle,
  getStartOfWeek,
  getWeekDays,
  isSameDay,
  layoutDayEvents,
} from '../utils/dateUtils';

interface WeekViewProps {
  events: CalendarEvent[];
  weekStart: Date;
  now: Date;
  timeZone: string;
  onChangeWeek: (direction: 'prev' | 'next' | 'today') => void;
  onSelectEvent: (event: CalendarEvent) => void;
}

const HOUR_HEIGHT = 54; // px per hora a la graella compacta

export function WeekView({
  events,
  weekStart,
  now,
  timeZone,
  onChangeWeek,
  onSelectEvent,
}: WeekViewProps) {
  const weekDays = useMemo(() => getWeekDays(weekStart), [weekStart]);

  // Al mòbil seleccionem per defecte avui si cau dins d'aquesta setmana, sinó dilluns
  const [selectedMobileDayIndex, setSelectedMobileDayIndex] = useState<number>(() => {
    const idx = weekDays.findIndex((d) => isSameDay(d, now));
    return idx >= 0 ? idx : 0;
  });

  useEffect(() => {
    const idx = weekDays.findIndex((d) => isSameDay(d, now));
    setSelectedMobileDayIndex(idx >= 0 ? idx : 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [weekStart]);

  // Ajusta automàticament la franja horària per no deixar buits enormes ni tallar classes
  const { startHour, endHour } = useMemo(() => {
    let minH = 8;
    let maxH = 20;
    for (const ev of events) {
      if (ev.isAllDay) continue;
      if (weekDays.some((d) => eventOccursOnDay(ev, d))) {
        const sH = ev.start.getHours();
        const eH = ev.end.getMinutes() > 0 ? ev.end.getHours() + 1 : ev.end.getHours();
        if (sH < minH) minH = Math.max(0, sH);
        if (eH > maxH) maxH = Math.min(24, eH);
      }
    }
    return { startHour: minH, endHour: Math.max(startHourSafe(minH), maxH) };
  }, [events, weekDays]);

  const hours = useMemo(
    () => Array.from({ length: endHour - startHour }, (_, i) => startHour + i),
    [startHour, endHour]
  );

  const totalHeight = hours.length * HOUR_HEIGHT;

  const hasAllDayThisWeek = useMemo(
    () => events.some((ev) => ev.isAllDay && weekDays.some((d) => eventOccursOnDay(ev, d))),
    [events, weekDays]
  );

  const activeMobileDay = weekDays[selectedMobileDayIndex] ?? weekDays[0];
  const mobileDayEvents = useMemo(
    () =>
      events
        .filter((ev) => eventOccursOnDay(ev, activeMobileDay))
        .sort((a, b) => {
          if (a.isAllDay !== b.isAllDay) return a.isAllDay ? -1 : 1;
          return a.start.getTime() - b.start.getTime();
        }),
    [events, activeMobileDay]
  );

  // Posició vertical de la línia "ara"
  const nowMinutesSinceStart = now.getHours() * 60 + now.getMinutes() - startHour * 60;
  const showNowLine = nowMinutesSinceStart >= 0 && nowMinutesSinceStart <= (endHour - startHour) * 60;
  const nowLineTopPx = (nowMinutesSinceStart / 60) * HOUR_HEIGHT;

  return (
    <div className="space-y-4">
      {/* Barra superior de control de setmana */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl md:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
            Setmana
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5 capitalize">
            {formatWeekRange(weekStart, timeZone)}
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onChangeWeek('prev')}
            aria-label="Setmana anterior"
            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              onChangeWeek('today');
              const todayIdx = getWeekDays(getStartOfWeek(now)).findIndex((d) =>
                isSameDay(d, now)
              );
              if (todayIdx >= 0) setSelectedMobileDayIndex(todayIdx);
            }}
            className="min-h-[40px] px-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Avui
          </button>
          <button
            type="button"
            onClick={() => onChangeWeek('next')}
            aria-label="Setmana següent"
            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Vista mòbil compacta: selector de dia DL-DG + agenda */}
      <div className="md:hidden space-y-4">
        <div className="grid grid-cols-7 gap-1 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-1">
          {weekDays.map((day, idx) => {
            const isSelected = idx === selectedMobileDayIndex;
            const isToday = isSameDay(day, now);
            const hasEvents = events.some((ev) => eventOccursOnDay(ev, day));

            return (
              <button
                key={day.toISOString()}
                type="button"
                onClick={() => setSelectedMobileDayIndex(idx)}
                className={`min-h-[54px] flex flex-col items-center justify-center rounded-lg transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-indigo-600 text-white'
                    : isToday
                    ? 'text-indigo-600 dark:text-indigo-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <span className="text-[10px] font-medium leading-none">
                  {formatShortWeekday(day, timeZone)}
                </span>
                <span className="text-sm font-bold mt-1 tabular-nums leading-none">
                  {day.getDate()}
                </span>
                <span
                  className={`w-1 h-1 rounded-full mt-1 ${
                    hasEvents
                      ? isSelected
                        ? 'bg-amber-200'
                        : 'bg-indigo-500'
                      : 'bg-transparent'
                  }`}
                  aria-hidden="true"
                />
              </button>
            );
          })}
        </div>

        <div className="space-y-2">
          {mobileDayEvents.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] px-5 py-8 text-center">
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Cap esdeveniment programat aquest dia.
              </p>
            </div>
          ) : (
            mobileDayEvents.map((ev) => {
              const style = getPastelStyleForTitle(ev.title);
              return (
                <button
                  key={ev.id}
                  type="button"
                  onClick={() => onSelectEvent(ev)}
                  className={`w-full min-h-[60px] rounded-xl border px-4 py-3 flex items-start gap-3 text-left hover:brightness-97 dark:hover:brightness-110 transition-[filter] cursor-pointer ${style.cardClass}`}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full mt-1.5 shrink-0"
                    style={{ backgroundColor: style.dotColor }}
                    aria-hidden="true"
                  />
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="text-sm font-semibold truncate">
                      {ev.title}
                    </div>
                    <div className="text-xs opacity-80 tabular-nums">
                      {formatEventTimeRange(ev, timeZone)} · {ev.calendarName}
                    </div>
                    {ev.location && (
                      <div className="text-xs opacity-75 flex items-center gap-1 truncate">
                        <MapPin className="w-3 h-3 shrink-0" />
                        <span className="truncate">{ev.location}</span>
                      </div>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Graella escriptori / tauleta de dilluns a diumenge */}
      <div className="hidden md:block rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden">
        <div className="overflow-x-auto subtle-scroll">
          <div className="min-w-[760px]">
            {/* Capçalera dies */}
            <div className="grid grid-cols-[56px_repeat(7,minmax(0,1fr))] border-b border-slate-200 dark:border-slate-800">
              <div className="py-3 px-2 text-[11px] font-mono text-slate-400 flex items-end justify-end">
                {/* espai eix hores */}
              </div>
              {weekDays.map((day) => {
                const isToday = isSameDay(day, now);
                return (
                  <div
                    key={day.toISOString()}
                    className={`py-3 px-2 text-center border-l border-slate-100 dark:border-slate-800/80 ${
                      isToday ? 'bg-indigo-50/70 dark:bg-indigo-950/25' : ''
                    }`}
                  >
                    <div
                      className={`text-[11px] font-medium ${
                        isToday
                          ? 'text-indigo-600 dark:text-indigo-400'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {formatShortWeekday(day, timeZone)}
                    </div>
                    <div
                      className={`text-base font-display font-bold tabular-nums mt-0.5 ${
                        isToday
                          ? 'text-indigo-700 dark:text-indigo-300'
                          : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {day.getDate()}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Franja tot el dia */}
            {hasAllDayThisWeek && (
              <div className="grid grid-cols-[56px_repeat(7,minmax(0,1fr))] border-b border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40">
                <div className="py-2 px-1.5 text-[10px] text-slate-500 dark:text-slate-400 text-right leading-tight">
                  Tot el dia
                </div>
                {weekDays.map((day) => {
                  const dayAllDay = events.filter(
                    (ev) => ev.isAllDay && eventOccursOnDay(ev, day)
                  );
                  return (
                    <div
                      key={`allday-${day.toISOString()}`}
                      className="p-1 border-l border-slate-100 dark:border-slate-800/80 space-y-1 min-w-0"
                    >
                      {dayAllDay.map((ev) => {
                        const style = getPastelStyleForTitle(ev.title);
                        return (
                          <button
                            key={ev.id}
                            type="button"
                            onClick={() => onSelectEvent(ev)}
                            className={`w-full text-left px-1.5 py-1 rounded border text-[11px] font-medium truncate hover:brightness-95 transition-[filter] cursor-pointer ${style.cardClass}`}
                            title={ev.title}
                          >
                            {ev.title}
                          </button>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Cos horari */}
            <div className="grid grid-cols-[56px_repeat(7,minmax(0,1fr))] relative">
              {/* Eix de les hores */}
              <div className="relative select-none" style={{ height: `${totalHeight}px` }}>
                {hours.map((hour, idx) => (
                  <div
                    key={hour}
                    className="absolute right-2 text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums -translate-y-2"
                    style={{ top: `${idx * HOUR_HEIGHT}px` }}
                  >
                    {idx > 0 ? `${String(hour).padStart(2, '0')}:00` : ''}
                  </div>
                ))}
              </div>

              {/* Columnes de dies */}
              {weekDays.map((day) => {
                const isToday = isSameDay(day, now);
                const positioned = layoutDayEvents(events, day, startHour, endHour);

                return (
                  <div
                    key={`col-${day.toISOString()}`}
                    className={`relative border-l border-slate-100 dark:border-slate-800/80 ${
                      isToday ? 'bg-indigo-50/30 dark:bg-indigo-950/10' : ''
                    }`}
                    style={{ height: `${totalHeight}px` }}
                  >
                    {/* Línies horàries */}
                    {hours.map((hour, idx) => (
                      <div
                        key={hour}
                        className="absolute left-0 right-0 border-t border-slate-100 dark:border-slate-800/70 pointer-events-none"
                        style={{ top: `${idx * HOUR_HEIGHT}px` }}
                      />
                    ))}

                    {/* Línia hora actual */}
                    {isToday && showNowLine && (
                      <div
                        className="absolute left-0 right-0 z-20 flex items-center pointer-events-none"
                        style={{ top: `${nowLineTopPx}px` }}
                      >
                        <span className="w-2 h-2 rounded-full bg-red-500 -ml-1 shrink-0" />
                        <span className="h-[1.5px] bg-red-500 flex-1" />
                      </div>
                    )}

                    {/* Blocs d'esdeveniment */}
                    {positioned.map(({ event, column, totalColumns, topMinutes, durationMinutes }) => {
                      const topPx = (topMinutes / 60) * HOUR_HEIGHT;
                      const heightPx = Math.max(24, (durationMinutes / 60) * HOUR_HEIGHT - 2);
                      const widthPct = 100 / totalColumns;
                      const leftPct = column * widthPct;
                      const isCompact = heightPx < 44;
                      const style = getPastelStyleForTitle(event.title);

                      return (
                        <button
                          key={`${event.id}-${day.getDate()}`}
                          type="button"
                          onClick={() => onSelectEvent(event)}
                          style={{
                            top: `${topPx + 1}px`,
                            height: `${heightPx}px`,
                            left: `calc(${leftPct}% + 2px)`,
                            width: `calc(${widthPct}% - 4px)`,
                          }}
                          title={`${event.title} · ${formatEventTimeRange(event, timeZone)}`}
                          className={`absolute z-10 rounded-lg border px-1.5 py-1 text-left overflow-hidden hover:brightness-95 dark:hover:brightness-110 transition-[filter] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${style.cardClass}`}
                        >
                          <div className="flex items-start gap-1">
                            <span
                              className="w-1.5 h-1.5 rounded-full mt-1 shrink-0"
                              style={{ backgroundColor: style.dotColor }}
                              aria-hidden="true"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="text-[11px] font-semibold leading-tight truncate">
                                {event.title}
                              </div>
                              {!isCompact && (
                                <div className="text-[10px] font-mono tabular-nums opacity-80 mt-0.5 truncate">
                                  {formatTime(event.start, timeZone)}
                                  {event.location ? ` · ${event.location}` : ''}
                                </div>
                              )}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function startHourSafe(minH: number): number {
  return minH + 4;
}
